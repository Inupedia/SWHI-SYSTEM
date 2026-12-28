import {
  CLIPBOARD_HISTORY_MAX_ITEMS,
  SWHI_CLIPBOARD_WRITE_EVENT,
  classifyClipboardContent,
  isWithinClipboardByteBudget,
  type ClipboardHistoryItem,
  type SessionStatus,
} from '@swhi/system-contracts';
import type { ClipboardHistoryEntry } from './clipboard-service';

function isSensitiveHostElement(node: EventTarget | Element | null): boolean {
  if (!node || typeof Element === 'undefined' || !(node instanceof Element)) return false;
  if (node instanceof HTMLInputElement && node.type.toLowerCase() === 'password') {
    return true;
  }
  return Boolean(
    node.closest('[data-clipboard-sensitive="true"], [data-swhi-internal-copy="true"]')
  );
}

function mapServerHistoryItem(item: ClipboardHistoryItem): ClipboardHistoryEntry {
  return {
    id: item.id,
    contentText: item.contentText,
    classified: classifyClipboardContent(item.contentText),
    sourceAppId: item.sourceAppId,
    sourceLabel: item.sourceLabel,
    sourceIcon: item.sourceIcon,
    copiedAt: item.copiedAt,
    expiresAt: item.expiresAt,
  };
}

export function mergeHydratedClipboardHistory(
  localEntries: readonly ClipboardHistoryEntry[],
  serverItems: readonly ClipboardHistoryItem[],
  nowMs: number
): ClipboardHistoryEntry[] {
  const byText = new Map<string, ClipboardHistoryEntry>();
  for (const item of serverItems) {
    const expiresMs = Date.parse(item.expiresAt);
    if (Number.isFinite(expiresMs) && expiresMs <= nowMs) continue;
    byText.set(item.contentText, mapServerHistoryItem(item));
  }
  for (const local of localEntries) {
    if (local.expiresAt) {
      const expiresMs = Date.parse(local.expiresAt);
      if (Number.isFinite(expiresMs) && expiresMs <= nowMs) continue;
    }
    const existing = byText.get(local.contentText);
    if (!existing || Date.parse(local.copiedAt) >= Date.parse(existing.copiedAt)) {
      byText.set(local.contentText, existing ? { ...local, id: existing.id } : local);
    }
  }
  return Array.from(byText.values())
    .sort((a, b) => Date.parse(b.copiedAt) - Date.parse(a.copiedAt))
    .slice(0, CLIPBOARD_HISTORY_MAX_ITEMS);
}

export function bindClipboardHostDomListeners(params: {
  getSessionStatus: () => SessionStatus | null;
  onRecordHostCopy: (text: string) => void;
}): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  const extractControlSelection = (node: EventTarget | Element | null): string => {
    if (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement) {
      if (node instanceof HTMLInputElement && node.type.toLowerCase() === 'password') {
        return '';
      }
      const start = node.selectionStart ?? 0;
      const end = node.selectionEnd ?? 0;
      if (end > start) return node.value.slice(start, end);
    }
    return '';
  };

  const extractHostSelection = (target: EventTarget | null): string =>
    extractControlSelection(target) ||
    extractControlSelection(document.activeElement) ||
    (window.getSelection()?.toString() ?? '');

  const onCopyOrCut = (event: ClipboardEvent) => {
    if (params.getSessionStatus() !== 'authenticated') return;
    if (
      isSensitiveHostElement(event.target) ||
      isSensitiveHostElement(document.activeElement)
    ) {
      return;
    }
    const text =
      event.clipboardData?.getData('text/plain') || extractHostSelection(event.target);
    if (!isWithinClipboardByteBudget(text)) return;
    params.onRecordHostCopy(text);
  };

  const onPaste = (event: ClipboardEvent) => {
    if (params.getSessionStatus() !== 'authenticated') return;
    if (
      isSensitiveHostElement(event.target) ||
      isSensitiveHostElement(document.activeElement)
    ) {
      return;
    }
    const text = event.clipboardData?.getData('text/plain') ?? '';
    if (!isWithinClipboardByteBudget(text)) return;
    params.onRecordHostCopy(text);
  };

  const onProgrammaticWrite = (event: Event) => {
    if (params.getSessionStatus() !== 'authenticated') return;
    const detail = (event as CustomEvent<{ text?: unknown }>).detail;
    if (!detail || typeof detail.text !== 'string') return;
    if (isSensitiveHostElement(document.activeElement)) return;
    if (!isWithinClipboardByteBudget(detail.text)) return;
    params.onRecordHostCopy(detail.text);
  };

  window.addEventListener('copy', onCopyOrCut, { capture: true });
  window.addEventListener('cut', onCopyOrCut, { capture: true });
  window.addEventListener('paste', onPaste, { capture: true });
  window.addEventListener(SWHI_CLIPBOARD_WRITE_EVENT, onProgrammaticWrite);
  return () => {
    window.removeEventListener('copy', onCopyOrCut, { capture: true });
    window.removeEventListener('cut', onCopyOrCut, { capture: true });
    window.removeEventListener('paste', onPaste, { capture: true });
    window.removeEventListener(SWHI_CLIPBOARD_WRITE_EVENT, onProgrammaticWrite);
  };
}
