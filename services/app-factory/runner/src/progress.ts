import { normalizeIssue } from './orchestration.js';

export class NoProgressError extends Error {
  constructor(issues: string[]) {
    super(('连续返工后验收证据未改善。仍待修复：' + issues.slice(0, 3).join('；')).slice(0, 600));
  }
}

export type ProgressDecision = 'continue' | 'replan' | 'pause';

export type ProgressReason =
  | 'improved'
  | 'repeated_issues'
  | 'workspace_unchanged'
  | 'oscillating'
  | 'stagnant'
  | 'stalled';

export interface ProgressEvaluation {
  decision: ProgressDecision;
  reason: ProgressReason;
  resolvedCount: number;
  remainingCount: number;
  severityScore: number;
  workspaceChanged: boolean;
}

export interface ProgressSignals {
  acceptancePassed?: number;
  acceptanceTotal?: number;
}

export interface SerializedProgressMonitor {
  bestCount: number;
  bestScore: number;
  bestAcceptancePassed: number;
  stagnant: number;
  lastSignature: string;
  lastWorkspace: string;
  previousIssues: string[];
  seenSignatures: string[];
  replanned: boolean;
}

function issueWeight(issue: string): number {
  const lower = issue.toLowerCase();
  if (/\[blocker\]|\bblocker\b|可信构建失败|build failed|syntaxerror|typeerror/i.test(lower)) {
    return 10;
  }
  if (/\[major\]|\bmajor\b|单元测试失败|视觉审查 major/i.test(lower)) {
    return 4;
  }
  if (/\[note\]|\bnote\b/i.test(lower)) {
    return 0.25;
  }
  return 1;
}

function computeSeverityScore(uniqueIssues: string[]): number {
  return uniqueIssues.reduce((sum, issue) => sum + issueWeight(issue), 0);
}

/**
 * Evaluates repair progress using severity-weighted issue scores, acceptance
 * pass counts, issue count reduction, and workspace changes. Supports full
 * serialization so stall/replan history survives Runner restarts.
 */
export class ProgressMonitor {
  private bestCount = Infinity;
  private bestScore = Infinity;
  private bestAcceptancePassed = -1;
  private stagnant = 0;
  private lastSignature = '';
  private lastWorkspace = '';
  private previousIssues = new Set<string>();
  private seenSignatures = new Set<string>();
  private replanned = false;

  evaluateDetailed(
    issues: string[],
    workspace: string,
    signals?: ProgressSignals
  ): ProgressEvaluation {
    const unique = [...new Set(issues.map(normalizeIssue).filter(Boolean))].sort();
    const signature = JSON.stringify(unique);
    const severityScore = computeSeverityScore(unique);
    const repeatedIssues = signature === this.lastSignature;
    const workspaceChanged = this.lastWorkspace === '' || workspace !== this.lastWorkspace;
    const oscillating = !repeatedIssues && this.seenSignatures.has(signature);
    let resolvedCount = 0;
    for (const prev of this.previousIssues) {
      if (!unique.includes(prev)) resolvedCount += 1;
    }

    const acceptancePassed = signals?.acceptancePassed;
    const improvedByCount = unique.length < this.bestCount;
    const improvedBySeverity = severityScore < this.bestScore;
    const improvedByAcceptance =
      typeof acceptancePassed === 'number' &&
      this.bestAcceptancePassed >= 0 &&
      acceptancePassed > this.bestAcceptancePassed;

    this.lastSignature = signature;
    this.lastWorkspace = workspace;
    this.previousIssues = new Set(unique);
    this.seenSignatures.add(signature);

    if (typeof acceptancePassed === 'number' && acceptancePassed > this.bestAcceptancePassed) {
      this.bestAcceptancePassed = acceptancePassed;
    }

    if (improvedByCount || improvedBySeverity || improvedByAcceptance) {
      this.bestCount = Math.min(this.bestCount, unique.length);
      this.bestScore = Math.min(this.bestScore, severityScore);
      this.stagnant = 0;
      this.replanned = false;
      return {
        decision: 'continue',
        reason: 'improved',
        resolvedCount,
        remainingCount: unique.length,
        severityScore,
        workspaceChanged,
      };
    }

    this.stagnant += 1;
    if (this.stagnant >= 5) {
      return {
        decision: 'pause',
        reason: 'stalled',
        resolvedCount,
        remainingCount: unique.length,
        severityScore,
        workspaceChanged,
      };
    }

    const reason: ProgressReason = repeatedIssues
      ? 'repeated_issues'
      : !workspaceChanged
        ? 'workspace_unchanged'
        : oscillating
          ? 'oscillating'
          : 'stagnant';

    if (!this.replanned && (repeatedIssues || !workspaceChanged || this.stagnant >= 3)) {
      this.replanned = true;
      return {
        decision: 'replan',
        reason,
        resolvedCount,
        remainingCount: unique.length,
        severityScore,
        workspaceChanged,
      };
    }

    return {
      decision: 'continue',
      reason,
      resolvedCount,
      remainingCount: unique.length,
      severityScore,
      workspaceChanged,
    };
  }

  evaluate(issues: string[], workspace: string, signals?: ProgressSignals): ProgressDecision {
    return this.evaluateDetailed(issues, workspace, signals).decision;
  }

  serialize(): SerializedProgressMonitor {
    return {
      bestCount: Number.isFinite(this.bestCount) ? this.bestCount : -1,
      bestScore: Number.isFinite(this.bestScore) ? this.bestScore : -1,
      bestAcceptancePassed: this.bestAcceptancePassed,
      stagnant: this.stagnant,
      lastSignature: this.lastSignature,
      lastWorkspace: this.lastWorkspace,
      previousIssues: [...this.previousIssues],
      seenSignatures: [...this.seenSignatures],
      replanned: this.replanned,
    };
  }

  static restore(state: SerializedProgressMonitor): ProgressMonitor {
    const monitor = new ProgressMonitor();
    monitor.bestCount = state.bestCount >= 0 ? state.bestCount : Infinity;
    monitor.bestScore = state.bestScore >= 0 ? state.bestScore : Infinity;
    monitor.bestAcceptancePassed = typeof state.bestAcceptancePassed === 'number' ? state.bestAcceptancePassed : -1;
    monitor.stagnant = Math.max(0, state.stagnant ?? 0);
    monitor.lastSignature = state.lastSignature ?? '';
    monitor.lastWorkspace = state.lastWorkspace ?? '';
    monitor.previousIssues = new Set(state.previousIssues ?? []);
    monitor.seenSignatures = new Set(state.seenSignatures ?? []);
    monitor.replanned = Boolean(state.replanned);
    return monitor;
  }
}
