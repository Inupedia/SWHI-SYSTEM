import * as React from 'react';
import {
  FeedbackDialogContext,
  resolveFeedbackDedupeKey,
  useFeedbackDialog,
  type FeedbackDialogController,
  type FeedbackDialogOptions,
  type FeedbackDialogTone,
} from './feedback-dialog-context';
import { FeedbackDialogSurface } from './feedback-dialog-surface';

export {
  useFeedbackDialog,
  type FeedbackDialogController,
  type FeedbackDialogOptions,
  type FeedbackDialogTone,
};

interface SourceRecord {
  sourceId: string;
  dedupeKey: string;
  version: number;
  imperative: boolean;
  options: FeedbackDialogOptions;
}

interface MergedEntry {
  dedupeKey: string;
  primary: FeedbackDialogOptions;
  sources: SourceRecord[];
}

/**
 * 全平台统一的问题、异常与提示弹窗调度器。
 *
 * 所有错误与告警通过 Radix Portal 模态弹窗呈现，绝不向页面文档流插入内联 `<div>`，
 * 从根源避免“工作台 / 全部项目 / 项目一张图”等页面出现局部元素挤压或布局形变。
 * 同时对同一时段重复出现的同类错误自动合并去重，并在用户点击「重试」时一并触发全部重试回调。
 */
