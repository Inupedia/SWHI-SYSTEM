import type {
  ClipboardDragStateEvent,
  ClipboardItemKind,
  ClipboardPasteTextEvent,
} from '@swhi/system-contracts';
import type { SystemCore } from '@swhi/system-core';
import type { SystemRuntime } from '@swhi/system-runtime';

export interface ClipboardWindowTarget {
  readonly token: string | symbol | number;
  focusIframe(): void;
  sendPaste(payload: ClipboardPasteTextEvent): boolean;
  sendDragState?(payload: ClipboardDragStateEvent): boolean;
}

type CapturedPasteOrigin =
  | {
      kind: 'host-input';
      element: HTMLInputElement | HTMLTextAreaElement;
      selectionStart: number;
      selectionEnd: number;
    }
  | {
      kind: 'host-contenteditable';
      element: HTMLElement;
    }
  | {
      kind: 'window';
      windowId: string;
    };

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

const windowTargets = new Map<string, ClipboardWindowTarget>();
let capturedOrigin: CapturedPasteOrigin | null = null;

export function registerClipboardWindowTarget(
  windowId: string,
  target: ClipboardWindowTarget
): void {
  windowTargets.set(windowId, target);
}

export function unregisterClipboardWindowTarget(
  windowId: string,
  token: string | symbol | number
): void {
  const current = windowTargets.get(windowId);
  if (current && current.token === token) {
    windowTargets.delete(windowId);
  }
}

export function resetClipboardWindowTargets(): void {
  windowTargets.clear();
  capturedOrigin = null;
}

export function clearCapturedClipboardOrigin(): void {
  capturedOrigin = null;
}

export function broadcastClipboardDragState(payload: ClipboardDragStateEvent): void {
  for (const target of windowTargets.values()) {
    try {
      target.sendDragState?.(payload);
    } catch {
      // Isolate unresponsive bridge instances
    }
  }
}

function isEligibleHostTextControl(
  el: Element | null
): el is HTMLInputElement | HTMLTextAreaElement {
  if (!el || !el.isConnected) return false;
  if (el.closest('#clipboard-shelf-overlay')) return false;
  if (el.closest('[data-clipboard-sensitive="true"]')) return false;
  if (el instanceof HTMLInputElement) {
    return (
      !NON_TEXT_INPUT_TYPES.has(el.type.toLowerCase()) &&
      !el.disabled &&
      !el.readOnly
    );
  }
  if (el instanceof HTMLTextAreaElement) {
    return !el.disabled && !el.readOnly;
  }
  return false;
}

/**
 * Snapshots the active editable target or focused app window right before opening
 * the Clipboard Shelf so picking a card can paste straight back where the user was typing.
 */
export function captureClipboardPasteOrigin(focusedWindowId: string | null): void {
  if (typeof document !== 'undefined') {
    const active = document.activeElement;
    if (isEligibleHostTextControl(active)) {
      capturedOrigin = {
        kind: 'host-input',
        element: active,
        selectionStart: active.selectionStart ?? active.value.length,
        selectionEnd: active.selectionEnd ?? active.value.length,
      };
      return;
    }
    if (
      active instanceof HTMLElement &&
      active.isConnected &&
      active.isContentEditable &&
      !active.closest('#clipboard-shelf-overlay') &&
      !active.closest('[data-clipboard-sensitive="true"]')
    ) {
      capturedOrigin = { kind: 'host-contenteditable', element: active };
      return;
    }
  }

  if (focusedWindowId) {
    capturedOrigin = { kind: 'window', windowId: focusedWindowId };
    return;
  }

  capturedOrigin = null;
}

export type ClipboardDeliveryOutcome = 'pasted-host' | 'pasted-window' | 'copied-only';

/**
 * Writes selected item to the OS clipboard (guaranteed `⌘V` availability), closes the shelf,
 * and attempts direct paste-back into the captured host input or focused app iframe.
 */
export async function deliverClipboardSelection(input: {
  text: string;
  contentKind: ClipboardItemKind;
  core: SystemCore;
  runtime: SystemRuntime;
}): Promise<ClipboardDeliveryOutcome> {
  const { text, contentKind, core, runtime } = input;
  const origin = capturedOrigin;
  capturedOrigin = null;

  try {
    await runtime.clipboard.writeText(text);
  } catch {
    // Continue to direct target insertion even if browser clipboard permission was restricted
  }

  if (
    origin?.kind === 'host-input' &&
    contentKind !== 'file-ref' &&
    isEligibleHostTextControl(origin.element)
  ) {
    core.setOverlay('none');
    const el = origin.element;
    el.focus({ preventScroll: true });
    const start = Math.min(origin.selectionStart, el.value.length);
    const end = Math.min(Math.max(start, origin.selectionEnd), el.value.length);
    const nextValue = `${el.value.slice(0, start)}${text}${el.value.slice(end)}`;
    const proto =
      el instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) {
      setter.call(el, nextValue);
    } else {
      el.value = nextValue;
    }
    const caret = start + text.length;
    try {
      el.setSelectionRange(caret, caret);
    } catch {
      // Ignore input types that disallow selection range
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return 'pasted-host';
  }

  if (
    origin?.kind === 'host-contenteditable' &&
    contentKind !== 'file-ref' &&
    origin.element.isConnected &&
    origin.element.isContentEditable
  ) {
    core.setOverlay('none');
    origin.element.focus({ preventScroll: true });
    origin.element.appendChild(document.createTextNode(text));
    origin.element.dispatchEvent(new Event('input', { bubbles: true }));
    return 'pasted-host';
  }

  if (origin?.kind === 'window') {
    const winState = core.getState().windows[origin.windowId];
    const target = windowTargets.get(origin.windowId);
    if (winState && winState.mode !== 'minimized' && target) {
      core.focusWindow(origin.windowId);
      target.focusIframe();
      const delivered = target.sendPaste({ text, kind: contentKind });
      if (delivered) {
        return 'pasted-window';
      }
    }
  }

  core.setOverlay('none');
  return 'copied-only';
}
