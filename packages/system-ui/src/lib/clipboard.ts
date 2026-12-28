import { SWHI_CLIPBOARD_WRITE_EVENT } from '@swhi/system-contracts';

export interface CopyTextOptions {
  /**
   * When true (default), dispatches an in-window event so `@swhi/system-sdk` and Host
   * `ClipboardService` record the copied text even on non-HTTPS LAN origins where
   * `navigator.clipboard` is unavailable.
   */
  notifySystemClipboard?: boolean;
}

function copyViaFallbackTextarea(text: string): boolean {
  if (typeof document === 'undefined' || !document.body) return false;

  const prevActive =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const prevControlSel =
    prevActive instanceof HTMLInputElement || prevActive instanceof HTMLTextAreaElement
      ? {
          start: prevActive.selectionStart,
          end: prevActive.selectionEnd,
          dir: prevActive.selectionDirection,
        }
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

  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.setAttribute('data-swhi-internal-copy', 'true');
  area.style.position = 'fixed';
  area.style.top = '-9999px';
  area.style.left = '-9999px';
  area.style.opacity = '0';
  area.style.pointerEvents = 'none';
  document.body.appendChild(area);

  let copied = false;
  try {
    area.focus({ preventScroll: true });
    area.select();
    area.setSelectionRange(0, text.length);
    copied =
      typeof document.execCommand === 'function' && document.execCommand('copy');
  } catch {
    copied = false;
  } finally {
    area.remove();
    if (selection && savedRanges.length > 0) {
      try {
        selection.removeAllRanges();
        for (const r of savedRanges) selection.addRange(r);
      } catch {
        // Ignore detached range restoration failures
      }
    }
    if (prevActive && prevActive.isConnected) {
      try {
        prevActive.focus({ preventScroll: true });
        if (
          prevControlSel &&
          prevControlSel.start !== null &&
          prevControlSel.end !== null &&
          (prevActive instanceof HTMLInputElement || prevActive instanceof HTMLTextAreaElement)
        ) {
          prevActive.setSelectionRange(
            prevControlSel.start,
            prevControlSel.end,
            prevControlSel.dir ?? undefined
          );
        }
      } catch {
        // Ignore focus/selection restoration failures
      }
    }
  }
  return copied;
}

/**
 * Writes plain text to the system clipboard across HTTPS, localhost, and plain HTTP LAN
 * contexts, and notifies the SWHI System Clipboard bridge so app copy buttons stay in sync.
 */
export async function copyTextToClipboard(
  text: string,
  options?: CopyTextOptions
): Promise<boolean> {
  if (!text) return false;

  let copied = false;
  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      copied = false;
    }
  }

  if (!copied) {
    copied = copyViaFallbackTextarea(text);
  }

  if (options?.notifySystemClipboard !== false && typeof window !== 'undefined') {
    try {
      window.dispatchEvent(
        new CustomEvent(SWHI_CLIPBOARD_WRITE_EVENT, { detail: { text } })
      );
    } catch {
      // Ignore synthetic event errors in non-DOM environments
    }
  }

  return copied;
}
