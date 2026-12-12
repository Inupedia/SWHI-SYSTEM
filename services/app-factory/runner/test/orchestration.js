import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, rm, mkdir, writeFile, readFile, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { JobRuntime } from '../dist/job.js';
import {
  chooseMode,
  parseDesignComplexity,
  refineModeFromDesign,
  fingerprint,
  compactIssues,
  sourceInventory,
  changedFiles,
} from '../dist/orchestration.js';
import { createDefaultTaskGraph, DagScheduler } from '../dist/orchestration/task-graph.js';
import {
  applyWorkerIntegration,
  collectAndFreezeWorkerArtifacts,
  EmptyWorkerArtifactsError,
  renderIntegrationHandoff,
  WorkerArtifactIntegrityError,
} from '../dist/orchestration/worker-executor.js';
import { buildContextLedgers, extractRequirementIds, toStructuredFailedChecks } from '../dist/context/ledger.js';
import { buildContextPack, renderHandoffPrompt } from '../dist/context/context-pack.js';
import { buildModelPolicy, ModelRouter } from '../dist/runtime/model-router.js';
import { computeRemainingBudget, ResourceBudget } from '../dist/runtime/resource-budget.js';
import { verifyAndRenderShipEvidence } from '../dist/stages/ship-evidence.js';
import { ProgressMonitor } from '../dist/progress.js';
import { requestMetrics } from '../dist/telemetry.js';

