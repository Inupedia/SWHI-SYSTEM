import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { JobRuntime } from '../dist/job.js';
import { DagScheduler, createDefaultTaskGraph } from '../dist/orchestration/task-graph.js';
import {
  applyWorkerIntegration,
  collectAndFreezeWorkerArtifacts,
  EmptyWorkerArtifactsError,
  markIntegrationConflictsResolved,
  renderIntegrationHandoff,
  WorkerArtifactIntegrityError,
} from '../dist/orchestration/worker-executor.js';
import { CheckpointStore } from '../dist/runtime/checkpoint-store.js';
import {
  classifyExecutionError,
  CorruptedCheckpointError,
  ModelMigrationRequiredError,
} from '../dist/runtime/error-classifier.js';
import { ProviderAuthError, ProviderUnavailableError } from '../dist/dsh.js';
import { computeTokenSafeThreshold, ResourceBudget } from '../dist/runtime/resource-budget.js';
import { hasExactOrigin, verifyAndRenderShipEvidence } from '../dist/stages/ship-evidence.js';

function sha256Text(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function makeBaseSpec(root, jobId, overrides = {}) {
  return {
    schemaVersion: 1,
    jobId,
    creationId: '00000000-0000-4000-8000-000000000001',
    appId: 'factory.generated.calc',
    version: '0.1.0',
    attempt: 1,
    mode: 'create',
    owner: { id: 'u1', login: 'tester', displayName: 'Tester' },
    requirement: 'Build a calculator app',
    feedback: null,
    baseVersionId: null,
    baseSourcePath: null,
    workspacePath: path.join(root, 'workspace'),
    dshHome: path.join(root, 'dsh'),
    artifactRoot: path.join(root, 'artifacts'),
    templateRoot: path.join(root, 'template'),
    distributionRoot: path.join(root, 'dist-root'),
    skillsRoot: path.join(root, 'skills'),
    hiddenTestRoot: path.join(root, 'hidden-tests'),
    officialOrigin: 'https://calc.factory.local',
    previewOrigin: 'https://preview.factory.local',
    resume: true,
    leaseEpoch: 1,
    budget: { maxModelCalls: 0, maxTokens: 0, maxSubagents: 3, deadlineAt: null },
    requirementSha256: 'a'.repeat(64),
    templateSha256: 'b'.repeat(64),
    ...overrides,
  };
}

test('unified error classifier keeps Worker task status and Job recovery status aligned', () => {
  const net = classifyExecutionError(new ProviderUnavailableError('503 upstream timeout'));
  assert.equal(net.jobStatus, 'blocked');
  assert.equal(net.retryable, true);
  assert.equal(net.workerTaskStatus, 'interrupted');

  const auth = classifyExecutionError(new ProviderAuthError('401 invalid api key'));
  assert.equal(auth.jobStatus, 'blocked');
  assert.equal(auth.retryable, true);
  assert.equal(auth.workerTaskStatus, 'blocked');

  const migration = classifyExecutionError(new ModelMigrationRequiredError('provider changed'));
  assert.equal(migration.jobStatus, 'blocked');
  assert.equal(migration.code, 'model_migration_required');
  assert.equal(migration.retryable, true);

  const empty = classifyExecutionError(new EmptyWorkerArtifactsError('logic', ['src/domain']));
  assert.equal(empty.workerTaskStatus, 'failed');
  assert.equal(empty.workerRetryable, true);
  assert.equal(empty.maxWorkerRetries, 2);

  const security = classifyExecutionError(new WorkerArtifactIntegrityError('symlink escape'));
  assert.equal(security.jobStatus, 'failed');
  assert.equal(security.code, 'workspace_violation');
  assert.equal(security.retryable, false);
  assert.equal(security.workerTaskStatus, 'failed');
  assert.equal(security.workerRetryable, false);

  const corrupt = classifyExecutionError(new CorruptedCheckpointError('bad json'));
  assert.equal(corrupt.jobStatus, 'blocked');
  assert.equal(corrupt.code, 'corrupted_checkpoint');
  assert.equal(corrupt.retryable, false);
});

test('DagScheduler recovers interrupted/blocked workers, allows bounded empty-artifact retry, and blocks security failures', () => {
  const dag = new DagScheduler(createDefaultTaskGraph('coordinator'));
  dag.markSucceeded('design');

  // logic: succeeded; ui: blocked by API key; tests: failed with security violation
  dag.markRunning('logic');
  dag.markSucceeded('logic');
  dag.markRunning('ui');
  dag.markBlocked('ui', 'API key expired');
  dag.markRunning('tests');
  dag.markFailed('tests', 'symlink escape', { retryable: false, maxAttempts: 0 });

  const restored = DagScheduler.restore(dag.serialize());
  assert.equal(restored.get('logic')?.status, 'succeeded');
  assert.equal(restored.get('ui')?.status, 'interrupted');
  assert.equal(restored.get('tests')?.status, 'failed');

  // ui is rescheduled; tests (security violation) is NOT auto-retried
  assert.deepEqual(
    restored.schedulableTasks().map((t) => t.id),
    ['ui']
  );

  // Bounded retry for EmptyWorkerArtifactsError (retryableFailure=true, maxAttempts=2)
  const dag2 = new DagScheduler(createDefaultTaskGraph('coordinator'));
  dag2.markSucceeded('design');
  dag2.markRunning('logic');
  dag2.markFailed('logic', 'no files produced', { retryable: true, maxAttempts: 2 });
  assert.ok(dag2.schedulableTasks().some((t) => t.id === 'logic'));
  dag2.markRunning('logic'); // attempt 2
  dag2.markFailed('logic', 'still no files', { retryable: true, maxAttempts: 2 });
  assert.ok(!dag2.schedulableTasks().some((t) => t.id === 'logic'));
});

test('IntegrationReceipt persists unresolved conflicts across restart without overwriting main edits', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'factory-conflict-receipt-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  const workerWs = path.join(root, 'worker-logic');
  const frozenDir = path.join(root, 'frozen', 'logic');
  const mainWs = path.join(root, 'main');
  await mkdir(path.join(workerWs, 'src/domain'), { recursive: true });
  await mkdir(path.join(mainWs, 'src/domain'), { recursive: true });

  await writeFile(path.join(workerWs, 'src/domain/types.ts'), 'export type X = number;\n');
  await writeFile(path.join(workerWs, 'src/domain/validate.ts'), 'export const v = "worker";\n');
  // Pre-existing conflicting file in main workspace
  await writeFile(path.join(mainWs, 'src/domain/validate.ts'), 'export const v = "main";\n');

  const bundle = await collectAndFreezeWorkerArtifacts({
    role: 'logic',
    taskId: 'logic',
    ownedPaths: ['src/domain'],
    workspaceDir: workerWs,
    frozenStoreDir: frozenDir,
  });

  const first = await applyWorkerIntegration(mainWs, [bundle], {});
  assert.deepEqual(first.appliedFiles, ['src/domain/types.ts']);
  assert.equal(first.conflicts.length, 1);
  assert.equal(first.conflicts[0].relativePath, 'src/domain/validate.ts');
  assert.equal(first.receipts[0].status, 'partially_applied');
  assert.equal(first.receipts[0].unresolvedConflicts.length, 1);

  // Simulate Integrator/Build editing types.ts, then Runner restarts before Build finishes
  await writeFile(path.join(mainWs, 'src/domain/types.ts'), 'export type X = number | string;\n');
  const receiptMap = { [first.receipts[0].taskId]: first.receipts[0] };

  const second = await applyWorkerIntegration(mainWs, [bundle], receiptMap);
  assert.deepEqual(second.skippedAlreadyIntegrated, ['logic']);
  assert.deepEqual(second.appliedFiles, []);
  // Main edit is preserved AND unresolved conflict is still surfaced!
  assert.equal(await readFile(path.join(mainWs, 'src/domain/types.ts'), 'utf8'), 'export type X = number | string;\n');
  assert.equal(second.conflicts.length, 1);
  assert.equal(second.conflicts[0].relativePath, 'src/domain/validate.ts');

  const handoff = renderIntegrationHandoff([bundle], { appliedFiles: [], skippedAlreadyIntegrated: ['logic'], conflicts: [] }, receiptMap);
  assert.match(handoff, /src\/domain\/validate\.ts/);
  assert.match(handoff, /partially_applied/);

  const resolvedMap = markIntegrationConflictsResolved(receiptMap);
  assert.equal(resolvedMap.logic.status, 'resolved');
  assert.deepEqual(resolvedMap.logic.unresolvedConflicts, []);
  assert.deepEqual(resolvedMap.logic.resolvedConflicts, ['src/domain/validate.ts']);
});

