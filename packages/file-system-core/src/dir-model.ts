import type { DirDelta, FsEntry } from '@swhi/file-system-contracts';

export const MAX_INLINE_DELTA_COST = 500;

export class DirModel {
  locationKey: string;
  generation = 0;
  entries: readonly FsEntry[] = [];
  complete = false;
  cached = false;
  version = 0;
  private pendingDeltas: DirDelta[] = [];

  constructor(locationKey: string) {
    this.locationKey = locationKey;
  }

  bumpGeneration(): number {
    this.generation += 1;
    this.pendingDeltas = [];
    return this.generation;
  }

  applySnapshot(generation: number, entries: readonly FsEntry[], complete: boolean, cached = false): boolean {
    if (generation !== this.generation) return false;
    this.entries = entries;
    this.complete = complete;
    this.cached = cached;
    this.version += 1;
    if (complete && this.pendingDeltas.length > 0) {
      const pending = this.pendingDeltas.splice(0);
      for (const delta of pending) {
        const result = this.applyDelta(delta);
        if (result === 'NeedsRescan') return true;
      }
    }
    return true;
  }

  applyDelta(delta: DirDelta): 'Applied' | 'Ignored' | 'NeedsRescan' {
    if (delta.locationKey !== this.locationKey || delta.generation !== this.generation) {
      return 'Ignored';
    }
    if (!this.complete) {
      this.pendingDeltas.push(delta);
      return 'Applied';
    }
    const cost = delta.added.length + delta.updated.length + delta.removedIds.length;
    if (cost > MAX_INLINE_DELTA_COST) return 'NeedsRescan';

    const byId = new Map(this.entries.map((e) => [e.id, e]));
    for (const id of delta.removedIds) byId.delete(id);
    for (const entry of delta.updated) byId.set(entry.id, entry);
    for (const entry of delta.added) byId.set(entry.id, entry);
    this.entries = [...byId.values()];
    this.version += 1;
    return 'Applied';
  }
}