test('routing disables coordinator by default, validates complexity.json with Zod, and honors benchmark forcedMode only in benchmarkMode', () => {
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
  // forcedExecutionMode is ignored unless benchmarkMode === true
  assert.equal(
    chooseMode({ requirement: '库存管理', feedback: null, budget: { maxSubagents: 3 } }, { forcedExecutionMode: 'direct' }),
    'standard'
  );
  assert.equal(
    chooseMode(
      { requirement: '库存管理', feedback: null, budget: { maxSubagents: 3 } },
      { benchmarkMode: true, forcedExecutionMode: 'direct' }
    ),
    'direct'
  );
  // Zod complexity validation rejects malformed agent output
  assert.equal(parseDesignComplexity({ moduleCount: 0 }), null);
  assert.equal(parseDesignComplexity({ moduleCount: 'many' }), null);
  assert.ok(parseDesignComplexity({ moduleCount: 4, highCoupling: false, parallelizable: true }));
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

test('ModelRouter enforces provider isolation and explicit migration actions (allow / reset_sessions / block_provider_migration)', () => {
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

  // 1. Same connection + same model (API key rotation only) -> allow
  const rotatedKeyRouter = new ModelRouter(
    buildModelPolicy(baseConfig, {
      connectionId: 'settings:dashscope',
      baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      model: 'qwen-plus',
      visualModel: 'qwen-vl-max',
      apiKey: 'rotated-key',
    })
  );
  const sameCheck = rotatedKeyRouter.validateAgainstFrozen(frozen);
  assert.equal(sameCheck.compatible, true);
  assert.equal(sameCheck.action, 'allow');

  // 2. Same provider/connection + model upgrade -> reset_sessions
  const upgradedModelRouter = new ModelRouter(
    buildModelPolicy(baseConfig, {
      connectionId: 'settings:dashscope',
      baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      model: 'qwen-max',
      visualModel: 'qwen-vl-max',
      apiKey: 'user-bailian-key',
    })
  );
  const modelSwapCheck = upgradedModelRouter.validateAgainstFrozen(frozen);
  assert.equal(modelSwapCheck.compatible, false);
  assert.equal(modelSwapCheck.action, 'reset_sessions');

  // 3. Different provider / connection -> block_provider_migration
  const envRouter = new ModelRouter(buildModelPolicy(baseConfig));
  assert.equal(envRouter.resolve('review').model, 'deepseek-reasoner');
  const providerSwapCheck = envRouter.validateAgainstFrozen(frozen);
  assert.equal(providerSwapCheck.compatible, false);
  assert.equal(providerSwapCheck.action, 'block_provider_migration');
  assert.equal(providerSwapCheck.providerChanged, true);

  // 4. Independent visualConnection routes visual review to its own provider & key
  const hybridRouter = new ModelRouter(
    buildModelPolicy(baseConfig, {
      connectionId: 'settings:deepseek:api.deepseek.com',
      baseUrl: 'https://api.deepseek.com',
      model: 'deepseek-chat',
      visualModel: 'qwen3-vl-plus',
      reasoningModel: 'deepseek-reasoner',
      apiKey: 'deepseek-primary-key',
      visualConnection: {
        connectionId: 'settings:visual:qwen:dashscope.aliyuncs.com',
        baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
        model: 'qwen3-vl-plus',
        apiKey: 'qwen-visual-key',
      },
    })
  );
  assert.equal(hybridRouter.resolve('build').baseUrl, 'https://api.deepseek.com');
  assert.equal(hybridRouter.resolve('review').model, 'deepseek-reasoner');
  assert.equal(hybridRouter.resolve('visual').baseUrl, 'https://dashscope.aliyuncs.com/compatible-mode/v1');
  assert.equal(hybridRouter.resolve('visual').apiKey, 'qwen-visual-key');
  assert.equal(hybridRouter.resolve('visual').model, 'qwen3-vl-plus');
});

test('DagScheduler recovers lost-lease running tasks as interrupted, blocks Build on failed deps, and supports reopenTask', () => {
  const dag = new DagScheduler(createDefaultTaskGraph('coordinator'));
  assert.deepEqual(dag.readyTasks().map((t) => t.id), ['design']);
  dag.markRunning('design');
  dag.markSucceeded('design');
  assert.deepEqual(dag.readyTasks().map((t) => t.id).sort(), ['logic', 'tests', 'ui']);

  // Simulate crash while ui is running and logic failed
  dag.markRunning('logic');
  dag.markFailed('logic', 'boom');
  dag.markRunning('ui');
  dag.markRunning('tests');
  dag.markSucceeded('tests');

  // Build MUST be blocked because logic failed and ui was running
  assert.throws(() => dag.assertDependenciesSucceeded('build'), /cannot start until dependencies succeed/);

  // Simulate Runner restart: restore() converts lost-lease running -> interrupted
  const restored = DagScheduler.restore(dag.serialize());
  assert.equal(restored.get('ui')?.status, 'interrupted');
  assert.equal(restored.get('logic')?.status, 'failed');
  assert.equal(restored.get('tests')?.status, 'succeeded');
  assert.deepEqual(restored.schedulableTasks().map((t) => t.id), ['ui']);

  // Complete ui, retry only logic (tests stays succeeded)
  restored.markRunning('ui');
  restored.markSucceeded('ui');
  restored.retryTask('logic');
  assert.deepEqual(restored.schedulableTasks().map((t) => t.id), ['logic']);
  restored.markRunning('logic');
  restored.markSucceeded('logic');

  // Now Build is ready and dependencies check passes
  restored.assertDependenciesSucceeded('build');
  assert.deepEqual(restored.readyTasks().map((t) => t.id), ['build']);
  restored.markRunning('build');
  restored.markSucceeded('build');
  restored.markRunning('ship');

  // Ship rework reopens build and invalidates ship
  restored.reopenTask('build');
  assert.equal(restored.get('build')?.status, 'ready');
  assert.equal(restored.get('ship')?.status, 'invalidated');
});

test('Worker artifact trust boundary: immutable frozen store, idempotent IntegrationReceipt, and all 6 negative cases', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'worker-trust-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const mainWs = path.join(root, 'main');
  const frozenRoot = path.join(root, 'frozen');
  const logicWs = path.join(root, 'w-logic');
  const uiWs = path.join(root, 'w-ui');
  const emptyWs = path.join(root, 'w-empty');
  await mkdir(path.join(mainWs, 'src'), { recursive: true });
  await mkdir(path.join(logicWs, 'src', 'domain'), { recursive: true });
  await mkdir(path.join(logicWs, '.factory'), { recursive: true });
  await mkdir(path.join(uiWs, 'src', 'components'), { recursive: true });
  await mkdir(emptyWs, { recursive: true });

  // Negative case 1: empty worker output rejected
  await assert.rejects(
    collectAndFreezeWorkerArtifacts({
      role: 'logic',
      taskId: 'logic',
      ownedPaths: ['src/domain'],
      workspaceDir: emptyWs,
      frozenStoreDir: path.join(frozenRoot, 'empty'),
    }),
    EmptyWorkerArtifactsError
  );

  // Negative case 2: out-of-scope file ignored, only owned file collected & frozen
  await writeFile(path.join(logicWs, 'src', 'domain', 'calc.ts'), 'export const add = (a: number, b: number) => a + b;\n');
  await writeFile(path.join(logicWs, 'src', 'unauthorized.ts'), 'should be ignored');
  await writeFile(path.join(logicWs, '.factory', 'worker-summary.json'), JSON.stringify({ summary: 'Implemented calc domain.' }));
  await writeFile(path.join(uiWs, 'src', 'components', 'Panel.tsx'), 'export function Panel() { return null; }\n');

  const logicBundle = await collectAndFreezeWorkerArtifacts({
    role: 'logic',
    taskId: 'logic',
    ownedPaths: ['src/domain'],
    workspaceDir: logicWs,
    frozenStoreDir: path.join(frozenRoot, 'logic'),
  });
  const uiBundle = await collectAndFreezeWorkerArtifacts({
    role: 'ui',
    taskId: 'ui',
    ownedPaths: ['src/components'],
    workspaceDir: uiWs,
    frozenStoreDir: path.join(frozenRoot, 'ui'),
  });
  assert.deepEqual(logicBundle.files.map((f) => f.relativePath), ['src/domain/calc.ts']);
  assert.equal(logicBundle.summary, 'Implemented calc domain.');

  // First integration applies both bundles and emits receipts
  const first = await applyWorkerIntegration(mainWs, [logicBundle, uiBundle], {});
  assert.deepEqual(first.appliedFiles, ['src/components/Panel.tsx', 'src/domain/calc.ts']);
  assert.deepEqual(first.conflicts, []);
  assert.equal(first.receipts.length, 2);

  // Build Agent later modifies src/domain/calc.ts to V2; re-running integration with receipts MUST NOT revert to V1!
  const receipts = Object.fromEntries(first.receipts.map((r) => [r.taskId, r]));
  await writeFile(path.join(mainWs, 'src', 'domain', 'calc.ts'), 'export const add = (a: number, b: number) => a + b + 1; // V2\n');
  const second = await applyWorkerIntegration(mainWs, [logicBundle, uiBundle], receipts);
  assert.deepEqual(second.appliedFiles, []);
  assert.deepEqual(second.skippedAlreadyIntegrated.sort(), ['logic', 'ui']);
  assert.match(await readFile(path.join(mainWs, 'src', 'domain', 'calc.ts'), 'utf8'), /V2/);
  const handoff = renderIntegrationHandoff([logicBundle, uiBundle], second, receipts);
  assert.match(handoff, /skippedAlreadyIntegrated/);

  // Negative case 3: existing differing file in mainWorkspace without receipt -> conflict (never silently overwritten!)
  const conflictWs = path.join(root, 'main-conflict');
  await mkdir(path.join(conflictWs, 'src', 'domain'), { recursive: true });
  await writeFile(path.join(conflictWs, 'src', 'domain', 'calc.ts'), 'export const existing = true;\n');
  const conflictRes = await applyWorkerIntegration(conflictWs, [logicBundle], {});
  assert.equal(conflictRes.conflicts.length, 1);
  assert.equal(conflictRes.conflicts[0].existingInMain, true);
  assert.ok(conflictRes.conflicts[0].frozenPaths.logic);
  assert.match(await readFile(path.join(conflictWs, 'src', 'domain', 'calc.ts'), 'utf8'), /existing = true/);

  // Negative case 4: two workers writing same path -> conflict with both frozenPaths
  const dupBundle = { ...logicBundle, role: 'ui', taskId: 'ui-dup', ownedPaths: ['src/domain'] };
  const multiWs = path.join(root, 'main-multi');
  await mkdir(multiWs, { recursive: true });
  const multiRes = await applyWorkerIntegration(multiWs, [logicBundle, dupBundle], {});
  assert.equal(multiRes.conflicts.length, 1);
  assert.deepEqual(multiRes.conflicts[0].roles, ['logic', 'ui']);
  assert.ok(multiRes.conflicts[0].frozenPaths.logic && multiRes.conflicts[0].frozenPaths.ui);

  // Negative case 5: symlink in target mainWorkspace rejected
  const symWs = path.join(root, 'main-sym');
  const outside = path.join(root, 'outside');
  await mkdir(path.join(symWs, 'src'), { recursive: true });
  await mkdir(outside, { recursive: true });
  await symlink(outside, path.join(symWs, 'src', 'domain'));
  await assert.rejects(
    applyWorkerIntegration(symWs, [logicBundle], {}),
    WorkerArtifactIntegrityError
  );

  // Negative case 6: tampered frozen artifact (SHA-256 mismatch) rejected
  const tamperWs = path.join(root, 'main-tamper');
  await mkdir(tamperWs, { recursive: true });
  await writeFile(path.join(logicBundle.frozenDir, 'src', 'domain', 'calc.ts'), 'tampered!\n');
  await assert.rejects(
    applyWorkerIntegration(tamperWs, [logicBundle], {}),
    WorkerArtifactIntegrityError
  );
});

test('ContextLedgers and three-tier ContextPack preserve immutableContract and onDemandKnowledge', () => {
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
  assert.deepEqual(repairPack.immutableContract.requiredSkills, ['swhi-build']);
  assert.deepEqual(repairPack.immutableContract.policy, ['Use @swhi/system-ui']);
  assert.equal(repairPack.onDemandKnowledge.engineeringFile, '.factory/ENGINEERING.md');
  const handoffText = renderHandoffPrompt('build', ledgers, { nextAction: 'build' });
  assert.match(handoffText, /immutableContract/);
  assert.match(handoffText, /REQ-01/);
});

test('ProgressMonitor scores severity improvement and survives checkpoint serialization', () => {
  const monitor = new ProgressMonitor();
  const r1 = monitor.evaluateDetailed(['[blocker] e1', '[blocker] e2', '[blocker] e3', '[blocker] e4', '[blocker] e5'], 'ws-1');
  assert.equal(r1.reason, 'improved');
  assert.equal(r1.severityScore, 50);
  const r2 = monitor.evaluateDetailed(['[blocker] e1', '[minor] m1', '[minor] m2', '[minor] m3', '[minor] m4'], 'ws-2');
  assert.equal(r2.decision, 'continue');
  assert.equal(r2.reason, 'improved');
  assert.equal(r2.severityScore, 14);
  const restored = ProgressMonitor.restore(monitor.serialize());
  const r3 = restored.evaluateDetailed(['[minor] m1', '[minor] m2', '[minor] m3', '[minor] m4', '[minor] m5'], 'ws-3');
  assert.equal(r3.decision, 'continue');
  assert.equal(r3.reason, 'improved');
  assert.equal(r3.severityScore, 5);
});

test('Unified ResourceBudget records notifications, tracks lifetime vs attempt usage, and enforces safety margin', () => {
  const lifetime = { modelCalls: 99, inputTokens: 1000, outputTokens: 200, totalTokens: 1200, subagents: 0 };
  const rb = new ResourceBudget(lifetime, {
    maxModelCalls: 100,
    maxTokens: 0,
    maxSubagents: 3,
    approvedAdditionalBudget: { modelCalls: 50, tokens: 0 },
  });
  const triggered = rb.record({
    method: 'session.event',
    params: { event: { type: 'assistant/attempt', data: { usage: { inputTokens: 100, outputTokens: 50, totalTokens: 150 } } } },
  });
  assert.equal(triggered, false);
  assert.equal(rb.attemptUsage.modelCalls, 1);
  assert.equal(rb.lifetimeUsage.modelCalls, 100);
  assert.equal(rb.remaining().remainingCalls, 50);
  assert.equal(computeRemainingBudget(lifetime, { maxModelCalls: 100, maxTokens: 0 }).exhausted, true);
});

test('deterministic verifyAndRenderShipEvidence rejects empty {} files and passes only with valid bound evidence', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'ship-evidence-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, 'dist'), { recursive: true });

  const baseInput = {
    jobId: 'job-1',
    appId: 'factory.generated.calc',
    version: '0.1.0',
    officialOrigin: 'http://127.0.0.1:3110',
    previewOrigin: 'http://127.0.0.1:3210',
    requirementSha256: 'a'.repeat(64),
    artifactDir: root,
    sourceSha256: 'b'.repeat(64),
    manifestSha256: 'c'.repeat(64),
    distSha256: 'd'.repeat(64),
    priorGates: [],
    qaReports: [
      { engine: 'chromium', passed: 2, failed: 0, skipped: 0, results: [{ id: 'AC-01', status: 'pass' }] },
      { engine: 'webkit', passed: 2, failed: 0, skipped: 0, results: [{ id: 'AC-01', status: 'pass' }] },
    ],
    visualReportPresent: true,
    failures: [],
    generatedAt: '2026-12-12T00:00:00.000Z',
  };

  // 1. Negative test: empty {} JSON files must FAIL integrity check!
  for (const file of ['build-report.json', 'app.manifest.json', 'qa-report-chromium.json', 'qa-report-webkit.json', 'visual-report.json']) {
    await writeFile(path.join(root, file), '{}');
  }
  const invalid = await verifyAndRenderShipEvidence(baseInput);
  assert.equal(invalid.gate.status, 'fail');
  assert.ok(invalid.integrityErrors.length >= 5);

  // 2. Positive test: valid bound artifacts pass SHIP-EVIDENCE
  await writeFile(
    path.join(root, 'build-report.json'),
    JSON.stringify({ sourceSha256: 'b'.repeat(64), manifestSha256: 'c'.repeat(64), distSha256: 'd'.repeat(64) })
  );
  await writeFile(
    path.join(root, 'app.manifest.json'),
    JSON.stringify({
      id: 'factory.generated.calc',
      version: '0.1.0',
      entry: 'http://127.0.0.1:3110/__gw/app/',
      allowedOrigins: ['http://127.0.0.1:3110'],
    })
  );
  for (const engine of ['chromium', 'webkit']) {
    await writeFile(
      path.join(root, `qa-report-${engine}.json`),
      JSON.stringify({
        engine,
        artifactSha256: 'd'.repeat(64),
        passed: 1,
        failed: 0,
        skipped: 0,
        results: [{ id: 'AC-01', status: 'pass' }],
      })
    );
  }
  await mkdir(path.join(root, 'screenshots'), { recursive: true });
  const shotBytes = Buffer.from('fake-png-light-fixture');
  await writeFile(path.join(root, 'screenshots/light.png'), shotBytes);
  const shotSha = createHash('sha256').update(shotBytes).digest('hex');
  await writeFile(
    path.join(root, 'visual-report.json'),
    JSON.stringify({
      verdict: 'pass',
      reviewer: { skillLoaded: true, viewedScreenshots: ['shot-light'] },
      screenshots: [{ id: 'shot-light', relativePath: 'screenshots/light.png', sha256: shotSha }],
      findings: [],
    })
  );

  const valid = await verifyAndRenderShipEvidence(baseInput);
  assert.equal(valid.gate.id, 'SHIP-EVIDENCE');
  assert.equal(valid.gate.status, 'pass');
  assert.deepEqual(valid.integrityErrors, []);
  assert.match(await readFile(valid.summaryPath, 'utf8'), /deterministic-host-verifier/);
});