test('fault injection: interrupt & restore across Design, Worker, Build, Ship rework, stale leaseEpoch, and corrupted checkpoint', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'factory-fault-injection-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  const jobId = '913d8780-0787-4130-8af5-401b4e55e099';
  const spec = makeBaseSpec(root, jobId, { leaseEpoch: 2 });
  const artifactDir = path.join(spec.artifactRoot, 'jobs', jobId);
  await mkdir(path.join(spec.workspacePath, '.factory'), { recursive: true });
  await mkdir(path.join(artifactDir, 'design'), { recursive: true });

  // 1. Design complete with frozen criteria -> interrupt & restore
  const frozenCriteria = {
    schemaVersion: 2,
    jobId,
    requirementSha256: spec.requirementSha256,
    criteria: [
      {
        id: 'AC-01',
        statement: 'Adds numbers',
        requirementRefs: ['REQ-01'],
        severity: 'blocker',
        verification: { kind: 'browser', steps: [{ action: 'expectVisible', target: { by: 'text', value: '0' } }] },
      },
    ],
  };
  const criteriaPath = path.join(artifactDir, 'design', 'frozen-acceptance-criteria.json');
  await writeFile(criteriaPath, JSON.stringify(frozenCriteria));
  const criteriaSha = sha256Text(JSON.stringify(frozenCriteria));

  const store = new CheckpointStore(spec.artifactRoot, jobId);
  const dag = new DagScheduler(createDefaultTaskGraph('coordinator'));
  dag.markSucceeded('design');
  dag.markRunning('logic');
  dag.markSucceeded('logic');
  dag.markRunning('ui'); // Crash while UI worker is running!

  await store.save({
    leaseEpoch: 2,
    jobId,
    stage: 'build',
    workspacePath: spec.workspacePath,
    requirementSha256: spec.requirementSha256,
    templateSha256: spec.templateSha256,
    tasks: dag.serialize(),
    stages: [{ stage: 'design', decision: 'pass', gates: [], evidence: [], artifacts: [], reports: {}, attempts: 1, reworkReasons: [] }],
    usage: { modelCalls: 5, inputTokens: 1000, outputTokens: 200, totalTokens: 1200, subagents: 2 },
    designSessionId: 'design-s1',
    buildSessionId: null,
    frozenCriteriaSha256: criteriaSha,
    designDraftCriteriaSha256: null,
    skills: ['swhi-plan', 'swhi-design'],
    artifacts: [],
  });

  // Stale Runner (leaseEpoch=1) must be rejected from overwriting newer checkpoint (leaseEpoch=2)
  await assert.rejects(
    store.save({
      leaseEpoch: 1,
      jobId,
      stage: 'design',
      workspacePath: spec.workspacePath,
      requirementSha256: spec.requirementSha256,
      templateSha256: spec.templateSha256,
      stages: [],
      usage: { modelCalls: 1, inputTokens: 10, outputTokens: 10, totalTokens: 20, subagents: 0 },
      designSessionId: null,
      buildSessionId: null,
      frozenCriteriaSha256: null,
      designDraftCriteriaSha256: null,
      skills: [],
      artifacts: [],
    }),
    /拒绝写入过期的检查点/
  );

  // 2. Restore with leaseEpoch=3 recovers 'ui' from running -> interrupted while preserving 'logic' succeeded
  const restoredRuntime = new JobRuntime({
    spec: makeBaseSpec(root, jobId, { leaseEpoch: 3 }),
    config: { artifactRoot: spec.artifactRoot },
    token: 'test-only',
    callbacks: { postEvents: async () => {}, postCompletion: async () => {} },
  });
  await restoredRuntime.prepareOrRestore();
  assert.equal(restoredRuntime.scheduler.get('logic')?.status, 'succeeded');
  assert.equal(restoredRuntime.scheduler.get('ui')?.status, 'interrupted');

  // 3. Ship rework (buildDirty = true) -> interrupt & restore preserves reopened build state
  restoredRuntime.buildDirty = true;
  restoredRuntime.scheduler.markSucceeded('ui');
  restoredRuntime.scheduler.markSucceeded('tests');
  restoredRuntime.scheduler.markSucceeded('build');
  restoredRuntime.scheduler.reopenTask('build');
  restoredRuntime.scheduler.markRunning('build');
  await restoredRuntime.writeCheckpoint();

  const afterShipRework = new JobRuntime({
    spec: makeBaseSpec(root, jobId, { leaseEpoch: 4 }),
    config: { artifactRoot: spec.artifactRoot },
    token: 'test-only',
    callbacks: { postEvents: async () => {}, postCompletion: async () => {} },
  });
  await afterShipRework.prepareOrRestore();
  assert.equal(afterShipRework.buildDirty, true);
  assert.equal(afterShipRework.scheduler.get('build')?.status, 'interrupted');

  // 4. Corrupted checkpoint preserves diagnostic copy & throws CorruptedCheckpointError
  await writeFile(store.filePath, '{corrupted json');
  await assert.rejects(
    store.load({
      jobId,
      requirementSha256: spec.requirementSha256,
      templateSha256: spec.templateSha256,
      workspacePath: spec.workspacePath,
      artifactDir,
      leaseEpoch: 5,
    }),
    (err) => err instanceof CorruptedCheckpointError && Boolean(err.diagnosticPath)
  );
  const checkpointFiles = await readdir(path.dirname(store.filePath));
  assert.ok(checkpointFiles.some((f) => f.includes('.corrupted.')));
});

