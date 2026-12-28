import {
  ClipboardPasteTextEventSchema,
  ClipboardRecordCopyPayloadSchema,
  SWHI_CLIPBOARD_WRITE_EVENT,
  isClipboardToggleShortcut,
  isWithinClipboardByteBudget,
  type ClipboardPasteTextEvent,
  type FileRef,
  parseFilesFromClipboardText,
} from '@swhi/system-contracts';
import { WorkspaceSdkError } from '../errors.js';
import type { RpcTransport } from '../transport/port-transport.js';

export type ClipboardPasteHandler = (payload: ClipboardPasteTextEvent) => boolean | void;

export interface ClipboardSdk {
  /** Requests the Host desktop shell to open the Paste-style clipboard shelf. */
  open(): Promise<void>;
  /** Writes plain text to the system clipboard and records it in the Host clipboard history. */
  writeText(text: string): Promise<void>;
  /** Records an already-copied plain text item in the Host clipboard history (write-only). */
  recordCopy(text: string): Promise<void>;
  /** Subscribes to explicit paste-back events triggered when the user picks a card in the Host shelf. */
  onPasteText(handler: ClipboardPasteHandler): () => void;
}

export interface InternalClipboardModule {
  readonly sdk: ClipboardSdk;
  bindIframeDomBridge(): () => void;
  dispose(): void;
}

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

const DEDUPE_WINDOW_MS = 350;

type WriteTextListener = (text: string) => void;
const globalWriteTextListeners = new Set<WriteTextListener>();
let restorePatchedWriteText: (() => void) | null = null;
let bypassWriteTextHookDepth = 0;

function isSensitiveElement(node: EventTarget | Element | null): boolean {
  if (!node || typeof Element === 'undefined' || !(node instanceof Element)) return false;
  if (node instanceof HTMLInputElement && node.type.toLowerCase() === 'password') {
    return true;
  }
  return Boolean(
    node.closest('[data-clipboard-sensitive="true"], [data-swhi-internal-copy="true"]')
  );
}

function isEditableElement(node: Element | null): node is HTMLElement {
  if (!node || !(node instanceof HTMLElement) || !node.isConnected) return false;
  if (node instanceof HTMLInputElement) {
    return (
      !NON_TEXT_INPUT_TYPES.has(node.type.toLowerCase()) &&
      !node.disabled &&
      !node.readOnly
    );
  }
  if (node instanceof HTMLTextAreaElement) {
    return !node.disabled && !node.readOnly;
  }
  return node.isContentEditable;
}

function readControlSelection(node: EventTarget | Element | null): string {
  if (
    typeof HTMLInputElement !== 'undefined' &&
    (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement)
  ) {
    if (node instanceof HTMLInputElement && node.type.toLowerCase() === 'password') {
      return '';
    }
    const start = node.selectionStart ?? 0;
    const end = node.selectionEnd ?? 0;
    if (end > start) {
      return node.value.slice(start, end);
    }
  }
  return '';
}

function readSelectedTextFromTarget(target: EventTarget | null): string {
  const fromTarget = readControlSelection(target);
  if (fromTarget) return fromTarget;
  if (typeof document !== 'undefined') {
    const fromActive = readControlSelection(document.activeElement);
    if (fromActive) return fromActive;
  }
  if (typeof window !== 'undefined' && typeof window.getSelection === 'function') {
    return window.getSelection()?.toString() ?? '';
  }
  return '';
}

function installGlobalWriteTextObserver(listener: WriteTextListener): () => void {
  globalWriteTextListeners.add(listener);

  if (
    !restorePatchedWriteText &&
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    const clipboardObj = navigator.clipboard;
    const originalWriteText = clipboardObj.writeText;
    try {
      const ownDesc = Object.getOwnPropertyDescriptor(clipboardObj, 'writeText');
      const canPatchOwn = !ownDesc || Boolean(ownDesc.writable || ownDesc.configurable);
      if (canPatchOwn) {
        const wrapped = function patchedClipboardWriteText(
          this: Clipboard,
          text: string
        ): Promise<void> {
          const receiver = this ?? clipboardObj;
          const result = originalWriteText.call(receiver, text);
          if (bypassWriteTextHookDepth === 0 && typeof text === 'string') {
            Promise.resolve(result)
              .then(() => {
                if (
                  typeof document !== 'undefined' &&
                  isSensitiveElement(document.activeElement)
                ) {
                  return;
                }
                for (const fn of Array.from(globalWriteTextListeners)) {
                  try {
                    fn(text);
                  } catch {
                    // Isolate listener errors from application clipboard calls
                  }
                }
              })
              .catch(() => {});
          }
          return result;
        };

        Object.defineProperty(clipboardObj, 'writeText', {
          value: wrapped,
          writable: true,
          configurable: true,
        });

        restorePatchedWriteText = () => {
          try {
            if (ownDesc) {
              Object.defineProperty(clipboardObj, 'writeText', ownDesc);
            } else {
              Reflect.deleteProperty(clipboardObj, 'writeText');
            }
          } catch {
            // Ignore cleanup failure on exotic host objects
          }
          restorePatchedWriteText = null;
        };
      }
    } catch {
      // Read-only / non-configurable clipboard (e.g., locked test mock): degrade gracefully
      restorePatchedWriteText = null;
    }
  }

  return () => {
    globalWriteTextListeners.delete(listener);
    if (globalWriteTextListeners.size === 0 && restorePatchedWriteText) {
      restorePatchedWriteText();
    }
  };
}

