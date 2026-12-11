import { copyFile, cp, lstat, mkdir, readFile, readdir, realpath, rm, stat } from 'node:fs/promises';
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
import { AgentAbortedError, runAgent, type AgentUsage } from './dsh.js';
import { LiveUsageBudget } from './usage-budget.js';
import {
  buildVariables,
  designVariables,
  executionContext,
  renderPrompt,
  reviewVariables,
  shipVariables,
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
import { buildApp, runUnitTests } from './build.js';
import { runHiddenQa, type QaReportLike } from './qa.js';
import { runVisualReview, type VisualScreenshotInput } from './visual.js';

export interface JobCallbacks {
  postEvents(events: RunnerEvent[]): Promise<void>;
  postCompletion(completion: RunnerCompletion): Promise<void>;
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
  private readonly usageBudget: LiveUsageBudget;
  private readonly skillsUsed = new Set<string>();
  private designSessionId: string | null = null;
  private buildSessionId: string | null = null;
  private shipSessionId: string | null = null;
  private lastActivityAt = 0;
  private stages: StageResult[] = [];
  private allArtifacts = new Map<string, ArtifactRef>();
  private frozenCriteria: AcceptanceCriteria | null = null;
  private frozenCriteriaSha256: string | null = null;
  private designDraftCriteriaSha256: string | null = null;
  private cancelled = false;
  private budgetAbortCode: 'budget_exhausted' | null = null;
  private currentHarness: { close(): Promise<void> } | null = null;

  constructor(options: JobRuntimeOptions) {
    this.spec = options.spec;
    this.token = options.token;
    this.config = options.config;
    this.callbacks = options.callbacks;
    this.usageBudget = new LiveUsageBudget(this.usage, this.spec.budget);
    this.artifactDir = path.join(this.spec.artifactRoot, 'jobs', this.spec.jobId);
  }

  get jobId(): string {
    return this.spec.jobId;
  }

  cancel(): void {
    this.cancelled = true;
    this.abort.abort('cancelled');
    void this.currentHarness?.close().catch(() => {});
  }

  private ensureActive(): void {
    if (this.cancelled) throw new AgentAbortedError('cancelled');
    const budget = this.budgetError();
    if (budget) throw new AgentAbortedError(budget.code);
  }

  private budgetError(): { code: string; message: string } | null {
    if (this.cancelled) return { code: 'cancelled', message: '任务已取消' };
    if (this.budgetAbortCode) {
      const reason = this.usageBudget.exhaustionReason;
      const message = reason === 'tokens'
        ? this.usage.totalTokens >= this.spec.budget.maxTokens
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
        : { code: 'cancelled', message: '任务已取消' };
    }
    if (Date.now() > Date.parse(this.spec.budget.deadlineAt)) {
      return { code: 'deadline_exceeded', message: '任务超过截止时间，已停止模型调用' };
    }
    if (this.usageBudget.exhausted) {
      this.budgetAbortCode = 'budget_exhausted';
      return this.budgetError();
    }
    return null;
  }

  private stopForBudget(): void {
    if (this.budgetAbortCode || this.abort.signal.aborted) return;
    this.budgetAbortCode = 'budget_exhausted';
    this.abort.abort(this.budgetAbortCode);
    void this.currentHarness?.close().catch(() => {});
  }

  private async emit(events: RunnerEvent[]): Promise<void> {
    await this.callbacks.postEvents(events).catch((error) => {
      console.error('[runner] failed to post events', error instanceof Error ? error.message : error);
    });
  }

  private async runAgentPhase(
    prompt: string,
    options: {
      sessionId?: string | null;
      phase: 'design' | 'build' | 'ship' | 'review';
      label: string;
      workspace?: string;
      dshHome?: string;
      rwPaths?: string[];
      roPaths?: string[];
    }
  ): Promise<{ sessionId: string; response: string; usage: AgentUsage }> {
    this.ensureActive();
    const deadlineMs = Math.max(60_000, Date.parse(this.spec.budget.deadlineAt) - Date.now());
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
      ...(options.roPaths ?? []),
    ];
    const result = await runAgent({
      dshHome,
      workspace,
      patchPath,
      provider: this.config.modelProvider,
      model: this.config.model,
      apiKey: this.config.apiKey,
      input: prompt,
      sessionId: options.sessionId ?? undefined,
      timeoutMs: Math.min(deadlineMs, this.config.maxRunMinutes * 60_000),
      signal: this.abort.signal,
      onHarness: (harness) => {
        this.currentHarness = harness;
      },
      onNotification: (notification) => {
        if (this.usageBudget.record(notification)) this.stopForBudget();
        this.onNotification(notification, options.label);
      },
      jobHome: dshHome,
      rwPaths,
      roPaths,
    });
    result.usage.skillsUsed.forEach((skill) => this.skillsUsed.add(skill));
    const budget = this.budgetError();
    if (budget) throw new AgentAbortedError(budget.code);
    return { sessionId: result.sessionId, response: result.finalResponse, usage: result.usage };
  }

  private onNotification(notification: HarnessNotification, label: string): void {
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
    return this.stages.length === 0 ? 'design' : this.stages[this.stages.length - 1]!.stage;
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
    const gates = Array.isArray(parsed.gates)
      ? (parsed.gates as Array<Record<string, unknown>>)
          .filter((gate) => gate && typeof gate.id === 'string')
          .slice(0, 12)
          .map((gate) => {
            const rawId = String(gate.id ?? '').trim();
            const id =
              rawId.length >= 3
                ? rawId.slice(0, 64)
                : `${stage.toUpperCase()}-${rawId || 'GATE'}`.slice(0, 64);
            const detail =
              typeof gate.detail === 'string' && gate.detail.trim().length > 0
                ? gate.detail.slice(0, 600)
                : 'reviewer gate';
            return {
              id,
              status: ['pass', 'fail', 'blocked', 'not_run'].includes(String(gate.status))
                ? (String(gate.status) as 'pass' | 'fail' | 'blocked' | 'not_run')
                : 'not_run',
              detail,
              evidence: Array.isArray(gate.evidence)
                ? gate.evidence.filter((item): item is string => typeof item === 'string').slice(0, 12)
                : [],
            };
          })
      : [];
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
    // A read-only review cannot run build/QA/install checks. Those gates remain
    // in the raw report but do not decide this review; the trusted Runner owns them.
    const deferredGates = gates.filter((gate) => gate.status === 'not_run');
    const decisiveGates = gates.filter((gate) => gate.status !== 'not_run');
    const failedReviewerGate = decisiveGates.some((gate) => gate.status !== 'pass');
    const reviewSkillLoaded =
      result.usage.skillsUsed.includes('swhi-review') ||
      Boolean(retryUsage?.skillsUsed.includes('swhi-review'));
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
        (typeof parsed.notes === 'string' ? parsed.notes : '') ||
        `独立审查 ${verdict === 'pass' ? '通过' : '未通过'}：${gates
          .map((gate) => `${gate.id}=${gate.status}`)
          .join(', ')}`,
      sessionId: effectiveSessionId,
      raw: rawText,
      usage: retryUsage ?? result.usage,
      gates: decisiveGates,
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
        model: this.config.model,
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

  private async designArtifactState(): Promise<{
    plan: boolean;
    criteria: boolean;
    decisions: boolean;
    source: boolean;
  }> {
    const ws = this.spec.workspacePath;
    const read = async (relative: string) => readFile(path.join(ws, relative), 'utf8').catch(() => '');
    const plan = await read('.factory/plan.md');
    const criteriaText = await read('.factory/acceptance-criteria.json');
    const decisions = await read('.factory/design-decisions.md');
    const app = await read('src/App.tsx');
    let criteriaOk = false;
    try {
      const parsed = AcceptanceCriteriaSchema.safeParse(JSON.parse(criteriaText));
      criteriaOk = Boolean(
        parsed.success &&
        parsed.data.jobId === this.spec.jobId &&
        parsed.data.requirementSha256 === this.spec.requirementSha256
      );
    } catch {
      criteriaOk = false;
    }
    return {
      plan:
        plan.length >= 500 &&
        plan.includes('Requirement traceability') &&
        /REQ-[A-Z0-9-]+/.test(plan) &&
        !plan.includes('FACTORY:TODO'),
      criteria: criteriaOk,
      decisions: decisions.length > 200 && !decisions.includes('FACTORY:TODO'),
      source:
        app.length > 100 &&
        !app.includes('app-placeholder') &&
        !app.includes('等待生成') &&
        app.length > 100,
    };
  }

  private async forceDesignArtifacts(): Promise<void> {
    for (let round = 0; round < 2; round += 1) {
      const state = await this.designArtifactState();
      if (state.plan && state.criteria && state.decisions && state.source) return;
      const targets: string[] = [];
      if (!state.plan) targets.push('.factory/plan.md');
      if (!state.criteria) targets.push('.factory/acceptance-criteria.json');
      if (!state.decisions) targets.push('.factory/design-decisions.md');
      if (!state.source) targets.push('src/App.tsx', 'src/index.css');
      const prompt =
        `STOP exploring. The trusted checks still see unfinished Design files: ${targets.join(', ')}.\n` +
        `Use the edit/write tools NOW on the requested paths under ${this.spec.workspacePath}:\n` +
        targets.map((target) => `- ${this.spec.workspacePath}/${target}`).join('\n') +
        `\nRequirements:\n` +
        `- plan.md: trace the actual requirement into REQ-01..n, flows, architecture, dynamic acceptance mapping, implementation and risks.\n` +
        `- acceptance-criteria.json: strict schemaVersion 2 JSON with jobId=${this.spec.jobId}, requirementSha256=${this.spec.requirementSha256}, and one or more unique criteria. Each criterion has id, statement, requirementRefs, severity, and verification.kind="browser" with bounded declarative steps. EVERY criterion must contain at least one expect* assertion; use expectEqual/expectNumber for exact or numeric business results and reload for persistence.\n` +
        `- design-decisions.md: record actual window, interaction, accessibility, system-ui and theme decisions.\n` +
        `- src/App.tsx and src/index.css: implement the runnable React/system-ui app here using at least 3 distinct public components including a primary control, no native controls, and the useWorkspaceSession theme binding; Build will continue in these same files. Do not create a parallel HTML/CSS/JS app.\n` +
        `Read .factory/ENGINEERING.md first and use node .factory/verify.mjs --acceptance-only. Do not include business requirements unrelated to the frozen request. Do not hardcode acceptance IDs for another app. Remove all FACTORY:TODO markers.`;
      await this.runAgentPhase(prompt, {
        sessionId: this.designSessionId,
        phase: 'design',
        label: 'design-artifact-write',
      });
    }
  }

  private async designPhase(): Promise<StageResult> {
    await this.emit([
      { type: 'stage.started', stage: 'design', message: 'Design · 需求追踪与可运行界面', payload: {} },
    ]);
    const context: PromptContext = { spec: this.spec, artifactDir: this.artifactDir, phase: 'design' };
    const prompt = (await renderPrompt('design.md', designVariables(context))) + executionContext(context);
    const design = await this.runAgentPhase(prompt, {
      sessionId: null,
      phase: 'design',
      label: 'design',
    });
    this.designSessionId = design.sessionId;

    await this.forceDesignArtifacts();
    let validation = await validateDesign(this.spec.workspacePath, this.spec, this.config.referencesRoot);
    let attempts = 1;
    const reworkReasons: string[] = [];
    while (!validation.passed && attempts < 3) {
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
        validation.issues.map((issue) => `- ${issue}`).join('\n') +
        `\nWrite the files first, then verify they parse and finish.`;
      await this.runAgentPhase(reworkPrompt, {
        sessionId: this.designSessionId,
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
    const maxDesignReviewAttempts = 2;
    while (review.verdict !== 'pass' && reviewAttempts < maxDesignReviewAttempts) {
      reviewAttempts += 1;
      const fixPrompt =
        'An independent design reviewer rejected the current design. Address every blocker and major finding in the plan, criteria, decisions, or the same src/App.tsx and src/index.css UI. Do not add requirements beyond the frozen user request.\n' +
        review.findings.map((finding) => `- [${finding.severity}] ${finding.summary}`).join('\n');
      await this.runAgentPhase(fixPrompt, {
        sessionId: this.designSessionId,
        phase: 'design',
        label: 'design-review-rework',
      });
      validation = await validateDesign(this.spec.workspacePath, this.spec, this.config.referencesRoot);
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
        status: ['swhi-plan', 'swhi-design'].every((skill) => design.usage.skillsUsed.includes(skill)) ? 'pass' : 'fail',
        detail: `Design 实际加载的技能：${[...new Set(design.usage.skillsUsed)].join(', ') || '无'}`,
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
      throw new Error(`Design gate failed: ${gates.filter((g) => g.status !== 'pass').map((g) => g.id).join(', ')}`);
    }
    return this.stages[this.stages.length - 1]!;
  }

  private frozenCriteriaPath(): string {
    return path.join(this.artifactDir, 'design/frozen-acceptance-criteria.json');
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

  private async buildPlaceholderState(): Promise<{ app: boolean; manifest: boolean; tests: boolean }> {
    const ws = this.spec.workspacePath;
    const app = await readFile(path.join(ws, 'src/App.tsx'), 'utf8').catch(() => '');
    const manifest = await readFile(path.join(ws, 'app.manifest.json'), 'utf8').catch(() => '');
    let tests = false;
    try {
      const { readdir } = await import('node:fs/promises');
      const entries = await readdir(path.join(ws, 'tests'));
      tests = entries.some((entry) => entry.endsWith('.test.ts') || entry.endsWith('.test.tsx'));
    } catch {
      tests = false;
    }
    let manifestOk = false;
    try {
      const parsed = JSON.parse(manifest) as Record<string, unknown>;
      manifestOk = parsed.id === this.spec.appId && parsed.version === this.spec.version;
    } catch {
      manifestOk = false;
    }
    return {
      app: app.length > 300 && !app.includes('等待生成') && !app.includes('app-placeholder') && /from\s+['"]@swhi\/system-ui['"]/.test(app),
      manifest: manifestOk,
      tests,
    };
  }

  private async forceBuildArtifacts(): Promise<void> {
    for (let round = 0; round < 2; round += 1) {
      const state = await this.buildPlaceholderState();
      if (state.app && state.manifest && state.tests) return;
      const prompt =
        `STOP exploring. The workspace is still incomplete (app=${state.app}, manifest=${state.manifest}, tests=${state.tests}).\n` +
        `Read the frozen criteria at ${this.frozenCriteriaPath()} (read only), then complete the requested product in the existing source under ${this.spec.workspacePath}.\n` +
        `Implement every accepted requirement in src/App.tsx/src/ and add meaningful Vitest tests under tests/. Do not add another prototype or change either acceptance-criteria file.\n` +
        `app.manifest.json must keep id=${this.spec.appId}, version=${this.spec.version}, and allowedOrigins=["${this.spec.officialOrigin}"]. Remove all template placeholders.\n` +
        `Read .factory/ENGINEERING.md, use at least 3 distinct public system-ui components including a primary control, never hand-write native controls, and keep the shared theme binding. Do not add dependencies. Write the files, run node .factory/verify.mjs --static once (do not run vitest/vite yourself; the trusted Runner owns them), then reply briefly.`;
      await this.runAgentPhase(prompt, {
        sessionId: this.buildSessionId,
        phase: 'build',
        label: 'build-artifact-write',
        roPaths: [this.frozenCriteriaPath()],
      });
      await this.assertFrozenCriteria();
    }
  }

  private async buildPhase(): Promise<StageResult> {
    await this.emit([
      { type: 'stage.started', stage: 'build', message: 'Build · 实现业务、测试与构建', payload: {} },
    ]);
    const context: PromptContext = { spec: this.spec, artifactDir: this.artifactDir, phase: 'build' };
    const prompt = (await renderPrompt('build.md', buildVariables(context))) + executionContext(context);
    let run = await this.runAgentPhase(prompt, {
      sessionId: null,
      phase: 'build',
      label: 'build',
      roPaths: [this.frozenCriteriaPath()],
    });
    this.buildSessionId = run.sessionId;

    await this.assertFrozenCriteria();
    await this.forceBuildArtifacts();
    await this.assertFrozenCriteria();
    await prepareFormalManifest(this.spec.workspacePath, this.spec, this.artifactDir);
    let attempts = 1;
    const reworkReasons: string[] = [];
    let staticCheck = await staticValidateBuild(this.spec.workspacePath, this.spec, this.config.referencesRoot);
    let unitTests = await runUnitTests(this.spec.workspacePath, this.artifactDir, this.abort.signal);
    let build = await buildApp(this.spec.workspacePath, this.artifactDir, this.spec, this.abort.signal);

    const needsRework = () =>
      !build.success || !staticCheck.gates.every((gate) => gate.status === 'pass') || !unitTests.success;
    while (needsRework() && attempts < 3) {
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
      run = await this.runAgentPhase(
        `The trusted build checks failed. Fix the source and tests, then finish.\n` +
          issues.map((issue) => `- ${issue}`).join('\n'),
        { sessionId: this.buildSessionId, phase: 'build', label: 'build-rework', roPaths: [this.frozenCriteriaPath()] }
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
    // Give the independent reviewer a bounded repair cycle. A remaining failed
    // decision is preserved in the report and remains a blocking gate.
    const maxBuildReviewAttempts = 2;
    while (review.verdict !== 'pass' && reviewAttempts < maxBuildReviewAttempts) {
      reviewAttempts += 1;
      await this.runAgentPhase(
        'An independent code reviewer rejected the implementation. Address every blocker and major finding in source/tests. Do not change dependencies, manifest identity, or frozen acceptance criteria.\n' +
          review.findings.map((finding) => `- [${finding.severity}] ${finding.summary}`).join('\n'),
        { sessionId: this.buildSessionId, phase: 'build', label: 'build-review-rework', roPaths: [this.frozenCriteriaPath()] }
      );
      await this.assertFrozenCriteria();
      await prepareFormalManifest(this.spec.workspacePath, this.spec, this.artifactDir);
      staticCheck = await staticValidateBuild(this.spec.workspacePath, this.spec, this.config.referencesRoot);
      unitTests = await runUnitTests(this.spec.workspacePath, this.artifactDir, this.abort.signal);
      build = await buildApp(this.spec.workspacePath, this.artifactDir, this.spec, this.abort.signal);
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
      throw new Error(
        `Build gate failed: ${buildGates.filter((g) => g.status !== 'pass').map((g) => g.id).join(', ')}`
      );
    }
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
      ...staticCheck.gates,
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
            : `独立代码审查未通过，保留 ${review.findings.length} 项发现：${review.findings
                .slice(0, 3)
                .map((finding) => `[${finding.severity}] ${finding.summary}`)
                .join(' | ')}`,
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
    return [...new Set(issues.map((issue) => issue.slice(0, 500)))].slice(0, 24);
  }

  /**
   * Ship acceptance failures are fed back into the same Build session. The
   * frozen criteria and manifest identity stay untouched; the build evidence on
   * disk is refreshed so the trusted service checks the final candidate.
   */
  private async repairBuildAfterShip(
    failures: string[],
    round: number
  ): Promise<{
    build: Awaited<ReturnType<typeof buildApp>>;
    staticCheck: Awaited<ReturnType<typeof staticValidateBuild>>;
    unitTests: Awaited<ReturnType<typeof runUnitTests>>;
    blocking: string[];
  }> {
    const blocking: string[] = [];
    await this.runAgentPhase(
      `Ship acceptance failed. Repair ONLY the affected product behavior in the existing React source and tests. Do not change dependencies, the manifest identity, or either acceptance-criteria file. Do not create a new prototype.\n\n` +
        failures.map((failure) => `- ${failure}`).join('\n') +
        `\n\nImplement the fixes in src/ and tests/, then run ./node_modules/.bin/vitest run and ./node_modules/.bin/vite build once and stop.`,
      {
        sessionId: this.buildSessionId,
        phase: 'build',
        label: `ship-rework-${round}`,
        roPaths: [this.frozenCriteriaPath()],
      }
    );
    await this.assertFrozenCriteria();
    await prepareFormalManifest(this.spec.workspacePath, this.spec, this.artifactDir);
    let staticCheck = await staticValidateBuild(this.spec.workspacePath, this.spec, this.config.referencesRoot);
    let unitTests = await runUnitTests(this.spec.workspacePath, this.artifactDir, this.abort.signal);
    let build = await buildApp(this.spec.workspacePath, this.artifactDir, this.spec, this.abort.signal);
    if (!staticCheck.gates.every((gate) => gate.status === 'pass') || !unitTests.success || !build.success) {
      blocking.push('Ship 返工后的可信静态检查、单元测试或构建仍未通过');
      return { build, staticCheck, unitTests, blocking };
    }

    const sourceDir = path.join(this.artifactDir, 'source');
    await snapshotSource(this.spec.workspacePath, sourceDir);
    const manifestPath = path.join(this.artifactDir, 'app.manifest.json');
    const manifestSha256 = await hashFile(manifestPath);
    let buildReport = { ...(build.report as Record<string, unknown>), manifestSha256 };
    await writeJson(path.join(this.artifactDir, 'build-report.json'), buildReport);

    await this.syncReviewInputs();
    let review = await this.reviewBuildCode();
    let reviewAttempt = 0;
    while (review.verdict !== 'pass' && reviewAttempt < 1) {
      reviewAttempt += 1;
      const findings = review.findings
        .filter((finding) => finding.severity === 'blocker' || finding.severity === 'major')
        .map((finding) => `[${finding.severity}] ${finding.summary}`);
      blocking.push(...findings.map((finding) => `返工后代码审查 ${finding}`));
      await this.runAgentPhase(
        `An independent code review rejected the Ship repair. Address every blocker and major finding in source/tests. Do not change dependencies, manifest identity, or frozen acceptance criteria.\n` +
          review.findings.map((finding) => `- [${finding.severity}] ${finding.summary}`).join('\n'),
        {
          sessionId: this.buildSessionId,
          phase: 'build',
          label: 'ship-rework-review',
          roPaths: [this.frozenCriteriaPath()],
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
        message: '独立多模态视觉审查开始',
        payload: { screenshots: screenshots.length },
      },
    ]);
    this.ensureActive();
    const visualHome = path.join(this.spec.dshHome, 'visual-review', 'session');
    const visualAncestors: string[] = [];
    let visualCursor = path.dirname(this.spec.dshHome);
    while (visualCursor !== '/' && visualCursor !== path.dirname(visualCursor)) {
      visualAncestors.push(visualCursor);
      visualCursor = path.dirname(visualCursor);
    }
    const visual = await runVisualReview({
      dshHome: visualHome,
      patchPath: path.join(this.artifactDir, 'factory.patch.yml'),
      workspace: this.spec.workspacePath,
      provider: this.config.modelProvider,
      model: this.config.visualModel,
      apiKey: this.config.apiKey,
      artifactDir: this.artifactDir,
      screenshots,
      requirement: this.spec.requirement,
      acceptanceCriteria: criteria.criteria.map((criterion) => `${criterion.id}: ${criterion.statement}`),
      signal: this.abort.signal,
      rwPaths: [...visualAncestors, this.spec.dshHome, path.dirname(visualHome), visualHome],
      onHarness: (harness) => { this.currentHarness = harness; },
      onNotification: (notification) => {
        if (this.usageBudget.record(notification)) this.stopForBudget();
        this.onNotification(notification, 'visual-review');
      },
    });
    this.ensureActive();
    if (visual.report && !(await exists(path.join(this.artifactDir, 'visual-report.json')))) {
      await writeJson(path.join(this.artifactDir, 'visual-report.json'), visual.report);
    }
    const visualFindings =
      (visual.report?.findings as Array<{ severity?: string; summary?: string }> | undefined) ?? [];
    const visualBlocking = visualFindings.some((finding) => finding.severity === 'blocker' || finding.severity === 'major');
    const visualAdvisories = visualFindings
      .filter((finding) => finding.severity === 'major' || finding.severity === 'minor')
      .map((finding) => finding.summary ?? '')
      .filter(Boolean);
    const validQa = qa.reports;
    const allQaPassed = validQa.length === 2 && validQa.every((report) => report.failed === 0);
    const viewed = new Set(
      (visual.report?.reviewer as { viewedScreenshots?: string[] } | undefined)?.viewedScreenshots ?? []
    );
    const allScreenshotsViewed = screenshots.length > 0 && screenshots.every((shot) => viewed.has(shot.id));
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
    const maxShipRepairRounds = 2;
    while (failures.length > 0 && attempts <= maxShipRepairRounds) {
      const round = attempts;
      await this.emit([
        {
          type: 'job.rework',
          stage: 'ship',
          message: `Ship 验收未通过，保留失败证据并自动回到 Build 修复（第 ${round} 轮）`,
          payload: { issues: failures.slice(0, 8) },
        },
      ]);
      const repaired = await this.repairBuildAfterShip(failures, round);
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

    const shipHome = path.join(this.spec.dshHome, 'ship');
    const shipOutput = path.join(shipHome, 'output');
    await rm(shipHome, { recursive: true, force: true });
    await mkdir(shipOutput, { recursive: true });
    const context: PromptContext = {
      spec: this.spec,
      artifactDir: this.artifactDir,
      phase: 'ship',
      extra: { RELEASE_SUMMARY_PATH: path.join(shipOutput, 'release-summary.md') },
    };
    const prompt = (await renderPrompt('ship.md', shipVariables(context))) + executionContext(context);
    const shipRun = await this.runAgentPhase(prompt, {
      sessionId: null,
      phase: 'ship',
      label: 'ship',
      dshHome: shipHome,
      rwPaths: [shipHome],
      roPaths: [this.spec.workspacePath, this.artifactDir],
    });
    this.shipSessionId = shipRun.sessionId;
    const shipSkillsLoaded = ['swhi-ship', 'swhi-qa'].every((skill) => shipRun.usage.skillsUsed.includes(skill));
    const shipSummaryPath = path.join(shipOutput, 'release-summary.md');
    const shipSummaryExists = (await readFile(shipSummaryPath, 'utf8').catch(() => '')).trim().length > 100;
    const shipEvidencePath = path.join(this.artifactDir, 'ship/release-summary.md');
    if (shipSummaryExists) {
      await mkdir(path.dirname(shipEvidencePath), { recursive: true });
      await copyFile(shipSummaryPath, shipEvidencePath);
    }

    const gates: GateResult[] = [
      ...qa.gates,
      {
        id: 'SHIP-STATIC',
        status: finalStaticCheck.gates.every((gate) => gate.status === 'pass') ? 'pass' : 'fail',
        detail: finalStaticCheck.issues.slice(0, 4).join('；') || 'Ship 前静态复核通过',
        evidence: ['source/', 'app.manifest.json'],
      },
      {
        id: 'SHIP-EVIDENCE',
        status: shipSkillsLoaded && shipSummaryExists ? 'pass' : 'fail',
        detail: `Ship skills loaded=${shipSkillsLoaded}; release summary=${shipSummaryExists ? 'present' : 'missing'}`,
        evidence: shipSummaryExists ? ['ship/release-summary.md'] : [],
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
      ...(shipSummaryExists
        ? [this.remember(await this.artifact('job_log', shipEvidencePath, 'text/markdown'))]
        : []),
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
    return this.stages[this.stages.length - 1]!;
  }

  /**
   * Keep the transport payload within the shared contract while retaining
   * review/QA evidence. The service persists the full reports as artifacts and
   * validates bounded copies here; long free-text details caused completion
   * retries in earlier runs.
   */
  private async completionForService(completion: RunnerCompletion): Promise<RunnerCompletion> {
    // The Ship phase rewrites reports (build-report/qa/visual/release) after
    // earlier stages registered them; always re-hash every referenced artifact
    // from disk so the service's digest verification cannot reject the payload.
    const refs = [
      ...completion.artifacts,
      ...completion.stages.flatMap((stage) => stage.artifacts),
    ];
    const refreshed = new Map<string, { sha256: string; size: number }>();
    for (const ref of refs) {
      if (refreshed.has(ref.relativePath)) continue;
      const absolute = path.resolve(this.spec.artifactRoot, ref.relativePath);
      try {
        const info = await stat(absolute);
        refreshed.set(
          ref.relativePath,
          info.isDirectory()
            ? { sha256: await hashTree(absolute), size: await treeSize(absolute) }
            : { sha256: await hashFile(absolute), size: info.size }
        );
      } catch {
        // Keep the original ref; the service reports a precise mismatch.
      }
    }
    const applyRefresh = (ref: RunnerCompletion['artifacts'][number]) => {
      const value = refreshed.get(ref.relativePath);
      return value ? { ...ref, ...value } : ref;
    };
    const trimGates = (gates: GateResult[]): GateResult[] =>
      gates.slice(0, 12).map((gate) => ({
        ...gate,
        detail: gate.detail.slice(0, 600),
        evidence: gate.evidence.slice(0, 12).map((item) => item.slice(0, 200)),
      }));
    const trimFindings = <T extends { summary: string }>(findings: T[]): T[] =>
      findings.slice(0, 12).map((finding) => ({ ...finding, summary: finding.summary.slice(0, 400) }));
    const trimQa = (reports: unknown[]): unknown[] =>
      reports.map((report) => {
        const value = report as { results?: Array<Record<string, unknown>> };
        return {
          ...(report as Record<string, unknown>),
          results: (value.results ?? []).map((result) => ({
            ...result,
            title: String(result.title ?? '').slice(0, 160),
            detail: String(result.detail ?? '').slice(0, 800),
          })),
        };
      });
    const stages = completion.stages.map((stage) => {
      const reports = { ...stage.reports } as Record<string, unknown>;
      const designReview = reports.designReview as Record<string, unknown> | undefined;
      if (designReview) {
        reports.designReview = {
          ...designReview,
          gates: trimGates((designReview.gates as GateResult[]) ?? []),
          findings: trimFindings((designReview.findings as Array<{ summary: string }>) ?? []),
        };
      }
      const codeReview = reports.codeReview as Record<string, unknown> | undefined;
      if (codeReview) {
        reports.codeReview = {
          ...codeReview,
          gates: trimGates((codeReview.gates as GateResult[]) ?? []),
          findings: trimFindings((codeReview.findings as Array<{ summary: string }>) ?? []),
        };
      }
      if (Array.isArray(reports.qaReports)) {
        reports.qaReports = trimQa(reports.qaReports);
      }
      const visual = reports.visualReport as Record<string, unknown> | undefined;
      if (visual) {
        reports.visualReport = {
          ...visual,
          findings: trimFindings((visual.findings as Array<{ summary: string }>) ?? []),
        };
      }
      return {
        ...stage,
        gates: trimGates(stage.gates),
        reworkReasons: stage.reworkReasons.slice(0, 12).map((reason) => reason.slice(0, 300)),
        // Stage evidence is an audit convenience; the persisted reports are
        // authoritative. The service bounds evidence to EvidenceEnvelope and
        // Build/Release reports are not envelopes, so keep it empty on the wire.
        evidence: [],
        reports,
      };
    });
    const refreshedStages = stages.map((stage) => ({
      ...stage,
      evidence: [],
      artifacts: stage.artifacts.map(applyRefresh),
    }));
    const releaseGates = (
      completion.release as unknown as
        | { gates: { design: GateResult[]; build: GateResult[]; ship: GateResult[] } }
        | null
    )?.gates;
    const release =
      completion.release && releaseGates
        ? {
            ...completion.release,
            gates: {
              design: trimGates(releaseGates.design),
              build: trimGates(releaseGates.build),
              ship: trimGates(releaseGates.ship),
            },
          }
        : null;
    const distRef = [...completion.artifacts, ...refreshedStages.flatMap((stage) => stage.artifacts)].find(
      (artifact) => artifact.kind === 'dist'
    );
    const build =
      completion.build && distRef
        ? {
            ...completion.build,
            distSha256: distRef.sha256,
            distRelativePath: distRef.relativePath,
          }
        : completion.build;
    return {
      ...completion,
      artifacts: completion.artifacts.map(applyRefresh),
      stages: refreshedStages,
      release,
      build,
    };
  }

  async run(): Promise<void> {
    await mkdir(this.artifactDir, { recursive: true });
    const deadlineTimer = setTimeout(() => {
      this.abort.abort('deadline_exceeded');
      void this.currentHarness?.close().catch(() => {});
    }, Math.max(60_000, Date.parse(this.spec.budget.deadlineAt) - Date.now()));
    deadlineTimer.unref?.();

    let completion: RunnerCompletion;
    try {
      await prepareWorkspace(this.spec, this.artifactDir);
      await mkdir(path.join(this.spec.dshHome, 'tmp'), { recursive: true });
      await this.designPhase();
      await this.buildPhase();
      const formalManifest = JSON.parse(
        await readFile(path.join(this.artifactDir, 'app.manifest.json'), 'utf8')
      ) as AppManifestLite;
      await this.shipPhase();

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
      const aborted = error instanceof AgentAbortedError;
      const budget = this.budgetError();
      const code = aborted
        ? (budget?.code ?? (this.cancelled ? 'cancelled' : String(this.abort.signal.reason ?? 'cancelled')))
        : 'internal';
      const message = aborted
        ? (budget?.message ?? '任务已取消')
        : error instanceof Error
          ? error.message.slice(0, 600)
          : 'Runner 执行失败';
      const status = code === 'cancelled' ? 'cancelled' : code === 'budget_exhausted' || code === 'deadline_exceeded' ? 'blocked' : 'failed';
      completion = {
        jobId: this.spec.jobId,
        status,
        stages: this.stages,
        artifacts: [...this.allArtifacts.values()],
        release: null,
        build: (this.stages.find((stage) => stage.stage === 'build')?.reports.buildReport as
          | Record<string, unknown>
          | undefined) ?? null,
        manifest: null,
        usage: this.usage,
        error: {
          code,
          message,
          retryable: code === 'runner_lost',
        },
      };
    } finally {
      clearTimeout(deadlineTimer);
    }
    await this.callbacks.postCompletion(await this.completionForService(completion));
  }
}
