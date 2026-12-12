import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { GateResult } from '../types.js';
import type { QaReportLike } from '../qa.js';
import { exists, hashFile, readJson } from '../workspace.js';
import { renderShipSummary } from '../release-evidence.js';

const SHA256_HEX = /^[a-f0-9]{64}$/;

export interface DeterministicShipEvidenceInput {
  jobId: string;
  appId: string;
  version: string;
  officialOrigin: string;
  previewOrigin: string;
  requirementSha256: string;
  artifactDir: string;
  sourceSha256: string | null;
  manifestSha256: string | null;
  distSha256: string | null;
  priorGates: GateResult[];
  qaReports: QaReportLike[];
  visualReportPresent: boolean;
  failures: string[];
  generatedAt: string;
}

export interface DeterministicShipEvidenceResult {
  gate: GateResult;
  summaryPath: string;
  missingEvidence: string[];
  integrityErrors: string[];
}

function isSha256(value: unknown): value is string {
  return typeof value === 'string' && SHA256_HEX.test(value);
}

/**
 * Shared exact Origin parser matching @swhi/app-factory-contracts/evidence-rules.ts.
 */
export function hasExactOrigin(entryUrl: string, expectedOrigin: string): boolean {
  try {
    return new URL(entryUrl).origin === new URL(expectedOrigin).origin;
  } catch {
    return false;
  }
}

async function resolveScreenshotPath(artifactDir: string, relativePath: string): Promise<string | null> {
  const clean = relativePath.replace(/^\/+/, '');
  if (!clean || clean.includes('..')) return null;

  const directCandidate = path.resolve(artifactDir, clean);
  const directRel = path.relative(path.resolve(artifactDir), directCandidate);
  if (directRel && !directRel.startsWith('..') && !path.isAbsolute(directRel) && (await exists(directCandidate))) {
    return directCandidate;
  }

  // Fallback for artifact-root-relative paths like jobs/<jobId>/screenshots/...
  const artifactRoot = path.resolve(artifactDir, '..', '..');
  const rootCandidate = path.resolve(artifactRoot, clean);
  const rootRel = path.relative(path.resolve(artifactDir), rootCandidate);
  if (rootRel && !rootRel.startsWith('..') && !path.isAbsolute(rootRel) && (await exists(rootCandidate))) {
    return rootCandidate;
  }

  return null;
}

/**
 * Deterministically verifies both presence AND cryptographic/semantic integrity
 * of all required Ship evidence artifacts on disk (sharing exact origin and
 * binding rules with the trusted Service verifier), then renders ship/release-summary.md
 * without invoking an unnecessary LLM Ship Agent.
 */
