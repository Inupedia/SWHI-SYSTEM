import {
  CONTEXT_MENU_SELECTED_TEXT_MAX_CHARS,
  SWHI_DISMISS_LOCAL_CONTEXT_MENU_EVENT,
  isWithinClipboardByteBudget,
  normalizeSafeContextMenuHref,
  type ContextMenuBuiltinAction,
  type SdkContextMenuEditableCapabilities,
  type SdkContextMenuTargetContext,
} from '@swhi/system-contracts';
import {
  dispatchSyntheticPasteAndInsert,
  isEditableElement,
  isSelectionTouchingSensitiveElement,
  isSensitiveElement,
} from './clipboard-dom-helpers.js';

const NON_TEXT_INPUT_TYPES = new Set([
  'password',
  'file',
  'checkbox',
  'radio',
  'button',
  'submit',
  'reset',
  'hidden',
  'range',
  'color',
  'image',
]);

export interface ContextTargetSnapshot {
  readonly element: HTMLElement | null;
  readonly isMutableEditable: boolean;
  readonly isSensitive: boolean;
  readonly inputSelection: {
    start: number;
    end: number;
    direction: 'forward' | 'backward' | 'none';
  } | null;
  readonly contentEditableRange: Range | null;
  readonly targetContext: SdkContextMenuTargetContext | undefined;
}

function resolveTextControlTarget(rawTarget: EventTarget | null): HTMLElement | null {
  const el = rawTarget instanceof Element ? rawTarget : null;
  if (!el) return null;

  if (el instanceof HTMLInputElement) {
    const type = el.type.toLowerCase();
    if (type === 'password' || !NON_TEXT_INPUT_TYPES.has(type)) {
      return el.disabled ? null : el;
    }
    return null;
  }
  if (el instanceof HTMLTextAreaElement) {
    return el.disabled ? null : el;
  }
  const editableHost = el.closest('[contenteditable]');
  if (editableHost instanceof HTMLElement && editableHost.isContentEditable) {
    return editableHost;
  }
  if (el instanceof HTMLElement && el.isContentEditable) {
    return el;
  }
  return null;
}

function clampSelectedText(raw: string): string | undefined {
  if (!raw) return undefined;
  const sliced =
    raw.length > CONTEXT_MENU_SELECTED_TEXT_MAX_CHARS
      ? raw.slice(0, CONTEXT_MENU_SELECTED_TEXT_MAX_CHARS)
      : raw;
  if (!sliced || !isWithinClipboardByteBudget(sliced)) {
    // Trim down cleanly to stay within RPC UTF-8 budget if multi-byte characters exceed 48 KiB
    const conservative = sliced.slice(0, 12_000);
    return conservative.length > 0 && isWithinClipboardByteBudget(conservative)
      ? conservative
      : undefined;
  }
  return sliced;
}

/**
 * Synchronously snapshots the right-clicked DOM target, selection range, link href,
 * and editable capabilities BEFORE any focus shift occurs.
 */
