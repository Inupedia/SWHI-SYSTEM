import * as React from 'react';

export type FeedbackDialogTone = 'error' | 'warning' | 'info' | 'success' | 'forbidden';

export interface FeedbackDialogOptions {
  /** Optional deduplication key; defaults to `${tone}|${title}|${message}`. */
  dedupeKey?: string;
  tone?: FeedbackDialogTone;
  title: string;
  message: string;
  /** Optional error/status code rendered in a compact monospace pill/box. */
  code?: string | null;
  /** Optional structured details rendered inside a subtle bordered panel. */
  details?: React.ReactNode;
  /** Optional retry callback; clicking closes the popup and runs all merged retry callbacks. */
  onRetry?: () => void;
  retryLabel?: string;
  /** Optional extra action node rendered in the modal footer. */
  action?: React.ReactNode;
  closeLabel?: string;
  /** Invoked when the user closes/dismisses the popup without clicking retry. */
  onDismiss?: () => void;
  testId?: string;
  domain?: string;
}

export interface FeedbackDialogController {
  show: (options: FeedbackDialogOptions) => string;
  error: (options: Omit<FeedbackDialogOptions, 'tone'>) => string;
  warning: (options: Omit<FeedbackDialogOptions, 'tone'>) => string;
  info: (options: Omit<FeedbackDialogOptions, 'tone'>) => string;
  success: (options: Omit<FeedbackDialogOptions, 'tone'>) => string;
  dismiss: (sourceId?: string) => void;
  dismissAll: () => void;
  /** Internal registration used by declarative `<FeedbackModal>` / `<Failure>`. */
  _upsertDeclarative: (sourceId: string, version: number, options: FeedbackDialogOptions) => void;
  _removeDeclarative: (sourceId: string) => void;
}

export const FeedbackDialogContext = React.createContext<FeedbackDialogController | null>(null);

export function resolveFeedbackDedupeKey(options: FeedbackDialogOptions): string {
  if (options.dedupeKey) return options.dedupeKey;
  const tone = options.tone ?? 'error';
  return `${tone}|${options.title.trim()}|${options.message.trim()}`;
}

/**
 * 命令式问题/异常弹窗钩子。在事件回调、表单提交失败或接口报错时直接唤起统一模态弹窗。
 */
export function useFeedbackDialog(): FeedbackDialogController {
  const ctx = React.useContext(FeedbackDialogContext);
  if (!ctx) {
    throw new Error('useFeedbackDialog 必须在 FeedbackDialogProvider / SystemUIProvider 内使用');
  }
  return ctx;
}
