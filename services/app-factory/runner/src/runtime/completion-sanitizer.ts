import { stat } from 'node:fs/promises';
import path from 'node:path';
import type { GateResult, RunnerCompletion } from '../types.js';
import { hashFile, hashTree, treeSize } from '../workspace.js';

/**
 * Re-hashes every referenced artifact on disk and trims verbose transport
 * fields so the completion payload fits within the shared service contract
 * while preserving authoritative digests and review/QA evidence.
 */
export async function sanitizeCompletionForService(
  artifactRoot: string,
  completion: RunnerCompletion
): Promise<RunnerCompletion> {
  const refs = [
    ...completion.artifacts,
    ...completion.stages.flatMap((stage) => stage.artifacts),
  ];
  const refreshed = new Map<string, { sha256: string; size: number }>();
  for (const ref of refs) {
    if (refreshed.has(ref.relativePath)) continue;
    const absolute = path.resolve(artifactRoot, ref.relativePath);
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
    gates.map((gate) => ({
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
      delete (reports.designReview as Record<string, unknown>).rawReviewerReport;
      delete (reports.designReview as Record<string, unknown>).rawReviewerResponse;
    }
    const codeReview = reports.codeReview as Record<string, unknown> | undefined;
    if (codeReview) {
      reports.codeReview = {
        ...codeReview,
        gates: trimGates((codeReview.gates as GateResult[]) ?? []),
        findings: trimFindings((codeReview.findings as Array<{ summary: string }>) ?? []),
      };
      delete (reports.codeReview as Record<string, unknown>).rawReviewerReport;
      delete (reports.codeReview as Record<string, unknown>).rawReviewerResponse;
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
