import type { ReactNode } from 'react';
import { cn } from '@swhi/system-ui';
import { ToneBadge } from '@swhi/system-ui/patterns';
import type { Tone } from '../features/creations/status';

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
    <ToneBadge
      tone={tone}
      data-testid={testId}
      data-status={dataStatus}
      data-job-id={dataJobId}
      className={cn('shrink-0 whitespace-nowrap leading-none', className)}
    >
      {children}
    </ToneBadge>
  );
}
