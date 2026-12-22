import React from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Kbd,
  KbdGroup,
  ScrollArea,
} from '@swhi/system-ui';
import { Keyboard } from '@swhi/system-ui/icons';
import { MESSAGE_SHORTCUT_GROUPS } from './useMessageShortcuts';

export interface KeyboardShortcutsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function KeyboardShortcutsDialog({
  open,
  onOpenChange,
}: KeyboardShortcutsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b border-border px-5 pb-3 pt-4">
          <DialogTitle className="flex items-center gap-2 text-section-title">
            <Keyboard className="size-4 text-primary" />
            <span>快捷键速查</span>
          </DialogTitle>
          <DialogDescription className="text-caption">
            Windows / Linux 环境可将 ⌘ 替换为 Ctrl
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="max-h-[380px] px-5 py-4">
          <div className="space-y-5">
            {MESSAGE_SHORTCUT_GROUPS.map((group) => (
              <section key={group.title} className="space-y-2">
                <h3 className="text-caption font-semibold text-muted-foreground">
                  {group.title}
                </h3>
                <div className="divide-y divide-border/70 rounded-lg border border-border bg-card/60">
                  {group.items.map((item) => (
                    <div
                      key={item.label}
                      className="flex items-center justify-between gap-4 px-3.5 py-2.5"
                    >
                      <span className="text-supporting text-foreground">{item.label}</span>
                      <KbdGroup className="shrink-0">
                        {item.keys.map((k) => (
                          <Kbd key={k}>{k}</Kbd>
                        ))}
                      </KbdGroup>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
