import { toast } from '#liquid-glass/glass-toast';

/**
 * 全站统一的瞬时操作反馈入口（由 Liquid Glass `GlassToaster` / `@ui-sdk/react` 驱动）。
 *
 * 语义约定：
 * - success / info / warning：保存、复制、提交等轻量瞬时操作结果；
 * - promise：异步请求的进行中、成功与失败（用于需要等待的操作）；
 * - dismiss：主动收起某条反馈。
 *
 * 加载失败、权限限制、服务异常或需要确认/重试的问题统一使用模态弹窗
 * （`Failure` / `FeedbackModal` / `useFeedbackDialog` / `useConfirm` / `LogDialog`），
 * 严禁在页面文档流内插入告警 `<div>` 导致界面形变。
 */

type FeedbackAction = {
  label: string;
  onClick: () => void;
};

export type FeedbackOptions = {
  description?: string;
  /** 毫秒；不传时按语义使用默认时长。 */
  duration?: number;
  action?: FeedbackAction;
};

const defaults = {
  success: 3200,
  info: 4000,
  warning: 5600,
  error: 7000,
} as const;

function present(
  kind: keyof typeof defaults,
  message: string,
  options: FeedbackOptions = {},
) {
  return toast[kind](message, {
    description: options.description,
    duration: options.duration ?? defaults[kind],
    action: options.action
      ? {
          label: options.action.label,
          onAction: options.action.onClick,
        }
      : undefined,
  });
}

export const notify = {
  success(message: string, options?: FeedbackOptions) {
    return present('success', message, options);
  },
  error(message: string, options?: FeedbackOptions) {
    return present('error', message, options);
  },
  info(message: string, options?: FeedbackOptions) {
    return present('info', message, options);
  },
  warning(message: string, options?: FeedbackOptions) {
    return present('warning', message, options);
  },
  /** 异步操作统一反馈：进行中 → 成功 / 失败。 */
  promise<T>(
    promise: Promise<T> | (() => Promise<T>),
    messages: {
      loading: string;
      success: string | ((value: T) => string);
      error: string | ((error: unknown) => string);
      description?: string;
    },
  ): Promise<T> {
    const pending = typeof promise === 'function' ? promise() : promise;
    toast.promise(
      pending,
      {
        loading: messages.loading,
        success: messages.success,
        error: messages.error,
      },
      messages.description ? { description: messages.description } : undefined,
    );
    return pending;
  },
  dismiss(id?: string | number) {
    toast.dismiss(id !== undefined ? String(id) : undefined);
  },
};

/** 把未知异常转换为可展示的中文提示。 */
export function messageOf(error: unknown, fallback = '操作失败，请稍后重试。') {
  if (error instanceof Error && error.message.trim()) return error.message;
  if (typeof error === 'string' && error.trim()) return error;
  return fallback;
}