async function writeToBrowserClipboardRaw(text: string): Promise<void> {
  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    bypassWriteTextHookDepth += 1;
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Fall through to execCommand fallback
    } finally {
      bypassWriteTextHookDepth = Math.max(0, bypassWriteTextHookDepth - 1);
    }
  }

  if (typeof document !== 'undefined' && document.body) {
    const prevActive =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const prevSel =
      prevActive instanceof HTMLInputElement || prevActive instanceof HTMLTextAreaElement
        ? { start: prevActive.selectionStart, end: prevActive.selectionEnd }
        : null;
    const selection =
      typeof window !== 'undefined' && typeof window.getSelection === 'function'
        ? window.getSelection()
        : null;
    const savedRanges: Range[] = [];
    if (selection) {
      for (let i = 0; i < selection.rangeCount; i += 1) {
        savedRanges.push(selection.getRangeAt(i).cloneRange());
      }
    }
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'true');
    textarea.setAttribute('data-clipboard-sensitive', 'true');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    try {
      textarea.focus({ preventScroll: true });
      textarea.select();
      textarea.setSelectionRange(0, text.length);
      const ok = typeof document.execCommand === 'function' && document.execCommand('copy');
      if (ok) return;
    } finally {
      textarea.remove();
      if (selection && savedRanges.length > 0) {
        try {
          selection.removeAllRanges();
          for (const r of savedRanges) selection.addRange(r);
        } catch {
          // Ignore detached range restoration errors
        }
      }
      if (prevActive && prevActive.isConnected) {
        try {
          prevActive.focus({ preventScroll: true });
          if (
            prevSel &&
            prevSel.start !== null &&
            prevSel.end !== null &&
            (prevActive instanceof HTMLInputElement || prevActive instanceof HTMLTextAreaElement)
          ) {
            prevActive.setSelectionRange(prevSel.start, prevSel.end);
          }
        } catch {
          // Ignore focus restoration errors
        }
      }
    }
  }

  throw new WorkspaceSdkError('NOT_SUPPORTED', '当前浏览器环境不支持写入系统剪贴板');
}

function dispatchSyntheticPasteAndInsert(
  target: HTMLElement,
  payload: ClipboardPasteTextEvent
): boolean {
  target.focus({ preventScroll: true });

  // 1. Dispatch cancelable `paste` event first so rich editors (e.g. RichMessageEditor parsing FileRef) handle it natively.
  try {
    let dt: DataTransfer | null = null;
    if (typeof DataTransfer === 'function') {
      dt = new DataTransfer();
      dt.setData('text/plain', payload.text);
    }
    const pasteEvent = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(pasteEvent, 'clipboardData', {
      value:
        dt ?? {
          getData: (type: string) =>
            type === 'text/plain' || type === 'text' ? payload.text : '',
          types: ['text/plain'],
          files: [],
          items: [],
        },
    });
    target.dispatchEvent(pasteEvent);
    if (pasteEvent.defaultPrevented) {
      return true;
    }
  } catch {
    // Continue to controlled input insertion fallback
  }

  // Never dump raw `swhi-files-clipboard:v1` JSON into plain text inputs that did not consume the paste event.
  if (payload.kind === 'file-ref') {
    return false;
  }

  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
    const start = target.selectionStart ?? target.value.length;
    const end = target.selectionEnd ?? target.value.length;
    const nextValue = `${target.value.slice(0, start)}${payload.text}${target.value.slice(end)}`;
    const proto =
      target instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    const nativeSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (nativeSetter) {
      nativeSetter.call(target, nextValue);
    } else {
      target.value = nextValue;
    }
    const nextCaret = start + payload.text.length;
    try {
      target.setSelectionRange(nextCaret, nextCaret);
    } catch {
      // Some input types (e.g. email in certain engines) disallow setSelectionRange
    }
    target.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }

  if (target.isContentEditable && typeof window !== 'undefined' && typeof document !== 'undefined') {
    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0) {
      const range = selection.getRangeAt(0);
      if (target.contains(range.commonAncestorContainer)) {
        range.deleteContents();
        const textNode = document.createTextNode(payload.text);
        range.insertNode(textNode);
        range.setStartAfter(textNode);
        range.collapse(true);
        selection.removeAllRanges();
        selection.addRange(range);
        target.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      }
    }
    target.appendChild(document.createTextNode(payload.text));
    target.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }

  return false;
}