export function captureContextTargetSnapshot(rawTarget: EventTarget | null): ContextTargetSnapshot {
  const targetEl = rawTarget instanceof Element ? rawTarget : null;
  const sensitive =
    isSensitiveElement(targetEl) ||
    (typeof document !== 'undefined' &&
      targetEl !== null &&
      targetEl === document.activeElement &&
      isSensitiveElement(document.activeElement));

  const control = resolveTextControlTarget(rawTarget);
  const mutableEditable =
    control instanceof HTMLInputElement && control.type.toLowerCase() === 'password'
      ? !control.disabled && !control.readOnly
      : isEditableElement(control);

  let inputSelection: ContextTargetSnapshot['inputSelection'] = null;
  let contentEditableRange: Range | null = null;

  if (control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement) {
    try {
      const start = control.selectionStart ?? control.value.length;
      const end = control.selectionEnd ?? start;
      const direction = control.selectionDirection ?? 'none';
      inputSelection = { start, end, direction };
    } catch {
      inputSelection = {
        start: control.value.length,
        end: control.value.length,
        direction: 'none',
      };
    }
  } else if (
    control &&
    control.isContentEditable &&
    typeof window !== 'undefined' &&
    typeof window.getSelection === 'function'
  ) {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0);
      if (control.contains(range.commonAncestorContainer)) {
        contentEditableRange = range.cloneRange();
      }
    }
  }

  let rawSelected = '';
  if (!sensitive) {
    if (control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement) {
      const start = inputSelection?.start ?? 0;
      const end = inputSelection?.end ?? 0;
      rawSelected = end > start ? control.value.slice(start, end) : '';
    } else if (control && control.isContentEditable) {
      rawSelected = contentEditableRange ? contentEditableRange.toString() : '';
    } else if (typeof window !== 'undefined' && typeof window.getSelection === 'function') {
      const sel = window.getSelection();
      if (sel && !isSelectionTouchingSensitiveElement(sel)) {
        const candidate = sel.toString();
        rawSelected = candidate.trim().length > 0 ? candidate : '';
      }
    }
  }
  const selectedText = sensitive ? undefined : clampSelectedText(rawSelected);

  let editable: SdkContextMenuEditableCapabilities | undefined;
  if (control) {
    const hasNonEmptySelection = Boolean(selectedText && selectedText.length > 0);
    const hasSelectableContent =
      control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement
        ? control.value.length > 0
        : (control.textContent?.length ?? 0) > 0;

    editable = {
      canCut: mutableEditable && !sensitive && hasNonEmptySelection,
      canCopy: !sensitive && hasNonEmptySelection,
      canPaste: mutableEditable,
      canSelectAll: hasSelectableContent || mutableEditable,
      isSensitive: sensitive,
    };
  }

  let linkHref: string | undefined;
  if (targetEl) {
    const anchor = targetEl.closest('a[href]');
    if (anchor instanceof HTMLAnchorElement) {
      const rawAttr = anchor.getAttribute('href') ?? '';
      const baseUri = typeof document !== 'undefined' ? document.baseURI : undefined;
      const normalized = normalizeSafeContextMenuHref(rawAttr, baseUri);
      if (normalized) {
        linkHref = normalized;
      }
    }
  }

  const hasAnyTarget = Boolean(editable || selectedText || linkHref);
  const targetContext: SdkContextMenuTargetContext | undefined = hasAnyTarget
    ? {
        ...(editable ? { editable } : {}),
        ...(selectedText ? { selectedText } : {}),
        ...(linkHref ? { linkHref } : {}),
      }
    : undefined;

  return {
    element: control ?? (targetEl instanceof HTMLElement ? targetEl : null),
    isMutableEditable: mutableEditable,
    isSensitive: sensitive,
    inputSelection,
    contentEditableRange,
    targetContext,
  };
}

function restoreControlFocusAndSelection(snapshot: ContextTargetSnapshot): HTMLElement | null {
  const el = snapshot.element;
  if (!el || !el.isConnected) return null;
  try {
    el.focus({ preventScroll: true });
  } catch {
    // Ignore non-focusable element errors
  }

  if (
    snapshot.inputSelection &&
    (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)
  ) {
    try {
      const start = Math.min(snapshot.inputSelection.start, el.value.length);
      const end = Math.min(Math.max(start, snapshot.inputSelection.end), el.value.length);
      el.setSelectionRange(start, end, snapshot.inputSelection.direction);
    } catch {
      // Ignore input types that disallow setSelectionRange
    }
  } else if (
    snapshot.contentEditableRange &&
    el.isContentEditable &&
    typeof window !== 'undefined' &&
    typeof window.getSelection === 'function'
  ) {
    try {
      const sel = window.getSelection();
      if (sel && el.contains(snapshot.contentEditableRange.commonAncestorContainer)) {
        sel.removeAllRanges();
        sel.addRange(snapshot.contentEditableRange.cloneRange());
      }
    } catch {
      // Ignore detached range errors
    }
  }

  return el;
}

/**
 * Applies a Host-confirmed builtin edit action (`cut`, `copy`, `paste`, `select-all`, `focus-target`)
 * against the previously snapshotted target inside the application document.
 */
