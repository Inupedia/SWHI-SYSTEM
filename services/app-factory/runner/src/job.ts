import { changedFiles, chooseMode, compactIssues, fingerprint, parseDesignComplexity, policy, refineModeFromDesign, sourceInventory, workerGoals, type WorkerRole } from './orchestration.js';
import { createDefaultTaskGraph, DagScheduler } from './orchestration/task-graph.js';
import { applyWorkerIntegration, collectAndFreezeWorkerArtifacts, markIntegrationConflictsResolved, renderIntegrationHandoff, type IntegrationReceipt, type WorkerArtifactBundle } from './orchestration/worker-executor.js';
import { buildContextLedgers, readPlanAndDecisionHighlights, toStructuredFailedChecks, type FactoryContextLedgers, type StructuredFailedCheck } from './context/ledger.js';
import { renderHandoffPrompt, type ContextRole } from './context/context-pack.js';
import { CheckpointStore } from './runtime/checkpoint-store.js';
import { classifyExecutionError, ModelMigrationRequiredError } from './runtime/error-classifier.js';
import { sanitizeCompletionForService } from './runtime/completion-sanitizer.js';
import { ModelRouter } from './runtime/model-router.js';
import { ResourceBudget } from './runtime/resource-budget.js';
import { verifyAndRenderShipEvidence } from './stages/ship-evidence.js';
import { recordMetric, requestMetrics } from './telemetry.js';
import { copyFile, cp, lstat, mkdir, readFile, readdir, realpath, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { HarnessNotification } from '@deepseek-ai/dsh-sdk-client';
import type {
  ArtifactRef,
  AcceptanceCriteria,
  GateResult,
  RunnerCompletion,
  RunnerEvent,
  RunnerJobSpec,
  StageResult,
  UsageSummary,
} from './types.js';
import { AcceptanceCriterionSchema, AcceptanceCriteriaSchema } from './types.js';
import type { RunnerConfig } from './config.js';
import { AgentAbortedError, ProviderUnavailableError, needsSessionHandoff, runAgent, type AgentUsage } from './dsh.js';
import { ProgressMonitor, NoProgressError } from './progress.js';
import {
  buildVariables,
  designVariables,
  executionContext,
  renderPrompt,
  resolveEffectiveRequirementText,
  reviewVariables,
  type PromptContext,
} from './prompts.js';
import {
  exists,
  hashFile,
  hashTree,
  prepareWorkspace,
  readJson,
  snapshotSource,
  treeSize,
  writeJson,
} from './workspace.js';
import {
  prepareFormalManifest,
  staticValidateBuild,
  validateDesign,
  type AppManifestLite,
} from './validate.js';
import { buildApp, buildPrototype, runUnitTests } from './build.js';
import { runHiddenQa, type QaReportLike } from './qa.js';
import { runVisualReview, type VisualScreenshotInput } from './visual.js';
import { normalizeReviewGates } from './release-evidence.js';

export interface JobCallbacks {
  postEvents(events: RunnerEvent[]): Promise<void>;
  postCompletion(completion: RunnerCompletion): Promise<void>;
  postPrototypePreview?(payload: { relativePath: string; sha256: string; title?: string }): Promise<void>;
}

export interface JobRuntimeOptions {
  spec: RunnerJobSpec;
  token: string;
  config: RunnerConfig;
  callbacks: JobCallbacks;
}

interface ReviewResult {
  verdict: 'pass' | 'fail';
  declaredDecision: 'pass' | 'fail' | 'blocked' | 'not_run';
  findings: Array<{ id: string; severity: string; summary: string; evidenceRef?: string }>;
  supplementalCriteria: unknown[];
  notes: string;
  sessionId: string;
  raw: string;
  usage: AgentUsage;
  gates?: GateResult[];
  deferredGates?: GateResult[];
  report?: Record<string, unknown> | null;
}

async function copyEvidenceTree(workspace: string, relative: string, target: string): Promise<void> {
  const root = await realpath(workspace);
  const source = path.resolve(root, relative);
  const rel = path.relative(root, source);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Review input is outside the job workspace: ${relative}`);
  }
  let cursor = root;
  for (const segment of rel.split(path.sep)) {
    cursor = path.join(cursor, segment);
    if ((await lstat(cursor)).isSymbolicLink()) {
      throw new Error(`Review input contains a symbolic-link path component: ${relative}`);
    }
  }
  const sourceReal = await realpath(source);
  const realRelative = path.relative(root, sourceReal);
  if (realRelative.startsWith('..') || path.isAbsolute(realRelative)) {
    throw new Error(`Review input resolves outside the job workspace: ${relative}`);
  }
  const visit = async (from: string, to: string): Promise<void> => {
    const info = await lstat(from);
    if (info.isSymbolicLink()) throw new Error(`Review input contains a symbolic link: ${relative}`);
    if (info.isDirectory()) {
      await mkdir(to, { recursive: true });
      for (const entry of await readdir(from, { withFileTypes: true })) {
        await visit(path.join(from, entry.name), path.join(to, entry.name));
      }
      return;
    }
    if (!info.isFile()) throw new Error(`Review input is not a regular file: ${relative}`);
    await mkdir(path.dirname(to), { recursive: true });
    await copyFile(from, to);
  };
  await visit(source, target);
}

function nowIso(): string {
  return new Date().toISOString();
}

function sleepAbortable(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function getFinalAgentJson(text: string): Record<string, unknown> | null {
  const cleaned = text.replace(/```(?:json)?/gi, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export class JobRuntime {
  private readonly spec: RunnerJobSpec;
  private readonly token: string;
  private readonly config: RunnerConfig;
  private readonly callbacks: JobCallbacks;
  private readonly abort = new AbortController();
  private readonly startedAt = nowIso();
  private readonly artifactDir: string;
  private usage: UsageSummary = { modelCalls: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0, subagents: 0 };
  private mode: ReturnType<typeof chooseMode>;
  private readonly modelRouter: ModelRouter;
  private readonly resourceBudget: ResourceBudget;
  private readonly checkpointStore: CheckpointStore;
  private scheduler: DagScheduler;
  private escalated = false;
  private softLimitReported = false;
  private readonly changedFilesSet = new Set<string>();
  private workerBundles: Partial<Record<WorkerRole, WorkerArtifactBundle>> = {};
  private integrationReceipts: Record<string, IntegrationReceipt> = {};
  private failedChecks: StructuredFailedCheck[] = [];
  private planHighlights: { requirementIds: string[]; architectureSummary: string[]; interfaceContracts: string[] } = {
    requirementIds: [],
    architectureSummary: [],
    interfaceContracts: [],
  };
  private lastAcceptancePassed: number | undefined = undefined;
  private lastAcceptanceTotal: number | undefined = undefined;
  private occurrences = new Map<string, number>();
  private readonly skillsUsed = new Set<string>();
  private readonly progress = new Map<string, ProgressMonitor>();
  private checkpointReady = false;
  private buildDirty = false;
  private unresolvedFindings: string[] = [];
  private activeStage: 'design' | 'build' | 'ship' = 'design';
  private designSessionId: string | null = null;
  private buildSessionId: string | null = null;
  private lastActivityAt = 0;
  private stages: StageResult[] = [];
  private allArtifacts = new Map<string, ArtifactRef>();
  private frozenCriteria: AcceptanceCriteria | null = null;
  private frozenCriteriaSha256: string | null = null;
  private designDraftCriteriaSha256: string | null = null;
  private cancelled = false;
  private budgetAbortCode: 'budget_exhausted' | null = null;

  constructor(options: JobRuntimeOptions) {
    this.spec = options.spec;
    this.config = options.config;
    this.mode = chooseMode(options.spec, {
      coordinatorEnabled: options.config.coordinatorEnabled,
      benchmarkMode: options.config.benchmarkMode,
      forcedExecutionMode: options.config.forcedExecutionMode,
    });
    this.modelRouter = ModelRouter.fromConfig(options.config);
    this.scheduler = new DagScheduler(createDefaultTaskGraph(this.mode));
    this.checkpointStore = new CheckpointStore(options.config.artifactRoot, options.spec.jobId);
    this.token = options.token;
    this.callbacks = options.callbacks;
    const effectiveSoftTokens = this.spec.budget?.softTokens ?? options.config.softTokens ?? 0;
    this.resourceBudget = new ResourceBudget(this.usage, {
      maxModelCalls: this.spec.budget?.maxModelCalls ?? 0,
      maxTokens: this.spec.budget?.maxTokens ?? 0,
      maxSubagents: this.spec.budget?.maxSubagents ?? 0,
      softTokens: effectiveSoftTokens,
    });
    this.artifactDir = path.join(this.spec.artifactRoot, 'jobs', this.spec.jobId);
  }

  get jobId(): string {
    return this.spec.jobId;
  }

  usageSnapshot(): UsageSummary {
    return { ...this.usage };
  }

  cancel(): void {
    this.cancelled = true;
    this.abort.abort('cancelled');
  }

  interrupt(): void {
    if (!this.abort.signal.aborted) this.abort.abort('runner_lost');
  }

  private ensureActive(): void {
    if (this.abort.signal.reason === 'runner_lost') throw new AgentAbortedError('runner_lost');
    if (this.cancelled) throw new AgentAbortedError('cancelled');
    const budget = this.budgetError();
    if (budget) throw new AgentAbortedError(budget.code);
  }

  private budgetError(): { code: string; message: string } | null {
    if (this.cancelled) return { code: 'cancelled', message: '任务已取消' };
    if (this.budgetAbortCode) {
      const reason = this.resourceBudget.exhaustionReason;
      const message = reason === 'tokens'
        ? this.usage.totalTokens >= this.resourceBudget.effectiveMaxTokens
          ? 'Token 预算已耗尽'
          : 'Token 预算安全余量不足，已停止后续模型调用'
        : reason === 'model_calls'
          ? '模型调用预算已耗尽'
          : reason === 'subagents'
            ? '并发子代理预算已耗尽'
            : '模型调用或 Token 预算已耗尽';
      return { code: 'budget_exhausted', message };
    }
    if (this.abort.signal.aborted) {
      return this.abort.signal.reason === 'deadline_exceeded'
        ? { code: 'deadline_exceeded', message: '任务超过截止时间，已停止模型调用' }
        : this.abort.signal.reason === 'runner_lost'
          ? { code: 'runner_lost', message: '执行服务中断，已保留工作区和检查点' }
          : { code: 'cancelled', message: '任务已取消' };
    }
    if (this.spec.budget.deadlineAt && Date.now() >= Date.parse(this.spec.budget.deadlineAt)) {
      return { code: 'deadline_exceeded', message: '任务超过截止时间，已停止模型调用' };
    }
    if (this.resourceBudget.exhausted) {
      this.budgetAbortCode = 'budget_exhausted';
      return this.budgetError();
    }
    return null;
  }

  private stopForBudget(): void {
    if (this.budgetAbortCode || this.abort.signal.aborted) return;
    this.budgetAbortCode = 'budget_exhausted';
    this.abort.abort(this.budgetAbortCode);
  }

  private async emit(events: RunnerEvent[]): Promise<void> {
    await this.callbacks.postEvents(events).catch((error) => {
      console.error('[runner] failed to post events', error instanceof Error ? error.message : error);
    });
  }

  private metric(fields: Record<string, unknown>): void {
    recordMetric(path.join(this.config.artifactRoot, 'checkpoints', this.jobId + '.jsonl'), {
      stage: this.activeStage, mode: this.mode, ...fields,
    });
  }

  private contextLedgers(): FactoryContextLedgers {
    const passedStages = this.stages.filter(
      (stage) => stage.decision === 'pass' && (!this.buildDirty || stage.stage === 'design')
    );
    const passedGates = passedStages.flatMap((stage) =>
      stage.gates.filter((gate) => gate.status === 'pass').map((gate) => gate.id)
    );
    return buildContextLedgers({
      mode: this.mode,
      policy,
      requirementSha256: this.spec.requirementSha256,
      frozenCriteriaSha256: this.frozenCriteriaSha256,
      frozenCriteria: this.frozenCriteria,
      requirementIds: this.planHighlights.requirementIds,
      architectureSummary: this.planHighlights.architectureSummary,
      interfaceContracts: this.planHighlights.interfaceContracts,
      tasks: this.scheduler.serialize(),
      sessionIds: { design: this.designSessionId, build: this.buildSessionId },
      changedFiles: [...this.changedFilesSet],
      artifacts: [...this.allArtifacts.values()],
      passedGates,
      failedChecks: this.failedChecks,
    });
  }

  private ledger() {
    const ledgers = this.contextLedgers();
    return {
      mode: this.mode,
      policy,
      ledgers,
      completedWork: this.scheduler.completedIds(),
      pendingWork: this.scheduler.pendingIds(),
      changedFiles: ledgers.execution.changedFiles,
      failedChecks: compactIssues(this.unresolvedFindings),
      artifactRefs: ledgers.evidence.artifacts,
    };
  }

  private async prepareWorkers(): Promise<string> {
    if (this.mode !== 'coordinator') return '';
    if (this.buildSessionId) {
      // Build already started: never re-apply worker files over later Integrator/Build edits.
      const bundles = Object.values(this.workerBundles).filter((b): b is WorkerArtifactBundle => Boolean(b));
      return renderIntegrationHandoff(
        bundles,
        {
          appliedFiles: [],
          skippedAlreadyIntegrated: Object.keys(this.integrationReceipts),
          conflicts: [],
        },
        this.integrationReceipts
      );
    }
    const criteria = await this.assertFrozenCriteria();
    if (!this.stages.some((stage) => stage.stage === 'design' && stage.decision === 'pass')) {
      throw new Error('Worker scheduling requires an accepted design');
    }
    if (this.scheduler.get('design')?.status !== 'succeeded') {
      this.scheduler.markSucceeded('design');
    }
    if (this.softLimitReported && !Object.keys(this.workerBundles).length) {
      this.mode = 'standard';
      this.scheduler = new DagScheduler(createDefaultTaskGraph('standard'));
      this.scheduler.markSucceeded('design');
      return '';
    }
    const { maxSubagents, maxTokens, maxModelCalls } = this.spec.budget;
    // Separate SDK sessions cannot reserve each other's in-flight requests.
    const width = maxTokens || maxModelCalls ? 1 : Math.max(1, Math.min(3, maxSubagents));
    // Workers develop real files inside isolated workspaces scoped to ownedPaths.
    // Artifacts are frozen into an immutable store and integrated idempotently once.
    while (true) {
      const schedulableWorkers = this.scheduler
        .schedulableTasks()
        .filter((task) => task.role.startsWith('worker-'));
      if (schedulableWorkers.length === 0) break;
      const batch = schedulableWorkers.slice(0, width);
      const results = await Promise.allSettled(batch.map(async (task) => {
        const role = task.id as WorkerRole;
        const home = path.join(this.spec.dshHome, 'workers', role);
        const workspace = path.join(home, 'workspace');
        await mkdir(workspace, { recursive: true });
        this.scheduler.markRunning(task.id);
        this.usage.subagents += 1;
        this.resourceBudget.recordAttemptDelta({ subagents: 1 });
        try {
          const result = await this.runAgentPhase([
            workerGoals[role],
            `Owned paths (write ONLY under these paths inside ${workspace}): ${task.ownedPaths.join(', ')}`,
            'Read-only design plan: ' + path.join(this.spec.workspacePath, '.factory/plan.md'),
            JSON.stringify(criteria.criteria.map(({ id, statement }) => ({ id, statement }))),
          ].join('\n'), {
            phase: 'worker', label: 'worker-' + role, dshHome: home, workspace,
            rwPaths: [home], roPaths: [this.spec.workspacePath, this.frozenCriteriaPath()],
          });
          const bundle = await collectAndFreezeWorkerArtifacts({
            role,
            taskId: task.id,
            ownedPaths: task.ownedPaths,
            workspaceDir: workspace,
            frozenStoreDir: path.join(this.artifactDir, 'workers', role, 'files'),
            sessionId: result.sessionId,
            fallbackSummary: result.response,
          });
          this.workerBundles[role] = bundle;
          this.scheduler.markSucceeded(task.id, [], result.sessionId);
        } catch (error) {
          const classified = classifyExecutionError(error, {
            aborted: this.abort.signal.aborted,
            abortReason: this.abort.signal.reason,
            cancelled: this.cancelled,
            budget: this.budgetError(),
          });
          if (classified.workerTaskStatus === 'interrupted') {
            this.scheduler.markInterrupted(task.id, classified.message);
          } else if (classified.workerTaskStatus === 'blocked') {
            this.scheduler.markBlocked(task.id, classified.message);
          } else {
            this.scheduler.markFailed(task.id, classified.message, {
              retryable: classified.workerRetryable,
              maxAttempts: classified.maxWorkerRetries,
            });
          }
          throw error;
        }
      }));
      await this.writeCheckpoint();
      const failed = results.find((result) => result.status === 'rejected');
      if (failed) throw failed.reason;
    }
    this.scheduler.assertDependenciesSucceeded('build');
    return this.applyAndRenderWorkerIntegration();
  }

  private async applyAndRenderWorkerIntegration(): Promise<string> {
    const bundles = Object.values(this.workerBundles).filter((b): b is WorkerArtifactBundle => Boolean(b));
    if (bundles.length === 0) return '';
    const integration = await applyWorkerIntegration(
      this.spec.workspacePath,
      bundles,
      this.integrationReceipts
    );
    for (const file of integration.appliedFiles) this.changedFilesSet.add(file);
    for (const receipt of integration.receipts) {
      this.integrationReceipts[receipt.taskId] = receipt;
    }
    if (integration.receipts.length > 0) await this.writeCheckpoint();
    return renderIntegrationHandoff(bundles, integration, this.integrationReceipts);
  }

  private async timedStage(stage: StageResult['stage'], execute: () => Promise<StageResult>) {
    const start = Date.now();
    this.activeStage = stage;
    let outcome = 'interrupted';
    try {
      const result = await execute();
      outcome = result.decision;
      if (outcome === 'pass') {
        this.unresolvedFindings = [];
        this.escalated = false;
        if (stage === 'build') this.buildDirty = false;
      }
    } finally {
      this.metric({ kind: 'stage', elapsedMs: Date.now() - start, outcome });
    }
  }

  private async repairPlan(
    key: string, issues: string[], sessionId: string | null
  ): Promise<{ sessionId: string | null; promptPrefix: string }> {
    this.ensureActive();
    this.unresolvedFindings = issues.slice(0, 24).map((issue) => issue.slice(0, 600));
    this.failedChecks = toStructuredFailedChecks(key, this.unresolvedFindings);
    const monitor = this.progress.get(key) ?? new ProgressMonitor();
    this.progress.set(key, monitor);
    const evaluation = monitor.evaluateDetailed(
      issues,
      JSON.stringify(await sourceInventory(this.spec.workspacePath)),
      { acceptancePassed: this.lastAcceptancePassed, acceptanceTotal: this.lastAcceptanceTotal }
    );
    const signature = fingerprint(key, issues);
    const count = (this.occurrences.get(signature) ?? 0) + 1;
    this.occurrences.set(signature, count);
    // A restart clears the in-memory monitor, but must not reset repeated failures.
    // Do not wipe a productive session when evaluation explicitly shows improvement.
    if (evaluation.reason !== 'improved' && count >= 2 && !this.escalated) {
      evaluation.decision = 'replan';
      evaluation.reason = 'repeated_issues';
    } else if (evaluation.reason === 'improved' && count >= 3 && !this.escalated) {
      evaluation.decision = 'replan';
      evaluation.reason = 'repeated_issues';
    }
    this.metric({ kind: 'repair', gate: key, signature, count, ...evaluation });
    if (evaluation.decision === 'replan') this.escalated = true;
    await this.writeCheckpoint();
    if (evaluation.decision === 'pause') throw new NoProgressError(issues);
    if (evaluation.decision === 'replan') {
      const reasonMessage =
        evaluation.reason === 'workspace_unchanged'
          ? '工作区未产生实质变更，正在切换修复策略并开启新会话'
          : evaluation.reason === 'repeated_issues'
            ? '连续出现相同验收问题，正在更换修复策略并开启新会话'
            : '验证结果未改善，改用新会话集中修复当前问题';
      await this.emit([{
        type: 'job.rework',
        stage: this.activeStage,
        message: reasonMessage,
        payload: { issues: issues.slice(0, 4), reason: evaluation.reason },
      }]);
      return {
        sessionId: null,
        promptPrefix:
          'Previous repair attempts did not resolve these issues. Inspect the current workspace files from first principles, identify the root cause, and apply a different fix strategy instead of repeating earlier edits.\n\n',
      };
    }
    return { sessionId, promptPrefix: '' };
  }

  private async repairSession(
    key: string, issues: string[], sessionId: string | null
  ): Promise<string | null> {
    return (await this.repairPlan(key, issues, sessionId)).sessionId;
  }

  private checkpointPath(): string {
    return this.checkpointStore.filePath;
  }

  private async writeCheckpoint(): Promise<void> {
    const passedStages = this.stages.filter(
      (stage) => stage.decision === 'pass' && (!this.buildDirty || stage.stage === 'design')
    );
    const passedGates = [...new Set(
      passedStages.flatMap((stage) =>
        stage.gates.filter((gate) => gate.status === 'pass').map((gate) => gate.id)
      )
    )];
    await this.checkpointStore.save({
      leaseEpoch: this.spec.leaseEpoch ?? 0,
      jobId: this.spec.jobId,
      stage: this.activeStage,
      ledger: this.ledger(),
      tasks: this.scheduler.serialize(),
      modelPolicy: this.modelRouter.snapshot(),
      resourceBudget: this.resourceBudget.snapshot(),
      progressMonitors: Object.fromEntries(
        [...this.progress.entries()].map(([k, monitor]) => [k, monitor.serialize()])
      ),
      workerBundles: this.workerBundles,
      integrationReceipts: this.integrationReceipts,
      failedChecks: this.failedChecks,
      escalated: this.escalated,
      softLimitReported: this.softLimitReported,
      occurrences: [...this.occurrences],
      completedStages: passedStages.map((stage) => stage.stage),
      workspacePath: this.spec.workspacePath,
      requirementSha256: this.spec.requirementSha256,
      templateSha256: this.spec.templateSha256,
      stages: passedStages,
      usage: this.usage,
      designSessionId: this.designSessionId,
      buildSessionId: this.buildSessionId,
      sessionIds: { design: this.designSessionId, build: this.buildSessionId },
      passedGates,
      unresolvedFindings: this.unresolvedFindings.slice(0, 24),
      buildDirty: this.buildDirty,
      frozenCriteriaSha256: this.frozenCriteriaSha256,
      designDraftCriteriaSha256: this.designDraftCriteriaSha256,
      skills: [...this.skillsUsed],
      artifacts: [...this.allArtifacts.values()],
      updatedAt: nowIso(),
    });
  }

  private async prepareOrRestore(): Promise<void> {
    if (this.spec.resume) {
      if (this.spec.previousUsage) Object.assign(this.usage, this.spec.previousUsage);
      const checkpoint = await this.checkpointStore.load({
        jobId: this.spec.jobId,
        requirementSha256: this.spec.requirementSha256,
        templateSha256: this.spec.templateSha256,
        workspacePath: this.spec.workspacePath,
        artifactDir: this.artifactDir,
        leaseEpoch: this.spec.leaseEpoch,
      });
      if (checkpoint) {
        for (const key of Object.keys(this.usage) as Array<keyof UsageSummary>) {
          this.usage[key] = Math.max(this.usage[key], checkpoint.usage[key]);
        }
        this.designSessionId = checkpoint.designSessionId ?? checkpoint.sessionIds?.design ?? null;
        this.buildSessionId = checkpoint.buildSessionId ?? checkpoint.sessionIds?.build ?? null;
        this.frozenCriteriaSha256 = checkpoint.frozenCriteriaSha256;
        this.designDraftCriteriaSha256 = checkpoint.designDraftCriteriaSha256;
        this.unresolvedFindings = Array.isArray(checkpoint.unresolvedFindings) ? checkpoint.unresolvedFindings : [];
        if (checkpoint.ledger?.mode) this.mode = checkpoint.ledger.mode;
        for (const file of checkpoint.ledger?.changedFiles ?? []) this.changedFilesSet.add(file);
        if (Array.isArray(checkpoint.tasks) && checkpoint.tasks.length > 0) {
          this.scheduler = DagScheduler.restore(checkpoint.tasks);
        }
        if (checkpoint.progressMonitors) {
          for (const [key, state] of Object.entries(checkpoint.progressMonitors)) {
            this.progress.set(key, ProgressMonitor.restore(state));
          }
        }
        if (checkpoint.modelPolicy) {
          const check = this.modelRouter.validateAgainstFrozen(checkpoint.modelPolicy);
          const migrationAuthorized = Boolean(
            this.spec.allowProviderMigration || this.config.allowProviderMigration
          );
          if (check.action === 'block_provider_migration' && !migrationAuthorized) {
            throw new ModelMigrationRequiredError(
              `恢复已暂停：模型 Provider 或连接已变更（${check.warnings.join('；')}）。请切回原模型连接，或经管理员授权跨模型迁移后再继续`
            );
          }
          if (check.action !== 'allow') {
            this.designSessionId = null;
            this.buildSessionId = null;
            await this.emit([{
              type: 'phase.activity',
              stage: this.activeStage,
              message: `恢复时检测到模型策略变更，已重置旧会话上下文并继续：${check.warnings.join('；')}`,
              payload: { action: check.action, warnings: check.warnings },
            }]);
          }
        }
        this.workerBundles = checkpoint.workerBundles ?? {};
        this.integrationReceipts = checkpoint.integrationReceipts ?? {};
        this.failedChecks = Array.isArray(checkpoint.failedChecks) ? checkpoint.failedChecks : [];
        this.occurrences = new Map(checkpoint.occurrences ?? []);
        this.escalated = Boolean(checkpoint.escalated);
        this.softLimitReported = Boolean(checkpoint.softLimitReported);
        this.buildDirty = Boolean(checkpoint.buildDirty);
        this.stages = checkpoint.stages.filter((stage) => stage.stage !== 'ship');
        checkpoint.skills.forEach((skill) => this.skillsUsed.add(skill));
        checkpoint.artifacts.forEach((artifact) => this.remember(artifact));
        if (this.stages.length) await this.assertFrozenCriteria();
        return;
      }
      const context = path.join(this.spec.workspacePath, '.factory/job-context.json');
      const existing = await readJson<{jobId: string; requirementSha256: string}>(context).catch(() => null);
      if (existing?.jobId === this.spec.jobId && existing.requirementSha256 === this.spec.requirementSha256) {
        return;
      }
      if (await exists(this.spec.workspacePath)) throw new Error('原任务工作区缺少有效的恢复记录');
    }
    await prepareWorkspace(this.spec, this.artifactDir);
  }

  private async runAgentPhase(
    prompt: string,
    options: {
      sessionId?: string | null;
      phase: 'design' | 'build' | 'ship' | 'review' | 'worker';
      label: string;
      workspace?: string;
      dshHome?: string;
      rwPaths?: string[];
      roPaths?: string[];
    }
  ): Promise<{ sessionId: string; response: string; usage: AgentUsage }> {
    this.ensureActive();
    const defaultPhaseTimeout = this.config.phaseTimeoutMs ?? Math.max(this.config.requestTimeoutMs, 1_800_000);
    const deadlineMs = this.spec.budget.deadlineAt
      ? Math.max(1_000, Date.parse(this.spec.budget.deadlineAt) - Date.now())
      : defaultPhaseTimeout;
    const patchPath = path.join(this.artifactDir, 'factory.patch.yml');
    const workspace = options.workspace ?? this.spec.workspacePath;
    const dshHome = options.dshHome ?? path.join(this.spec.dshHome, 'developer');
    const tmpDir = path.join(dshHome, 'tmp');
    await mkdir(tmpDir, { recursive: true });
    const rwPaths = options.rwPaths ?? [workspace, dshHome];
    const roPaths = [
      patchPath,
      this.spec.skillsRoot,
      this.spec.templateRoot,
      this.config.referencesRoot,
      ...(['design', 'build'].includes(options.phase) ? [path.join(this.artifactDir, 'references')] : []),
      ...(options.roPaths ?? []),
    ];
    const developer = options.phase === 'design' || options.phase === 'build';
    const route = this.modelRouter.resolve(options.phase, { mode: this.mode, escalated: this.escalated });
    const model = route.model;
    const before = developer ? await sourceInventory(workspace) : {};
    const stable = policy.join('\n') + '\n';
    const contextRole: ContextRole = options.label.includes('rework') || options.label.includes('fix')
      ? 'repair'
      : options.phase === 'worker'
        ? 'worker'
        : options.phase === 'review'
          ? 'review'
          : options.phase === 'design'
            ? 'design'
            : 'build';
    const handoff = () => renderHandoffPrompt(contextRole, this.contextLedgers(), {
      nextAction: options.label,
      requirementFile: path.join(this.artifactDir, 'references', 'requirements.md'),
      criteriaFile: this.frozenCriteriaSha256 ? this.frozenCriteriaPath() : undefined,
    });
    const run = (sessionId: string | undefined, input: string) => runAgent({
      dshHome,
      workspace,
      patchPath,
      provider: route.provider,
      model: route.model,
      onMetrics: (fields) => this.metric({ ...fields, phase: options.label }),
      modelBaseUrl: route.baseUrl,
      apiKey: route.apiKey,
      input,
      sessionId,
      timeoutMs: deadlineMs,
      requestTimeoutMs: this.config.requestTimeoutMs,
      signal: this.abort.signal,
      onSessionId: (sid) => {
        if (dshHome === path.join(this.spec.dshHome, 'developer')) {
          if (options.phase === 'design' && this.designSessionId !== sid) {
            this.designSessionId = sid;
            void this.writeCheckpoint().catch(() => {});
          } else if (options.phase === 'build' && this.buildSessionId !== sid) {
            this.buildSessionId = sid;
            void this.writeCheckpoint().catch(() => {});
          }
        }
      },
      onNotification: (notification) => {
        if (this.resourceBudget.record(notification)) this.stopForBudget();
        this.onNotification(notification, options.label, model);
      },
      jobHome: dshHome,
      rwPaths,
      roPaths,
    });
    let result: Awaited<ReturnType<typeof runAgent>> | null = null;
    let activeSessionId: string | undefined = options.sessionId ?? undefined;
    const restoring = developer && (
      (this.spec.resume && options.phase === options.label) ||
      (!activeSessionId && this.unresolvedFindings.length > 0)
    );
    const continuation = restoring && activeSessionId && options.label === options.phase &&
      !(options.phase === 'build' && activeSessionId === this.designSessionId)
      ? 'Resume ' + options.phase + ' with its original contract and skills. Only finish pending items.'
      : prompt;
    let activePrompt = (activeSessionId ? '' : stable) + continuation + (restoring ? '\n' + handoff() : '');
    let handoffs = 0;
    const maxHandoffs = developer ? 4 : 1;
    const retryBackoffMs = [3_000, 8_000];
    let transientAttempt = 0;

    while (!result) {
      this.ensureActive();
      try {
        result = await run(activeSessionId, activePrompt);
      } catch (error) {
        if (needsSessionHandoff(error) && handoffs < maxHandoffs) {
          handoffs += 1;
          activeSessionId = undefined;
          if (developer) {
            for (const f of changedFiles(before, await sourceInventory(workspace))) this.changedFilesSet.add(f);
            this.planHighlights = await readPlanAndDecisionHighlights(this.spec.workspacePath);
          }
          activePrompt = developer ? stable + handoff() : stable + prompt;
          this.metric({ kind: 'handoff', phase: options.label, handoff: handoffs });
          await this.emit([{
            type: 'phase.activity',
            stage: this.currentStage(),
            message: `会话上下文接近上限，正在交接至新会话继续当前进度（第 ${handoffs} 次）`,
            payload: { phase: options.label, handoff: handoffs },
          }]);
          continue;
        }
        if (error instanceof ProviderUnavailableError && transientAttempt < retryBackoffMs.length) {
          const waitMs = retryBackoffMs[transientAttempt]!;
          transientAttempt += 1;
          this.metric({ kind: 'retry', phase: options.label, waitMs, attempt: transientAttempt });
          await this.emit([{
            type: 'phase.activity',
            stage: this.currentStage(),
            message: `模型服务暂时波动，${Math.round(waitMs / 1000)} 秒后自动重连（第 ${transientAttempt} 次）`,
            payload: { phase: options.label, retry: transientAttempt },
          }]);
          await sleepAbortable(waitMs, this.abort.signal);
          continue;
        }
        throw error;
      }
    }
    if (developer) {
      for (const f of changedFiles(before, await sourceInventory(workspace))) this.changedFilesSet.add(f);
      this.planHighlights = await readPlanAndDecisionHighlights(this.spec.workspacePath);
    }
    if (options.phase !== 'worker') result.usage.skillsUsed.forEach((skill) => this.skillsUsed.add(skill));
    if (dshHome === path.join(this.spec.dshHome, 'developer')) {
      if (options.phase === 'design') this.designSessionId = result.sessionId;
      if (options.phase === 'build') this.buildSessionId = result.sessionId;
      await this.writeCheckpoint();
    }
    const budget = this.budgetError();
    if (budget) throw new AgentAbortedError(budget.code);
    return { sessionId: result.sessionId, response: result.finalResponse, usage: result.usage };
  }

  private onNotification(notification: HarnessNotification, label: string, model: string): void {
    const usage = requestMetrics(notification);
    if (usage) {
      this.metric({ kind: 'request', phase: label, model, ...usage });
      const softLimit = this.resourceBudget.softLimit;
      if (!this.softLimitReported && softLimit > 0 && this.usage.totalTokens >= softLimit) {
        this.softLimitReported = true;
        void this.emit([{ type: 'phase.activity', stage: this.activeStage,
          message: '已达到用量提醒值，继续执行验收', payload: { totalTokens: this.usage.totalTokens, softTokens: softLimit } }]);
      }
    }
    if (notification.method === 'subagent.started') {
      void this.emit([
        {
          type: 'agent.activity',
          stage: this.currentStage(),
          message: '独立子代理已启动',
          payload: { phase: label },
        },
      ]);
      return;
    }
    if (notification.method !== 'session.event') return;
    const event = notification.params.event as
      | { type?: string; data?: Record<string, unknown> }
      | undefined;
    if (event?.type !== 'tool/call') return;
    this.metric({ kind: 'tool', phase: label, tool: String(event.data?.name ?? 'tool').slice(0, 80) });
    const timestamp = Date.now();
    if (timestamp - this.lastActivityAt < 1_500) return;
    this.lastActivityAt = timestamp;
    const name = typeof event.data?.name === 'string' ? event.data.name : 'tool';
    void this.emit([
      {
        type: 'agent.activity',
        stage: this.currentStage(),
        message: `正在使用 ${name}`,
        payload: { phase: label, tool: name },
      },
    ]);
  }

  private currentStage(): 'design' | 'build' | 'ship' {
    return this.activeStage;
  }

  private async reviewStage(
    stage: 'design' | 'build',
    promptName: string,
    inputs: string[]
  ): Promise<ReviewResult> {
    await this.emit([
      {
        type: 'review.started',
        stage,
        message: stage === 'design' ? '独立设计审查会话已启动' : '独立代码审查会话已启动',
        payload: {},
      },
    ]);
    const reviewRoot = path.join(this.artifactDir, 'review', stage);
    const reviewInputDir = path.join(reviewRoot, 'input');
    const reviewOutputDir = path.join(reviewRoot, 'output');
    const reviewHome = path.join(this.spec.dshHome, 'review', stage);
    await rm(reviewRoot, { recursive: true, force: true });
    await mkdir(reviewInputDir, { recursive: true });
    await mkdir(path.join(reviewOutputDir, '.factory'), { recursive: true });
    for (const relative of inputs) {
      await copyEvidenceTree(
        this.spec.workspacePath,
        relative,
        path.join(reviewInputDir, relative)
      );
    }
    // Always expose cumulative product spec & baseline regression criteria to independent reviewers.
    for (const optionalRelative of ['.factory/product-spec.md', '.factory/base-acceptance-criteria.json']) {
      if (await exists(path.join(this.spec.workspacePath, optionalRelative))) {
        await copyEvidenceTree(
          this.spec.workspacePath,
          optionalRelative,
          path.join(reviewInputDir, optionalRelative)
        ).catch(() => {});
      }
    }
    if (stage === 'build') {
      const frozenCriteria = path.join(this.artifactDir, 'design/frozen-acceptance-criteria.json');
      const target = path.join(reviewInputDir, '.factory/frozen-acceptance-criteria.json');
      await mkdir(path.dirname(target), { recursive: true });
      await copyFile(frozenCriteria, target);
    }
    await mkdir(reviewHome, { recursive: true });
    await mkdir(path.join(reviewHome, 'tmp'), { recursive: true });
    await writeJson(path.join(reviewInputDir, '.factory/job-context.json'), {
      jobId: this.spec.jobId,
      stage,
      attempt: this.spec.attempt,
      appId: this.spec.appId,
      version: this.spec.version,
      officialOrigin: this.spec.officialOrigin,
      previewOrigin: this.spec.previewOrigin,
      requirementSha256: this.spec.requirementSha256,
      templateSha256: this.spec.templateSha256,
      inputs: {
        requirementSha256: this.spec.requirementSha256,
        templateSha256: this.spec.templateSha256,
        sourceSha256: null,
        manifestSha256: null,
        artifactSha256: null,
      },
    });
    const context: PromptContext = {
      spec: this.spec,
      artifactDir: this.artifactDir,
      phase: stage,
      reviewDir: reviewOutputDir,
      reviewInputDir,
    };
    const prompt =
      (await renderPrompt(promptName, reviewVariables(context))) +
      `\n\n## Host review context\n\n- Read-only review inputs: ${reviewInputDir}\n- Writable review output: ${reviewOutputDir}\n- A separate DSH home is used for this review session.\n- Write ONLY the requested report inside the output directory.\n- The host preserves your reported decision and applies a separate trusted gate.\n`;
    const result = await this.runAgentPhase(prompt, {
      sessionId: null,
      phase: 'review',
      label: `${stage}-review`,
      workspace: reviewOutputDir,
      dshHome: reviewHome,
      rwPaths: [reviewOutputDir, reviewHome],
      roPaths: [reviewInputDir],
    });
    let rawText = result.response;
    const reportFile =
      stage === 'design'
        ? path.join(reviewOutputDir, '.factory/design-review.json')
        : path.join(reviewOutputDir, '.factory/code-review.json');
    const written = await readJson<Record<string, unknown>>(reportFile);
    let parsed = written ?? getFinalAgentJson(rawText);
    let retryUsage: AgentUsage | null = null;
    let effectiveSessionId = result.sessionId;
    if (!parsed) {
      // Reviewers occasionally stop after a promise to "write the report" or
      // return an empty message. Ask once for the JSON directly; the host then
      // persists it and applies the trusted gate itself.
      const retry = await this.runAgentPhase(
        'The host did not receive a machine-readable review report. Return ONLY the requested JSON review object in your final message now. Do not call tools, do not say you will write a file, and do not add commentary.',
        {
          sessionId: result.sessionId,
          phase: 'review',
          label: `${stage}-review-json-retry`,
          workspace: reviewOutputDir,
          dshHome: reviewHome,
          rwPaths: [reviewOutputDir, reviewHome],
          roPaths: [reviewInputDir],
        }
      );
      retryUsage = retry.usage;
      effectiveSessionId = retry.sessionId;
      rawText = retry.response;
      parsed = getFinalAgentJson(rawText);
    }
    if (!parsed) {
      return {
        verdict: 'fail',
        declaredDecision: 'not_run',
        findings: [
          {
            id: `${stage.toUpperCase()}-REVIEW-0`,
            severity: 'blocker',
            summary: '独立审查未返回结构化判定',
          },
        ],
        notes: rawText.slice(0, 500),
        sessionId: effectiveSessionId,
        raw: rawText,
        supplementalCriteria: [],
        usage: retryUsage ?? result.usage,
        report: null,
      };
    }
    let gates = normalizeReviewGates(parsed.gates);
    let reviewSkillLoaded =
      result.usage.skillsUsed.includes('swhi-review') ||
      Boolean(retryUsage?.skillsUsed.includes('swhi-review'));
    let deferredGates = gates.filter((gate) => gate.status === 'not_run');
    // Retry the reviewer once directly if it only violated the reviewer protocol
    // (forgot to load swhi-review, emitted empty gates, or left reviewer gates as not_run)
    // so we don't mistakenly send the developer on a pointless source rework loop.
    if (!reviewSkillLoaded || gates.length === 0 || deferredGates.length > 0) {
      const protocolRetry = await this.runAgentPhase(
        `Protocol check failed on your review output (swhi-review loaded=${reviewSkillLoaded}, gates=${gates.length}, deferred=${deferredGates.length}). ` +
          `First invoke the skill tool with {"name":"swhi-review"} if not yet loaded, then write and return the complete strict JSON review report with non-empty evidence-backed gates (every gate inside your remit must be "pass" or "fail", never "not_run").`,
        {
          sessionId: effectiveSessionId,
          phase: 'review',
          label: `${stage}-review-protocol-retry`,
          workspace: reviewOutputDir,
          dshHome: reviewHome,
          rwPaths: [reviewOutputDir, reviewHome],
          roPaths: [reviewInputDir],
        }
      );
      retryUsage = protocolRetry.usage;
      effectiveSessionId = protocolRetry.sessionId;
      rawText = protocolRetry.response;
      const rewritten = await readJson<Record<string, unknown>>(reportFile);
      parsed = rewritten ?? getFinalAgentJson(rawText) ?? parsed;
      gates = normalizeReviewGates(parsed.gates);
      deferredGates = gates.filter((gate) => gate.status === 'not_run');
      reviewSkillLoaded =
        reviewSkillLoaded || protocolRetry.usage.skillsUsed.includes('swhi-review');
    }
    const findings = Array.isArray(parsed.findings)
      ? (parsed.findings as Array<Record<string, unknown>>)
          .filter((entry) => entry && typeof entry.summary === 'string')
          .slice(0, 12)
          .map((entry, index) => ({
            id: typeof entry.id === 'string' ? entry.id : `REVIEW-${index + 1}`,
            severity: ['blocker', 'major', 'minor', 'note'].includes(String(entry.severity))
              ? String(entry.severity)
              : 'major',
            summary: String(entry.summary).slice(0, 400),
            evidenceRef:
              typeof entry.evidenceRef === 'string' ? entry.evidenceRef.slice(0, 200) : undefined,
          }))
      : [];
    const rawDecision = String(parsed.decision ?? parsed.verdict ?? 'not_run');
    const declaredDecision = ['pass', 'fail', 'blocked', 'not_run'].includes(rawDecision)
      ? (rawDecision as ReviewResult['declaredDecision'])
      : 'not_run';
    const supplementalCriteria = Array.isArray(parsed.supplementalCriteria)
      ? parsed.supplementalCriteria.slice(0, 40)
      : [];
    const blockingFinding = findings.some(
      (finding) => finding.severity === 'blocker' || finding.severity === 'major'
    );
    // The review prompts assign runtime checks to the trusted Runner. Only
    // checks within the Reviewer's remit belong in its evidence-backed report.
    const failedReviewerGate = gates.length === 0 || gates.some((gate) => gate.status !== 'pass');
    const verdict =
      declaredDecision === 'pass' &&
      !blockingFinding &&
      !failedReviewerGate &&
      reviewSkillLoaded
        ? 'pass'
        : 'fail';
    return {
      verdict,
      declaredDecision,
      findings,
      supplementalCriteria,
      notes:
        (gates.length === 0 ? '独立审查未提供可校验的门禁' : '') ||
        (deferredGates.length > 0 ? `独立审查未执行：${deferredGates.map((gate) => gate.id).join(', ')}` : '') ||
        (typeof parsed.notes === 'string' ? parsed.notes : '') ||
        `独立审查 ${verdict === 'pass' ? '通过' : '未通过'}：${gates
          .map((gate) => `${gate.id}=${gate.status}`)
          .join(', ')}`,
      sessionId: effectiveSessionId,
      raw: rawText,
      usage: retryUsage ?? result.usage,
      gates,
      deferredGates,
      report: parsed,
    };
  }

  private makeReviewReport(
    stage: 'design' | 'build',
    review: ReviewResult
  ): Record<string, unknown> {
    const reviewerGates = review.gates ?? [];
    return {
      schemaVersion: 1,
      jobId: this.spec.jobId,
      stage,
      attempt: this.spec.attempt,
      producer: 'dsh-reviewer',
      startedAt: this.startedAt,
      finishedAt: nowIso(),
      inputs: {
        requirementSha256: this.spec.requirementSha256,
        templateSha256: this.spec.templateSha256,
        sourceSha256: null,
        manifestSha256: null,
        artifactSha256: null,
      },
      gates: reviewerGates,
      deferredGates: review.deferredGates ?? [],
      decision: review.declaredDecision,
      artifacts: [],
      reviewer: {
        kind: stage === 'design' ? 'design' : 'code',
        sessionId: review.sessionId,
        parentSessionId: null,
        independent: true,
        model: this.modelRouter.resolve('review').model,
      },
      findings: review.findings,
      rawReviewerReport: review.report,
      rawReviewerResponse: review.raw,
      ...(stage === 'design' ? { supplementalCriteria: review.supplementalCriteria } : {}),
    };
  }

  private artifact(kind: ArtifactRef['kind'], absolutePath: string, mediaType: string): Promise<ArtifactRef> {
    return (async () => {
      const info = await stat(absolutePath);
      if (info.isDirectory()) {
        return {
          kind,
          sha256: await hashTree(absolutePath, new Set(['node_modules', 'dist'])),
          size: await treeSize(absolutePath, new Set(['node_modules', 'dist'])),
          relativePath: path.relative(this.spec.artifactRoot, absolutePath).split(path.sep).join('/'),
          mediaType: 'inode/directory',
        };
      }
      return {
        kind,
        sha256: await hashFile(absolutePath),
        size: info.size,
        relativePath: path.relative(this.spec.artifactRoot, absolutePath).split(path.sep).join('/'),
        mediaType,
      };
    })();
  }

  private remember(artifact: ArtifactRef): ArtifactRef {
    this.allArtifacts.set(`${artifact.kind}:${artifact.relativePath}`, artifact);
    return artifact;
  }

  private async designPhase(): Promise<StageResult> {
    await this.emit([
      { type: 'stage.started', stage: 'design', message: 'Design · 需求追踪与可运行界面', payload: { mode: this.mode } },
    ]);
    const context: PromptContext = { spec: this.spec, artifactDir: this.artifactDir, phase: 'design' };
    const coordination = this.mode === 'coordinator'
      ? '\nRecord explicit data types and interface contracts for logic, UI and tests in .factory/plan.md before handoff.'
      : '';
    const prompt = (await renderPrompt('design.md', designVariables(context))) + executionContext(context) + coordination;
    const design = await this.runAgentPhase(prompt, {
      sessionId: this.designSessionId,
      phase: 'design',
      label: 'design',
    });
    this.designSessionId = design.sessionId;

    let validation = await validateDesign(this.spec.workspacePath, this.spec, this.config.referencesRoot);
    let attempts = 1;
    const reworkReasons: string[] = [];
    while (!validation.passed) {
      attempts += 1;
      reworkReasons.push(...validation.issues);
      await this.emit([
        {
          type: 'job.rework',
          stage: 'design',
          message: '设计门禁未通过，自动返工',
          payload: { issues: validation.issues.slice(0, 6) },
        },
      ]);
      const reworkPrompt =
        `The trusted design checks failed because required Design artifacts are missing or invalid. ` +
        `This is a hard failure; repair only the missing generic Design artifacts in ${this.spec.workspacePath}:\n` +
        `- .factory/plan.md: trace each user need into REQ-* identifiers.\n` +
        `- .factory/acceptance-criteria.json: schemaVersion 2, jobId=${this.spec.jobId}, requirementSha256=${this.spec.requirementSha256}, unique browser-verified criteria referencing those REQ-* identifiers.\n` +
        `- .factory/design-decisions.md, src/App.tsx, and src/index.css: real UI in the same React source Build will extend; reuse @swhi/system-ui.\n` +
        `Issues:\n` +
        compactIssues(validation.issues) +
        `\nWrite the files first, then verify they parse and finish.`;
      const plan = await this.repairPlan('design-gates', validation.issues, this.designSessionId);
      await this.runAgentPhase(plan.promptPrefix + reworkPrompt, {
        sessionId: plan.sessionId,
        phase: 'design',
        label: 'design-rework',
      });
      validation = await validateDesign(this.spec.workspacePath, this.spec, this.config.referencesRoot);
    }

    let review = await this.reviewStage('design', 'review-design.md', [
      '.factory/ENGINEERING.md',
      '.factory/plan.md',
      '.factory/acceptance-criteria.json',
      '.factory/design-decisions.md',
      'src',
    ]);
    await this.emit([
      {
        type: 'review.completed',
        stage: 'design',
        message: review.verdict === 'pass' ? '独立设计审查通过' : '独立设计审查未通过',
        payload: { findings: review.findings.length },
      },
    ]);
    let reviewAttempts = 0;
    while (review.verdict !== 'pass') {
      reviewAttempts += 1;
      const fixPrompt =
        'An independent design reviewer rejected the current design. Address every blocker and major finding in the plan, criteria, decisions, or the same src/App.tsx and src/index.css UI. Do not add requirements beyond the frozen user request.\n' +
        compactIssues(review.findings.map((finding) => `[${finding.severity}] ${finding.summary}`));
      const plan = await this.repairPlan('design-review', review.findings.map((finding) => finding.id + ': ' + finding.summary), this.designSessionId);
      await this.runAgentPhase(plan.promptPrefix + fixPrompt, {
        sessionId: plan.sessionId,
        phase: 'design',
        label: 'design-review-rework',
      });
      validation = await validateDesign(this.spec.workspacePath, this.spec, this.config.referencesRoot);
      while (!validation.passed) {
        const repairPlan = await this.repairPlan('design-gates', validation.issues, this.designSessionId);
        await this.runAgentPhase(
          repairPlan.promptPrefix +
            'The design review edits introduced static validation errors. Repair only these issues in the workspace, then finish.\n' +
            compactIssues(validation.issues),
          { sessionId: repairPlan.sessionId, phase: 'design', label: 'design-review-static-fix' }
        );
        validation = await validateDesign(this.spec.workspacePath, this.spec, this.config.referencesRoot);
      }
      review = await this.reviewStage('design', 'review-design.md', [
        '.factory/ENGINEERING.md',
        '.factory/plan.md',
        '.factory/acceptance-criteria.json',
        '.factory/design-decisions.md',
        'src',
      ]);
      await this.emit([
        {
          type: 'review.completed',
          stage: 'design',
          message: review.verdict === 'pass' ? '独立设计审查通过' : '独立设计审查仍未通过',
          payload: { findings: review.findings.length, attempt: reviewAttempts + 1 },
        },
      ]);
    }

    const designReviewGate: GateResult = {
      id: 'DESIGN-REVIEW',
      status: review.verdict === 'pass' ? 'pass' : 'fail',
      detail:
        review.verdict === 'pass'
          ? review.notes || '独立设计审查通过'
          : `独立设计审查未通过，保留 ${review.findings.length} 项发现：${review.findings
              .slice(0, 3)
              .map((finding) => `[${finding.severity}] ${finding.summary}`)
              .join(' | ')}`,
      evidence: ['design-review.json'],
    };
    const plan = await readFile(path.join(this.spec.workspacePath, '.factory/plan.md'), 'utf8').catch(() => '');
    const draftText = await readFile(path.join(this.spec.workspacePath, '.factory/acceptance-criteria.json'), 'utf8').catch(() => '');
    const draftParsed = (() => {
      try { return AcceptanceCriteriaSchema.safeParse(JSON.parse(draftText)); }
      catch { return null; }
    })();
    let frozenCriteria: AcceptanceCriteria | null = null;
    let criteriaError = '';
    if (!draftParsed?.success) {
      criteriaError = 'Design acceptance criteria did not pass schema validation';
    } else if (
      draftParsed.data.jobId !== this.spec.jobId ||
      draftParsed.data.requirementSha256 !== this.spec.requirementSha256
    ) {
      criteriaError = 'Design acceptance criteria are bound to another Job or requirement hash';
    } else if (review.verdict === 'pass') {
      const planReqs = new Set(plan.match(/REQ-[A-Z0-9-]+/g) ?? []);
      const supplemental: AcceptanceCriteria['criteria'] = [];
      const rejectedSupplemental: Array<{ id: string; reason: string }> = [];
      const draftIds = new Set(draftParsed.data.criteria.map((entry) => entry.id));
      for (let index = 0; index < review.supplementalCriteria.length; index += 1) {
        const entry = review.supplementalCriteria[index] as Record<string, unknown> | null;
        const id = typeof entry?.id === 'string' ? entry.id.slice(0, 40) : `#${index + 1}`;
        if (index >= 20) {
          rejectedSupplemental.push({ id, reason: '超过 20 条补充上限' });
          continue;
        }
        const parsed = AcceptanceCriterionSchema.safeParse(entry);
        if (!parsed.success) {
          rejectedSupplemental.push({
            id,
            reason: parsed.error.issues[0]?.message ?? '不符合 AcceptanceCriterionSchema v2',
          });
          continue;
        }
        if (parsed.data.requirementRefs.some((ref) => !planReqs.has(ref))) {
          rejectedSupplemental.push({ id, reason: '引用了计划中不存在的 REQ-*' });
          continue;
        }
        if (draftIds.has(parsed.data.id) || supplemental.some((item) => item.id === parsed.data.id)) {
          rejectedSupplemental.push({ id, reason: '与已有验收标准 ID 重复' });
          continue;
        }
        supplemental.push(parsed.data);
      }
      let frozen = false;
      if (supplemental.length > 0) {
        try {
          frozenCriteria = AcceptanceCriteriaSchema.parse({
            ...draftParsed.data,
            criteria: [...draftParsed.data.criteria, ...supplemental],
          });
          frozen = true;
        } catch (error) {
          rejectedSupplemental.push({
            id: '所有补充项',
            reason: error instanceof Error ? error.message.slice(0, 200) : '补充项导致冻结失败',
          });
        }
      }
      if (!frozen) {
        // Invalid reviewer additions must not block the valid draft contract.
        review.supplementalCriteria = [];
        try {
          frozenCriteria = AcceptanceCriteriaSchema.parse(draftParsed.data);
        } catch (error) {
          criteriaError =
            error instanceof Error ? `Design draft criteria failed to freeze: ${error.message.slice(0, 200)}` : 'Design draft criteria failed to freeze';
        }
      } else {
        review.supplementalCriteria = supplemental;
      }
      if (rejectedSupplemental.length > 0) {
        review.report = {
          ...(review.report ?? {}),
          rejectedSupplementalCriteria: rejectedSupplemental,
        };
      }
    }
    if (criteriaError) {
      criteriaError = `${criteriaError}; acceptance criteria were not frozen`;
    }
    if (!criteriaError && review.verdict === 'pass' && frozenCriteria) {
      const criteriaPath = path.join(this.artifactDir, 'design/frozen-acceptance-criteria.json');
      await mkdir(path.dirname(criteriaPath), { recursive: true });
      await writeJson(criteriaPath, frozenCriteria);
      this.frozenCriteria = frozenCriteria;
      this.frozenCriteriaSha256 = await hashFile(criteriaPath);
      this.designDraftCriteriaSha256 = await hashFile(
        path.join(this.spec.workspacePath, '.factory/acceptance-criteria.json')
      );
    }
    const finalCriteriaGate: GateResult = {
      id: 'AC-01',
      status: frozenCriteria && !criteriaError ? 'pass' : 'fail',
      detail: frozenCriteria && !criteriaError
        ? `冻结 ${frozenCriteria.criteria.length} 条与 REQ-* 追踪的验收标准，SHA-256 ${this.frozenCriteriaSha256?.slice(0, 12)}`
        : criteriaError || '验收标准未被独立审查并冻结',
      evidence: ['design/frozen-acceptance-criteria.json'],
    };
    const reviewReport = this.makeReviewReport('design', review);
    if (criteriaError) reviewReport.freezeError = criteriaError;
    if (this.frozenCriteriaSha256) reviewReport.frozenCriteriaSha256 = this.frozenCriteriaSha256;
    await writeJson(path.join(this.artifactDir, 'design-review.json'), reviewReport);

    const designDir = path.join(this.artifactDir, 'design');
    await mkdir(designDir, { recursive: true });
    await cp(
      path.join(this.spec.workspacePath, '.factory/plan.md'),
      path.join(designDir, 'plan.md')
    ).catch(() => {});
    if (frozenCriteria) await writeJson(path.join(designDir, 'acceptance-criteria.json'), frozenCriteria);

    const gates: GateResult[] = [
      {
        id: 'AF-05',
        status: ['swhi-plan', 'swhi-design'].every((skill) => this.skillsUsed.has(skill)) ? 'pass' : 'fail',
        detail: `Design 实际加载的技能：${[...this.skillsUsed].join(', ') || '无'}`,
        evidence: ['plan.md'],
      },
      {
        id: 'AF-08',
        status: review.sessionId ? 'pass' : 'fail',
        detail: `独立审查会话 ${review.sessionId ? '已记录' : '缺失'}`,
        evidence: ['design-review.json'],
      },
      ...validation.gates.filter((gate) => gate.id !== 'AC-01'),
      finalCriteriaGate,
      designReviewGate,
    ];
    const artifacts = [
      this.remember(await this.artifact('design_plan', path.join(designDir, 'plan.md'), 'text/markdown')),
      ...(frozenCriteria
        ? [this.remember(await this.artifact('acceptance_criteria', path.join(designDir, 'frozen-acceptance-criteria.json'), 'application/json'))]
        : []),
      this.remember(
        await this.artifact(
          'design_review',
          path.join(this.artifactDir, 'design-review.json'),
          'application/json'
        )
      ),
    ];

    const pass = gates.every((gate) => gate.status === 'pass');
    await this.emit([
      {
        type: pass ? 'stage.completed' : 'stage.failed',
        stage: 'design',
        message: pass ? 'Design 阶段通过' : 'Design 阶段存在失败门禁',
        payload: { gates: gates.map((gate) => ({ id: gate.id, status: gate.status })) },
      },
    ]);
    this.stages.push({
      stage: 'design',
      decision: pass ? 'pass' : 'fail',
      gates,
      evidence: [reviewReport],
      artifacts,
      reports: { designReview: reviewReport, frozenCriteriaSha256: this.frozenCriteriaSha256 },
      attempts,
      reworkReasons,
    });
    if (!pass) {
      this.scheduler.markFailed('design');
      throw new Error(`Design gate failed: ${gates.filter((g) => g.status !== 'pass').map((g) => g.id).join(', ')}`);
    }
    this.planHighlights = await readPlanAndDecisionHighlights(this.spec.workspacePath);
    const rawComplexity = await readJson<unknown>(
      path.join(this.spec.workspacePath, '.factory/complexity.json')
    ).catch(() => null);
    const complexity = parseDesignComplexity(rawComplexity);
    const refinedMode = refineModeFromDesign(this.mode, complexity, {
      coordinatorEnabled: this.config.coordinatorEnabled,
      maxSubagents: this.spec.budget.maxSubagents,
      benchmarkMode: this.config.benchmarkMode,
      forcedExecutionMode: this.config.forcedExecutionMode,
    });
    if (refinedMode !== this.mode) {
      this.mode = refinedMode;
      this.scheduler = new DagScheduler(
        createDefaultTaskGraph(this.mode, {
          acceptanceRefs: this.frozenCriteria?.criteria.map((c) => c.id) ?? [],
        })
      );
    }
    this.scheduler.markSucceeded('design', artifacts, this.designSessionId ?? undefined);
    await this.publishDesignPrototype();
    return this.stages[this.stages.length - 1]!;
  }

  /**
   * Builds and registers an isolated Design-stage prototype preview right after
   * Design passes so the user can inspect layout & interaction early while
   * Build and Ship run in the background. Strictly best-effort: never fails Design.
   */
  private async publishDesignPrototype(): Promise<void> {
    if (typeof this.callbacks.postPrototypePreview !== 'function') return;
    try {
      const proto = await buildPrototype(this.spec.workspacePath, this.artifactDir, this.spec, this.abort.signal);
      if (!proto.success || !proto.distSha256 || !proto.relativePath) {
        await this.emit([{
          type: 'phase.activity',
          stage: 'design',
          message: '设计阶段暂未生成可独立构建的预览原型，将直接进入完整实现阶段',
          payload: { prototypeBuilt: false },
        }]);
        return;
      }
      const manifestRaw = await readJson<{ name?: unknown }>(path.join(this.spec.workspacePath, 'app.manifest.json'));
      const title = typeof manifestRaw?.name === 'string' && manifestRaw.name.trim()
        ? manifestRaw.name.trim().slice(0, 80)
        : undefined;
      await this.callbacks.postPrototypePreview({
        relativePath: proto.relativePath,
        sha256: proto.distSha256,
        title,
      });
    } catch (error) {
      console.warn('[runner] design prototype preview skipped', error instanceof Error ? error.message : error);
    }
  }

  private frozenCriteriaPath(): string {
    return path.join(this.artifactDir, 'design/frozen-acceptance-criteria.json');
  }

  private frozenWorkerRoPaths(): string[] {
    if (
      this.mode === 'coordinator' ||
      Object.keys(this.workerBundles).length > 0 ||
      Object.keys(this.integrationReceipts).length > 0
    ) {
      return [path.join(this.artifactDir, 'workers')];
    }
    return [];
  }

  private async assertFrozenCriteria(): Promise<AcceptanceCriteria> {
    const frozenPath = this.frozenCriteriaPath();
    const actualHash = await hashFile(frozenPath).catch(() => '');
    if (!this.frozenCriteriaSha256 || actualHash !== this.frozenCriteriaSha256) {
      throw new Error('Frozen acceptance criteria changed or are missing');
    }
    const parsed = AcceptanceCriteriaSchema.safeParse(await readJson<unknown>(frozenPath));
    if (!parsed.success || parsed.data.jobId !== this.spec.jobId || parsed.data.requirementSha256 !== this.spec.requirementSha256) {
      throw new Error('Frozen acceptance criteria failed schema or Job binding validation');
    }
    if (this.designDraftCriteriaSha256) {
      const draftHash = await hashFile(path.join(this.spec.workspacePath, '.factory/acceptance-criteria.json')).catch(() => '');
      if (draftHash !== this.designDraftCriteriaSha256) {
        throw new Error('Build changed the Design acceptance criteria draft');
      }
    }
    this.frozenCriteria = parsed.data;
    return parsed.data;
  }

  private async buildPhase(): Promise<StageResult> {
    await this.emit([
      { type: 'stage.started', stage: 'build', message: 'Build · 实现业务、测试与构建', payload: {} },
    ]);
    const context: PromptContext = { spec: this.spec, artifactDir: this.artifactDir, phase: 'build' };
    const proposals = await this.prepareWorkers();
    this.scheduler.assertDependenciesSucceeded('build');
    this.scheduler.markRunning('build');
    if (this.mode === 'direct' && !this.buildSessionId && !this.escalated) {
      this.buildSessionId = this.designSessionId;
    }
    const prompt = (await renderPrompt('build.md', buildVariables(context))) + executionContext(context) + proposals;
    let run = await this.runAgentPhase(prompt, {
      sessionId: this.buildSessionId,
      phase: 'build',
      label: 'build',
      roPaths: [this.frozenCriteriaPath(), ...this.frozenWorkerRoPaths()],
    });
    this.buildSessionId = run.sessionId;

    await this.assertFrozenCriteria();
    await prepareFormalManifest(this.spec.workspacePath, this.spec, this.artifactDir);
    let attempts = 1;
    const reworkReasons: string[] = [];
    let staticCheck = await staticValidateBuild(this.spec.workspacePath, this.spec, this.config.referencesRoot);
    let unitTests = await runUnitTests(this.spec.workspacePath, this.artifactDir, this.abort.signal);
    let build = await buildApp(this.spec.workspacePath, this.artifactDir, this.spec, this.abort.signal);

    const needsRework = () =>
      !build.success || !staticCheck.gates.every((gate) => gate.status === 'pass') || !unitTests.success;
    while (needsRework()) {
      attempts += 1;
      const issues: string[] = [];
      if (!build.success) issues.push(`可信构建失败：${String(build.report.error ?? '').slice(0, 300)}`);
      if (!unitTests.success) {
        const failures = Array.isArray(unitTests.summary.failures)
          ? (unitTests.summary.failures as Array<{ title?: string; message?: string }>)
          : [];
        if (failures.length > 0) {
          issues.push(
            ...failures.map((failure) =>
              `单元测试失败：${String(failure.title ?? '').slice(0, 160)} — ${String(failure.message ?? '').slice(0, 600)}`
            )
          );
        } else {
          issues.push('单元测试未通过');
        }
      }
      issues.push(...staticCheck.issues);
      reworkReasons.push(...issues);
      await this.emit([
        {
          type: 'job.rework',
          stage: 'build',
          message: '构建门禁未通过，自动返工',
          payload: { issues: issues.slice(0, 6) },
        },
      ]);
      const plan = await this.repairPlan('build-gates', issues, this.buildSessionId);
      run = await this.runAgentPhase(
        plan.promptPrefix +
          `The trusted build checks failed. Fix the source and tests, then finish.\n` +
          compactIssues(issues),
        { sessionId: plan.sessionId, phase: 'build', label: 'build-rework', roPaths: [this.frozenCriteriaPath(), ...this.frozenWorkerRoPaths()] }
      );
      await this.assertFrozenCriteria();
      await prepareFormalManifest(this.spec.workspacePath, this.spec, this.artifactDir);
      staticCheck = await staticValidateBuild(this.spec.workspacePath, this.spec, this.config.referencesRoot);
      unitTests = await runUnitTests(this.spec.workspacePath, this.artifactDir, this.abort.signal);
      build = await buildApp(this.spec.workspacePath, this.artifactDir, this.spec, this.abort.signal);
    }

    const sourceDir = path.join(this.artifactDir, 'source');
    await snapshotSource(this.spec.workspacePath, sourceDir);
    const manifestPath = path.join(this.artifactDir, 'app.manifest.json');
    const manifestSha256 = await hashFile(manifestPath);

    await this.syncReviewInputs();
    let review = await this.reviewBuildCode();
    await this.emit([
      {
        type: 'review.completed',
        stage: 'build',
        message: review.verdict === 'pass' ? '独立代码审查通过' : '独立代码审查未通过',
        payload: { findings: review.findings.length },
      },
    ]);
    let reviewAttempts = 0;
    while (review.verdict !== 'pass') {
      reviewAttempts += 1;
      const plan = await this.repairPlan('build-review', review.findings.map((finding) => finding.id + ': ' + finding.summary), this.buildSessionId);
      await this.runAgentPhase(
        plan.promptPrefix +
          'An independent code reviewer rejected the implementation. Address every blocker and major finding in source/tests. Do not change dependencies, manifest identity, or frozen acceptance criteria.\n' +
          compactIssues(review.findings.map((finding) => `[${finding.severity}] ${finding.summary}`)),
        { sessionId: plan.sessionId, phase: 'build', label: 'build-review-rework', roPaths: [this.frozenCriteriaPath(), ...this.frozenWorkerRoPaths()] }
      );
      await this.assertFrozenCriteria();
      await prepareFormalManifest(this.spec.workspacePath, this.spec, this.artifactDir);
      staticCheck = await staticValidateBuild(this.spec.workspacePath, this.spec, this.config.referencesRoot);
      unitTests = await runUnitTests(this.spec.workspacePath, this.artifactDir, this.abort.signal);
      build = await buildApp(this.spec.workspacePath, this.artifactDir, this.spec, this.abort.signal);
      while (needsRework()) {
        const repairIssues: string[] = [];
        if (!build.success) repairIssues.push(`可信构建失败：${String(build.report.error ?? '').slice(0, 300)}`);
        if (!unitTests.success) repairIssues.push('单元测试未通过');
        repairIssues.push(...staticCheck.issues);
        const fixPlan = await this.repairPlan('build-review-gates', repairIssues, this.buildSessionId);
        await this.runAgentPhase(
          fixPlan.promptPrefix +
            'The code-review fixes introduced build, test, or static check failures. Repair only these issues, then finish.\n' +
            compactIssues(repairIssues),
          { sessionId: fixPlan.sessionId, phase: 'build', label: 'build-review-static-fix', roPaths: [this.frozenCriteriaPath(), ...this.frozenWorkerRoPaths()] }
        );
        await this.assertFrozenCriteria();
        await prepareFormalManifest(this.spec.workspacePath, this.spec, this.artifactDir);
        staticCheck = await staticValidateBuild(this.spec.workspacePath, this.spec, this.config.referencesRoot);
        unitTests = await runUnitTests(this.spec.workspacePath, this.artifactDir, this.abort.signal);
        build = await buildApp(this.spec.workspacePath, this.artifactDir, this.spec, this.abort.signal);
      }
      await snapshotSource(this.spec.workspacePath, sourceDir);
      await this.syncReviewInputs();
      review = await this.reviewBuildCode();
      await this.emit([
        {
          type: 'review.completed',
          stage: 'build',
          message: review.verdict === 'pass' ? '独立代码审查通过' : '独立代码审查仍未通过',
          payload: { findings: review.findings.length, attempt: reviewAttempts + 1 },
        },
      ]);
    }

    const reviewReport = this.makeReviewReport('build', review);
    await writeJson(path.join(this.artifactDir, 'code-review.json'), reviewReport);

    const buildReport = {
      ...(build.report as Record<string, unknown>),
      manifestSha256,
    };
    await writeJson(path.join(this.artifactDir, 'build-report.json'), buildReport);

    const buildGates: GateResult[] = this.buildGateSet(
      staticCheck,
      unitTests,
      build,
      review,
      manifestSha256
    );

    const artifacts = await this.buildArtifactList(manifestPath);

    const pass = buildGates.every((gate) => gate.status === 'pass');
    await this.emit([
      {
        type: pass ? 'build.completed' : 'stage.failed',
        stage: 'build',
        message: pass ? 'Build 阶段通过' : 'Build 阶段存在失败门禁',
        payload: { gates: buildGates.map((gate) => ({ id: gate.id, status: gate.status })) },
      },
    ]);
    this.stages.push({
      stage: 'build',
      decision: pass ? 'pass' : 'fail',
      gates: buildGates,
      evidence: [buildReport, reviewReport],
      artifacts,
      reports: { buildReport: { ...buildReport }, codeReview: reviewReport, unitTests: unitTests.summary },
      attempts,
      reworkReasons,
    });
    if (!pass) {
      this.scheduler.markFailed('build');
      throw new Error(
        `Build gate failed: ${buildGates.filter((g) => g.status !== 'pass').map((g) => g.id).join(', ')}`
      );
    }
    if (Object.keys(this.integrationReceipts).length > 0) {
      this.integrationReceipts = markIntegrationConflictsResolved(this.integrationReceipts);
    }
    this.scheduler.markSucceeded('build', artifacts, this.buildSessionId ?? undefined);
    return this.stages[this.stages.length - 1]!;
  }

  private buildGateSet(
    staticCheck: Awaited<ReturnType<typeof staticValidateBuild>>,
    unitTests: Awaited<ReturnType<typeof runUnitTests>>,
    build: Awaited<ReturnType<typeof buildApp>>,
    review: ReviewResult,
    manifestSha256: string
  ): GateResult[] {
    const distSha256 = (build.report as { distSha256?: string }).distSha256 ?? null;
    return [
      ...staticCheck.gates.filter((gate) => gate.id !== 'BUILD-04'),
      {
        id: 'AF-15',
        status: this.skillsUsed.has('swhi-build') ? 'pass' : 'fail',
        detail: this.skillsUsed.has('swhi-build')
          ? 'Build 工作流技能已由 DSH 成功加载'
          : 'Build 未成功加载 swhi-build',
        evidence: ['dsh-session-events'],
      },
      {
        id: 'BUILD-02',
        status: build.success && Boolean(distSha256) ? 'pass' : 'fail',
        detail: build.success
          ? `可信构建成功，dist=${distSha256?.slice(0, 12)}…`
          : `可信构建失败：${String(build.report.error ?? '').slice(0, 200)}`,
        evidence: ['build-report.json'],
      },
      {
        id: 'BUILD-03',
        status: unitTests.success ? 'pass' : 'fail',
        detail: unitTests.success ? '隔离单元测试通过' : '隔离单元测试失败',
        evidence: ['unit-tests.json'],
      },
      {
        id: 'BUILD-04',
        status: manifestSha256 && staticCheck.gates.find((gate) => gate.id === 'BUILD-04')?.status === 'pass' ? 'pass' : 'fail',
        detail: '正式 Manifest 摘要与源码、制品绑定',
        evidence: ['app.manifest.json'],
      },
      {
        id: 'CODE-REVIEW',
        status: review.verdict === 'pass' ? 'pass' : 'fail',
        detail:
          review.verdict === 'pass'
            ? review.notes || '独立代码审查通过'
            : review.notes || '独立代码审查未通过，请查看审查报告',
        evidence: ['code-review.json'],
      },
    ];
  }

  private async reviewBuildCode(): Promise<ReviewResult> {
    return this.reviewStage('build', 'review-code.md', [
      'src',
      'tests',
      'package.json',
      'package-lock.json',
      'app.manifest.json',
      '.factory/ENGINEERING.md',
      '.factory/plan.md',
      '.factory/acceptance-criteria.json',
      '.factory/design-decisions.md',
      '.factory/build-report.json',
    ]);
  }

  private async buildArtifactList(manifestPath: string): Promise<ArtifactRef[]> {
    const sourceDir = path.join(this.artifactDir, 'source');
    return [
      this.remember(await this.artifact('source_snapshot', sourceDir, 'inode/directory')),
      this.remember(await this.artifact('app_manifest', manifestPath, 'application/json')),
      this.remember(
        await this.artifact('build_report', path.join(this.artifactDir, 'build-report.json'), 'application/json')
      ),
      this.remember(
        await this.artifact('code_review', path.join(this.artifactDir, 'code-review.json'), 'application/json')
      ),
      this.remember(await this.artifact('dist', path.join(this.artifactDir, 'dist'), 'inode/directory')),
    ];
  }

  private async syncReviewInputs(): Promise<void> {
    // The trusted build report lives in the artifact dir; the independent code
    // review reads a bounded workspace input copy.
    await mkdir(path.join(this.spec.workspacePath, '.factory'), { recursive: true });
    await copyFile(
      path.join(this.artifactDir, 'build-report.json'),
      path.join(this.spec.workspacePath, '.factory/build-report.json')
    ).catch(() => {});
  }

  private acceptanceFailures(
    acceptance: Awaited<ReturnType<JobRuntime['runAcceptance']>>,
    staticCheck: Awaited<ReturnType<typeof staticValidateBuild>>
  ): string[] {
    const issues: string[] = [];
    if (staticCheck.gates.some((gate) => gate.status !== 'pass')) issues.push(...staticCheck.issues);
    if (!acceptance.allQaPassed) {
      for (const report of acceptance.validQa) {
        for (const entry of report.results) {
          if (entry.status === 'fail') issues.push(`${report.engine} ${entry.id}: ${entry.detail}`);
        }
      }
      if (acceptance.validQa.length !== 2) issues.push(`QA 未在两个浏览器完成（${acceptance.validQa.length}/2）`);
    }
    if (acceptance.allQaPassed) {
      if (!acceptance.visual.skillLoaded) issues.push('视觉 Reviewer 未实际加载 swhi-review');
      if (!acceptance.allScreenshotsViewed) issues.push('视觉 Reviewer 未逐一查看所有 QA 截图');
      if (acceptance.visual.verdict !== 'pass') {
        const findings =
          (acceptance.visual.report?.findings as Array<{ severity?: string; summary?: string }> | undefined) ?? [];
        const blocking = findings
          .filter((finding) => finding.severity === 'blocker' || finding.severity === 'major')
          .map((finding) => `视觉审查 ${finding.severity}: ${finding.summary ?? ''}`);
        issues.push(...blocking);
        if (blocking.length === 0) issues.push(`视觉审查未通过：${acceptance.visual.detail}`);
      }
    }
    return [...new Set(issues.map((issue) => issue.slice(0, 500)))].slice(0, 24);
  }

  /**
   * Ship acceptance failures are fed back into the same Build session. The
   * frozen criteria and manifest identity stay untouched; the build evidence on
   * disk is refreshed so the trusted service checks the final candidate.
   */
  private async repairBuildAfterShip(
    failures: string[],
    round: number,
    promptPrefix = ''
  ): Promise<{
    build: Awaited<ReturnType<typeof buildApp>>;
    staticCheck: Awaited<ReturnType<typeof staticValidateBuild>>;
    unitTests: Awaited<ReturnType<typeof runUnitTests>>;
    blocking: string[];
  }> {
    const blocking: string[] = [];
    await this.runAgentPhase(
      promptPrefix +
        `Ship acceptance failed. Repair ONLY the affected product behavior in the existing React source and tests. Do not change dependencies, the manifest identity, or either acceptance-criteria file. Do not create a new prototype.\n\n` +
        compactIssues(failures) +
        `\n\nImplement the fixes in src/ and tests/, then stop. The host will run tests and build once.`,
      {
        sessionId: this.buildSessionId,
        phase: 'build',
        label: `ship-rework-${round}`,
        roPaths: [this.frozenCriteriaPath(), ...this.frozenWorkerRoPaths()],
      }
    );
    await this.assertFrozenCriteria();
    await prepareFormalManifest(this.spec.workspacePath, this.spec, this.artifactDir);
    let staticCheck = await staticValidateBuild(this.spec.workspacePath, this.spec, this.config.referencesRoot);
    let unitTests = await runUnitTests(this.spec.workspacePath, this.artifactDir, this.abort.signal);
    let build = await buildApp(this.spec.workspacePath, this.artifactDir, this.spec, this.abort.signal);
    while (!staticCheck.gates.every((gate) => gate.status === 'pass') || !unitTests.success || !build.success) {
      const repairIssues: string[] = [];
      if (!build.success) repairIssues.push(`可信构建失败：${String(build.report.error ?? '').slice(0, 300)}`);
      if (!unitTests.success) {
        const unitFailures = Array.isArray(unitTests.summary.failures)
          ? (unitTests.summary.failures as Array<{ title?: string; message?: string }>)
          : [];
        if (unitFailures.length > 0) {
          repairIssues.push(
            ...unitFailures.map((failure) =>
              `单元测试失败：${String(failure.title ?? '').slice(0, 160)} — ${String(failure.message ?? '').slice(0, 600)}`
            )
          );
        } else {
          repairIssues.push('单元测试未通过');
        }
      }
      repairIssues.push(...staticCheck.issues);
      await this.emit([{
        type: 'job.rework',
        stage: 'ship',
        message: 'Ship 返工后存在构建或测试问题，自动继续修复',
        payload: { issues: repairIssues.slice(0, 6) },
      }]);
      const plan = await this.repairPlan('ship-build-gates', repairIssues, this.buildSessionId);
      await this.runAgentPhase(
        plan.promptPrefix +
          'The Ship repair introduced build, unit-test, or static check failures. Fix only these issues in src/ and tests/, then finish.\n' +
          compactIssues(repairIssues),
        { sessionId: plan.sessionId, phase: 'build', label: `ship-rework-build-fix-${round}`, roPaths: [this.frozenCriteriaPath(), ...this.frozenWorkerRoPaths()] }
      );
      await this.assertFrozenCriteria();
      await prepareFormalManifest(this.spec.workspacePath, this.spec, this.artifactDir);
      staticCheck = await staticValidateBuild(this.spec.workspacePath, this.spec, this.config.referencesRoot);
      unitTests = await runUnitTests(this.spec.workspacePath, this.artifactDir, this.abort.signal);
      build = await buildApp(this.spec.workspacePath, this.artifactDir, this.spec, this.abort.signal);
    }

    const sourceDir = path.join(this.artifactDir, 'source');
    await snapshotSource(this.spec.workspacePath, sourceDir);
    const manifestPath = path.join(this.artifactDir, 'app.manifest.json');
    const manifestSha256 = await hashFile(manifestPath);
    let buildReport = { ...(build.report as Record<string, unknown>), manifestSha256 };
    await writeJson(path.join(this.artifactDir, 'build-report.json'), buildReport);

    await this.syncReviewInputs();
    let review = await this.reviewBuildCode();
    while (review.verdict !== 'pass') {
      const reviewPlan = await this.repairPlan('ship-review', review.findings.map((finding) => finding.id + ': ' + finding.summary), this.buildSessionId);
      await this.runAgentPhase(
        reviewPlan.promptPrefix +
          `An independent code review rejected the Ship repair. Address every blocker and major finding in source/tests. Do not change dependencies, manifest identity, or frozen acceptance criteria.\n` +
          compactIssues(review.findings.map((finding) => `[${finding.severity}] ${finding.summary}`)),
        {
          sessionId: reviewPlan.sessionId,
          phase: 'build',
          label: 'ship-rework-review',
          roPaths: [this.frozenCriteriaPath(), ...this.frozenWorkerRoPaths()],
        }
      );
      await this.assertFrozenCriteria();
      await prepareFormalManifest(this.spec.workspacePath, this.spec, this.artifactDir);
      staticCheck = await staticValidateBuild(this.spec.workspacePath, this.spec, this.config.referencesRoot);
      unitTests = await runUnitTests(this.spec.workspacePath, this.artifactDir, this.abort.signal);
      build = await buildApp(this.spec.workspacePath, this.artifactDir, this.spec, this.abort.signal);
      if (!staticCheck.gates.every((gate) => gate.status === 'pass') || !unitTests.success || !build.success) {
        blocking.push('返工后代码审查修复未能通过可信构建检查');
        break;
      }
      await snapshotSource(this.spec.workspacePath, sourceDir);
      buildReport = { ...(build.report as Record<string, unknown>), manifestSha256: await hashFile(manifestPath) };
      await writeJson(path.join(this.artifactDir, 'build-report.json'), buildReport);
      await this.syncReviewInputs();
      review = await this.reviewBuildCode();
    }

    const reviewReport = this.makeReviewReport('build', review);
    await writeJson(path.join(this.artifactDir, 'code-review.json'), reviewReport);
    const gates = this.buildGateSet(staticCheck, unitTests, build, review, manifestSha256);
    const artifacts = await this.buildArtifactList(manifestPath);
    const buildStage = this.stages.find((stage) => stage.stage === 'build');
    if (buildStage) {
      buildStage.gates = gates;
      buildStage.decision = gates.every((gate) => gate.status === 'pass') ? 'pass' : 'fail';
      buildStage.evidence = [buildReport, reviewReport];
      buildStage.reports = {
        ...buildStage.reports,
        buildReport,
        codeReview: reviewReport,
        unitTests: unitTests.summary,
      };
      buildStage.artifacts = artifacts;
      buildStage.attempts += 1;
      buildStage.reworkReasons.push(...failures.slice(0, 6));
    }
    if (review.verdict !== 'pass') blocking.push('Ship 返工后的独立代码审查未通过');
    return { build, staticCheck, unitTests, blocking };
  }

  private async runAcceptance(
    build: Awaited<ReturnType<typeof buildApp>>
  ): Promise<{
    qa: Awaited<ReturnType<typeof runHiddenQa>>;
    visual: Awaited<ReturnType<typeof runVisualReview>>;
    validQa: QaReportLike[];
    allQaPassed: boolean;
    visualAccepted: boolean;
    allScreenshotsViewed: boolean;
    visualAdvisories: string[];
  }> {
    const criteria = await this.assertFrozenCriteria();
    const distSha256 = String((build.report as { distSha256?: string }).distSha256 ?? '');
    const qa = await runHiddenQa({
      distPath: path.join(this.artifactDir, 'dist'),
      artifactDir: this.artifactDir,
      spec: this.spec,
      criteria,
      headless: this.config.headless,
      distSha256,
      signal: this.abort.signal,
    });
    await this.assertFrozenCriteria();
    if (qa.reports.length === 2) {
      const passed = criteria.criteria.filter((criterion) =>
        qa.reports.every((report) => report.results.some((entry) => entry.id === criterion.id && entry.status === 'pass'))
      ).length;
      this.lastAcceptancePassed = passed;
      this.lastAcceptanceTotal = criteria.criteria.length;
      await this.emit([{
        type: 'test.completed', stage: 'ship', message: '当前构建已完成双浏览器验收',
        payload: { acceptancePassed: passed, acceptanceTotal: criteria.criteria.length },
      }]);
    }
    const validQa = qa.reports;
    const allQaPassed = validQa.length === 2 && validQa.every((report) => report.failed === 0);
    if (!allQaPassed) {
      await this.emit([{
        type: 'phase.activity',
        stage: 'ship',
        message: '功能验收存在失败项，已跳过本轮昂贵的视觉审查并直接进入修复',
        payload: { qaReports: validQa.length },
      }]);
      return {
        qa,
        visual: {
          verdict: 'fail',
          detail: '功能验收未通过，本轮未触发多模态视觉审查',
          report: null,
          skillLoaded: true,
        } as Awaited<ReturnType<typeof runVisualReview>>,
        validQa,
        allQaPassed: false,
        visualAccepted: false,
        allScreenshotsViewed: false,
        visualAdvisories: [],
      };
    }
    const screenshots: VisualScreenshotInput[] = qa.screenshots.map((shot) => ({
      id: shot.id,
      relativePath: shot.relativePath,
      theme: shot.theme,
      viewport: shot.viewport,
      scale: shot.scale,
      variant: shot.variant,
    }));
    await this.emit([
      {
        type: 'visual.completed',
        stage: 'ship',
        message: '功能验收已通过，启动独立多模态视觉审查',
        payload: { screenshots: screenshots.length },
      },
    ]);
    this.ensureActive();
    const visualRoute = this.modelRouter.resolve('visual');
    const executeVisual = () =>
      runVisualReview({
        sandboxRoot: path.join(this.spec.dshHome, 'visual-review'),
        skillsRoot: this.spec.skillsRoot,
        provider: visualRoute.provider,
        model: visualRoute.model,
        modelBaseUrl: visualRoute.baseUrl,
        requestTimeoutMs: this.config.requestTimeoutMs,
        apiKey: visualRoute.apiKey,
        artifactDir: this.artifactDir,
        screenshots,
        requirement: resolveEffectiveRequirementText(this.spec),
        acceptanceCriteria: criteria.criteria.map((criterion) => `${criterion.id}: ${criterion.statement}`),
        signal: this.abort.signal,
        onMetrics: (fields) => this.metric({ ...fields, phase: 'visual-review' }),
        onNotification: (notification) => {
          if (this.resourceBudget.record(notification)) this.stopForBudget();
          this.onNotification(notification, 'visual-review', visualRoute.model);
        },
      });
    let visual = await executeVisual();
    this.ensureActive();
    const checkViewed = (v: typeof visual) => {
      const viewedIds = new Set(
        (v.report?.reviewer as { viewedScreenshots?: string[] } | undefined)?.viewedScreenshots ?? []
      );
      return screenshots.length > 0 && screenshots.every((shot) => viewedIds.has(shot.id));
    };
    // Retry visual reviewer once directly when it only missed reviewer protocol
    // (swhi-review skill or viewedScreenshots IDs) without finding real visual blockers.
    const initialFindings =
      (visual.report?.findings as Array<{ severity?: string; summary?: string }> | undefined) ?? [];
    const initialBlocking = initialFindings.some(
      (finding) => finding.severity === 'blocker' || finding.severity === 'major'
    );
    if (visual.verdict === 'pass' && !initialBlocking && (!visual.skillLoaded || !checkViewed(visual))) {
      await this.emit([{
        type: 'phase.activity',
        stage: 'ship',
        message: '视觉审查未完整回传协议字段，正在自动重试一次独立视觉审查',
        payload: { skillLoaded: visual.skillLoaded, allViewed: checkViewed(visual) },
      }]);
      visual = await executeVisual();
      this.ensureActive();
    }
    if (visual.report) {
      await writeJson(path.join(this.artifactDir, 'visual-report.json'), visual.report);
    }
    const visualFindings =
      (visual.report?.findings as Array<{ severity?: string; summary?: string }> | undefined) ?? [];
    const visualBlocking = visualFindings.some((finding) => finding.severity === 'blocker' || finding.severity === 'major');
    const visualAdvisories = visualFindings
      .filter((finding) => finding.severity === 'major' || finding.severity === 'minor')
      .map((finding) => finding.summary ?? '')
      .filter(Boolean);
    const allScreenshotsViewed = checkViewed(visual);
    const visualAccepted = allQaPassed && visual.verdict === 'pass' && visual.skillLoaded && allScreenshotsViewed && !visualBlocking;
    return {
      qa,
      visual,
      validQa,
      allQaPassed,
      visualAccepted,
      allScreenshotsViewed,
      visualAdvisories,
    };
  }

  private async shipPhase(): Promise<StageResult> {
    await this.emit([
      { type: 'stage.started', stage: 'ship', message: 'Ship · 真实浏览器验收与视觉审查', payload: {} },
    ]);
    this.scheduler.assertDependenciesSucceeded('ship');
    this.scheduler.markRunning('ship');
    let build: Awaited<ReturnType<typeof buildApp>> | null = null;
    let acceptance: Awaited<ReturnType<JobRuntime['runAcceptance']>> | null = null;
    const reworkReasons: string[] = [];
    let attempts = 1;
    await this.assertFrozenCriteria();
    build = await buildApp(this.spec.workspacePath, this.artifactDir, this.spec, this.abort.signal);
    if (!build.success) throw new Error(`Ship verification build failed: ${String(build.report.error ?? '').slice(0, 300)}`);
    // Ship rebuilds the immutable candidate. Point the retained Build report at
    // this exact dist so the trusted service's digest comparison uses the final
    // artifact, not the previous Build-phase rebuild.
    {
      const manifestPath = path.join(this.artifactDir, 'app.manifest.json');
      const finalBuildReport = {
        ...(build.report as Record<string, unknown>),
        manifestSha256: await hashFile(manifestPath).catch(() => null),
      };
      await writeJson(path.join(this.artifactDir, 'build-report.json'), finalBuildReport);
      const buildStage = this.stages.find((stage) => stage.stage === 'build');
      if (buildStage) buildStage.reports = { ...buildStage.reports, buildReport: finalBuildReport };
    }
    let finalStaticCheck = await staticValidateBuild(this.spec.workspacePath, this.spec, this.config.referencesRoot);
    acceptance = await this.runAcceptance(build);

    let blocking: string[] = [];
    let failures = [...new Set([...this.acceptanceFailures(acceptance, finalStaticCheck), ...blocking])];
    while (failures.length > 0) {
      const round = attempts;
      await this.emit([
        {
          type: 'job.rework',
          stage: 'ship',
          message: `Ship 验收未通过，保留失败证据并自动回到 Build 修复（第 ${round} 轮）`,
          payload: { issues: failures.slice(0, 8) },
        },
      ]);
      const shipRepairPlan = await this.repairPlan('ship-acceptance', failures, this.buildSessionId);
      this.buildSessionId = shipRepairPlan.sessionId;
      this.buildDirty = true;
      this.scheduler.reopenTask('build');
      this.scheduler.markRunning('build');
      await this.writeCheckpoint();
      const repaired = await this.repairBuildAfterShip(failures, round, shipRepairPlan.promptPrefix);
      this.buildDirty = repaired.blocking.length > 0;
      if (!this.buildDirty) {
        this.scheduler.markSucceeded('build');
        this.scheduler.markRunning('ship');
      }
      await this.writeCheckpoint();
      attempts += 1;
      blocking = repaired.blocking;
      finalStaticCheck = repaired.staticCheck;
      if (!repaired.build.success) {
        throw new Error(`Ship repair build failed: ${String(repaired.build.report.error ?? '').slice(0, 300)}`);
      }
      build = repaired.build;
      acceptance = await this.runAcceptance(build);
      failures = [...new Set([...this.acceptanceFailures(acceptance, finalStaticCheck), ...blocking])]
        .slice(0, 24);
    }
    reworkReasons.push(...new Set(failures));
    if (failures.length > 0) {
      await this.emit([
        {
          type: 'job.rework',
          stage: 'ship',
          message: 'Ship 验收在自动返工后仍未通过，保留失败证据并拒绝晋级',
          payload: { issues: failures.slice(0, 8) },
        },
      ]);
    }

    if (!build || !acceptance) {
      throw new Error('Ship acceptance did not run');
    }
    const { qa, visual, validQa, visualAccepted, allScreenshotsViewed, visualAdvisories } = acceptance;
    const distSha256 = String((build.report as { distSha256?: string }).distSha256 ?? '');

    const baseShipGates: GateResult[] = [
      ...qa.gates,
      {
        id: 'SHIP-STATIC',
        status: finalStaticCheck.gates.every((gate) => gate.status === 'pass') ? 'pass' : 'fail',
        detail: finalStaticCheck.issues.slice(0, 4).join('；') || 'Ship 前静态复核通过',
        evidence: ['source/', 'app.manifest.json'],
      },
      {
        id: 'VIS-01',
        status: visualAccepted ? 'pass' : 'fail',
        detail: visualAccepted
          ? visual.detail
          : `${visual.detail}; allViewed=${allScreenshotsViewed}; findings=${visualAdvisories.slice(0, 3).join(' | ') || 'none'}`,
        evidence: ['visual-report.json'],
      },
    ];
    const shipEvidence = await verifyAndRenderShipEvidence({
      jobId: this.spec.jobId,
      appId: this.spec.appId,
      version: this.spec.version,
      officialOrigin: this.spec.officialOrigin,
      previewOrigin: this.spec.previewOrigin,
      requirementSha256: this.spec.requirementSha256,
      artifactDir: this.artifactDir,
      sourceSha256: build.report.sourceSha256,
      manifestSha256: build.report.manifestSha256,
      distSha256: build.report.distSha256,
      priorGates: [...this.stages.flatMap((stage) => stage.gates), ...baseShipGates],
      qaReports: validQa,
      visualReportPresent: Boolean(visual.report),
      failures: [...failures, ...baseShipGates.filter((gate) => gate.status !== 'pass').map((gate) => gate.detail)],
      generatedAt: nowIso(),
    });
    const shipEvidencePath = shipEvidence.summaryPath;
    const gates: GateResult[] = [...baseShipGates, shipEvidence.gate];

    const artifactList = [
      this.remember(await this.artifact('dist', path.join(this.artifactDir, 'dist'), 'inode/directory')),
      this.remember(
        await this.artifact(
          'screenshots',
          path.join(this.artifactDir, 'screenshots'),
          'inode/directory'
        )
      ),
      this.remember(
        await this.artifact(
          'build_report',
          path.join(this.artifactDir, 'build-report.json'),
          'application/json'
        )
      ),
      ...validQa.map((report) =>
        this.remember({
          kind: 'qa_report',
          sha256: '',
          size: 0,
          relativePath: `jobs/${this.spec.jobId}/qa-report-${report.engine}.json`,
          mediaType: 'application/json',
        })
      ),
      ...(visual.report
        ? [
            this.remember(
              await this.artifact(
                'visual_report',
                path.join(this.artifactDir, 'visual-report.json'),
                'application/json'
              )
            ),
          ]
        : []),
      this.remember(await this.artifact('job_log', shipEvidencePath, 'text/markdown')),
    ];
    for (const artifact of artifactList) {
      if (artifact.kind === 'qa_report') {
        const absolute = path.join(this.spec.artifactRoot, artifact.relativePath);
        artifact.sha256 = await hashFile(absolute);
        artifact.size = (await stat(absolute)).size;
        this.allArtifacts.set(`${artifact.kind}:${artifact.relativePath}`, artifact);
      }
    }

    const releaseReport = {
      schemaVersion: 1,
      appId: this.spec.appId,
      version: this.spec.version,
      origin: this.spec.officialOrigin,
      manifestSha256: (build.report as { manifestSha256?: string }).manifestSha256 ?? '',
      sourceSha256: (build.report as { sourceSha256?: string }).sourceSha256 ?? '',
      artifactSha256: distSha256,
      gates: {
        design: this.stages[0]?.gates ?? [],
        build: this.stages[1]?.gates ?? [],
        ship: gates,
      },
      decision:
        failures.length === 0 &&
        gates.every((gate) => gate.status === 'pass') &&
        this.stages.every((stage) => stage.gates.every((gate) => gate.status === 'pass'))
          ? 'approved'
          : 'rejected',
      generatedAt: nowIso(),
    };
    await writeJson(path.join(this.artifactDir, 'release-report.json'), releaseReport);
    artifactList.push(
      this.remember(
        await this.artifact(
          'app_manifest',
          path.join(this.artifactDir, 'app.manifest.json'),
          'application/json'
        )
      ),
      this.remember(
        await this.artifact(
          'release_report',
          path.join(this.artifactDir, 'release-report.json'),
          'application/json'
        )
      )
    );

    const decision = releaseReport.decision === 'approved' ? 'pass' : 'fail';
    await this.emit([
      {
        type: 'test.completed',
        stage: 'ship',
        message: qa.summary,
        payload: {
          reports: validQa.map((report) => ({ engine: report.engine, failed: report.failed })),
        },
      },
      {
        type: decision === 'pass' ? 'stage.completed' : 'stage.failed',
        stage: 'ship',
        message: decision === 'pass' ? 'Ship 阶段通过，候选可安装' : 'Ship 阶段未通过',
        payload: { gates: gates.map((gate) => ({ id: gate.id, status: gate.status })) },
      },
    ]);
    this.stages.push({
      stage: 'ship',
      decision,
      gates,
      evidence: [releaseReport, visual.report].filter(Boolean),
      artifacts: artifactList,
      reports: {
        qaReports: validQa,
        visualReport: visual.report,
        releaseReport,
      },
      attempts,
      reworkReasons,
    });
    if (decision === 'pass') this.scheduler.markSucceeded('ship', artifactList);
    else this.scheduler.markFailed('ship');
    return this.stages[this.stages.length - 1]!;
  }

  private completionForService(completion: RunnerCompletion): Promise<RunnerCompletion> {
    return sanitizeCompletionForService(this.spec.artifactRoot, completion);
  }

  async run(): Promise<void> {
    await mkdir(this.artifactDir, { recursive: true });
    const deadline = this.spec.budget.deadlineAt;
    const deadlineTimer = deadline ? setTimeout(() => {
      this.abort.abort('deadline_exceeded');
    }, Math.max(0, Date.parse(deadline) - Date.now())) : undefined;
    deadlineTimer?.unref();

    let completion: RunnerCompletion;
    try {
      this.ensureActive();
      await this.prepareOrRestore();
      this.checkpointReady = true;
      this.activeStage = this.stages.some((stage) => stage.stage === 'build') ? 'ship'
        : this.stages.some((stage) => stage.stage === 'design') ? 'build' : 'design';
      await mkdir(path.join(this.spec.dshHome, 'tmp'), { recursive: true });
      const patch = path.join(this.artifactDir, 'factory.patch.yml');
      const existingPatch = await readFile(patch, 'utf8');
      if (!existingPatch.includes('- id: tool-subagent\n')) {
        const disabled = ['tool-subagent', 'tool-subagent-fork', 'tool-subagent-control', 'tool-agent-team', 'tool-plugin-manager', 'tool-cordis'];
        await writeFile(patch, existingPatch + '\n' + disabled.map((id) => '- id: ' + id + '\n  disabled: true\n').join(''));
      }
      await mkdir(path.dirname(this.checkpointPath()), { recursive: true });
      this.metric({ kind: 'start', resume: Boolean(this.spec.resume), requirementSha256: this.spec.requirementSha256 });
      await this.writeCheckpoint();
      if (!this.stages.some((stage) => stage.stage === 'design')) {
        await this.timedStage('design', () => this.designPhase());
        await this.writeCheckpoint();
      }
      this.activeStage = 'build';
      if (!this.stages.some((stage) => stage.stage === 'build')) {
        await this.timedStage('build', () => this.buildPhase());
        await this.writeCheckpoint();
      }
      this.activeStage = 'ship';
      const formalManifest = JSON.parse(
        await readFile(path.join(this.artifactDir, 'app.manifest.json'), 'utf8')
      ) as AppManifestLite;
      await this.timedStage('ship', () => this.shipPhase());
      await this.writeCheckpoint();

      const sourceDir = path.join(this.artifactDir, 'source');
      const sourceArtifact = this.remember(
        await this.artifact('source_snapshot', sourceDir, 'inode/directory').catch(() => ({
          kind: 'source_snapshot' as const,
          sha256: '',
          size: 0,
          relativePath: `jobs/${this.spec.jobId}/source`,
          mediaType: 'inode/directory',
        }))
      );
      if (!sourceArtifact.sha256) {
        const absolute = path.join(this.spec.artifactRoot, sourceArtifact.relativePath);
        sourceArtifact.sha256 = await hashTree(absolute);
        sourceArtifact.size = await treeSize(absolute);
      }
      this.allArtifacts.set(`${sourceArtifact.kind}:${sourceArtifact.relativePath}`, sourceArtifact);

      const anyStageFailed = this.stages.length !== 3 || this.stages.some((stage) => stage.decision !== 'pass');
      completion = {
        jobId: this.spec.jobId,
        status: anyStageFailed ? 'failed' : 'succeeded',
        stages: this.stages,
        artifacts: [...this.allArtifacts.values()],
        release: this.stages[2]?.reports.releaseReport ?? null,
        build: this.stages[1]?.reports.buildReport ?? null,
        manifest: formalManifest,
        usage: this.usage,
        error: null,
      };
    } catch (error) {
      const classified = classifyExecutionError(error, {
        aborted: this.abort.signal.aborted,
        abortReason: this.abort.signal.reason,
        cancelled: this.cancelled,
        budget: this.budgetError(),
      });
      if (this.checkpointReady) await this.writeCheckpoint().catch(() => {});
      completion = {
        jobId: this.spec.jobId,
        status: classified.jobStatus,
        stages: this.stages,
        artifacts: [...this.allArtifacts.values()],
        release: null,
        build: (this.stages.find((stage) => stage.stage === 'build')?.reports.buildReport as
          | Record<string, unknown>
          | undefined) ?? null,
        manifest: null,
        usage: this.usage,
        error: {
          code: classified.code,
          message: classified.message,
          retryable: classified.retryable,
        },
      };
    } finally {
      clearTimeout(deadlineTimer);
    }
    this.metric({ kind: 'completion', status: completion.status, code: completion.error?.code, usage: this.usage });
    await this.callbacks.postCompletion(await this.completionForService(completion));
  }
}
