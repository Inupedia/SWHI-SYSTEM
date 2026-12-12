import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { JobRuntime } from '../dist/job.js';

test('a new Runner restores the original workspace, developer session and highest recorded usage', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'factory-checkpoint-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const workspacePath = path.join(root, 'workspace');
  const artifactRoot = path.join(root, 'artifacts');
  const jobId = '913d8780-0787-4130-8af5-401b4e55e000';
  const requirementSha256 = 'a'.repeat(64);
  const spec = {
    jobId, workspacePath, artifactRoot, requirementSha256,
    templateSha256: 'b'.repeat(64),
    resume: true,
    budget: { maxModelCalls: 0, maxTokens: 0, maxSubagents: 3, deadlineAt: null },
  };
  const usage = { modelCalls: 40, inputTokens: 900000, outputTokens: 19063, totalTokens: 919063, subagents: 0 };
  const runtime = (overrides) => new JobRuntime({
    spec: { ...spec, ...overrides },
    config: { artifactRoot },
    token: 'test-only',
    callbacks: {},
  });

  await mkdir(path.join(workspacePath, '.factory'), { recursive: true });
  await writeFile(path.join(workspacePath, '.factory', 'job-context.json'), JSON.stringify({ jobId, requirementSha256 }));
  const draft = path.join(workspacePath, 'draft.txt');
  await writeFile(draft, 'work in progress');
  const original = runtime({ previousUsage: usage });
  await original.prepareOrRestore();
  original.designSessionId = 'retained-session';
  await original.writeCheckpoint();

  const restored = runtime({ previousUsage: { ...usage, modelCalls: 41 } });
  await restored.prepareOrRestore();
  assert.deepEqual(restored.usageSnapshot(), { ...usage, modelCalls: 41 });
  assert.equal(restored.designSessionId, 'retained-session');
  assert.equal(await readFile(draft, 'utf8'), 'work in progress');
  await assert.rejects(runtime({ requirementSha256: 'c'.repeat(64) }).prepareOrRestore(), /任务检查点与当前工作区/);
});
