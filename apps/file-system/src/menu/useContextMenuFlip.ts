import { useCallback, useState, type RefCallback } from 'react';

/**
 * Arke: when the menu opens upward (`data-side=top`), the 4-key ActionRow
 * moves to the bottom (nearest the pointer). When downward, it stays on top.
 */
export function useContextMenuFlip() {
  const [attachBottom, setAttachBottom] = useState(false);

  const contentRef = useCallback<RefCallback<HTMLDivElement>>((node) => {
    if (!node) {
      setAttachBottom(false);
      return;
    }
    const sync = () => {
      const side = node.getAttribute('data-side');
      setAttachBottom(side === 'top');
    };
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(node, { attributes: true, attributeFilter: ['data-side', 'data-state'] });
    return () => obs.disconnect();
  }, []);

  return { attachBottom, contentRef };
}
