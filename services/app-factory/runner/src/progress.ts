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
  workspaceChanged: boolean;
}

/** Only a smaller unresolved set resets the stall window. Churn and oscillation do not. */
export class ProgressMonitor {
  private best = Infinity;
  private stagnant = 0;
  private lastSignature = '';
  private lastWorkspace = '';
  private previousIssues = new Set<string>();
  private seenSignatures = new Set<string>();
  private replanned = false;

  evaluateDetailed(issues: string[], workspace: string): ProgressEvaluation {
    const unique = [...new Set(issues.map(normalizeIssue).filter(Boolean))].sort();
    const signature = JSON.stringify(unique);
    const repeatedIssues = signature === this.lastSignature;
    const workspaceChanged = this.lastWorkspace === '' || workspace !== this.lastWorkspace;
    const oscillating = !repeatedIssues && this.seenSignatures.has(signature);
    let resolvedCount = 0;
    for (const prev of this.previousIssues) {
      if (!unique.includes(prev)) resolvedCount += 1;
    }

    this.lastSignature = signature;
    this.lastWorkspace = workspace;
    this.previousIssues = new Set(unique);
    this.seenSignatures.add(signature);

    if (unique.length < this.best) {
      this.best = unique.length;
      this.stagnant = 0;
      this.replanned = false;
      return {
        decision: 'continue',
        reason: 'improved',
        resolvedCount,
        remainingCount: unique.length,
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
        workspaceChanged,
      };
    }

    return {
      decision: 'continue',
      reason,
      resolvedCount,
      remainingCount: unique.length,
      workspaceChanged,
    };
  }

  evaluate(issues: string[], workspace: string): ProgressDecision {
    return this.evaluateDetailed(issues, workspace).decision;
  }
}