export function createClipboardModule(transport: RpcTransport): InternalClipboardModule {
  const pasteHandlers = new Set<ClipboardPasteHandler>();
  let lastEditableTarget: HTMLElement | null = null;
  let lastRecordedText = '';
  let lastRecordedAt = 0;

  const sendRecordCopyBestEffort = async (text: string): Promise<void> => {
    if (!transport.isConnected() || !isWithinClipboardByteBudget(text)) {
      return;
    }
    const parsed = ClipboardRecordCopyPayloadSchema.safeParse({ text });
    if (!parsed.success) return;

    const now = Date.now();
    if (text === lastRecordedText && now - lastRecordedAt < DEDUPE_WINDOW_MS) {
      return;
    }
    lastRecordedText = text;
    lastRecordedAt = now;
    await transport.request('clipboard.recordCopy', parsed.data);
  };

  const unsubPasteEvent = transport.onEvent('clipboard.pasteText', (rawPayload) => {
    const parsed = ClipboardPasteTextEventSchema.safeParse(rawPayload);
    if (!parsed.success) return;

    for (const handler of Array.from(pasteHandlers)) {
      try {
        if (handler(parsed.data) === true) return;
      } catch {
        // Isolate custom handler errors
      }
    }

    if (typeof document === 'undefined') return;
    const candidate = isEditableElement(document.activeElement)
      ? document.activeElement
      : isEditableElement(lastEditableTarget)
        ? lastEditableTarget
        : null;
    if (!candidate || isSensitiveElement(candidate)) return;
    dispatchSyntheticPasteAndInsert(candidate, parsed.data);
  });

  const sdk: ClipboardSdk = {
    async open() {
      await transport.request('clipboard.open');
    },
    async recordCopy(text: string) {
      await sendRecordCopyBestEffort(text);
    },
    async writeText(text: string) {
      await writeToBrowserClipboardRaw(text);
      void sendRecordCopyBestEffort(text).catch(() => {});
    },
    onPasteText(handler: ClipboardPasteHandler) {
      pasteHandlers.add(handler);
      return () => {
        pasteHandlers.delete(handler);
      };
    },
  };

  const bindIframeDomBridge = (): (() => void) => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return () => {};
    }

    const onFocusIn = (event: FocusEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (isEditableElement(target) && !isSensitiveElement(target)) {
        lastEditableTarget = target;
      }
    };

    const onCopyOrCut = (event: ClipboardEvent) => {
      if (isSensitiveElement(event.target) || isSensitiveElement(document.activeElement)) {
        return;
      }
      const fromEvent = event.clipboardData?.getData('text/plain') ?? '';
      const text = fromEvent || readSelectedTextFromTarget(event.target);
      if (!isWithinClipboardByteBudget(text)) return;
      void sendRecordCopyBestEffort(text).catch(() => {});
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (!transport.isConnected()) return;
      if (isClipboardToggleShortcut(event)) {
        event.preventDefault();
        void sdk.open().catch(() => {});
      }
    };

    const onProgrammaticWrite = (event: Event) => {
      const detail = (event as CustomEvent<{ text?: unknown }>).detail;
      if (!detail || typeof detail.text !== 'string') return;
      if (isSensitiveElement(document.activeElement)) return;
      void sendRecordCopyBestEffort(detail.text).catch(() => {});
    };

    const onDropGuard = (event: DragEvent) => {
      if (event.defaultPrevented) return;
      const target = event.target;
      if (
        !(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)
      ) {
        return;
      }
      const droppedText = event.dataTransfer?.getData('text/plain') ?? '';
      const fileRefs: Array<{ fileRef: FileRef; name?: string }> | null =
        droppedText ? parseFilesFromClipboardText(droppedText) : null;
      if (fileRefs && fileRefs.length > 0) {
        // Prevent dumping raw `swhi-files-clipboard:v1` JSON into plain `<input>` / `<textarea>` controls.
        event.preventDefault();
      }
    };

    window.addEventListener('focusin', onFocusIn, { capture: true });
    window.addEventListener('copy', onCopyOrCut, { capture: true });
    window.addEventListener('cut', onCopyOrCut, { capture: true });
    window.addEventListener('keydown', onKeyDown, { capture: true });
    window.addEventListener(SWHI_CLIPBOARD_WRITE_EVENT, onProgrammaticWrite);
    window.addEventListener('drop', onDropGuard);
    const removeWriteObserver = installGlobalWriteTextObserver((text) => {
      void sendRecordCopyBestEffort(text).catch(() => {});
    });

    return () => {
      window.removeEventListener('focusin', onFocusIn, { capture: true });
      window.removeEventListener('copy', onCopyOrCut, { capture: true });
      window.removeEventListener('cut', onCopyOrCut, { capture: true });
      window.removeEventListener('keydown', onKeyDown, { capture: true });
      window.removeEventListener(SWHI_CLIPBOARD_WRITE_EVENT, onProgrammaticWrite);
      window.removeEventListener('drop', onDropGuard);
      removeWriteObserver();
    };
  };

  return {
    sdk,
    bindIframeDomBridge,
    dispose() {
      unsubPasteEvent();
      pasteHandlers.clear();
      lastEditableTarget = null;
    },
  };
}
