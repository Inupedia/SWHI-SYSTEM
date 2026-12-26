import {
  CLIPBOARD_HISTORY_MAX_ITEMS,
  classifyClipboardContent,
  isWithinClipboardByteBudget,
  type ClassifiedClipboardContent,
  type ClipboardPinItem,
  type ClipboardPinboard,
  type ClipboardPinboardColor,
  type SessionStatus,
} from '@swhi/system-contracts';
import type { PlatformApiClient } from '../services/platform-api-client';
import { PlatformApiError } from '../services/platform-api-client';

export interface ClipboardHistoryEntry {
  id: string;
  contentText: string;
  classified: ClassifiedClipboardContent;
  sourceAppId: string | null;
  sourceLabel: string;
  sourceIcon: string | null;
  copiedAt: string;
}

export interface ClipboardRuntimeSnapshot {
  history: ClipboardHistoryEntry[];
  pinboards: ClipboardPinboard[];
  pins: ClipboardPinItem[];
  loadingPins: boolean;
  pinsError: string | null;
}

export interface ClipboardServiceDeps {
  readonly api: PlatformApiClient;
  getSessionEpoch(): number;
  getSessionStatus(): SessionStatus | null;
}

function makeHistoryId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `clip-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function isSensitiveHostElement(node: EventTarget | Element | null): boolean {
  if (!node || typeof Element === 'undefined' || !(node instanceof Element)) return false;
  if (node instanceof HTMLInputElement && node.type.toLowerCase() === 'password') {
    return true;
  }
  return Boolean(node.closest('[data-clipboard-sensitive="true"]'));
}

export class ClipboardService {
  private readonly deps: ClipboardServiceDeps;
  private state: ClipboardRuntimeSnapshot = {
    history: [],
    pinboards: [],
    pins: [],
    loadingPins: false,
    pinsError: null,
  };
  private readonly listeners = new Set<() => void>();

  constructor(deps: ClipboardServiceDeps) {
    this.deps = deps;
  }

  getSnapshot = (): ClipboardRuntimeSnapshot => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private patchState(patch: Partial<ClipboardRuntimeSnapshot>): void {
    this.state = { ...this.state, ...patch };
    for (const fn of this.listeners) fn();
  }

  /** Wipes transient session history and cached pins immediately on logout / user switch. */
  resetForSessionChange(): void {
    this.patchState({
      history: [],
      pinboards: [],
      pins: [],
      loadingPins: false,
      pinsError: null,
    });
  }

  async hydrateFromServer(expectedEpoch?: number, signal?: AbortSignal): Promise<void> {
    const epoch = expectedEpoch ?? this.deps.getSessionEpoch();
    this.patchState({ loadingPins: true, pinsError: null });
    try {
      const res = await this.deps.api.getClipboardState(signal);
      if (this.deps.getSessionEpoch() !== epoch) return;
      this.patchState({
        pinboards: res.pinboards,
        pins: res.pins,
        loadingPins: false,
        pinsError: null,
      });
    } catch (err) {
      if (this.deps.getSessionEpoch() !== epoch) return;
      if (err instanceof PlatformApiError && (err.status === 401 || err.status === 423)) {
        this.patchState({ loadingPins: false });
        return;
      }
      this.patchState({
        loadingPins: false,
        pinsError: '固定板加载失败，请稍后重试',
      });
    }
  }

  /** Records a copy event into transient session history (deduplicated, never truncated). */
  recordCopy(input: {
    text: string;
    sourceAppId?: string | null;
    sourceLabel?: string;
    sourceIcon?: string | null;
  }): ClipboardHistoryEntry | null {
    if (this.deps.getSessionStatus() !== 'authenticated') {
      return null;
    }
    if (!isWithinClipboardByteBudget(input.text)) {
      return null;
    }

    const nowIso = new Date().toISOString();
    const existingIndex = this.state.history.findIndex(
      (item) => item.contentText === input.text
    );
    const classified =
      existingIndex >= 0
        ? this.state.history[existingIndex]!.classified
        : classifyClipboardContent(input.text);

    const nextEntry: ClipboardHistoryEntry = {
      id: existingIndex >= 0 ? this.state.history[existingIndex]!.id : makeHistoryId(),
      contentText: input.text,
      classified,
      sourceAppId: input.sourceAppId ?? null,
      sourceLabel: input.sourceLabel?.trim() || '系统桌面',
      sourceIcon: input.sourceIcon ?? null,
      copiedAt: nowIso,
    };

    const remaining =
      existingIndex >= 0
        ? this.state.history.filter((_, idx) => idx !== existingIndex)
        : this.state.history;
    const nextHistory = [nextEntry, ...remaining].slice(0, CLIPBOARD_HISTORY_MAX_ITEMS);
    this.patchState({ history: nextHistory });
    return nextEntry;
  }

  /** Explicitly reads the OS system clipboard upon user click to import external app copies. */
  async syncFromSystemClipboard(): Promise<
    | { ok: true; added: boolean }
    | { ok: false; message: string }
  > {
    if (this.deps.getSessionStatus() !== 'authenticated') {
      return { ok: false, message: '当前会话未解锁，无法读取系统剪贴板' };
    }
    if (
      typeof navigator === 'undefined' ||
      !navigator.clipboard ||
      typeof navigator.clipboard.readText !== 'function'
    ) {
      return { ok: false, message: '当前浏览器不支持读取系统剪贴板文本' };
    }
    try {
      const text = await navigator.clipboard.readText();
      if (!text || !/\S/.test(text)) {
        return { ok: false, message: '系统剪贴板当前没有可用文本内容' };
      }
      if (!isWithinClipboardByteBudget(text)) {
        return { ok: false, message: '系统剪贴板内容超出单条容量上限（48 KiB），已跳过记录' };
      }
      const alreadyTop = this.state.history[0]?.contentText === text;
      this.recordCopy({
        text,
        sourceAppId: null,
        sourceLabel: '外部剪贴板',
        sourceIcon: null,
      });
      return { ok: true, added: !alreadyTop };
    } catch {
      return {
        ok: false,
        message: '浏览器未授予剪贴板读取权限，也可直接在任意输入框按 ⌘V / Ctrl+V 粘贴',
      };
    }
  }

  removeHistoryItem(id: string): void {
    this.patchState({
      history: this.state.history.filter((item) => item.id !== id),
    });
  }

  clearHistory(): void {
    this.patchState({ history: [] });
  }

  async createPinboard(input: {
    name: string;
    color?: ClipboardPinboardColor;
  }): Promise<ClipboardPinboard> {
    const epoch = this.deps.getSessionEpoch();
    const created = await this.deps.api.createClipboardPinboard(input);
    if (this.deps.getSessionEpoch() === epoch) {
      this.patchState({
        pinboards: [...this.state.pinboards, created],
        pinsError: null,
      });
    }
    return created;
  }

  async updatePinboard(
    pinboardId: string,
    input: { name?: string; color?: ClipboardPinboardColor; sortOrder?: number }
  ): Promise<ClipboardPinboard> {
    const epoch = this.deps.getSessionEpoch();
    const updated = await this.deps.api.updateClipboardPinboard(pinboardId, input);
    if (this.deps.getSessionEpoch() === epoch) {
      this.patchState({
        pinboards: this.state.pinboards.map((b) => (b.id === pinboardId ? updated : b)),
        pinsError: null,
      });
    }
    return updated;
  }

  async deletePinboard(pinboardId: string): Promise<void> {
    const epoch = this.deps.getSessionEpoch();
    await this.deps.api.deleteClipboardPinboard(pinboardId);
    if (this.deps.getSessionEpoch() === epoch) {
      this.patchState({
        pinboards: this.state.pinboards.filter((b) => b.id !== pinboardId),
        pins: this.state.pins.filter((p) => p.pinboardId !== pinboardId),
        pinsError: null,
      });
    }
  }

  async pinItem(input: {
    contentText: string;
    pinboardId?: string;
    title?: string | null;
    sourceAppId?: string | null;
    sourceLabel?: string;
  }): Promise<{ pin: ClipboardPinItem; pinboard: ClipboardPinboard }> {
    const epoch = this.deps.getSessionEpoch();
    const res = await this.deps.api.createClipboardPin(input);
    if (this.deps.getSessionEpoch() === epoch) {
      const hasBoard = this.state.pinboards.some((b) => b.id === res.pinboard.id);
      const nextBoards = hasBoard
        ? this.state.pinboards.map((b) => (b.id === res.pinboard.id ? res.pinboard : b))
        : [...this.state.pinboards, res.pinboard];
      const filteredPins = this.state.pins.filter((p) => p.id !== res.pin.id);
      this.patchState({
        pinboards: nextBoards,
        pins: [res.pin, ...filteredPins],
        pinsError: null,
      });
    }
    return res;
  }

  async updatePin(
    pinId: string,
    input: { pinboardId?: string; title?: string | null; sortOrder?: number }
  ): Promise<ClipboardPinItem> {
    const epoch = this.deps.getSessionEpoch();
    const updated = await this.deps.api.updateClipboardPin(pinId, input);
    if (this.deps.getSessionEpoch() === epoch) {
      this.patchState({
        pins: this.state.pins.map((p) => (p.id === pinId ? updated : p)),
        pinsError: null,
      });
    }
    return updated;
  }

  async unpinItem(pinId: string): Promise<void> {
    const epoch = this.deps.getSessionEpoch();
    await this.deps.api.deleteClipboardPin(pinId);
    if (this.deps.getSessionEpoch() === epoch) {
      this.patchState({
        pins: this.state.pins.filter((p) => p.id !== pinId),
        pinsError: null,
      });
    }
  }

  /** Captures user copy/cut/paste events occurring directly on the Host desktop shell. */
  bindHostDomListeners(): () => void {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return () => {};
    }

    const extractHostSelection = (target: EventTarget | null): string => {
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
        if (target instanceof HTMLInputElement && target.type.toLowerCase() === 'password') {
          return '';
        }
        const start = target.selectionStart ?? 0;
        const end = target.selectionEnd ?? 0;
        if (end > start) return target.value.slice(start, end);
      }
      return window.getSelection()?.toString() ?? '';
    };

    const onCopyOrCut = (event: ClipboardEvent) => {
      if (this.deps.getSessionStatus() !== 'authenticated') return;
      if (
        isSensitiveHostElement(event.target) ||
        isSensitiveHostElement(document.activeElement)
      ) {
        return;
      }
      const text =
        event.clipboardData?.getData('text/plain') || extractHostSelection(event.target);
      if (!isWithinClipboardByteBudget(text)) return;
      this.recordCopy({
        text,
        sourceAppId: null,
        sourceLabel: '系统桌面',
        sourceIcon: null,
      });
    };

    const onPaste = (event: ClipboardEvent) => {
      if (this.deps.getSessionStatus() !== 'authenticated') return;
      if (
        isSensitiveHostElement(event.target) ||
        isSensitiveHostElement(document.activeElement)
      ) {
        return;
      }
      const text = event.clipboardData?.getData('text/plain') ?? '';
      if (!isWithinClipboardByteBudget(text)) return;
      this.recordCopy({
        text,
        sourceAppId: null,
        sourceLabel: '系统桌面',
        sourceIcon: null,
      });
    };

    window.addEventListener('copy', onCopyOrCut, { capture: true });
    window.addEventListener('cut', onCopyOrCut, { capture: true });
    window.addEventListener('paste', onPaste, { capture: true });
    return () => {
      window.removeEventListener('copy', onCopyOrCut, { capture: true });
      window.removeEventListener('cut', onCopyOrCut, { capture: true });
      window.removeEventListener('paste', onPaste, { capture: true });
    };
  }
}
