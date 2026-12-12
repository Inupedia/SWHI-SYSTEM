export class NoProgressError extends Error {
  constructor(issues: string[]) {
    super(('连续返工后验收证据未改善。仍待修复：' + issues.slice(0, 3).join('；')).slice(0, 600));
  }
}

/** Only a smaller unresolved set resets the stall window. Churn and oscillation do not. */
export class ProgressMonitor {
  private best = Infinity;
  private stagnant = 0;
  private lastSignature = '';
  private lastWorkspace = '';
  private replanned = false;

  evaluate(issues: string[], workspace: string): 'continue' | 'replan' | 'pause' {
    const unique = [...new Set(issues.map((issue) => issue.trim().replace(/\s+/g, ' ')))].sort();
    const signature = JSON.stringify(unique);
    const repeated = signature === this.lastSignature || workspace === this.lastWorkspace;
    this.lastSignature = signature;
    this.lastWorkspace = workspace;
    if (unique.length < this.best) {
      this.best = unique.length;
      this.stagnant = 0;
      this.replanned = false;
      return 'continue';
    }
    this.stagnant += 1;
    if (this.stagnant >= 5) return 'pause';
    if (!this.replanned && (repeated || this.stagnant >= 3)) {
      this.replanned = true;
      return 'replan';
    }
    return 'continue';
  }
}
