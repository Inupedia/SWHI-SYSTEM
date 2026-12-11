import {
  AcceptanceCriteriaSchema,
  BuildReportSchema,
  CodeReviewReportSchema,
  DesignReviewReportSchema,
  QaReportSchema,
  ReleaseReportSchema,
  VisualReportSchema,
  type AcceptanceCriteria,
  type GateResult,
  type JobStage,
  type QaReport,
  type RunnerCompletion,
  type RunnerStageResult,
} from '@swhi/app-factory-contracts';
import { AppManifestSchema, type AppManifest } from '@swhi/system-contracts';

const REQUIRED_QA_CASES = ['SYS-01', 'SYS-02', 'SYS-03', 'SYS-04', 'SYS-05', 'SYS-06', 'CSP-01', 'SDK-01'] as const;

const REQUIRED_GATES: Record<JobStage, string[]> = {
  design: ['AF-05', 'AF-07', 'AF-08', 'AC-01', 'AC-02', 'SYS-UI-01', 'DESIGN-REVIEW'],
  build: ['AF-15', 'BUILD-01', 'BUILD-02', 'BUILD-03', 'BUILD-04', 'CODE-REVIEW'],
  ship: ['VIS-01', 'CSP-01', 'SDK-01', 'AF-14', 'UI-MATRIX', 'SHIP-STATIC', 'SHIP-EVIDENCE'],
};

export interface CompletionEvaluationInput {
  jobId: string;
  appId: string;
  version: string;
  attempt: number;
  officialOrigin: string;
  requirementSha256: string;
  templateSha256: string;
  manifestFromDisk: unknown;
  manifestSha256FromDisk: string;
  distSha256: string;
  artifacts: { kind: string; sha256: string }[];
  acceptanceCriteria: AcceptanceCriteria | null;
  acceptanceCriteriaSha256: string | null;
}

export interface CompletionEvaluation {
  decision: 'approved' | 'rejected' | 'blocked';
  reasons: string[];
  gates: { design: GateResult[]; build: GateResult[]; ship: GateResult[] };
  reports: Record<string, unknown>;
  manifest: AppManifest | null;
  qaReports: QaReport[];
}

function findStage(completion: RunnerCompletion, stage: JobStage): RunnerStageResult | null {
  return completion.stages.find((entry) => entry.stage === stage) ?? null;
}

function checkRequiredGates(
  stage: JobStage,
  result: RunnerStageResult,
  reasons: string[]
): GateResult[] {
  const gates = [...result.gates];
  const byId = new Map(gates.map((gate) => [gate.id, gate]));
  if (byId.size !== gates.length) reasons.push(`${stage} 阶段含重复门禁 ID`);
  for (const gate of gates) {
    if (gate.status !== 'pass') reasons.push(`${stage} 阶段存在未通过门禁 ${gate.id}: ${gate.status}`);
  }
  for (const id of REQUIRED_GATES[stage]) {
    const gate = byId.get(id);
    if (!gate) {
      reasons.push(`${stage} 阶段缺少门禁 ${id}`);
      gates.push({ id, status: 'not_run', detail: '门禁未产生证据', evidence: [] });
    } else if (gate.status !== 'pass') {
      reasons.push(`${stage} 阶段门禁 ${id} 状态为 ${gate.status}`);
    }
  }
  if (result.decision !== 'pass') {
    reasons.push(`${stage} 阶段自评为 ${result.decision}`);
  }
  return gates;
}

function checkManifest(
  input: CompletionEvaluationInput,
  manifest: unknown,
  reasons: string[]
): AppManifest | null {
  const parsed = AppManifestSchema.safeParse(manifest);
  if (!parsed.success) {
    reasons.push(`正式 Manifest 校验失败：${parsed.error.issues[0]?.message ?? 'unknown'}`);
    return null;
  }
  const value = parsed.data;
  if (value.id !== input.appId) reasons.push('Manifest id 与服务端分配的 App ID 不一致');
  if (value.version !== input.version) reasons.push('Manifest version 与服务端分配的版本不一致');
  try {
    const entryOrigin = new URL(value.entry).origin;
    if (entryOrigin !== input.officialOrigin) reasons.push('Manifest entry 不在分配的正式 Origin');
  } catch {
    reasons.push('Manifest entry 不是合法 URL');
  }
  if (value.allowedOrigins.length !== 1 || value.allowedOrigins[0] !== input.officialOrigin) {
    reasons.push('Manifest allowedOrigins 必须只包含自己的正式 Origin');
  }
  if (value.trustMode !== 'trusted_internal') reasons.push('Manifest trustMode 必须为 trusted_internal');
  if (value.category === 'testing') reasons.push('测试类应用不能进入正式目录');
  const caps = [...value.capabilities].sort();
  const allowed = ['theme:read', 'window:title'].sort();
  if (caps.length !== allowed.length || caps.some((cap, index) => cap !== allowed[index])) {
    reasons.push('生成应用的能力必须恰为 theme:read 与 window:title');
  }
  return value;
}