test('ModelProvider migration denial throws retryable ModelMigrationRequiredError instead of fatal internal error', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'factory-migration-block-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  const jobId = '913d8780-0787-4130-8af5-401b4e55e088';
  const spec = makeBaseSpec(root, jobId, { allowProviderMigration: false });
  await mkdir(path.join(spec.workspacePath, '.factory'), { recursive: true });

  const original = new JobRuntime({
    spec,
    config: {
      artifactRoot: spec.artifactRoot,
      modelProvider: 'deepseek',
      modelBaseUrl: 'https://api.deepseek.com',
      model: 'deepseek-chat',
      visualModel: 'deepseek-vl',
      apiKey: 'sk-test-1234',
    },
    token: 'test-only',
    callbacks: { postEvents: async () => {}, postCompletion: async () => {} },
  });
  await original.writeCheckpoint();

  const migratedBlocked = new JobRuntime({
    spec,
    config: {
      artifactRoot: spec.artifactRoot,
      modelProvider: 'openai',
      modelBaseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o',
      visualModel: 'gpt-4o',
      apiKey: 'sk-test-5678',
      allowProviderMigration: false,
    },
    token: 'test-only',
    callbacks: { postEvents: async () => {}, postCompletion: async () => {} },
  });
  await assert.rejects(
    migratedBlocked.prepareOrRestore(),
    (err) => err instanceof ModelMigrationRequiredError
  );

  // Task-level authorization allows migration without global env override
  const migratedAuthorized = new JobRuntime({
    spec: makeBaseSpec(root, jobId, { allowProviderMigration: true }),
    config: {
      artifactRoot: spec.artifactRoot,
      modelProvider: 'openai',
      modelBaseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o',
      visualModel: 'gpt-4o',
      apiKey: 'sk-test-5678',
      allowProviderMigration: false,
    },
    token: 'test-only',
    callbacks: { postEvents: async () => {}, postCompletion: async () => {} },
  });
  await migratedAuthorized.prepareOrRestore();
  assert.equal(migratedAuthorized.designSessionId, null);
});