export function FeedbackDialogProvider({ children }: { children: React.ReactNode }) {
  const [records, setRecords] = React.useState<SourceRecord[]>([]);
  const dismissedRef = React.useRef<Map<string, number>>(new Map());
  const [versionTick, forceVersionTick] = React.useReducer((v: number) => v + 1, 0);
  const imperativeSeqRef = React.useRef(0);

  const upsertDeclarative = React.useCallback(
    (sourceId: string, version: number, options: FeedbackDialogOptions) => {
      const dedupeKey = resolveFeedbackDedupeKey(options);
      setRecords((prev) => {
        const idx = prev.findIndex((item) => item.sourceId === sourceId);
        const nextRecord: SourceRecord = {
          sourceId,
          dedupeKey,
          version,
          imperative: false,
          options,
        };
        if (idx === -1) return [...prev, nextRecord];
        const copy = prev.slice();
        copy[idx] = nextRecord;
        return copy;
      });
    },
    [],
  );

  const removeDeclarative = React.useCallback((sourceId: string) => {
    dismissedRef.current.delete(sourceId);
    setRecords((prev) => {
      if (!prev.some((item) => item.sourceId === sourceId)) return prev;
      return prev.filter((item) => item.sourceId !== sourceId);
    });
  }, []);

  const show = React.useCallback((options: FeedbackDialogOptions): string => {
    imperativeSeqRef.current += 1;
    const sourceId = `imp-${imperativeSeqRef.current}`;
    const dedupeKey = resolveFeedbackDedupeKey(options);
    setRecords((prev) => [
      ...prev,
      { sourceId, dedupeKey, version: 1, imperative: true, options },
    ]);
    return sourceId;
  }, []);

  const dismiss = React.useCallback((sourceId?: string) => {
    if (!sourceId) return;
    setRecords((prev) => {
      const target = prev.find((item) => item.sourceId === sourceId);
      if (!target) return prev;
      if (target.imperative) {
        return prev.filter((item) => item.sourceId !== sourceId);
      }
      dismissedRef.current.set(sourceId, target.version);
      return prev;
    });
    forceVersionTick();
  }, []);

  const dismissAll = React.useCallback(() => {
    const callbacks: Array<() => void> = [];
    setRecords((prev) => {
      const remaining: SourceRecord[] = [];
      for (const item of prev) {
        const dismissedVersion = dismissedRef.current.get(item.sourceId) ?? 0;
        if (item.version > dismissedVersion && item.options.onDismiss) {
          callbacks.push(item.options.onDismiss);
        }
        if (!item.imperative) {
          dismissedRef.current.set(item.sourceId, item.version);
          remaining.push(item);
        }
      }
      return remaining;
    });
    forceVersionTick();
    for (const cb of callbacks) cb();
  }, []);

  const mergedQueue = React.useMemo<MergedEntry[]>(() => {
    void versionTick;
    const byKey = new Map<string, MergedEntry>();
    for (const record of records) {
      const dismissedVersion = dismissedRef.current.get(record.sourceId) ?? 0;
      if (record.version <= dismissedVersion) continue;
      const existing = byKey.get(record.dedupeKey);
      if (existing) {
        existing.sources.push(record);
        if (!existing.primary.testId && record.options.testId) {
          existing.primary = { ...existing.primary, testId: record.options.testId };
        }
        if (!existing.primary.action && record.options.action) {
          existing.primary = { ...existing.primary, action: record.options.action };
        }
        if (!existing.primary.details && record.options.details) {
          existing.primary = { ...existing.primary, details: record.options.details };
        }
        if (!existing.primary.code && record.options.code) {
          existing.primary = { ...existing.primary, code: record.options.code };
        }
      } else {
        byKey.set(record.dedupeKey, {
          dedupeKey: record.dedupeKey,
          primary: record.options,
          sources: [record],
        });
      }
    }
    return Array.from(byKey.values());
  }, [records, versionTick]);

  const activeEntry = mergedQueue[0] ?? null;

  const activeRetryHandlers = React.useMemo(() => {
    if (!activeEntry) return [];
    const seen = new Set<() => void>();
    for (const src of activeEntry.sources) {
      if (src.options.onRetry) seen.add(src.options.onRetry);
    }
    return Array.from(seen);
  }, [activeEntry]);

  const settleEntry = React.useCallback(
    (mode: 'close' | 'retry') => {
      if (!activeEntry) return;
      const entriesToSettle = activeEntry.sources;
      const imperativeIds = new Set<string>();
      const dismissCallbacks: Array<() => void> = [];
      const retryCallbacks: Array<() => void> = [];

      for (const src of entriesToSettle) {
        if (src.imperative) {
          imperativeIds.add(src.sourceId);
        } else {
          dismissedRef.current.set(src.sourceId, src.version);
        }
        if (mode === 'close' && src.options.onDismiss) {
          dismissCallbacks.push(src.options.onDismiss);
        }
        if (
          mode === 'retry' &&
          src.options.onRetry &&
          !retryCallbacks.includes(src.options.onRetry)
        ) {
          retryCallbacks.push(src.options.onRetry);
        }
      }

      if (imperativeIds.size > 0) {
        setRecords((prev) => prev.filter((item) => !imperativeIds.has(item.sourceId)));
      }
      forceVersionTick();

      if (mode === 'retry') {
        for (const cb of retryCallbacks) cb();
      } else {
        for (const cb of dismissCallbacks) cb();
      }
    },
    [activeEntry],
  );

  const controller = React.useMemo<FeedbackDialogController>(
    () => ({
      show,
      error: (opts) => show({ ...opts, tone: 'error' }),
      warning: (opts) => show({ ...opts, tone: 'warning' }),
      info: (opts) => show({ ...opts, tone: 'info' }),
      success: (opts) => show({ ...opts, tone: 'success' }),
      dismiss,
      dismissAll,
      _upsertDeclarative: upsertDeclarative,
      _removeDeclarative: removeDeclarative,
    }),
    [show, dismiss, dismissAll, upsertDeclarative, removeDeclarative],
  );

  return (
    <FeedbackDialogContext.Provider value={controller}>
      {children}
      <FeedbackDialogSurface
        open={activeEntry !== null}
        options={activeEntry?.primary ?? null}
        queueCount={mergedQueue.length}
        hasRetry={activeRetryHandlers.length > 0}
        actionNode={activeEntry?.primary.action}
        onRetry={() => settleEntry('retry')}
        onClose={() => settleEntry('close')}
        onCloseAll={dismissAll}
      />
    </FeedbackDialogContext.Provider>
  );
}