function collectQaReports(
  stage: RunnerStageResult,
  reasons: string[]
): QaReport[] {
  const raw = stage.reports.qaReports;
  if (!Array.isArray(raw)) {
    reasons.push('缺少 QA 报告');
    return [];
  }
  const reports: QaReport[] = [];
  for (const entry of raw) {
    const parsed = QaReportSchema.safeParse(entry);
    if (!parsed.success) {
      reasons.push(`QA 报告结构非法：${parsed.error.issues[0]?.message ?? 'unknown'}`);
      continue;
    }
    reports.push(parsed.data);
  }
  return reports;
}

function checkQaCoverage(
  reports: QaReport[],
  criteria: AcceptanceCriteria | null,
  input: CompletionEvaluationInput,
  reasons: string[]
): void {
  if (!criteria) {
    reasons.push('缺少服务端校验的冻结验收标准');
    return;
  }
  const engines = new Set(reports.map((report) => report.engine));
  if (reports.length !== 2 || engines.size !== 2) {
    reasons.push('QA 必须恰有一份 Chromium 和一份 WebKit 报告');
  }
  for (const engine of ['chromium', 'webkit'] as const) {
    if (!engines.has(engine)) reasons.push(`缺少 ${engine} 浏览器验收报告`);
  }
  for (const report of reports) {
    if (report.version !== input.version) reasons.push(`${report.engine} QA 报告版本与 Job 不一致`);
    if (!input.distSha256 || report.artifactSha256 !== input.distSha256) {
      reasons.push(`${report.engine} QA 报告未绑定可信 dist 摘要`);
    }
    try {
      const origin = new URL(report.origin);
      if (origin.protocol !== 'http:' || origin.hostname !== '127.0.0.1' || origin.pathname !== '/') {
        reasons.push(`${report.engine} QA origin 不是 Runner 本机隔离预览 origin`);
      }
    } catch {
      reasons.push(`${report.engine} QA origin 非法`);
    }
    if (report.failed > 0) reasons.push(`${report.engine} 有 ${report.failed} 项失败`);
    const statuses = new Map(report.results.map((result) => [result.id, result.status]));
    if (statuses.size !== report.results.length) reasons.push(`${report.engine} QA 报告含重复用例 ID`);
    for (const id of [...REQUIRED_QA_CASES, ...criteria.criteria.map((criterion) => criterion.id)]) {
      if (statuses.get(id) !== 'pass') {
        reasons.push(`${report.engine} 验收项 ${id} 未通过`);
      }
    }
    const passed = report.results.filter((result) => result.status === 'pass').length;
    const failed = report.results.filter((result) => result.status === 'fail').length;
    const skipped = report.results.filter((result) => result.status === 'skip').length;
    if (passed !== report.passed || failed !== report.failed || skipped !== report.skipped) {
      reasons.push(`${report.engine} QA 汇总计数与逐项结果不一致`);
    }
  }
}

