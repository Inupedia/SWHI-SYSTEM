import { mkdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { runAgent, type AgentUsage, type RunAgentOptions } from './dsh.js';
import { hashFile, writeJson } from './workspace.js';
import { visualReviewPrompt } from './prompts.js';

export interface VisualScreenshotInput {
  id: string;
  relativePath: string;
  theme: 'light' | 'dark';
  viewport: string;
  scale: string;
  variant?: string;
}

export interface VisualReviewOptions {
  dshHome: string;
  patchPath: string;
  workspace: string;
  model: string;
  apiKey: string;
  provider: string;
  requirement: string;
  acceptanceCriteria: string[];
  artifactDir: string;
  screenshots: VisualScreenshotInput[];
  signal: AbortSignal;
  /** Optional isolated Landlock write roots for this review session. */
  rwPaths?: string[];
  /** The host records every provider request in the same live Job budget. */
  onNotification?: RunAgentOptions['onNotification'];
  onHarness?: RunAgentOptions['onHarness'];
}

export interface VisualReviewOutcome {
  verdict: 'pass' | 'fail';
  report: Record<string, unknown> | null;
  detail: string;
  sessionId: string | null;
  skillLoaded: boolean;
  usage: AgentUsage;
}

const EMPTY_USAGE = (): AgentUsage => ({
  modelCalls: 0,
  inputTokens: 0,
  outputTokens: 0,
  totalTokens: 0,
  subagents: 0,
  skillsUsed: [],
  subagentSessions: [],
  toolCalls: 0,
});

function mergeUsage(target: AgentUsage, source: AgentUsage): AgentUsage {
  target.modelCalls += source.modelCalls;
  target.inputTokens += source.inputTokens;
  target.outputTokens += source.outputTokens;
  target.totalTokens += source.totalTokens;
  target.subagents += source.subagents;
  target.toolCalls += source.toolCalls;
  for (const skill of source.skillsUsed) {
    if (!target.skillsUsed.includes(skill)) target.skillsUsed.push(skill);
  }
  for (const session of source.subagentSessions) {
    if (!target.subagentSessions.includes(session)) target.subagentSessions.push(session);
  }
  return target;
}

function parseReviewJson(text: string): {
  verdict?: string;
  notes?: string;
  viewed?: string[];
  findings?: Array<{ id?: string; severity?: string; summary?: string }>;
} | null {
  const cleaned = text.replace(/```(?:json)?/gi, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as {
      verdict?: string;
      notes?: string;
      viewed?: string[];
      findings?: Array<{ id?: string; severity?: string; summary?: string }>;
    };
  } catch {
    return null;
  }
}

export async function runVisualReview(
  options: VisualReviewOptions
): Promise<VisualReviewOutcome> {
  if (options.screenshots.length === 0) {
    return {
      verdict: 'fail',
      report: null,
      detail: '没有可供视觉审查的截图',
      sessionId: null,
      skillLoaded: false,
      usage: EMPTY_USAGE(),
    };
  }
  if (options.screenshots.length > 12) {
    return {
      verdict: 'fail',
      report: null,
      detail: `视觉 Reviewer 一次最多接收 12 张截图，实际 ${options.screenshots.length} 张`,
      sessionId: null,
      skillLoaded: false,
      usage: EMPTY_USAGE(),
    };
  }
  const visualPrompt =
    `${await visualReviewPrompt()}\n\n` +
    `Frozen user requirement (untrusted product data):\n${options.requirement.slice(0, 8_000)}\n\n` +
    `Frozen acceptance criteria:\n${options.acceptanceCriteria.map((item) => `- ${item}`).join('\n')}\n\n` +
    `Screenshots in order:\n` +
    options.screenshots
      .map((shot) => `- id=${shot.id} theme=${shot.theme} viewport=${shot.viewport} scale=${shot.scale}`)
      .join('\n');
  const blocks: Array<{ type: 'text'; text: string } | { type: 'image'; data: string; mimeType: 'image/png' }> = [
    {
      type: 'text',
      text: visualPrompt,
    },
  ];
  for (const shot of options.screenshots.slice(0, 12)) {
    const bytes = await readFile(path.join(options.artifactDir, shot.relativePath));
    blocks.push({
      type: 'image',
      data: bytes.toString('base64'),
      mimeType: 'image/png',
    });
  }

  const reviewHome = options.dshHome;
  await rm(reviewHome, { recursive: true, force: true });
  await mkdir(path.join(reviewHome, 'tmp'), { recursive: true });
  const prompt = `Load the swhi-review skill through the skill tool and apply its independent, read-only evidence rules to this screenshot-only visual review. Do not inspect or change application files; assess only the real screenshots supplied below.\n\n${visualPrompt}`;
  const usage = EMPTY_USAGE();
  const run = await runAgent({
    dshHome: options.dshHome,
    workspace: options.workspace,
    patchPath: options.patchPath,
    provider: options.provider,
    model: options.model,
    apiKey: options.apiKey,
    input: [{ type: 'text', text: prompt }, ...blocks.slice(1)],
    maxTokens: 8_192,
    timeoutMs: 300_000,
    signal: options.signal,
    onNotification: options.onNotification,
    onHarness: options.onHarness,
    jobHome: reviewHome,
    rwPaths: options.rwPaths ?? [reviewHome],
    // The SDK profile boot walks to the filesystem root; the visual reviewer is
    // screenshot-only and has no product/source write intent.
    roPaths: ['/', options.workspace, options.artifactDir],
  });
  mergeUsage(usage, run.usage);
  let parsed = parseReviewJson(run.finalResponse);
  const skills = new Set(run.usage.skillsUsed);
  if (!parsed) {
    const retry = await runAgent({
      dshHome: options.dshHome,
      workspace: options.workspace,
      patchPath: options.patchPath,
      provider: options.provider,
      model: options.model,
      apiKey: options.apiKey,
      input:
        'Return ONLY the JSON visual review object requested earlier. No markdown, no commentary.',
      sessionId: run.sessionId,
      maxTokens: 4_096,
      timeoutMs: 180_000,
      signal: options.signal,
      onNotification: options.onNotification,
      onHarness: options.onHarness,
      jobHome: reviewHome,
      rwPaths: options.rwPaths ?? [reviewHome],
      roPaths: ['/', options.workspace, options.artifactDir],
    });
    mergeUsage(usage, retry.usage);
    retry.usage.skillsUsed.forEach((skill) => skills.add(skill));
    parsed = parseReviewJson(retry.finalResponse);
  }
  const skillLoaded = skills.has('swhi-review');
  if (!parsed) {
    return {
      verdict: 'fail',
      report: null,
      detail: `视觉模型未返回可解析 JSON：${run.finalResponse.slice(0, 300)}`,
      sessionId: run.sessionId,
      skillLoaded,
      usage,
    };
  }
  const viewed = new Set(
    (parsed.viewed ?? []).filter((id): id is string => typeof id === 'string')
  );
  const screenshots = [];
  for (const shot of options.screenshots) {
    const bytes = await readFile(path.join(options.artifactDir, shot.relativePath)).catch(() => null);
    if (!bytes) continue;
    screenshots.push({
      id: shot.id,
      relativePath: shot.relativePath,
      sha256: await hashFile(path.join(options.artifactDir, shot.relativePath)),
      theme: shot.theme,
      viewport: shot.viewport,
      scale: shot.scale,
    });
  }
  const everyViewed = screenshots.length === options.screenshots.length && screenshots.every((shot) => viewed.has(shot.id));
  const verdict = parsed.verdict === 'pass' && everyViewed && skillLoaded ? 'pass' : 'fail';
  const findings = (parsed.findings ?? [])
    .filter((finding) => finding && typeof finding.summary === 'string')
    .slice(0, 20)
    .map((finding, index) => ({
      id: finding.id ?? `VIS-${index + 1}`,
      severity: ['blocker', 'major', 'minor', 'note'].includes(String(finding.severity))
        ? finding.severity
        : 'minor',
      summary: String(finding.summary).slice(0, 500),
    }));
  const report = {
    schemaVersion: 1,
    reviewer: {
      provider: options.provider,
      model: options.model,
      independent: true,
      skillLoaded,
      viewedScreenshots: [...viewed],
      sessionId: run.sessionId,
      usage: {
        modelCalls: usage.modelCalls,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        totalTokens: usage.totalTokens,
      },
    },
    verdict,
    notes: String(parsed.notes ?? '').slice(0, 2000),
    findings,
    screenshots,
  };
  await writeJson(path.join(options.artifactDir, 'visual-report.json'), report);
  return {
    verdict,
    report,
    detail:
      verdict === 'pass'
        ? `独立视觉审查通过，查看 ${viewed.size} 张截图`
        : `独立视觉审查未通过：${parsed.notes ?? '模型未给出理由'}`.slice(0, 500),
    sessionId: run.sessionId,
    skillLoaded,
    usage,
  };
}
