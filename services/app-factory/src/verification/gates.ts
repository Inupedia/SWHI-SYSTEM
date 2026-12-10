import {
  BuildReportSchema,
  CodeReviewReportSchema,
  DesignReviewReportSchema,
  QaReportSchema,
  ReleaseReportSchema,
  VisualReportSchema,
  type GateResult,
  type JobStage,
  type QaReport,
  type RunnerCompletion,
  type RunnerStageResult,
} from '@swhi/app-factory-contracts';
import { AppManifestSchema, type AppManifest } from '@swhi/system-contracts';

const CAL_IDS = Array.from({ length: 24 }, (_, index) => `CAL-${String(index + 1).padStart(2, '0')}`);
const UI_IDS = Array.from({ length: 14 }, (_, index) => `UI-${String(index + 1).padStart(2, '0')}`);

const REQUIRED_GATES: Record<JobStage, string[]> = {
  design: ['AF-05', 'AF-07', 'AF-08', 'AC-01', 'UI-01', 'DESIGN-REVIEW'],
  build: ['BUILD-01', 'BUILD-02', 'BUILD-03', 'BUILD-04', 'CODE-REVIEW'],
  ship: ['VIS-01', 'CSP-01', 'SDK-01', 'AF-14'],
};

export interface CompletionEvaluationInput {
  jobId: string;
  appId: string;
  version: string;
  officialOrigin: string;
  requirementSha256: string;
  templateSha256: string;
  manifestFromDisk: unknown;
  manifestSha256FromDisk: string;
  distSha256: string;
  artifacts: { kind: string; sha256: string }[];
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

function checkQaCoverage(reports: QaReport[], reasons: string[]): void {
  const engines = new Set(reports.map((report) => report.engine));
  for (const engine of ['chromium', 'webkit'] as const) {
    if (!engines.has(engine)) reasons.push(`缺少 ${engine} 浏览器验收报告`);
  }
  for (const report of reports) {
    if (report.failed > 0) reasons.push(`${report.engine} 有 ${report.failed} 项失败`);
    const statuses = new Map(report.results.map((result) => [result.id, result.status]));
    for (const id of [...CAL_IDS, ...UI_IDS]) {
      if (statuses.get(id) !== 'pass') {
        reasons.push(`${report.engine} 验收项 ${id} 未通过`);
      }
    }
  }
}

export function evaluateCompletion(
  completion: RunnerCompletion,
  input: CompletionEvaluationInput
): CompletionEvaluation {
  const reasons: string[] = [];
  const designStage = findStage(completion, 'design');
  const buildStage = findStage(completion, 'build');
  const shipStage = findStage(completion, 'ship');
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
      if (designReview.data.decision !== 'pass') reasons.push('独立设计审查未通过');
      if (!designReview.data.reviewer.independent) reasons.push('设计审查不是独立会话');
    }
  }

  if (buildStage) {
    const buildReport = BuildReportSchema.safeParse(buildStage.reports.buildReport);
    if (!buildReport.success) {
      reasons.push('缺少构建报告');
    } else {
      reports.buildReport = buildReport.data;
      if (!buildReport.data.success) reasons.push('可信构建失败');
      if (buildReport.data.distSha256 && buildReport.data.distSha256 !== input.distSha256) {
        reasons.push('构建报告中的 dist 摘要与磁盘不符');
      }
      if (buildReport.data.manifestSha256 && buildReport.data.manifestSha256 !== input.manifestSha256FromDisk) {
        reasons.push('构建报告中的 Manifest 摘要与磁盘不符');
      }
    }
    const codeReview = CodeReviewReportSchema.safeParse(buildStage.reports.codeReview);
    if (!codeReview.success) {
      reasons.push('缺少独立代码审查报告');
    } else {
      reports.codeReview = codeReview.data;
      if (codeReview.data.decision !== 'pass') reasons.push('独立代码审查未通过');
      if (!codeReview.data.reviewer.independent) reasons.push('代码审查不是独立会话');
    }
  }

  if (shipStage) {
    qaReports = collectQaReports(shipStage, reasons);
    checkQaCoverage(qaReports, reasons);
    reports.qaReports = qaReports;

    const visual = VisualReportSchema.safeParse(shipStage.reports.visualReport);
    if (!visual.success) {
      reasons.push('缺少多模态视觉审查报告');
    } else {
      reports.visualReport = visual.data;
      if (visual.data.verdict !== 'pass') reasons.push('视觉审查未通过');
      if (visual.data.reviewer.viewedScreenshots.length < visual.data.screenshots.length) {
        reasons.push('视觉审查未逐一查看全部截图');
      }
    }
  }

  const manifest = checkManifest(input, completion.manifest, reasons);

  if (completion.release) {
    const release = ReleaseReportSchema.safeParse(completion.release);
    if (!release.success) reasons.push('缺少结构化发布报告');
    else {
      reports.release = release.data;
      if (release.data.decision !== 'approved') reasons.push('发布报告未批准');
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
