import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, rm, mkdir, writeFile, readFile, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { JobRuntime } from '../dist/job.js';
import { chooseMode, refineModeFromDesign, fingerprint, compactIssues, sourceInventory, changedFiles } from '../dist/orchestration.js';
import { createDefaultTaskGraph, DagScheduler } from '../dist/orchestration/task-graph.js';
import { collectWorkerArtifacts, integrateWorkerArtifacts } from '../dist/orchestration/worker-executor.js';
import { buildContextLedgers, extractRequirementIds, toStructuredFailedChecks } from '../dist/context/ledger.js';
import { buildContextPack, renderHandoffPrompt } from '../dist/context/context-pack.js';
import { buildModelPolicy, ModelRouter } from '../dist/runtime/model-router.js';
import { computeRemainingBudget, ResourceBudget } from '../dist/runtime/resource-budget.js';
import { verifyAndRenderShipEvidence } from '../dist/stages/ship-evidence.js';
import { ProgressMonitor } from '../dist/progress.js';
import { requestMetrics } from '../dist/telemetry.js';

test('routing disables coordinator by default, allows opt-in, and refines from Design complexity', () => {
  for (const requirement of ['四则计算器', '长度单位换算', '日期差计算']) {
    assert.equal(chooseMode({ requirement, feedback: null, budget: { maxSubagents: 3 } }), 'direct');
  }
  for (const requirement of ['库存管理', '工程量报表', 'Excel 导入', '包含复杂科学计算、矩阵运算的计算器']) {
    assert.equal(chooseMode({ requirement, feedback: null, budget: { maxSubagents: 3 } }), 'standard');
  }
  // Coordinator is OFF by default even for complex keywords
  assert.equal(chooseMode({ requirement: '水文频率分析', feedback: null, budget: { maxSubagents: 3 } }), 'standard');
  assert.equal(chooseMode({ requirement: 'GIS 图层编辑', feedback: null, budget: { maxSubagents: 3 } }), 'standard');
  // Coordinator activates only when explicitly opted in and subagents allowed
  assert.equal(
    chooseMode({ requirement: 'GIS 图层编辑', feedback: null, budget: { maxSubagents: 3 } }, { coordinatorEnabled: true }),
    'coordinator'
  );
  assert.equal(
    chooseMode({ requirement: 'GIS', feedback: null, budget: { maxSubagents: 0 } }, { coordinatorEnabled: true }),
    'standard'
  );
  // High coupling stays standard even when coordinatorEnabled is true
  assert.equal(
    refineModeFromDesign('standard', { moduleCount: 4, highCoupling: true, parallelizable: true }, { coordinatorEnabled: true, maxSubagents: 3 }),
    'standard'
  );
  assert.equal(
    refineModeFromDesign('standard', { moduleCount: 4, highCoupling: false, parallelizable: true }, { coordinatorEnabled: true, maxSubagents: 3 }),
    'coordinator'
  );
});

test('ModelRouter never leaks admin reasoningModel onto a different user provider connection', () => {
  const baseConfig = {
    modelProvider: 'deepseek-official',
    model: 'deepseek-flash',
    visualModel: 'deepseek-flash',
    reasoningModel: 'deepseek-reasoner',
    apiKey: 'admin-deepseek-key',
  };
  const userPolicy = buildModelPolicy(baseConfig, {
    connectionId: 'settings:dashscope',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
    visualModel: 'qwen-vl-max',
    apiKey: 'user-bailian-key',
  });
  const router = new ModelRouter(userPolicy);
  assert.equal(router.resolve('review').model, 'qwen-plus');
  assert.equal(router.resolve('review').baseUrl, 'https://dashscope.aliyuncs.com/compatible-mode/v1');
  assert.equal(router.resolve('review').apiKey, 'user-bailian-key');
  assert.equal(router.resolve('visual').model, 'qwen-vl-max');

  const frozen = router.snapshot();
  assert.equal('apiKey' in frozen.developer, false);

  const envRouter = new ModelRouter(buildModelPolicy(baseConfig));
  assert.equal(envRouter.resolve('review').model, 'deepseek-reasoner');
  assert.equal(envRouter.validateAgainstFrozen(frozen).compatible, false);
});

