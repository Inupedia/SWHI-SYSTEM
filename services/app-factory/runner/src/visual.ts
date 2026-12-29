import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  DEFAULT_MAX_IMAGE_BYTES,
  DEFAULT_MAX_IMAGES_PER_MESSAGE,
  DEFAULT_MAX_MESSAGE_IMAGE_BYTES,
  DEFAULT_MAX_IMAGE_PIXELS,
  DEFAULT_MAX_IMAGE_DIMENSION,
  DEFAULT_NORMALIZED_IMAGE_MAX_PIXELS,
  DEFAULT_NORMALIZED_IMAGE_MAX_DIMENSION,
  DEFAULT_NORMALIZED_IMAGE_MAX_BYTES,
  saveImageFile,
} from '@deepseek-ai/dsh-attachment-local';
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
  sandboxRoot: string;
  skillsRoot: string;
  model: string;
  modelBaseUrl?: string;
  requestTimeoutMs: number;
  apiKey: string;
  provider: string;
  requirement: string;
  acceptanceCriteria: string[];
  artifactDir: string;
  screenshots: VisualScreenshotInput[];
  signal: AbortSignal;
  /** The host records every provider request in the same live Job budget. */
  onNotification?: RunAgentOptions['onNotification'];
  onMetrics?: RunAgentOptions['onMetrics'];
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
  const { sandboxRoot } = options;
  const reviewHome = path.join(sandboxRoot, 'session');
  const workspace = path.join(sandboxRoot, 'workspace');
  await rm(sandboxRoot, { recursive: true, force: true });
  await mkdir(path.join(reviewHome, 'tmp'), { recursive: true });
  await mkdir(workspace);
  const patchPath = path.join(sandboxRoot, 'review.patch.yml');
  await writeFile(patchPath, [
    '- id: skill-filesystem',
    '  config:',
    '    customSkillDirs:',
    `      - ${JSON.stringify(options.skillsRoot)}`,
    '    watch: false',
    ...[
      'tool-bash', 'tool-pwsh', 'tool-fs', 'tool-fs-search', 'tool-jobs',
      'tool-document', 'present', 'tool-goal', 'tool-plugin-manager', 'tool-cordis',
      'tool-web', 'tool-agent-team',
      'tool-subagent', 'tool-subagent-fork', 'tool-subagent-control',
      'schedule', 'tool-schedule', 'tool-ask-user',
    ].flatMap((id) => [`- id: ${id}`, '  disabled: true']),
    '',
  ].join('\n'), 'utf8');
  const isolation = {
    onMetrics: options.onMetrics,
    workspace,
    jobHome: reviewHome,
    rwPaths: [reviewHome, workspace],
    roPaths: [patchPath, options.skillsRoot],
  };
  // Inline SDK uploads fsync every ancestor of DSH_HOME. Admit the trusted QA
  // screenshots in the host and pass durable references across the boundary.
  const images: Exclude<RunAgentOptions['input'], string> = [];
  for (const shot of options.screenshots) {
    options.signal.throwIfAborted();
    const data = await readFile(path.join(options.artifactDir, shot.relativePath));
    const attachment = await saveImageFile(
      path.join(reviewHome, 'attachments', 'v1'),
      { data, mediaType: 'image/png', name: shot.id },
      {
        maxImageBytes: DEFAULT_MAX_IMAGE_BYTES,
        maxImagesPerMessage: DEFAULT_MAX_IMAGES_PER_MESSAGE,
        maxMessageImageBytes: DEFAULT_MAX_MESSAGE_IMAGE_BYTES,
        maxImagePixels: DEFAULT_MAX_IMAGE_PIXELS,
        maxImageDimension: DEFAULT_MAX_IMAGE_DIMENSION,
        mediaTypes: ['image/png'],
      },
      {
        maxPixels: DEFAULT_NORMALIZED_IMAGE_MAX_PIXELS,
        maxDimension: DEFAULT_NORMALIZED_IMAGE_MAX_DIMENSION,
        maxBytes: DEFAULT_NORMALIZED_IMAGE_MAX_BYTES,
      },
    );
    images.push({ type: 'image', attachment });
  }
  const prompt = `Load the swhi-review skill through the skill tool and apply its independent, read-only evidence rules to this screenshot-only visual review. Call the skill once. Review the attached images directly and return the requested JSON after reviewing them. The image order follows the screenshot IDs below.\n\n${visualPrompt}`;
  const usage = EMPTY_USAGE();
  const run = await runAgent({
    dshHome: reviewHome,
    patchPath,
    provider: options.provider,
    model: options.model,
    modelBaseUrl: options.modelBaseUrl,
    imageInput: true,
    apiKey: options.apiKey,
    input: [{ type: 'text', text: prompt }, ...images],
    maxTokens: 8_192,
    timeoutMs: Math.max(300_000, options.requestTimeoutMs),
    requestTimeoutMs: options.requestTimeoutMs,
    signal: options.signal,
    onNotification: options.onNotification,
    onHarness: options.onHarness,
    ...isolation,
  });
  mergeUsage(usage, run.usage);
  let parsed = parseReviewJson(run.finalResponse);
  const skills = new Set(run.usage.skillsUsed);
  if (!parsed) {
    const retry = await runAgent({
      dshHome: reviewHome,
      patchPath,
      provider: options.provider,
      model: options.model,
      modelBaseUrl: options.modelBaseUrl,
      imageInput: true,
      apiKey: options.apiKey,
      input:
        'Return ONLY the JSON visual review object requested earlier. No markdown, no commentary.',
      sessionId: run.sessionId,
      maxTokens: 4_096,
      timeoutMs: Math.max(180_000, options.requestTimeoutMs),
      requestTimeoutMs: options.requestTimeoutMs,
      signal: options.signal,
      onNotification: options.onNotification,
      onHarness: options.onHarness,
      ...isolation,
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