export async function verifyAndRenderShipEvidence(
  input: DeterministicShipEvidenceInput
): Promise<DeterministicShipEvidenceResult> {
  const missingEvidence: string[] = [];
  const integrityErrors: string[] = [];

  const requiredFiles: Array<{ rel: string; label: string }> = [
    { rel: 'build-report.json', label: 'build-report.json' },
    { rel: 'app.manifest.json', label: 'app.manifest.json' },
    { rel: 'dist', label: 'dist/' },
    { rel: 'qa-report-chromium.json', label: 'qa-report-chromium.json' },
    { rel: 'qa-report-webkit.json', label: 'qa-report-webkit.json' },
  ];
  for (const item of requiredFiles) {
    if (!(await exists(path.join(input.artifactDir, item.rel)))) {
      missingEvidence.push(item.label);
    }
  }
  if (!input.visualReportPresent || !(await exists(path.join(input.artifactDir, 'visual-report.json')))) {
    missingEvidence.push('visual-report.json');
  }
  if (!isSha256(input.sourceSha256)) missingEvidence.push('sourceSha256');
  if (!isSha256(input.manifestSha256)) missingEvidence.push('manifestSha256');
  if (!isSha256(input.distSha256)) missingEvidence.push('distSha256');

  const engines = new Set(input.qaReports.map((report) => report.engine));
  if (!engines.has('chromium') || !engines.has('webkit')) {
    missingEvidence.push('dual-browser-qa-reports');
  }

  // 1. Verify build-report.json content & hash bindings
  if (!missingEvidence.includes('build-report.json')) {
    const buildReport = await readJson<Record<string, unknown>>(
      path.join(input.artifactDir, 'build-report.json')
    ).catch(() => null);
    if (!buildReport || typeof buildReport !== 'object') {
      integrityErrors.push('build-report.json 无法解析为有效 JSON 对象');
    } else {
      if (buildReport.sourceSha256 !== input.sourceSha256) {
        integrityErrors.push('build-report.json sourceSha256 与当前构建不一致或缺失');
      }
      if (buildReport.distSha256 !== input.distSha256) {
        integrityErrors.push('build-report.json distSha256 与当前构建不一致或缺失');
      }
      if (buildReport.manifestSha256 !== input.manifestSha256) {
        integrityErrors.push('build-report.json manifestSha256 与当前构建不一致或缺失');
      }
    }
  }

  // 2. Verify app.manifest.json identity & exact Origin bindings (unified with Service gates.ts)
  if (!missingEvidence.includes('app.manifest.json')) {
    const manifest = await readJson<Record<string, unknown>>(
      path.join(input.artifactDir, 'app.manifest.json')
    ).catch(() => null);
    if (!manifest || typeof manifest !== 'object') {
      integrityErrors.push('app.manifest.json 无法解析为有效 JSON 对象');
    } else {
      if (manifest.id !== input.appId) {
        integrityErrors.push(`app.manifest.json id 不匹配（期望 ${input.appId}）`);
      }
      if (manifest.version !== input.version) {
        integrityErrors.push(`app.manifest.json version 不匹配（期望 ${input.version}）`);
      }
      if (typeof manifest.entry !== 'string' || !hasExactOrigin(manifest.entry, input.officialOrigin)) {
        integrityErrors.push('app.manifest.json entry 不是合法 URL 或不在分配的官方 Origin');
      }
      if (
        !Array.isArray(manifest.allowedOrigins) ||
        manifest.allowedOrigins.length !== 1 ||
        manifest.allowedOrigins[0] !== input.officialOrigin
      ) {
        integrityErrors.push('app.manifest.json allowedOrigins 必须仅包含分配的官方 Origin');
      }
    }
  }

  // 3. Verify qa-report-chromium.json and qa-report-webkit.json contents & artifact binding
  for (const expectedEngine of ['chromium', 'webkit'] as const) {
    const filename = `qa-report-${expectedEngine}.json`;
    if (missingEvidence.includes(filename)) continue;
    const qaReport = await readJson<Record<string, unknown>>(
      path.join(input.artifactDir, filename)
    ).catch(() => null);
    if (!qaReport || typeof qaReport !== 'object') {
      integrityErrors.push(`${filename} 无法解析为有效 JSON 对象`);
      continue;
    }
    if (qaReport.engine !== expectedEngine) {
      integrityErrors.push(`${filename} engine 字段不匹配（期望 ${expectedEngine}）`);
    }
    if (qaReport.artifactSha256 !== input.distSha256) {
      integrityErrors.push(`${filename} artifactSha256 未绑定到当前 distSha256`);
    }
    if (qaReport.failed !== 0) {
      integrityErrors.push(`${filename} 存在失败用例或缺少 failed=0 字段`);
    }
    const results = qaReport.results;
    if (!Array.isArray(results) || results.length === 0) {
      integrityErrors.push(`${filename} 缺少非空 results 验收结果列表`);
    } else if (results.some((entry) => (entry as { status?: string })?.status === 'fail')) {
      integrityErrors.push(`${filename} results 中包含 status=fail 的条目`);
    }
  }

  // 4. Verify visual-report.json verdict, skill loading, viewing coverage, AND on-disk screenshot SHA-256
  if (!missingEvidence.includes('visual-report.json')) {
    const visualReport = await readJson<Record<string, unknown>>(
      path.join(input.artifactDir, 'visual-report.json')
    ).catch(() => null);
    if (!visualReport || typeof visualReport !== 'object') {
      integrityErrors.push('visual-report.json 无法解析为有效 JSON 对象');
    } else {
      if (visualReport.verdict !== 'pass') {
        integrityErrors.push(`visual-report.json verdict 非 pass（实际为 ${String(visualReport.verdict ?? 'missing')}）`);
      }
      const reviewer = visualReport.reviewer as Record<string, unknown> | undefined;
      if (!reviewer || reviewer.skillLoaded !== true) {
        integrityErrors.push('visual-report.json 缺少 reviewer.skillLoaded === true 证据');
      }
      const screenshots = visualReport.screenshots;
      const viewed = new Set(
        Array.isArray(reviewer?.viewedScreenshots) ? (reviewer!.viewedScreenshots as string[]) : []
      );
      if (!Array.isArray(screenshots) || screenshots.length === 0) {
        integrityErrors.push('visual-report.json 缺少非空 screenshots 证据列表');
      } else {
        for (const shot of screenshots as Array<Record<string, unknown>>) {
          const shotId = typeof shot?.id === 'string' && shot.id ? shot.id : '?';
          if (shotId === '?') {
            integrityErrors.push('visual-report.json 存在缺少 id 的截图条目');
          } else if (!viewed.has(shotId)) {
            integrityErrors.push(`visual-report.json 截图 ${shotId} 未出现在 reviewer.viewedScreenshots 中`);
          }
          if (!isSha256(shot?.sha256)) {
            integrityErrors.push(`visual-report.json 截图 ${shotId} 缺少有效 64 位 sha256`);
          } else if (typeof shot.relativePath === 'string' && shot.relativePath.trim()) {
            const diskPath = await resolveScreenshotPath(input.artifactDir, shot.relativePath);
            if (!diskPath) {
              integrityErrors.push(`visual-report.json 截图 ${shotId} 文件缺失或路径越界（${shot.relativePath}）`);
            } else {
              const actualSha = await hashFile(diskPath).catch(() => '');
              if (actualSha !== shot.sha256) {
                integrityErrors.push(`visual-report.json 截图 ${shotId} 磁盘文件 SHA-256 与报告不符`);
              }
            }
          }
        }
      }
      const findings = Array.isArray(visualReport.findings)
        ? (visualReport.findings as Array<{ severity?: string }>)
        : [];
      if (findings.some((f) => f.severity === 'blocker' || f.severity === 'major')) {
        integrityErrors.push('visual-report.json 仍包含 blocker/major 级别视觉缺陷');
      }
    }
  }

  const allProblems = [
    ...missingEvidence.map((item) => `缺失：${item}`),
    ...integrityErrors.map((item) => `校验失败：${item}`),
  ];

  const gate: GateResult = {
    id: 'SHIP-EVIDENCE',
    status: allProblems.length === 0 ? 'pass' : 'fail',
    detail:
      allProblems.length === 0
        ? 'Runner 已确定性核验全部构建、双浏览器 QA、视觉审查（含截图哈希）与 Manifest 精确 Origin 绑定，并生成发布摘要'
        : `Ship 证据完整性核验未通过：${allProblems.slice(0, 6).join('；')}`,
    evidence: [
      'ship/release-summary.md',
      'build-report.json',
      'app.manifest.json',
      'qa-report-chromium.json',
      'qa-report-webkit.json',
      'visual-report.json',
    ],
  };

  const summaryPath = path.join(input.artifactDir, 'ship', 'release-summary.md');
  await mkdir(path.dirname(summaryPath), { recursive: true });
  await writeFile(
    summaryPath,
    renderShipSummary({
      jobId: input.jobId,
      appId: input.appId,
      version: input.version,
      officialOrigin: input.officialOrigin,
      previewOrigin: input.previewOrigin,
      requirementSha256: input.requirementSha256,
      sourceSha256: input.sourceSha256,
      manifestSha256: input.manifestSha256,
      distSha256: input.distSha256,
      shipSessionId: 'deterministic-host-verifier',
      loadedSkills: ['deterministic-host-evidence'],
      gates: [...input.priorGates, gate],
      qaReports: input.qaReports,
      failures: [...input.failures, ...allProblems],
      generatedAt: input.generatedAt,
    }),
    'utf8'
  );

  return { gate, summaryPath, missingEvidence, integrityErrors };
}
