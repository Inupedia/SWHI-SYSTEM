import type { ReactNode } from 'react';
import { cn } from '@swhi/system-ui';
import type { Tone } from '../features/creations/status';

const TONE_CLASS: Record<Tone, string> = {
  neutral: 'border-neutral/15 bg-neutral-soft text-neutral',
  success: 'border-success/15 bg-success-soft text-success',
  warning: 'border-warning/20 bg-warning-soft text-warning',
  danger: 'border-danger/15 bg-danger-soft text-danger',
  info: 'border-info/15 bg-info-soft text-info',
  brand: 'border-primary/15 bg-accent text-accent-foreground',
};

export function StatusPill({
  tone,
  children,
  className,
  testId,
  dataStatus,
  dataJobId,
}: {
  tone: Tone;
  children: ReactNode;
  className?: string;
  testId?: string;
  dataStatus?: string;
  dataJobId?: string;
}) {
  return (
    <span
      data-testid={testId}
      data-status={dataStatus}
      data-job-id={dataJobId}
      className={cn(
        'inline-flex min-h-5 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2 text-supporting font-medium leading-none',
        TONE_CLASS[tone],
        className
      )}
    >
      {children}
    </span>
  );
}
