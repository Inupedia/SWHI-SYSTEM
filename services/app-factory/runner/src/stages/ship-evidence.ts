import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { GateResult } from '../types.js';
import type { QaReportLike } from '../qa.js';
import { exists } from '../workspace.js';
import { renderShipSummary } from '../release-evidence.js';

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
}

/**
 * Deterministically verifies all required Ship evidence artifacts on disk and
 * renders ship/release-summary.md without invoking an unnecessary LLM Ship Agent.
 */
export async function verifyAndRenderShipEvidence(
  input: DeterministicShipEvidenceInput
): Promise<DeterministicShipEvidenceResult> {
  const missingEvidence: string[] = [];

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
  if (!input.sourceSha256) missingEvidence.push('sourceSha256');
  if (!input.manifestSha256) missingEvidence.push('manifestSha256');
  if (!input.distSha256) missingEvidence.push('distSha256');

  const engines = new Set(input.qaReports.map((report) => report.engine));
  if (!engines.has('chromium') || !engines.has('webkit')) {
    missingEvidence.push('dual-browser-qa-reports');
  }

  const gate: GateResult = {
    id: 'SHIP-EVIDENCE',
    status: missingEvidence.length === 0 ? 'pass' : 'fail',
    detail:
      missingEvidence.length === 0
        ? 'Runner 已确定性核验全部构建、双浏览器 QA、视觉审查与 Manifest 证据并生成发布摘要'
        : `Ship 证据核验缺失：${missingEvidence.join(', ')}`,
    evidence: ['ship/release-summary.md', 'build-report.json', 'qa-report-chromium.json', 'qa-report-webkit.json', 'visual-report.json'],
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
      failures: [...input.failures, ...missingEvidence.map((item) => `缺失 Ship 证据：${item}`)],
      generatedAt: input.generatedAt,
    }),
    'utf8'
  );

  return { gate, summaryPath, missingEvidence };
}