export interface FeedbackModalProps extends FeedbackDialogOptions {
  /** Whether this popup should be presented. Defaults to `Boolean(message.trim())`. */
  open?: boolean;
  /**
   * Optional identity token (e.g. an Error object or retry attempt counter).
   * Whenever `resetKey` changes while `open` is true, a previously dismissed popup re-opens.
   */
  resetKey?: unknown;
}

/**
 * 声明式零布局占位的模态弹窗组件。
 *
 * 在父组件文档流中恒返回 `null`（0 节点、0 高度），绝不挤压或破坏周围布局；
 * 挂载或 `resetKey` 变化时自动接入 `FeedbackDialogProvider` 队列（无 Provider 时回退为独立 Portal 弹窗）。
 */
export function FeedbackModal({
  open,
  resetKey,
  tone = 'error',
  title,
  message,
  code,
  details,
  onRetry,
  retryLabel,
  action,
  closeLabel,
  onDismiss,
  dedupeKey,
  testId,
  domain,
}: FeedbackModalProps) {
  const ctx = React.useContext(FeedbackDialogContext);
  const sourceId = React.useId();
  const active = open ?? Boolean(message && message.trim().length > 0);

  const versionRef = React.useRef(0);
  const prevSigRef = React.useRef<{
    active: boolean;
    resetKey: unknown;
    tone: FeedbackDialogTone;
    title: string;
    message: string;
  } | null>(null);

  const prev = prevSigRef.current;
  if (
    active &&
    (!prev ||
      !prev.active ||
      prev.resetKey !== resetKey ||
      prev.tone !== tone ||
      prev.title !== title ||
      prev.message !== message)
  ) {
    versionRef.current += 1;
  }
  prevSigRef.current = { active, resetKey, tone, title, message };
  const currentVersion = versionRef.current;

  const latestRef = React.useRef<FeedbackDialogOptions>({
    tone,
    title,
    message,
    code,
    details,
    onRetry,
    retryLabel,
    action,
    closeLabel,
    onDismiss,
    dedupeKey,
    testId,
    domain,
  });
  latestRef.current = {
    tone,
    title,
    message,
    code,
    details,
    onRetry,
    retryLabel,
    action,
    closeLabel,
    onDismiss,
    dedupeKey,
    testId,
    domain,
  };

  const [standaloneDismissedVersion, setStandaloneDismissedVersion] = React.useState(0);
  const hasRetry = Boolean(onRetry);
  const hasDismiss = Boolean(onDismiss);

  React.useEffect(() => {
    if (!ctx) return;
    if (!active) {
      ctx._removeDeclarative(sourceId);
      return;
    }
    ctx._upsertDeclarative(sourceId, currentVersion, {
      ...latestRef.current,
      onRetry: hasRetry ? () => latestRef.current.onRetry?.() : undefined,
      onDismiss: hasDismiss ? () => latestRef.current.onDismiss?.() : undefined,
    });
  }, [
    ctx,
    sourceId,
    active,
    currentVersion,
    tone,
    title,
    message,
    code,
    details,
    retryLabel,
    action,
    closeLabel,
    dedupeKey,
    testId,
    domain,
    hasRetry,
    hasDismiss,
  ]);

  React.useEffect(() => {
    if (!ctx) return;
    return () => {
      ctx._removeDeclarative(sourceId);
    };
  }, [ctx, sourceId]);

  if (ctx) {
    return null;
  }

  const standaloneOpen = active && currentVersion > standaloneDismissedVersion;
  return (
    <FeedbackDialogSurface
      open={standaloneOpen}
      options={standaloneOpen ? latestRef.current : null}
      queueCount={standaloneOpen ? 1 : 0}
      hasRetry={Boolean(onRetry)}
      actionNode={action}
      onRetry={() => {
        setStandaloneDismissedVersion(currentVersion);
        onRetry?.();
      }}
      onClose={() => {
        setStandaloneDismissedVersion(currentVersion);
        onDismiss?.();
      }}
    />
  );
}
