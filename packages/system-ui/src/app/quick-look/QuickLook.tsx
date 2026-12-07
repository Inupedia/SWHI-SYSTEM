import * as React from 'react';
import { Button } from '../../primitives/Button.js';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '../../primitives/Dialog.js';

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
        className="max-w-xl border border-border bg-card/98 p-5"
      >
        <DialogTitle className="pr-8 text-base">{title}</DialogTitle>
        {subtitle && <DialogDescription className="mt-1 text-xs">{subtitle}</DialogDescription>}

        <div className="mt-4 max-h-[60vh] overflow-y-auto">{children}</div>

        <div className="mt-5 flex items-center justify-between border-t border-border pt-3.5">
          <span className="text-[11px] text-muted-foreground">按 Space 或 Esc 关闭快览</span>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => onOpenChange(false)}>
              关闭
            </Button>
            {onPrimaryAction && (
              <Button size="sm" data-testid="quicklook-open-btn" onClick={onPrimaryAction}>
                {primaryActionLabel}
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