export function evaluateCompletion(
  completion: RunnerCompletion,
  input: CompletionEvaluationInput
): CompletionEvaluation {
  const reasons: string[] = [];
  if (completion.status !== 'succeeded') reasons.push(`Runner 最终状态不是 succeeded：${completion.status}`);
  if (completion.jobId !== input.jobId) reasons.push('Runner completion Job ID 不匹配');
  const designStage = findStage(completion, 'design');
  const buildStage = findStage(completion, 'build');
  const shipStage = findStage(completion, 'ship');
  if (completion.stages.filter((entry) => entry.stage === 'design').length !== 1) {
    reasons.push('Design 阶段必须且只能有一份最终结果');
  }
  if (completion.stages.filter((entry) => entry.stage === 'build').length !== 1) {
    reasons.push('Build 阶段必须且只能有一份最终结果');
  }
  if (completion.stages.filter((entry) => entry.stage === 'ship').length !== 1) {
    reasons.push('Ship 阶段必须且只能有一份最终结果');
  }

  for (const stage of completion.stages) {
    for (const evidence of stage.evidence) {
      if (evidence.jobId !== input.jobId || evidence.stage !== stage.stage || evidence.attempt !== input.attempt) {
        reasons.push(`${stage.stage} 阶段证据 Job/stage 绑定不一致`);
      }
      if (evidence.inputs.requirementSha256 !== input.requirementSha256) {
        reasons.push(`${stage.stage} 阶段证据需求摘要与服务端不一致`);
      }
      if (evidence.inputs.templateSha256 !== input.templateSha256) {
        reasons.push(`${stage.stage} 阶段证据模板摘要与服务端不一致`);
      }
    }
  }
  if (!designStage) reasons.push('缺少 Design 阶段结果');
  if (!buildStage) reasons.push('缺少 Build 阶段结果');
  if (!shipStage) reasons.push('缺少 Ship 阶段结果');

  const gates = {
    design: designStage ? checkRequiredGates('design', designStage, reasons) : [],
    build: buildStage ? checkRequiredGates('build', buildStage, reasons) : [],
    ship: shipStage ? checkRequiredGates('ship', shipStage, reasons) : [],
  };

  const reports: Record<string, unknown> = {};
  let qaReports: QaReport[] = [];

  if (designStage) {
    const designReview = DesignReviewReportSchema.safeParse(designStage.reports.designReview);
    if (!designReview.success) {
      reasons.push('缺少独立设计审查报告');
    } else {
      reports.designReview = designReview.data;
      if (designReview.data.jobId !== input.jobId || designReview.data.stage !== 'design' || designReview.data.attempt !== input.attempt) {
        reasons.push('独立设计审查 Job/stage/attempt 绑定不一致');
      }
      if (
        designReview.data.inputs.requirementSha256 !== input.requirementSha256 ||
        designReview.data.inputs.templateSha256 !== input.templateSha256
      ) {
        reasons.push('独立设计审查需求或模板摘要与服务端不一致');
      }
      if (designReview.data.decision !== 'pass') reasons.push('独立设计审查未通过');
      if (!designReview.data.reviewer.independent) reasons.push('设计审查不是独立会话');
      if (designReview.data.gates.some((gate) => gate.status !== 'pass')) reasons.push('独立设计审查含未通过门禁');
      if (designReview.data.findings.some((finding) => finding.severity === 'blocker' || finding.severity === 'major')) {
        reasons.push('独立设计审查仍有 Major/Blocker 发现');
      }
      const criteriaArtifact = input.artifacts.find((artifact) => artifact.kind === 'acceptance_criteria');
      if (!input.acceptanceCriteria || input.acceptanceCriteria.jobId !== input.jobId) {
        reasons.push('冻结验收标准缺失或 Job ID 不匹配');
      }
      if (input.acceptanceCriteria?.requirementSha256 !== input.requirementSha256) {
        reasons.push('冻结验收标准需求摘要与服务端不一致');
      }
      if (!criteriaArtifact || !input.acceptanceCriteriaSha256 || criteriaArtifact.sha256 !== input.acceptanceCriteriaSha256) {
        reasons.push('冻结验收标准摘要未与 acceptance_criteria 产物绑定');
      }
      if (designStage.reports.frozenCriteriaSha256 !== input.acceptanceCriteriaSha256) {
        reasons.push('Design 报告冻结摘要与服务端验收标准不一致');
      }
      for (const item of designReview.data.supplementalCriteria ?? []) {
        const parsedCriterion = AcceptanceCriteriaSchema.shape.criteria.element.safeParse(item);
        if (!parsedCriterion.success || !input.acceptanceCriteria?.criteria.some((criterion) =>
          criterion.id === parsedCriterion.data.id && JSON.stringify(criterion) === JSON.stringify(parsedCriterion.data)
        )) {
          reasons.push('Reviewer 补充验收标准未被完整包含在冻结清单中');
          break;
        }
      }
    }
  }

  if (buildStage) {
    const buildReport = BuildReportSchema.safeParse(buildStage.reports.buildReport);
    if (!buildReport.success) {
      reasons.push('缺少构建报告');
    } else {
      reports.buildReport = buildReport.data;
      if (!buildReport.data.success) reasons.push('可信构建失败');
      if (!input.distSha256 || buildReport.data.distSha256 !== input.distSha256) {
        reasons.push('构建报告中的 dist 摘要与磁盘不符');
      }
      if (!input.manifestSha256FromDisk || buildReport.data.manifestSha256 !== input.manifestSha256FromDisk) {
        reasons.push('构建报告中的 Manifest 摘要与磁盘不符');
      }
    }
    const codeReview = CodeReviewReportSchema.safeParse(buildStage.reports.codeReview);
    if (!codeReview.success) {
      reasons.push('缺少独立代码审查报告');
    } else {
      reports.codeReview = codeReview.data;
      if (codeReview.data.jobId !== input.jobId || codeReview.data.stage !== 'build' || codeReview.data.attempt !== input.attempt) {
        reasons.push('独立代码审查 Job/stage/attempt 绑定不一致');
      }
      if (
        codeReview.data.inputs.requirementSha256 !== input.requirementSha256 ||
        codeReview.data.inputs.templateSha256 !== input.templateSha256
      ) {
        reasons.push('独立代码审查需求或模板摘要与服务端不一致');
      }
      if (codeReview.data.decision !== 'pass') reasons.push('独立代码审查未通过');
      if (!codeReview.data.reviewer.independent) reasons.push('代码审查不是独立会话');
      if (codeReview.data.gates.some((gate) => gate.status !== 'pass')) reasons.push('独立代码审查含未通过门禁');
      if (codeReview.data.findings.some((finding) => finding.severity === 'blocker' || finding.severity === 'major')) {
        reasons.push('独立代码审查仍有 Major/Blocker 发现');
      }
    }
  }

  if (shipStage) {
    qaReports = collectQaReports(shipStage, reasons);
    checkQaCoverage(qaReports, input.acceptanceCriteria, input, reasons);
    reports.qaReports = qaReports;

    const visual = VisualReportSchema.safeParse(shipStage.reports.visualReport);
    if (!visual.success) {
      reasons.push('缺少多模态视觉审查报告');
    } else {
      reports.visualReport = visual.data;
      if (visual.data.verdict !== 'pass') reasons.push('视觉审查未通过');
      if (visual.data.findings.some((finding) => finding.severity === 'blocker' || finding.severity === 'major')) {
        reasons.push('视觉审查仍有 Major/Blocker 发现');
      }
      const viewed = new Set(visual.data.reviewer.viewedScreenshots);
      if (visual.data.screenshots.some((shot) => !viewed.has(shot.id))) {
        reasons.push('视觉审查未逐一查看全部截图');
      }
    }
  }

  const manifest = checkManifest(input, input.manifestFromDisk, reasons);
  const callbackManifest = AppManifestSchema.safeParse(completion.manifest);
  if (!manifest || !callbackManifest.success || JSON.stringify(manifest) !== JSON.stringify(callbackManifest.data)) {
    reasons.push('Runner Manifest 与可信磁盘 Manifest 不一致');
  }

  if (completion.release) {
    const release = ReleaseReportSchema.safeParse(completion.release);
    if (!release.success) reasons.push('缺少结构化发布报告');
    else {
      reports.release = release.data;
      if (release.data.decision !== 'approved') reasons.push('发布报告未批准');
      if (release.data.appId !== input.appId || release.data.version !== input.version || release.data.origin !== input.officialOrigin) {
        reasons.push('发布报告 App ID、版本或 Origin 与 Job 不一致');
      }
      if (release.data.artifactSha256 !== input.distSha256) reasons.push('发布报告 dist 摘要与磁盘不符');
      if (release.data.manifestSha256 !== input.manifestSha256FromDisk) {
        reasons.push('发布报告 Manifest 摘要与磁盘不符');
      }
    }
  } else {
    reasons.push('缺少结构化发布报告');
  }

  const requiredArtifacts = ['source_snapshot', 'design_plan', 'acceptance_criteria', 'app_manifest', 'dist'];
  const presentKinds = new Set(input.artifacts.map((artifact) => artifact.kind));
  for (const kind of requiredArtifacts) {
    if (!presentKinds.has(kind)) reasons.push(`缺少必需产物 ${kind}`);
  }

  if (completion.usage.modelCalls > completion.usage.subagents + 1) {
    // Informational only; budget enforcement happens in the runner.
  }

  const decision: CompletionEvaluation['decision'] = reasons.length === 0 ? 'approved' : 'rejected';
  return { decision, reasons, gates, reports, manifest, qaReports };
}
