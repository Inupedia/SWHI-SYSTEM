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
    if (element.closest('[aria-hidden="true"], [inert], [hidden], fieldset[disabled]')) return false;
    if (typeof window !== 'undefined') {
      const style = window.getComputedStyle(element);
      if (style.display === 'none' || style.visibility === 'hidden') return false;
      if (element.getClientRects().length === 0) return false;
    }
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
  const activeIdx = active instanceof HTMLElement ? items.indexOf(active) : -1;
  if (event.shiftKey) {
    if (activeIdx <= 0) {
      event.preventDefault();
      last.focus({ preventScroll: true });
    }
  } else if (activeIdx === -1 || activeIdx === items.length - 1) {
    event.preventDefault();
    first.focus({ preventScroll: true });
  }
}

function isEditableElement(element: HTMLElement): boolean {
  return (
    element.tagName === 'INPUT' ||
    element.tagName === 'TEXTAREA' ||
    element.tagName === 'SELECT' ||
    element.isContentEditable
  );
}

function isKeyboardFocused(element: HTMLElement): boolean {
  if (isEditableElement(element)) return true;
  try {
    return element.matches(':focus-visible');
  } catch {
    return false;
  }
}

/**
 * Resolve the element that genuinely held keyboard focus before a shell surface opened.
 *
 * Returning `null` when the surface was triggered by a global shortcut (e.g. Cmd+K / F3
 * while focus was on `document.body`) or by a mouse click prevents restoring focus onto
 * an unrelated Menubar/Dock trigger and flashing a spurious `:focus-visible` ring on close.
 */
export function resolveSurfaceOpener(
  container: HTMLElement | null,
  openerSelector?: string
): HTMLElement | null {
  const active = document.activeElement;
  if (
    active instanceof HTMLElement &&
    active !== document.body &&
    active !== document.documentElement &&
    active.isConnected &&
    !container?.contains(active)
  ) {
    return isKeyboardFocused(active) ? active : null;
  }
  if (active instanceof HTMLElement && container?.contains(active) && openerSelector) {
    const opener = document.querySelector<HTMLElement>(openerSelector);
    return opener?.isConnected && isKeyboardFocused(opener) ? opener : null;
  }
  return null;
}

export const OPEN_MODAL_OVERLAY_SELECTOR = [
  '[role="dialog"][data-state="open"]',
  '[role="alertdialog"][data-state="open"]',
  '[data-slot="dialog-content"][data-state="open"]',
  '[role="dialog"][aria-modal="true"]',
  '[role="alertdialog"][aria-modal="true"]',
  'dialog[open]',
].join(', ');

export const OPEN_OVERLAY_SELECTOR = [
  OPEN_MODAL_OVERLAY_SELECTOR,
  '[role="menu"][data-state="open"]',
  '[role="listbox"][data-state="open"]',
  '[data-slot="popover-content"][data-state="open"]',
  '[data-slot="combobox-content"][data-open]',
].join(', ');

/**
 * Single source of truth for whether an active modal dialog (and optionally open menu/popover)
 * is mounted in the document, preventing global keyboard shortcuts from firing behind overlays.
 */
export function isOverlayOpen(options?: { includeMenus?: boolean; doc?: Document }): boolean {
  const targetDoc = options?.doc ?? (typeof document !== 'undefined' ? document : undefined);
  if (!targetDoc) return false;
  const includeMenus = options?.includeMenus ?? true;
  return Boolean(
    targetDoc.querySelector(includeMenus ? OPEN_OVERLAY_SELECTOR : OPEN_MODAL_OVERLAY_SELECTOR)
  );
}
