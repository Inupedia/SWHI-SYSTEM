import * as React from 'react';
import { Button } from '../../ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
        className="max-w-xl border border-border bg-card/98 p-5"
      >
        <DialogTitle className="pr-8 text-section-title">{title}</DialogTitle>
        {subtitle ? (
          <DialogDescription className="mt-1 text-caption">{subtitle}</DialogDescription>
        ) : (
          <DialogDescription className="sr-only">{title}快览内容</DialogDescription>
        )}

        <ScrollArea className="mt-4 max-h-[60vh]">{children}</ScrollArea>

        <div className="mt-5 flex items-center justify-between border-t border-border pt-3.5">
          <span className="text-caption text-muted-foreground">按 Space 或 Esc 关闭快览</span>
          <div className="flex items-center gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => onOpenChange(false)}>
              关闭
            </Button>
            {onPrimaryAction && (
              <Button type="button" size="sm" data-testid="quicklook-open-btn" onClick={onPrimaryAction}>
                {primaryActionLabel}
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
