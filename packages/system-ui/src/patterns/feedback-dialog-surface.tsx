import * as React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Info,
  RotateCcw,
  Shield,
  TriangleAlert,
} from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../ui/alert-dialog';
import { Button } from '../ui/button';
import { cn } from '../lib/cn';
import type { FeedbackDialogOptions, FeedbackDialogTone } from './feedback-dialog-context';

const TONE_META: Record<
  FeedbackDialogTone,
  {
    icon: React.ComponentType<{ size?: number; className?: string }>;
    badgeClass: string;
    defaultTitle: string;
  }
> = {
  error: {
    icon: AlertCircle,
    badgeClass: 'border-danger/20 bg-danger-soft text-danger',
    defaultTitle: '数据暂时无法加载',
  },
  forbidden: {
    icon: Shield,
    badgeClass: 'border-danger/20 bg-danger-soft text-danger',
    defaultTitle: '没有访问权限',
  },
  warning: {
    icon: TriangleAlert,
    badgeClass: 'border-warning/25 bg-warning-soft text-warning',
    defaultTitle: '操作提示',
  },
  info: {
    icon: Info,
    badgeClass: 'border-info/25 bg-info-soft text-info',
    defaultTitle: '系统提示',
  },
  success: {
    icon: CheckCircle2,
    badgeClass: 'border-success/25 bg-success-soft text-success',
    defaultTitle: '操作完成',
  },
};

export interface FeedbackDialogSurfaceProps {
  open: boolean;
  options: FeedbackDialogOptions | null;
  queueCount: number;
  hasRetry: boolean;
  actionNode?: React.ReactNode;
  onRetry: () => void;
  onClose: () => void;
  onCloseAll?: () => void;
}

export function FeedbackDialogSurface({
  open,
  options,
  queueCount,
  hasRetry,
  actionNode,
  onRetry,
  onClose,
  onCloseAll,
}: FeedbackDialogSurfaceProps) {
  const settlingRef = React.useRef(false);

  React.useEffect(() => {
    if (open) {
      settlingRef.current = false;
    }
  }, [open, options?.title, options?.message]);

  const tone: FeedbackDialogTone = options?.tone ?? 'error';
  const meta = TONE_META[tone];
  const Icon = meta.icon;
  const title = options?.title || meta.defaultTitle;
  const message = options?.message ?? '';
  const closeLabel = options?.closeLabel ?? (queueCount > 1 ? '下一条' : '关闭');
  const retryLabel = options?.retryLabel ?? '重试';

  const triggerClose = () => {
    if (settlingRef.current) return;
    settlingRef.current = true;
    onClose();
  };

  const triggerRetry = () => {
    if (settlingRef.current) return;
    settlingRef.current = true;
    onRetry();
  };

  return (
    <AlertDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) triggerClose();
      }}
    >
      <AlertDialogContent
        data-testid={options?.testId ?? 'feedback-dialog'}
        data-feedback-tone={tone}
        data-domain={options?.domain}
      >
        <AlertDialogHeader>
          <div className="flex items-start gap-3">
            <span
              className={cn(
                'mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg border',
                meta.badgeClass,
              )}
              aria-hidden="true"
            >
              <Icon size={18} />
            </span>
            <div className="grid min-w-0 flex-1 gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <AlertDialogTitle>{title}</AlertDialogTitle>
                {queueCount > 1 ? (
                  <span
                    data-testid="feedback-dialog-queue-count"
                    className="shrink-0 rounded-full border border-border bg-muted px-2 py-0.5 text-caption font-medium text-muted-foreground tabular"
                  >
                    1 / {queueCount}
                  </span>
                ) : null}
              </div>
              <AlertDialogDescription>{message}</AlertDialogDescription>
            </div>
          </div>
        </AlertDialogHeader>

        {options?.code || options?.details ? (
          <div className="space-y-2 rounded-lg border border-border bg-muted/40 px-3 py-2.5 text-supporting leading-relaxed text-muted-foreground">
            {options.code ? (
              <div className="font-mono text-caption text-foreground/80">
                状态码：{options.code}
              </div>
            ) : null}
            {options.details ? <div className="break-words">{options.details}</div> : null}
          </div>
        ) : null}

        <AlertDialogFooter>
          {queueCount > 1 && onCloseAll ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="sm:mr-auto"
              onClick={() => {
                if (settlingRef.current) return;
                settlingRef.current = true;
                onCloseAll();
              }}
            >
              全部关闭
            </Button>
          ) : null}
          {actionNode}
          <AlertDialogCancel onClick={triggerClose}>{closeLabel}</AlertDialogCancel>
          {hasRetry ? (
            <AlertDialogAction
              data-testid={options?.testId ? `${options.testId}-retry` : 'feedback-dialog-retry'}
              onClick={triggerRetry}
            >
              <RotateCcw size={14} aria-hidden="true" />
              {retryLabel}
            </AlertDialogAction>
          ) : null}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