test('DagScheduler schedules parallel ready tasks, retries one task, and invalidates downstream', () => {
  const dag = new DagScheduler(createDefaultTaskGraph('coordinator'));
  assert.deepEqual(dag.readyTasks().map((t) => t.id), ['design']);
  dag.markRunning('design');
  dag.markSucceeded('design');
  assert.deepEqual(dag.readyTasks().map((t) => t.id).sort(), ['logic', 'tests', 'ui']);
  dag.markRunning('logic');
  dag.markFailed('logic');
  dag.markRunning('ui');
  dag.markSucceeded('ui');
  dag.markRunning('tests');
  dag.markSucceeded('tests');
  // build is blocked because logic failed
  assert.deepEqual(dag.readyTasks().map((t) => t.id), []);
  // retry only logic
  dag.retryTask('logic');
  assert.deepEqual(dag.readyTasks().map((t) => t.id), ['logic']);
  dag.markRunning('logic');
  dag.markSucceeded('logic');
  assert.deepEqual(dag.readyTasks().map((t) => t.id), ['build']);
  dag.markRunning('build');
  dag.markSucceeded('build');
  dag.markRunning('ship');
  dag.markSucceeded('ship');
  const invalidated = dag.invalidateDownstream('logic');
  assert.deepEqual(invalidated.sort(), ['build', 'ship']);
  const restored = DagScheduler.restore(dag.serialize());
  assert.equal(restored.get('build')?.status, 'ready');
  assert.equal(restored.get('ship')?.status, 'invalidated');
});

test('artifact-based workers produce real owned files and detect conflicts during integration', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'worker-artifacts-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const mainWs = path.join(root, 'main');
  const logicWs = path.join(root, 'w-logic');
  const uiWs = path.join(root, 'w-ui');
  await mkdir(path.join(mainWs, 'src'), { recursive: true });
  await mkdir(path.join(logicWs, 'src', 'domain'), { recursive: true });
  await mkdir(path.join(logicWs, '.factory'), { recursive: true });
  await mkdir(path.join(uiWs, 'src', 'components'), { recursive: true });
  await writeFile(path.join(logicWs, 'src', 'domain', 'calc.ts'), 'export const add = (a: number, b: number) => a + b;\n');
  await writeFile(path.join(logicWs, 'src', 'unauthorized.ts'), 'should be ignored');
  await writeFile(path.join(logicWs, '.factory', 'worker-summary.json'), JSON.stringify({ summary: 'Implemented calc domain.' }));
  await writeFile(path.join(uiWs, 'src', 'components', 'Panel.tsx'), 'export function Panel() { return null; }\n');

  const logicBundle = await collectWorkerArtifacts({
    role: 'logic', taskId: 'logic', ownedPaths: ['src/domain'], workspaceDir: logicWs,
  });
  const uiBundle = await collectWorkerArtifacts({
    role: 'ui', taskId: 'ui', ownedPaths: ['src/components'], workspaceDir: uiWs,
  });
  assert.deepEqual(logicBundle.files.map((f) => f.relativePath), ['src/domain/calc.ts']);
  assert.equal(logicBundle.summary, 'Implemented calc domain.');

  const result = await integrateWorkerArtifacts(mainWs, [logicBundle, uiBundle]);
  assert.deepEqual(result.appliedFiles, ['src/components/Panel.tsx', 'src/domain/calc.ts']);
  assert.deepEqual(result.conflicts, []);
  assert.match(await readFile(path.join(mainWs, 'src', 'domain', 'calc.ts'), 'utf8'), /export const add/);
});

test('ContextLedgers and role-scoped ContextPack separate REQ IDs, artifacts, and repair context', () => {
  const reqIds = extractRequirementIds('## Plan\n- REQ-01: Add\n- REQ-02: History\n- REQ-01: Dup');
  assert.deepEqual(reqIds, ['REQ-01', 'REQ-02']);
  const failed = toStructuredFailedChecks('build-gates', ['[blocker] 可信构建失败：TS2322', '[minor] lint warning']);
  assert.equal(failed[0].severity, 'blocker');
  assert.equal(failed[1].severity, 'minor');

  const ledgers = buildContextLedgers({
    mode: 'standard',
    policy: ['Use @swhi/system-ui'],
    requirementSha256: 'a'.repeat(64),
    frozenCriteriaSha256: 'b'.repeat(64),
    frozenCriteria: null,
    requirementIds: reqIds,
    architectureSummary: ['Single-page calculator'],
    interfaceContracts: ['interface CalcState'],
    tasks: createDefaultTaskGraph('standard'),
    sessionIds: { design: 's1', build: null },
    changedFiles: ['src/App.tsx'],
    artifacts: [{ kind: 'design_plan', relativePath: 'jobs/1/design/plan.md', sha256: 'c'.repeat(64), size: 120 }],
    passedGates: ['AF-05'],
    failedChecks: failed,
  });
  const repairPack = buildContextPack('repair', ledgers, { nextAction: 'build-rework' });
  assert.ok(Array.isArray(repairPack.failedChecks));
  assert.equal('decisions' in repairPack, false);
  const handoffText = renderHandoffPrompt('build', ledgers, { nextAction: 'build' });
  assert.match(handoffText, /REQ-01/);
});

