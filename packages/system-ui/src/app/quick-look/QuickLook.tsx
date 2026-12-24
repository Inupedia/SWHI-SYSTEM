import * as React from 'react';
import { Button } from '../../ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../../ui/dialog';
import { ScrollArea } from '../../ui/scroll-area';

export interface QuickLookProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  subtitle?: string;
  primaryActionLabel?: string;
  onPrimaryAction?: () => void;
  children: React.ReactNode;
}

/**
 * @deprecated Prefer `Dialog` with `ScrollArea` inside `AppShell`.
 * Retained for App Factory templates and legacy preview compatibility.
 *
 * macOS Finder-style Spacebar QuickLook instant object preview dialog.
 */
export const QuickLook: React.FC<QuickLookProps> = ({
  open,
  onOpenChange,
  title,
  subtitle,
  primaryActionLabel = '打开工作空间',
  onPrimaryAction,
  children,
}) => {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        scrollable={false}
        data-testid="app-quicklook"
        aria-describedby={subtitle ? undefined : undefined}
        onKeyDown={(event) => {
          if (event.key !== ' ' || event.metaKey || event.ctrlKey || event.altKey) return;
          const target = event.target instanceof HTMLElement ? event.target : null;
          if (target?.closest('input, textarea, select, button, a, video, audio, [contenteditable="true"], [role="button"]')) {
            return;
          }
          event.preventDefault();
          onOpenChange(false);
        }}
        className="max-w-xl border border-border bg-card/98 p-0 sm:p-0"
      >
        <DialogHeader className="shrink-0 border-b border-border/75 px-5 py-4 pr-14">
          <DialogTitle className="text-section-title">{title}</DialogTitle>
          {subtitle ? (
            <DialogDescription className="text-caption">{subtitle}</DialogDescription>
          ) : (
            <DialogDescription className="sr-only">{title}快览内容</DialogDescription>
          )}
        </DialogHeader>

        <ScrollArea className="max-h-[60vh] min-h-0 flex-1" contentClassName="px-5 py-4">
          {children}
        </ScrollArea>

        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border/75 px-5 py-3.5">
          <span className="text-caption text-muted-foreground">按 Space 或 Esc 关闭快览</span>
          {onPrimaryAction && (
            <Button type="button" size="md" data-testid="quicklook-open-btn" onClick={onPrimaryAction}>
              {primaryActionLabel}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
