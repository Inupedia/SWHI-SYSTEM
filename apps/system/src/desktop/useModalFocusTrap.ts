import { useEffect, type RefObject } from 'react';
import { containTabKey } from '@swhi/system-ui';

/** Keep Tab inside a modal shell overlay. Arrow keys and Escape stay with the overlay. */
export function useModalFocusTrap(open: boolean, rootRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      const container = rootRef.current;
      if (!container) return;
      containTabKey(event, container);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, rootRef]);
}
