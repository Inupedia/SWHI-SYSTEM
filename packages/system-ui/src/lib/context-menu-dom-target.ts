import {
  CONTEXT_MENU_SELECTED_TEXT_MAX_CHARS,
  isWithinClipboardByteBudget,
  normalizeSafeContextMenuHref,
  type ContextMenuBuiltinAction,
  type SdkContextMenuTargetContext,
} from '@swhi/system-contracts';

const NON_TEXT_TYPES = new Set([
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

export interface LocalContextDomSnapshot {
  readonly element: HTMLElement | null;
  readonly isMutable: boolean;
  readonly isSensitive: boolean;
  readonly selectionStart: number;
  readonly selectionEnd: number;
  readonly contentEditableRange: Range | null;
  readonly targetContext?: SdkContextMenuTargetContext;
}

function isSensitiveDomNode(el: Element | null): boolean {
  if (!el) return false;
  if (el instanceof HTMLInputElement && el.type.toLowerCase() === 'password') return true;
  return Boolean(
    el.closest('[data-clipboard-sensitive="true"], [data-swhi-internal-copy="true"]')
  );
}

function isSelectionTouchingSensitive(sel: Selection | null): boolean {
  if (!sel || sel.rangeCount === 0) return false;
  const toEl = (n: Node | null): Element | null =>
    !n ? null : n instanceof Element ? n : n.parentElement;
  if (isSensitiveDomNode(toEl(sel.anchorNode)) || isSensitiveDomNode(toEl(sel.focusNode))) {
    return true;
  }
  for (let i = 0; i < sel.rangeCount; i += 1) {
    if (isSensitiveDomNode(toEl(sel.getRangeAt(i).commonAncestorContainer))) {
      return true;
    }
  }
  return false;
}

function clampLocalSelectedText(raw: string): string | undefined {
  if (!raw) return undefined;
  const sliced =
    raw.length > CONTEXT_MENU_SELECTED_TEXT_MAX_CHARS
      ? raw.slice(0, CONTEXT_MENU_SELECTED_TEXT_MAX_CHARS)
      : raw;
  if (!isWithinClipboardByteBudget(sliced)) {
    const trimmed = sliced.slice(0, 12_000);
    return trimmed && isWithinClipboardByteBudget(trimmed) ? trimmed : undefined;
  }
  return sliced;
}

/**
 * Shared single-source DOM right-click target snapshot used by both
 * `StandaloneContextMenuController` (`@swhi/system-ui`) and `SystemContextMenuHost` (`apps/system`).
 */
export function captureLocalContextDomSnapshot(
  rawTarget: EventTarget | null
): LocalContextDomSnapshot {
  const el = rawTarget instanceof Element ? rawTarget : null;
  const sensitive = isSensitiveDomNode(el);

  let control: HTMLElement | null = null;
  let isMutable = false;
  if (el instanceof HTMLInputElement) {
    const t = el.type.toLowerCase();
    if (!el.disabled && (t === 'password' || !NON_TEXT_TYPES.has(t))) {
      control = el;
      isMutable = !el.readOnly;
    }
  } else if (el instanceof HTMLTextAreaElement && !el.disabled) {
    control = el;
    isMutable = !el.readOnly;
  } else if (el) {
    const ce = el.closest('[contenteditable]');
    if (ce instanceof HTMLElement && ce.isContentEditable) {
      control = ce;
      isMutable = true;
    }
  }

  let selectionStart = 0;
  let selectionEnd = 0;
  let contentEditableRange: Range | null = null;
  let rawSelected = '';

  if (control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement) {
    try {
      selectionStart = control.selectionStart ?? control.value.length;
      selectionEnd = control.selectionEnd ?? selectionStart;
    } catch {
      selectionStart = control.value.length;
      selectionEnd = selectionStart;
    }
    if (!sensitive && selectionEnd > selectionStart) {
      rawSelected = control.value.slice(selectionStart, selectionEnd);
    }
  } else if (
    control &&
    control.isContentEditable &&
    typeof window !== 'undefined' &&
    typeof window.getSelection === 'function'
  ) {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      const r = sel.getRangeAt(0);
      if (control.contains(r.commonAncestorContainer)) {
        contentEditableRange = r.cloneRange();
        if (!sensitive && !isSelectionTouchingSensitive(sel)) {
          rawSelected = r.toString();
        }
      }
    }
  } else if (!sensitive && typeof window !== 'undefined' && typeof window.getSelection === 'function') {
    const sel = window.getSelection();
    if (sel && !isSelectionTouchingSensitive(sel)) {
      const candidate = sel.toString();
      rawSelected = candidate.trim().length > 0 ? candidate : '';
    }
  }

  const selectedText = sensitive ? undefined : clampLocalSelectedText(rawSelected);

  let linkHref: string | undefined;
  if (el) {
    const anchor = el.closest('a[href]');
    if (anchor instanceof HTMLAnchorElement) {
      const safe = normalizeSafeContextMenuHref(
        anchor.getAttribute('href') ?? '',
        typeof document !== 'undefined' ? document.baseURI : undefined
      );
      if (safe) linkHref = safe;
    }
  }

  const editable = control
    ? {
        canCut: isMutable && !sensitive && Boolean(selectedText && selectedText.length > 0),
        canCopy: !sensitive && Boolean(selectedText && selectedText.length > 0),
        canPaste: isMutable,
        canSelectAll:
          isMutable ||
          (control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement
            ? control.value.length > 0
            : (control.textContent?.length ?? 0) > 0),
        isSensitive: sensitive,
      }
    : undefined;

  const hasAny = Boolean(editable || selectedText || linkHref);
  return {
    element: control ?? (el instanceof HTMLElement ? el : null),
    isMutable,
    isSensitive: sensitive,
    selectionStart,
    selectionEnd,
    contentEditableRange,
    targetContext: hasAny
      ? {
          ...(editable ? { editable } : {}),
          ...(selectedText ? { selectedText } : {}),
          ...(linkHref ? { linkHref } : {}),
        }
      : undefined,
  };
}

function dispatchLocalSyntheticPaste(target: HTMLElement, text: string): boolean {
  try {
    let dt: DataTransfer | null = null;
    if (typeof DataTransfer === 'function') {
      dt = new DataTransfer();
      dt.setData('text/plain', text);
    }
    const pasteEvt = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(pasteEvt, 'clipboardData', {
      value:
        dt ?? {
          getData: (type: string) => (type === 'text/plain' || type === 'text' ? text : ''),
          types: ['text/plain'],
          files: [],
          items: [],
        },
    });
    target.dispatchEvent(pasteEvt);
    return pasteEvt.defaultPrevented;
  } catch {
    return false;
  }
}

/**
 * Applies a builtin edit action (`cut`, `copy`, `paste`, `select-all`, `focus-target`)
 * against a `LocalContextDomSnapshot` in the current document.
 */
export function executeLocalContextBuiltinAction(
  snapshot: LocalContextDomSnapshot,
  action: ContextMenuBuiltinAction,
  pasteText?: string
): void {
  const el = snapshot.element;
  if (!el || !el.isConnected) return;
  try {
    el.focus({ preventScroll: true });
  } catch {
    // Ignore focus errors
  }

  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    const start = Math.min(snapshot.selectionStart, el.value.length);
    const end = Math.min(Math.max(start, snapshot.selectionEnd), el.value.length);
    const writeNative = (nextVal: string, caret: number) => {
      const proto =
        el instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) setter.call(el, nextVal);
      else el.value = nextVal;
      try {
        el.setSelectionRange(caret, caret);
      } catch {
        // Ignore input types without selection range
      }
      el.dispatchEvent(new Event('input', { bubbles: true }));
    };

    if (action === 'select-all') {
      el.select();
      try {
        el.setSelectionRange(0, el.value.length);
      } catch {
        // Ignore
      }
      return;
    }
    if (action === 'cut' && snapshot.isMutable && !snapshot.isSensitive && end > start) {
      writeNative(`${el.value.slice(0, start)}${el.value.slice(end)}`, start);
      return;
    }
    if (action === 'paste' && snapshot.isMutable && typeof pasteText === 'string') {
      try {
        el.setSelectionRange(start, end);
      } catch {
        // Ignore
      }
      if (dispatchLocalSyntheticPaste(el, pasteText)) return;
      writeNative(
        `${el.value.slice(0, start)}${pasteText}${el.value.slice(end)}`,
        start + pasteText.length
      );
      return;
    }
    try {
      el.setSelectionRange(start, end);
    } catch {
      // Ignore
    }
    return;
  }

  if (el.isContentEditable && typeof window !== 'undefined' && typeof document !== 'undefined') {
    const sel = window.getSelection();
    if (!sel) return;
    if (action === 'select-all') {
      const range = document.createRange();
      range.selectNodeContents(el);
      sel.removeAllRanges();
      sel.addRange(range);
      return;
    }

    let range: Range;
    if (
      snapshot.contentEditableRange &&
      el.contains(snapshot.contentEditableRange.commonAncestorContainer)
    ) {
      range = snapshot.contentEditableRange.cloneRange();
    } else {
      range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
    }
    sel.removeAllRanges();
    sel.addRange(range);

    if (action === 'cut' && snapshot.isMutable && !range.collapsed) {
      range.deleteContents();
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    } else if (action === 'paste' && snapshot.isMutable && typeof pasteText === 'string') {
      if (dispatchLocalSyntheticPaste(el, pasteText)) return;
      range.deleteContents();
      const node = document.createTextNode(pasteText);
      range.insertNode(node);
      range.setStartAfter(node);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }
}
