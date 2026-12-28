import {
  CLIPBOARD_DEFAULT_RETENTION_DAYS,
  CLIPBOARD_HISTORY_MAX_ITEMS,
  CLIPBOARD_MAX_RETENTION_DAYS,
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
import {
  bindClipboardHostDomListeners,
  mergeHydratedClipboardHistory,
} from './clipboard-dom-listeners';

export interface ClipboardHistoryEntry {
  id: string;
  contentText: string;
  classified: ClassifiedClipboardContent;
  sourceAppId: string | null;
  sourceLabel: string;
  sourceIcon: string | null;
  copiedAt: string;
  expiresAt?: string;
}

export interface ClipboardRuntimeSnapshot {
  retentionDays: number;
  savingSettings: boolean;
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

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DAY_MS = 86_400_000;

function makeHistoryId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `clip-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export class ClipboardService {
  private readonly deps: ClipboardServiceDeps;
  private state: ClipboardRuntimeSnapshot = {
    retentionDays: CLIPBOARD_DEFAULT_RETENTION_DAYS,
    savingSettings: false,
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

  /** Wipes in-memory cache immediately on logout / user switch; next user re-hydrates from server. */
  resetForSessionChange(): void {
    this.patchState({
      retentionDays: CLIPBOARD_DEFAULT_RETENTION_DAYS,
      savingSettings: false,
      history: [],
      pinboards: [],
      pins: [],
      loadingPins: false,
      pinsError: null,
    });
  }

  pruneExpiredHistory(nowMs = Date.now()): void {
    const filtered = this.state.history.filter((entry) => {
      if (!entry.expiresAt) return true;
      const exp = Date.parse(entry.expiresAt);
      return !Number.isFinite(exp) || exp > nowMs;
    });
    if (filtered.length !== this.state.history.length) {
      this.patchState({ history: filtered });
    }
  }

  async hydrateFromServer(expectedEpoch?: number, signal?: AbortSignal): Promise<void> {
    const epoch = expectedEpoch ?? this.deps.getSessionEpoch();
    this.patchState({ loadingPins: true, pinsError: null });
    try {
      const res = await this.deps.api.getClipboardState(signal);
      if (this.deps.getSessionEpoch() !== epoch) return;
      const retentionDays =
        res.settings?.retentionDays ?? CLIPBOARD_DEFAULT_RETENTION_DAYS;
      const mergedHistory = mergeHydratedClipboardHistory(
        this.state.history,
        res.history ?? [],
        Date.now()
      );
      this.patchState({
        retentionDays,
        history: mergedHistory,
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
        pinsError: '剪贴板数据加载失败，请稍后重试',
      });
    }
  }

  async updateRetentionDays(retentionDays: number): Promise<void> {
    const normalized = Math.max(
      0,
      Math.min(CLIPBOARD_MAX_RETENTION_DAYS, Math.trunc(retentionDays))
    );
    const epoch = this.deps.getSessionEpoch();
    this.patchState({ savingSettings: true });
    try {
      const saved = await this.deps.api.updateClipboardSettings({
        retentionDays: normalized,
      });
      if (this.deps.getSessionEpoch() !== epoch) return;
      const nowMs = Date.now();
      const updatedHistory =
        saved.retentionDays <= 0
          ? this.state.history.map((item) => ({ ...item, expiresAt: undefined }))
          : this.state.history
              .map((item) => {
                const copiedMs = Date.parse(item.copiedAt);
                const baseMs = Number.isFinite(copiedMs) ? copiedMs : nowMs;
                return {
                  ...item,
                  expiresAt: new Date(baseMs + saved.retentionDays * DAY_MS).toISOString(),
                };
              })
              .filter((item) => Date.parse(item.expiresAt!) > nowMs);

      this.patchState({
        retentionDays: saved.retentionDays,
        savingSettings: false,
        history: updatedHistory,
        pinsError: null,
      });
    } catch (err) {
      if (this.deps.getSessionEpoch() === epoch) {
        this.patchState({ savingSettings: false });
      }
      throw err;
    }
  }

  /** Records a copy event into history and persists to server when retentionDays > 0. */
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

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const existingIndex = this.state.history.findIndex(
      (item) => item.contentText === input.text
    );
    const classified =
      existingIndex >= 0
        ? this.state.history[existingIndex]!.classified
        : classifyClipboardContent(input.text);
    const retentionDays = this.state.retentionDays;

    const nextEntry: ClipboardHistoryEntry = {
      id: existingIndex >= 0 ? this.state.history[existingIndex]!.id : makeHistoryId(),
      contentText: input.text,
      classified,
      sourceAppId: input.sourceAppId ?? null,
      sourceLabel: input.sourceLabel?.trim() || '系统桌面',
      sourceIcon: input.sourceIcon ?? null,
      copiedAt: nowIso,
      expiresAt:
        retentionDays > 0 ? new Date(nowMs + retentionDays * DAY_MS).toISOString() : undefined,
    };

    const remaining =
      existingIndex >= 0
        ? this.state.history.filter((_, idx) => idx !== existingIndex)
        : this.state.history;
    const nextHistory = [nextEntry, ...remaining].slice(0, CLIPBOARD_HISTORY_MAX_ITEMS);
    this.patchState({ history: nextHistory });

    if (retentionDays > 0 && typeof this.deps.api.recordClipboardHistory === 'function') {
      const epoch = this.deps.getSessionEpoch();
      void this.deps.api
        .recordClipboardHistory({
          contentText: nextEntry.contentText,
          sourceAppId: nextEntry.sourceAppId,
          sourceLabel: nextEntry.sourceLabel,
          sourceIcon: nextEntry.sourceIcon,
        })
        .then((saved) => {
          if (this.deps.getSessionEpoch() !== epoch || !saved.persisted || !saved.item) {
            return;
          }
          const stillPresent = this.state.history.some(
            (h) => h.contentText === nextEntry.contentText
          );
          if (!stillPresent || this.state.retentionDays <= 0) {
            void this.deps.api.deleteClipboardHistoryItem?.(saved.item.id).catch(() => {});
            return;
          }
          this.patchState({
            history: this.state.history.map((h) =>
              h.contentText === nextEntry.contentText
                ? { ...h, id: saved.item!.id, expiresAt: saved.item!.expiresAt }
                : h
            ),
          });
        })
        .catch(() => {});
    }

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
      return { ok: false, message: '当前浏览器环境不支持直接读取外部剪贴板，可在输入框内按 ⌘V / Ctrl+V 粘贴' };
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
    const target = this.state.history.find((item) => item.id === id);
    this.patchState({
      history: this.state.history.filter((item) => item.id !== id),
    });
    if (target && UUID_RE.test(target.id)) {
      void this.deps.api.deleteClipboardHistoryItem?.(target.id).catch(() => {});
    }
  }

  clearHistory(): void {
    this.patchState({ history: [] });
    void this.deps.api.clearClipboardHistory?.().catch(() => {});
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

  bindHostDomListeners(): () => void {
    return bindClipboardHostDomListeners({
      getSessionStatus: () => this.deps.getSessionStatus(),
      onRecordHostCopy: (text) => {
        this.recordCopy({
          text,
          sourceAppId: null,
          sourceLabel: '系统桌面',
          sourceIcon: null,
        });
      },
    });
  }
}