test('failure signatures normalize volatile fields without merging different gates', () => {
  assert.equal(fingerprint('build', ['B', 'A 12ms', 'B']), fingerprint('build', ['A 80ms', 'B']));
  assert.notEqual(fingerprint('build', ['A']), fingerprint('ship', ['A']));
  assert.ok(compactIssues(Array(15).fill('A'.repeat(500))).length < 360);
});

test('metrics preserve cache usage and distinguish unknown cost from zero', () => {
  const event = (usage) =>
    requestMetrics({
      method: 'session.event',
      params: { event: { type: 'assistant/attempt', data: { usage } } },
    });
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

test('worker scheduler freezes real artifacts, records IntegrationReceipt, and marks failed worker without advancing Build', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'scheduler-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const maxTokens of [0, 12000]) {
    const runRoot = path.join(root, `run-${maxTokens}`);
    const spec = {
      requirement: 'GIS',
      feedback: null,
      budget: { maxSubagents: 2, maxTokens, maxModelCalls: 0, deadlineAt: null },
      dshHome: path.join(runRoot, 'dsh'),
      workspacePath: path.join(runRoot, 'main'),
      artifactRoot: runRoot,
      jobId: 'test',
      requirementSha256: 'a'.repeat(64),
    };
    await mkdir(spec.workspacePath, { recursive: true });
    const runtime = new JobRuntime({
      spec,
      config: {
        artifactRoot: runRoot,
        coordinatorEnabled: true,
        modelProvider: 'deepseek-official',
        model: 'deepseek-flash',
        visualModel: 'deepseek-flash',
        apiKey: 'test-key',
      },
      callbacks: {},
    });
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
      // Write a real owned file in the worker workspace
      const role = options.label.replace('worker-', '');
      const relFile =
        role === 'logic'
          ? 'src/domain/model.ts'
          : role === 'ui'
            ? 'src/components/View.tsx'
            : 'tests/model.test.ts';
      const target = path.join(options.workspace, relFile);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, `export const ${role} = true;\n`);
      active--;
      return { sessionId: 'sess-' + options.label, response: 'done' };
    };
    await runtime.prepareWorkers();
    // Simulate Build modifying a worker-delivered file, then resuming prepareWorkers()
    await writeFile(path.join(spec.workspacePath, 'src/domain/model.ts'), 'export const logic = "build-v2";\n');
    runtime.buildSessionId = 'build-sess-1';
    const resumedHandoff = await runtime.prepareWorkers();
    assert.match(resumedHandoff, /skippedAlreadyIntegrated/);
    assert.match(await readFile(path.join(spec.workspacePath, 'src/domain/model.ts'), 'utf8'), /build-v2/);
    assert.equal(homes.size, 3);
    assert.equal(peak, maxTokens ? 1 : 2);
    assert.deepEqual(runtime.ledger().pendingWork, ['build', 'ship']);
  }

  // Worker exception marks task failed (not stuck running) and blocks Build
  const failRoot = path.join(root, 'run-fail');
  const failSpec = {
    requirement: 'GIS',
    feedback: null,
    budget: { maxSubagents: 1, maxTokens: 0, maxModelCalls: 0, deadlineAt: null },
    dshHome: path.join(failRoot, 'dsh'),
    workspacePath: path.join(failRoot, 'main'),
    artifactRoot: failRoot,
    jobId: 'test-fail',
    requirementSha256: 'a'.repeat(64),
  };
  await mkdir(failSpec.workspacePath, { recursive: true });
  const failRuntime = new JobRuntime({
    spec: failSpec,
    config: {
      artifactRoot: failRoot,
      coordinatorEnabled: true,
      modelProvider: 'deepseek-official',
      model: 'deepseek-flash',
      visualModel: 'deepseek-flash',
      apiKey: 'test-key',
    },
    callbacks: {},
  });
  failRuntime.assertFrozenCriteria = async () => ({ criteria: [] });
  failRuntime.stages = [{ stage: 'design', decision: 'pass', gates: [] }];
  failRuntime.writeCheckpoint = async () => {};
  failRuntime.runAgentPhase = async (_, options) => {
    if (options.label === 'worker-ui') throw new Error('UI worker crashed');
    const role = options.label.replace('worker-', '');
    const target = path.join(options.workspace, role === 'logic' ? 'src/domain/a.ts' : 'tests/a.test.ts');
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, 'export const ok = 1;\n');
    return { sessionId: 's-' + role, response: 'ok' };
  };
  await assert.rejects(failRuntime.prepareWorkers(), /UI worker crashed/);
  assert.equal(failRuntime.scheduler.get('logic')?.status, 'succeeded');
  assert.equal(failRuntime.scheduler.get('ui')?.status, 'failed');
  assert.throws(() => failRuntime.scheduler.assertDependenciesSucceeded('build'), /cannot start until dependencies succeed/);
});
