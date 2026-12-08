import { useCallback, useState } from 'react';

interface Selection {
  ids: string[];
  active: string | null;
  anchor: string | null;
}

const emptySelection: Selection = { ids: [], active: null, anchor: null };

export function useFileSelection() {
  const [selection, setSelection] = useState(emptySelection);
  const select = useCallback((id: string | null) => {
    setSelection(id ? { ids: [id], active: id, anchor: id } : emptySelection);
  }, []);
  const selectAll = useCallback((ids: string[]) => {
    setSelection({ ids, active: ids[0] ?? null, anchor: ids[0] ?? null });
  }, []);
  const toggle = useCallback((id: string, ordered: string[], extend: boolean, additive: boolean) => {
    setSelection((previous) => {
      const start = previous.anchor === null ? -1 : ordered.indexOf(previous.anchor);
      if (extend && start >= 0) {
        const end = ordered.indexOf(id);
        const range = ordered.slice(Math.min(start, end), Math.max(start, end) + 1);
        return {
          ids: additive ? [...new Set([...previous.ids, ...range])] : range,
          active: id,
          anchor: previous.anchor,
        };
      }
      if (additive) {
        const removed = previous.ids.includes(id);
        const ids = removed ? previous.ids.filter((item) => item !== id) : [...previous.ids, id];
        return { ids, active: removed ? ids.at(-1) ?? null : id, anchor: id };
      }
      return { ids: [id], active: id, anchor: id };
    });
  }, []);
  return { ...selection, select, selectAll, toggle };
}
