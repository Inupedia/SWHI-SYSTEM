const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

function focusableWithin(container: HTMLElement) {
  return [...container.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((element) => {
    if (element.tabIndex < 0) return false;
    if (element.closest('[aria-hidden="true"]')) return false;
    return true;
  });
}

/** Keep Tab and Shift+Tab inside a modal. Other keys are left untouched. */
export function containTabKey(event: KeyboardEvent, container: HTMLElement) {
  if (event.key !== 'Tab') return;
  const items = focusableWithin(container);
  if (items.length === 0) {
    event.preventDefault();
    container.focus({ preventScroll: true });
    return;
  }
  const first = items[0]!;
  const last = items[items.length - 1]!;
  const active = document.activeElement;
  const inside = active instanceof Node && container.contains(active);
  if (event.shiftKey) {
    if (!inside || active === first) {
      event.preventDefault();
      last.focus({ preventScroll: true });
    }
  } else if (!inside || active === last) {
    event.preventDefault();
    first.focus({ preventScroll: true });
  }
}

/**
 * Resolve the element that opened a shell surface. Focus may already have moved
 * into the surface by the time a passive effect runs, so fall back to the
 * button that declares `aria-controls` for it.
 */
export function resolveSurfaceOpener(
  container: HTMLElement | null,
  openerSelector: string
): HTMLElement | null {
  const active = document.activeElement;
  if (
    active instanceof HTMLElement &&
    active !== document.body &&
    active.isConnected &&
    !container?.contains(active)
  ) {
    return active;
  }
  const opener = document.querySelector<HTMLElement>(openerSelector);
  return opener?.isConnected ? opener : null;
}
