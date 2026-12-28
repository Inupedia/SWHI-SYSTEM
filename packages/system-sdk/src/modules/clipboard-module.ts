import {
  ClipboardDragStateEventSchema,
  ClipboardPasteTextEventSchema,
  ClipboardRecordCopyPayloadSchema,
  SWHI_CLIPBOARD_WRITE_EVENT,
  isClipboardToggleShortcut,
  isWithinClipboardByteBudget,
  parseClipboardNodesFromText,
  type ClipboardDragStateEvent,
  type ClipboardPasteTextEvent,
} from '@swhi/system-contracts';
import type { RpcTransport } from '../transport/port-transport.js';
import {
  dispatchSyntheticPasteAndInsert,
  installGlobalWriteTextObserver,
  isEditableElement,
  isSensitiveElement,
  readSelectedTextFromTarget,
  writeToBrowserClipboardRaw,
} from './clipboard-dom-helpers.js';

export type ClipboardPasteHandler = (payload: ClipboardPasteTextEvent) => boolean | void;
export type ActiveClipboardDrag = Extract<ClipboardDragStateEvent, { active: true }>;
export type ClipboardDragStateHandler = (state: ClipboardDragStateEvent) => void;

export interface ClipboardSdk {
  /** Requests the Host desktop shell to open the Paste-style clipboard shelf. */
  open(): Promise<void>;
  /** Writes plain text to the system clipboard and records it in the Host clipboard history. */
  writeText(text: string): Promise<void>;
  /** Records an already-copied plain text item in the Host clipboard history (write-only). */
  recordCopy(text: string): Promise<void>;
  /** Subscribes to explicit paste-back events triggered when the user picks a card in the Host shelf. */
  onPasteText(handler: ClipboardPasteHandler): () => void;
  /** Returns the currently dragged System Clipboard card while an active drag is in progress, or null. */
  getActiveDrag?(): ActiveClipboardDrag | null;
  /** Subscribes to live System Clipboard card drag start/end broadcasts from the Host shell. */
  onDragStateChange?(handler: ClipboardDragStateHandler): () => void;
  /** Notifies the Host shell that a dragged clipboard card was consumed by a drop zone so the shelf closes. */
  completeDrop?(): Promise<void>;
}

export interface InternalClipboardModule {
  readonly sdk: ClipboardSdk;
  rememberEditableTarget(target: HTMLElement | null): void;
  bindIframeDomBridge(): () => void;
  dispose(): void;
}

const DEDUPE_WINDOW_MS = 350;

export function createClipboardModule(transport: RpcTransport): InternalClipboardModule {
  const pasteHandlers = new Set<ClipboardPasteHandler>();
  const dragHandlers = new Set<ClipboardDragStateHandler>();
  let activeDrag: ActiveClipboardDrag | null = null;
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

  const unsubDragEvent = transport.onEvent('clipboard.dragStateChanged', (rawPayload) => {
    const parsed = ClipboardDragStateEventSchema.safeParse(rawPayload);
    if (!parsed.success) return;
    activeDrag = parsed.data.active ? parsed.data : null;
    for (const handler of Array.from(dragHandlers)) {
      try {
        handler(parsed.data);
      } catch {
        // Isolate listener errors
      }
    }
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
    getActiveDrag() {
      return activeDrag;
    },
    onDragStateChange(handler: ClipboardDragStateHandler) {
      dragHandlers.add(handler);
      return () => {
        dragHandlers.delete(handler);
      };
    },
    async completeDrop() {
      activeDrag = null;
      if (!transport.isConnected()) return;
      await transport.request('clipboard.completeDrop').catch(() => {});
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
      if (event.defaultPrevented) {
        if (activeDrag) {
          void sdk.completeDrop?.();
        }
        return;
      }
      const target = event.target;
      if (
        !(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)
      ) {
        return;
      }
      const droppedText =
        event.dataTransfer?.getData('text/plain') || activeDrag?.text || '';
      const fileNodes = droppedText ? parseClipboardNodesFromText(droppedText) : null;
      if (fileNodes && fileNodes.length > 0) {
        // Prevent dumping raw `swhi-files-clipboard:v1` JSON into plain `<input>` / `<textarea>` controls.
        event.preventDefault();
        return;
      }
      if (activeDrag) {
        // Plain `<input>` / `<textarea>` accepted a text drop from the System Clipboard shelf!
        void sdk.completeDrop?.();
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
    rememberEditableTarget(target: HTMLElement | null) {
      if (isEditableElement(target) && !isSensitiveElement(target)) {
        lastEditableTarget = target;
      }
    },
    bindIframeDomBridge,
    dispose() {
      unsubPasteEvent();
      unsubDragEvent();
      pasteHandlers.clear();
      dragHandlers.clear();
      activeDrag = null;
      lastEditableTarget = null;
    },
  };
}
