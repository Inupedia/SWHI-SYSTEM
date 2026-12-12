import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, rm, mkdir, writeFile, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { JobRuntime } from '../dist/job.js';
import { chooseMode, fingerprint, compactIssues, sourceInventory, changedFiles } from '../dist/orchestration.js';
import { requestMetrics } from '../dist/telemetry.js';

test('nine routing cases and restricted delegation', () => {
  for (const [mode, cases] of Object.entries({
    direct: ['四则计算器', '长度单位换算', '日期差计算'],
    standard: ['库存管理', '工程量报表', 'Excel 导入'],
    coordinator: ['水文频率分析', '工程进度管理', 'GIS 图层编辑'],
  })) {
    for (const requirement of cases) {
      assert.equal(chooseMode({ requirement, budget: { maxSubagents: 3 } }), mode);
    }
  }
  assert.equal(chooseMode({ requirement: 'GIS', budget: { maxSubagents: 0 } }), 'standard');
  assert.equal(chooseMode({ requirement: '计算器', feedback: '批量导入', budget: {} }), 'standard');
});

test('failure signatures normalize volatile fields without merging different gates', () => {
  assert.equal(fingerprint('build', ['B', 'A 12ms', 'B']), fingerprint('build', ['A 80ms', 'B']));
  assert.notEqual(fingerprint('build', ['A']), fingerprint('ship', ['A']));
  assert.ok(compactIssues(Array(15).fill('A'.repeat(500))).length < 360);
});

test('metrics preserve cache usage and distinguish unknown cost from zero', () => {
  const event = (usage) => requestMetrics({ method: 'session.event',
    params: { event: { type: 'assistant/attempt', data: { usage } } } });
  assert.equal(event({ inputTokens: 3, cacheRead: 5 }).totalTokens, 8);
  assert.equal(event({}).reportedCost, null);
  assert.equal(event({ cost: { total: 0 } }).reportedCost, 0);
});

test('inventory excludes links and detects content changes', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'inventory-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, 'src'));
  await symlink(root, path.join(root, 'src', 'cycle'));
  const file = path.join(root, 'src', 'index.ts');
  await writeFile(file, 'a');
  const before = await sourceInventory(root);
  await writeFile(file, 'b');
  assert.deepEqual(changedFiles(before, await sourceInventory(root)), ['src/index.ts']);
});

test('worker scheduler isolates drafts, respects caps and reuses completed work', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'scheduler-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const maxTokens of [0, 12000]) {
    const spec = { requirement: 'GIS', budget: { maxSubagents: 2, maxTokens }, dshHome: root,
      workspacePath: path.join(root, 'main'), artifactRoot: root, jobId: 'test' };
    const runtime = new JobRuntime({ spec, config: { artifactRoot: root }, callbacks: {} });
    runtime.assertFrozenCriteria = async () => ({ criteria: [] });
    await assert.rejects(runtime.prepareWorkers(), /accepted design/);
    runtime.stages = [{ stage: 'design', decision: 'pass' }];
    runtime.writeCheckpoint = async () => {};
    let active = 0;
    let peak = 0;
    const homes = new Set();
    runtime.runAgentPhase = async (_, options) => {
      assert.deepEqual(options.rwPaths, [options.dshHome]);
      assert.ok(options.roPaths.includes(spec.workspacePath));
      assert.ok(!homes.has(options.dshHome));
      homes.add(options.dshHome);
      peak = Math.max(++active, peak);
      await new Promise((resolve) => setTimeout(resolve, 10));
      active--;
      return { response: 'draft' };
    };
    await runtime.prepareWorkers();
    await runtime.prepareWorkers();
    assert.equal(homes.size, 3);
    assert.equal(peak, maxTokens ? 1 : 2);
    assert.deepEqual(runtime.ledger().pendingWork, ['build', 'ship']);
  }
});
