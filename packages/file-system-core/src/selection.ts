export class SelectionModel {
  cursorId: string | null = null;
  anchorId: string | null = null;
  selectedIds: ReadonlySet<string> = new Set();
  revision = 0;

  setCursor(id: string | null, select = false): void {
    this.cursorId = id;
    if (select && id) {
      this.selectedIds = new Set([id]);
      this.anchorId = id;
    }
    this.revision += 1;
  }

  toggle(id: string): void {
    const next = new Set(this.selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    this.selectedIds = next;
    this.cursorId = id;
    this.revision += 1;
  }

  selectRange(orderedIds: readonly string[], toId: string): void {
    const anchor = this.anchorId ?? this.cursorId ?? toId;
    const a = orderedIds.indexOf(anchor);
    const b = orderedIds.indexOf(toId);
    if (a < 0 || b < 0) {
      this.setCursor(toId, true);
      return;
    }
    const [start, end] = a < b ? [a, b] : [b, a];
    this.selectedIds = new Set(orderedIds.slice(start, end + 1));
    this.cursorId = toId;
    this.anchorId = anchor;
    this.revision += 1;
  }

  selectAll(ids: readonly string[]): void {
    this.selectedIds = new Set(ids);
    this.revision += 1;
  }

  invert(ids: readonly string[]): void {
    const next = new Set<string>();
    for (const id of ids) {
      if (!this.selectedIds.has(id)) next.add(id);
    }
    this.selectedIds = next;
    this.revision += 1;
  }

  clear(): void {
    this.selectedIds = new Set();
    this.cursorId = null;
    this.anchorId = null;
    this.revision += 1;
  }
}
