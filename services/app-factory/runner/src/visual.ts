import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { runAgent } from './dsh.js';
import { hashFile, writeJson } from './workspace.js';
import { visualReviewPrompt } from './prompts.js';

export interface VisualScreenshotInput {
  id: string;
  relativePath: string;
  theme: 'light' | 'dark';
  viewport: string;
  scale: string;
}

export interface VisualReviewOptions {
  dshHome: string;
  patchPath: string;
  workspace: string;
  model: string;
  apiKey: string;
  provider: string;
  artifactDir: string;
  screenshots: VisualScreenshotInput[];
  signal: AbortSignal;
}

export interface VisualReviewOutcome {
  verdict: 'pass' | 'fail';
  report: Record<string, unknown> | null;
  detail: string;
  sessionId: string | null;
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
    };
  }
  const blocks: Array<{ type: 'text'; text: string } | { type: 'image'; data: string; mimeType: 'image/png' }> = [
    {
      type: 'text',
      text:
        `${visualReviewPrompt()}\n\nScreenshots in order:\n` +
        options.screenshots
          .map(
            (shot) =>
              `- id=${shot.id} theme=${shot.theme} viewport=${shot.viewport} scale=${shot.scale}`
          )
          .join('\n'),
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

  const run = await runAgent({
    dshHome: options.dshHome,
    workspace: options.workspace,
    patchPath: options.patchPath,
    provider: options.provider,
    model: options.model,
    apiKey: options.apiKey,
    input: blocks,
    maxTokens: 8_192,
    timeoutMs: 300_000,
    signal: options.signal,
  });
  let parsed = parseReviewJson(run.finalResponse);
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
    });
    parsed = parseReviewJson(retry.finalResponse);
  }
  if (!parsed) {
    return {
      verdict: 'fail',
      report: null,
      detail: `视觉模型未返回可解析 JSON：${run.finalResponse.slice(0, 300)}`,
      sessionId: run.sessionId,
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
  const everyViewed = screenshots.every((shot) => viewed.has(shot.id));
  const verdict = parsed.verdict === 'pass' && everyViewed ? 'pass' : 'fail';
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
      viewedScreenshots: [...viewed],
      sessionId: run.sessionId,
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
  };
}
