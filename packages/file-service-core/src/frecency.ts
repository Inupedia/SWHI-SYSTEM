export interface FrecencySignal {
  visitCount: number;
  lastVisitedAt: number;
}

/** Frequency × recency score (higher is better). */
export function scoreFrecency(signal: FrecencySignal, now = Date.now()): number {
  const hours = Math.max(0, (now - signal.lastVisitedAt) / 3_600_000);
  const recency = Math.exp(-hours / 72);
  return signal.visitCount * recency;
}
