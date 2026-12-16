import {
  SHELF_MAX_ITEMS,
  createFsUuid,
  type ShelfItem,
  type ShelfSourceKind,
} from '@swhi/file-system-contracts';
import type { ResourceRef } from '@swhi/system-contracts';

export class ShelfStore {
  private items: ShelfItem[] = [];

  list(): readonly ShelfItem[] {
    return this.items;
  }

  add(input: {
    sourceKind: ShelfSourceKind;
    ref?: ResourceRef;
    fingerprint?: ShelfItem['fingerprint'];
    displayName?: string;
    bindingId?: string;
  }): ShelfItem {
    if (input.sourceKind === 'enterprise' && !input.ref) {
      throw new Error('enterprise shelf items require ResourceRef');
    }
    const item: ShelfItem = {
      bindingId: input.bindingId ?? createFsUuid(),
      sourceKind: input.sourceKind,
      ref: input.ref,
      fingerprint: input.fingerprint,
      addedAt: new Date().toISOString(),
      status: 'ok',
      displayName: input.displayName ?? input.ref?.name,
    };
    this.items = [item, ...this.items.filter((x) => x.bindingId !== item.bindingId)].slice(
      0,
      SHELF_MAX_ITEMS
    );
    return item;
  }

  remove(bindingIds: readonly string[]): void {
    const drop = new Set(bindingIds);
    this.items = this.items.filter((i) => !drop.has(i.bindingId));
  }

  markMissing(bindingId: string): void {
    this.items = this.items.map((i) =>
      i.bindingId === bindingId ? { ...i, status: 'missing' as const } : i
    );
  }

  rebindByFingerprint(fingerprintDigest: string, ref: ResourceRef): ShelfItem | null {
    const idx = this.items.findIndex(
      (i) => i.fingerprint?.digest === fingerprintDigest && i.status === 'missing'
    );
    if (idx < 0) return null;
    const current = this.items[idx]!;
    const next: ShelfItem = {
      ...current,
      ref,
      status: 'ok',
      displayName: ref.name,
    };
    const copy = this.items.slice();
    copy[idx] = next;
    this.items = copy;
    return next;
  }

  /** Never expose absolute paths — Shelf only holds ResourceRef / fingerprint metadata. */
  toPublicBindings(): Array<{
    bindingId: string;
    sourceKind: ShelfSourceKind;
    resourceId?: string;
    fingerprint?: string;
    status: ShelfItem['status'];
  }> {
    return this.items.map((i) => ({
      bindingId: i.bindingId,
      sourceKind: i.sourceKind,
      resourceId: i.ref?.resourceId,
      fingerprint: i.fingerprint?.digest,
      status: i.status,
    }));
  }
}
