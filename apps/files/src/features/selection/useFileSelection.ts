import { useCallback, useState } from 'react';

export interface SelectionState {
  ids: string[];
  active: string | null;
  anchor: string | null;
}

export const emptySelection: SelectionState = { ids: [], active: null, anchor: null };

export function applySelectionRemove(previous: SelectionState, removed: ReadonlySet<string>): SelectionState {
  const ids = previous.ids.filter((id) => !removed.has(id));
  if (ids.length === previous.ids.length) return previous;
  const active = previous.active && !removed.has(previous.active) ? previous.active : ids[0] ?? null;
  const anchor = previous.anchor && !removed.has(previous.anchor) ? previous.anchor : active;
  return { ids, active, anchor };
}

export function applySelectionToggle(
  previous: SelectionState,
  id: string,
  ordered: string[],
  extend: boolean,
  additive: boolean
): SelectionState {
  const start = previous.anchor === null ? -1 : ordered.indexOf(previous.anchor);
  if (extend && start >= 0) {
    const end = ordered.indexOf(id);
    if (end >= 0) {
      const range = ordered.slice(Math.min(start, end), Math.max(start, end) + 1);
      return {
        ids: additive ? [...new Set([...previous.ids, ...range])] : range,
        active: id,
        anchor: previous.anchor,
      };
    }
  }
  if (additive) {
    const removed = previous.ids.includes(id);
    const ids = removed ? previous.ids.filter((item) => item !== id) : [...previous.ids, id];
    return { ids, active: removed ? ids.at(-1) ?? null : id, anchor: id };
  }
  return { ids: [id], active: id, anchor: id };
}

export function useFileSelection() {
  const [selection, setSelection] = useState(emptySelection);
  const [multiSelectMode, setMultiSelectMode] = useState(false);

  const select = useCallback((id: string | null) => {
    setSelection(id ? { ids: [id], active: id, anchor: id } : emptySelection);
    if (!id) setMultiSelectMode(false);
  }, []);
  const selectAll = useCallback((ids: string[]) => {
    setSelection({ ids, active: ids[0] ?? null, anchor: ids[0] ?? null });
  }, []);
  const selectMany = useCallback((ids: string[]) => {
    setSelection((previous) => {
      if (ids.length === 0) return emptySelection;
      const last = ids.at(-1) ?? null;
      return { ids, active: last, anchor: previous.anchor ?? ids[0] ?? null };
    });
  }, []);
  const enterMultiSelect = useCallback((initialId?: string | null) => {
    setMultiSelectMode(true);
    if (initialId) {
      setSelection((previous) =>
        previous.ids.includes(initialId)
          ? previous
          : { ids: [...previous.ids, initialId], active: initialId, anchor: initialId }
      );
    }
  }, []);
  const remove = useCallback((removed: ReadonlySet<string>) => {
    setSelection((previous) => applySelectionRemove(previous, removed));
  }, []);
  const toggle = useCallback((id: string, ordered: string[], extend: boolean, additive: boolean) => {
    setSelection((previous) => applySelectionToggle(previous, id, ordered, extend, additive));
  }, []);
  return {
    ...selection,
    multiSelectMode,
    select,
    selectAll,
    selectMany,
    enterMultiSelect,
    remove,
    toggle,
  };
}