test('ProgressMonitor scores severity improvement and survives checkpoint serialization', () => {
  const monitor = new ProgressMonitor();
  // Round 1: 5 blockers (score 50)
  const r1 = monitor.evaluateDetailed(['[blocker] e1', '[blocker] e2', '[blocker] e3', '[blocker] e4', '[blocker] e5'], 'ws-1');
  assert.equal(r1.reason, 'improved');
  assert.equal(r1.severityScore, 50);
  // Round 2: 1 blocker + 4 minors = 5 total issues, but score drops to 14 -> genuine progress!
  const r2 = monitor.evaluateDetailed(['[blocker] e1', '[minor] m1', '[minor] m2', '[minor] m3', '[minor] m4'], 'ws-2');
  assert.equal(r2.decision, 'continue');
  assert.equal(r2.reason, 'improved');
  assert.equal(r2.severityScore, 14);
  // Round 3: 0 blockers + 5 minors = score 5 -> still improving!
  const restored = ProgressMonitor.restore(monitor.serialize());
  const r3 = restored.evaluateDetailed(['[minor] m1', '[minor] m2', '[minor] m3', '[minor] m4', '[minor] m5'], 'ws-3');
  assert.equal(r3.decision, 'continue');
  assert.equal(r3.reason, 'improved');
  assert.equal(r3.severityScore, 5);
});

test('ResourceBudget separates lifetime usage from attempt usage and computes remaining headroom', () => {
  const lifetime = { modelCalls: 100, inputTokens: 1000, outputTokens: 200, totalTokens: 1200, subagents: 0 };
  const rb = new ResourceBudget(lifetime, {
    maxModelCalls: 100,
    maxTokens: 0,
    maxSubagents: 3,
    approvedAdditionalBudget: { modelCalls: 50, tokens: 0 },
  });
  rb.recordAttemptDelta({ modelCalls: 5, totalTokens: 300 });
  assert.equal(rb.attemptUsage.modelCalls, 5);
  assert.equal(rb.remaining().remainingCalls, 50);
  assert.equal(computeRemainingBudget(lifetime, { maxModelCalls: 100, maxTokens: 0 }).exhausted, true);
});

test('deterministic verifyAndRenderShipEvidence passes without LLM when all evidence exists', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'ship-evidence-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, 'dist'), { recursive: true });
  for (const file of ['build-report.json', 'app.manifest.json', 'qa-report-chromium.json', 'qa-report-webkit.json', 'visual-report.json']) {
    await writeFile(path.join(root, file), '{}');
  }
  const result = await verifyAndRenderShipEvidence({
    jobId: 'job-1', appId: 'factory.generated.calc', version: '0.1.0',
    officialOrigin: 'http://127.0.0.1:3110', previewOrigin: 'http://127.0.0.1:3210',
    requirementSha256: 'a'.repeat(64), artifactDir: root,
    sourceSha256: 'b'.repeat(64), manifestSha256: 'c'.repeat(64), distSha256: 'd'.repeat(64),
    priorGates: [],
    qaReports: [
      { engine: 'chromium', passed: 10, failed: 0, skipped: 0, results: [] },
      { engine: 'webkit', passed: 10, failed: 0, skipped: 0, results: [] },
    ],
    visualReportPresent: true,
    failures: [],
    generatedAt: '2026-12-12T00:00:00.000Z',
  });
  assert.equal(result.gate.id, 'SHIP-EVIDENCE');
  assert.equal(result.gate.status, 'pass');
  assert.match(await readFile(result.summaryPath, 'utf8'), /deterministic-host-verifier/);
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

test('worker scheduler isolates workspaces, respects caps and reuses completed work', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'scheduler-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const maxTokens of [0, 12000]) {
    const spec = { requirement: 'GIS', feedback: null, budget: { maxSubagents: 2, maxTokens, maxModelCalls: 0, deadlineAt: null }, dshHome: root,
      workspacePath: path.join(root, 'main'), artifactRoot: root, jobId: 'test', requirementSha256: 'a'.repeat(64) };
    await mkdir(spec.workspacePath, { recursive: true });
    const runtime = new JobRuntime({ spec, config: { artifactRoot: root, coordinatorEnabled: true, modelProvider: 'deepseek-official', model: 'deepseek-flash', visualModel: 'deepseek-flash', apiKey: 'test-key' }, callbacks: {} });
    runtime.assertFrozenCriteria = async () => ({ criteria: [] });
    await assert.rejects(runtime.prepareWorkers(), /accepted design/);
    runtime.stages = [{ stage: 'design', decision: 'pass', gates: [] }];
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
      return { sessionId: 'sess-' + options.label, response: 'done' };
    };
    await runtime.prepareWorkers();
    await runtime.prepareWorkers();
    assert.equal(homes.size, 3);
    assert.equal(peak, maxTokens ? 1 : 2);
    assert.deepEqual(runtime.ledger().pendingWork, ['build', 'ship']);
  }
});
