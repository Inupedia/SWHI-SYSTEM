import type { ReactNode } from 'react';
import { Empty } from '@swhi/system-ui/patterns';
import { cn } from '@swhi/system-ui';

export interface FsStageBodyProps {
  children: ReactNode;
  className?: string;
}

/**
 * Paper stage under pane toolbar/selection — full remaining height, solid card token.
 * Use for list content and empty/loading fills so glass chrome never shows through.
 */
export function FsStageBody({ children, className }: FsStageBodyProps) {
  return (
    <div
      data-slot="fs-stage-body"
      className={cn('flex min-h-0 flex-1 flex-col overflow-hidden bg-card', className)}
    >
      {children}
    </div>
  );
}

export interface FsStageEmptyProps {
  title: string;
  detail?: string;
  action?: ReactNode;
  variant?: 'empty' | 'search' | 'locked';
  className?: string;
}

/** Full-bleed stage empty — always `Empty fill` on paper. */
export function FsStageEmpty({
  title,
  detail,
  action,
  variant = 'empty',
  className,
}: FsStageEmptyProps) {
  return (
    <Empty
      fill
      title={title}
      detail={detail}
      action={action}
      variant={variant}
      className={className}
    />
  );
}