test('unified token safety threshold agrees between Service and Runner (1M tokens, 20k observed -> 980k)', () => {
  const threshold = computeTokenSafeThreshold(1_000_000, { maxObservedCallTokens: 20_000, activeSubagents: 0 });
  assert.equal(threshold, 980_000);

  const usage = { modelCalls: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0, subagents: 0 };
  const budget = new ResourceBudget(usage, { maxModelCalls: 100, maxTokens: 1_000_000, maxSubagents: 3 });
  budget.record({
    method: 'session.event',
    params: { event: { type: 'assistant/message', data: { usage: { totalTokens: 20_000 } } } },
  });
  assert.equal(budget.tokenSafeLimit, 980_000);
});

test('ship-evidence rejects prefix-spoofed Origin and tampered on-disk screenshot SHA-256', async (t) => {
  assert.equal(hasExactOrigin('https://app.example/index.html', 'https://app.example'), true);
  assert.equal(hasExactOrigin('https://app.example.evil.com/index.html', 'https://app.example'), false);

  const root = await mkdtemp(path.join(os.tmpdir(), 'factory-ship-strict-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const artifactDir = path.join(root, 'jobs', 'job-1');
  await mkdir(path.join(artifactDir, 'dist'), { recursive: true });
  await mkdir(path.join(artifactDir, 'screenshots'), { recursive: true });

  const shotPath = path.join(artifactDir, 'screenshots', 'home.png');
  await writeFile(shotPath, 'real-png-bytes');
  const realShotSha = sha256Text('real-png-bytes');
  const srcSha = '1'.repeat(64);
  const manSha = '2'.repeat(64);
  const distSha = '3'.repeat(64);

  await writeFile(path.join(artifactDir, 'build-report.json'), JSON.stringify({
    sourceSha256: srcSha, distSha256: distSha, manifestSha256: manSha,
  }));
  // Prefix-spoofed entry origin!
  await writeFile(path.join(artifactDir, 'app.manifest.json'), JSON.stringify({
    id: 'factory.generated.calc',
    version: '0.1.0',
    entry: 'https://calc.factory.local.evil.com/index.html',
    allowedOrigins: ['https://calc.factory.local'],
  }));
  for (const engine of ['chromium', 'webkit']) {
    await writeFile(path.join(artifactDir, `qa-report-${engine}.json`), JSON.stringify({
      engine, artifactSha256: distSha, failed: 0, results: [{ id: 'SYS-01', status: 'pass' }],
    }));
  }
  // Tampered screenshot sha256!
  await writeFile(path.join(artifactDir, 'visual-report.json'), JSON.stringify({
    verdict: 'pass',
    reviewer: { skillLoaded: true, viewedScreenshots: ['shot-1'] },
    screenshots: [{ id: 'shot-1', relativePath: 'screenshots/home.png', sha256: 'f'.repeat(64) }],
    findings: [],
  }));

  const res = await verifyAndRenderShipEvidence({
    jobId: 'job-1',
    appId: 'factory.generated.calc',
    version: '0.1.0',
    officialOrigin: 'https://calc.factory.local',
    previewOrigin: 'https://preview.factory.local',
    requirementSha256: 'a'.repeat(64),
    artifactDir,
    sourceSha256: srcSha,
    manifestSha256: manSha,
    distSha256: distSha,
    priorGates: [],
    qaReports: [
      { engine: 'chromium', passed: 1, failed: 0, skipped: 0, results: [] },
      { engine: 'webkit', passed: 1, failed: 0, skipped: 0, results: [] },
    ],
    visualReportPresent: true,
    failures: [],
    generatedAt: new Date().toISOString(),
  });

  assert.equal(res.gate.status, 'fail');
  assert.ok(res.integrityErrors.some((e) => e.includes('官方 Origin')));
  assert.ok(res.integrityErrors.some((e) => e.includes('磁盘文件 SHA-256 与报告不符')));

  // Now fix both and verify pass!
  await writeFile(path.join(artifactDir, 'app.manifest.json'), JSON.stringify({
    id: 'factory.generated.calc',
    version: '0.1.0',
    entry: 'https://calc.factory.local/index.html',
    allowedOrigins: ['https://calc.factory.local'],
  }));
  await writeFile(path.join(artifactDir, 'visual-report.json'), JSON.stringify({
    verdict: 'pass',
    reviewer: { skillLoaded: true, viewedScreenshots: ['shot-1'] },
    screenshots: [{ id: 'shot-1', relativePath: 'screenshots/home.png', sha256: realShotSha }],
    findings: [],
  }));
  const passRes = await verifyAndRenderShipEvidence({
    jobId: 'job-1',
    appId: 'factory.generated.calc',
    version: '0.1.0',
    officialOrigin: 'https://calc.factory.local',
    previewOrigin: 'https://preview.factory.local',
    requirementSha256: 'a'.repeat(64),
    artifactDir,
    sourceSha256: srcSha,
    manifestSha256: manSha,
    distSha256: distSha,
    priorGates: [],
    qaReports: [
      { engine: 'chromium', passed: 1, failed: 0, skipped: 0, results: [] },
      { engine: 'webkit', passed: 1, failed: 0, skipped: 0, results: [] },
    ],
    visualReportPresent: true,
    failures: [],
    generatedAt: new Date().toISOString(),
  });
  assert.equal(passRes.gate.status, 'pass');
  assert.deepEqual(passRes.integrityErrors, []);
});