export function applyBuiltinContextMenuAction(
  snapshot: ContextTargetSnapshot | null,
  action: ContextMenuBuiltinAction,
  pasteText?: string
): boolean {
  if (!snapshot) return false;
  const el = restoreControlFocusAndSelection(snapshot);
  if (!el) return false;

  if (action === 'focus-target' || action === 'copy') {
    return true;
  }

  if (action === 'select-all') {
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      el.select();
      try {
        el.setSelectionRange(0, el.value.length);
      } catch {
        // Ignore input types without selection range support
      }
      return true;
    }
    if (
      el.isContentEditable &&
      typeof document !== 'undefined' &&
      typeof window !== 'undefined' &&
      typeof window.getSelection === 'function'
    ) {
      const range = document.createRange();
      range.selectNodeContents(el);
      const sel = window.getSelection();
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(range);
        return true;
      }
    }
    return false;
  }

  if (action === 'cut') {
    if (!snapshot.isMutableEditable || snapshot.isSensitive) return false;
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      const start = Math.min(snapshot.inputSelection?.start ?? 0, el.value.length);
      const end = Math.min(Math.max(start, snapshot.inputSelection?.end ?? start), el.value.length);
      if (end <= start) return false;
      const nextValue = `${el.value.slice(0, start)}${el.value.slice(end)}`;
      const proto =
        el instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
      const nativeSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (nativeSetter) {
        nativeSetter.call(el, nextValue);
      } else {
        el.value = nextValue;
      }
      try {
        el.setSelectionRange(start, start);
      } catch {
        // Ignore selection range errors
      }
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    }
    if (
      el.isContentEditable &&
      typeof window !== 'undefined' &&
      typeof window.getSelection === 'function'
    ) {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        if (!range.collapsed && el.contains(range.commonAncestorContainer)) {
          range.deleteContents();
          range.collapse(true);
          sel.removeAllRanges();
          sel.addRange(range);
          el.dispatchEvent(new Event('input', { bubbles: true }));
          return true;
        }
      }
    }
    return false;
  }

  if (action === 'paste') {
    if (!snapshot.isMutableEditable || typeof pasteText !== 'string') return false;
    if (
      el.isContentEditable &&
      !snapshot.contentEditableRange &&
      typeof document !== 'undefined' &&
      typeof window !== 'undefined' &&
      typeof window.getSelection === 'function'
    ) {
      const sel = window.getSelection();
      if (sel) {
        const endRange = document.createRange();
        endRange.selectNodeContents(el);
        endRange.collapse(false);
        sel.removeAllRanges();
        sel.addRange(endRange);
      }
    }
    return dispatchSyntheticPasteAndInsert(el, { text: pasteText, kind: 'text' });
  }

  return false;
}

/**
 * Safely dismisses any open local Radix `<ContextMenu>` in the current document
 * without dispatching an unconditional `Escape` that could close a `<Dialog>`.
 */
export function dismissLocalContextMenusInDocument(targetWindow?: Window): void {
  const win = targetWindow ?? (typeof window !== 'undefined' ? window : undefined);
  if (!win || typeof win.document === 'undefined') return;

  win.dispatchEvent(new CustomEvent(SWHI_DISMISS_LOCAL_CONTEXT_MENU_EVENT));

  const openMenu = win.document.querySelector<HTMLElement>('[role="menu"][data-state="open"]');
  if (openMenu) {
    openMenu.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Escape',
        code: 'Escape',
        bubbles: true,
        cancelable: true,
      })
    );
  }
}

/**
 * Synchronous window-level bubble guard that suppresses the browser's native
 * context menu before `await createWorkspaceClient()` finishes (zero race with
 * React/Radix `#root` menus or `@swhi/system-sdk`'s `document` bubble bridge).
 */
export function installContextMenuGuard(targetWindow?: Window): () => void {
  const win = targetWindow ?? (typeof window !== 'undefined' ? window : undefined);
  if (!win) return () => {};

  const onWindowContextMenu = (event: MouseEvent) => {
    if (!event.defaultPrevented) {
      event.preventDefault();
    }
  };

  win.addEventListener('contextmenu', onWindowContextMenu, false);
  return () => {
    win.removeEventListener('contextmenu', onWindowContextMenu, false);
  };
}
