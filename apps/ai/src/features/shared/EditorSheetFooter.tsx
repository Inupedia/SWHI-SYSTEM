import type { ReactNode } from 'react';
import { ControlSizeProvider, SheetFooter, ToolbarOverflowMenu } from '@swhi/system-ui';

/**
 * Single-row footer for editor sheets: secondary actions on the left (an optional「…」menu
 * plus at most one visible secondary button), cancel + primary commit on the right.
 * Keeps the footer one line at the sheet's fixed width instead of wrapping into ragged rows.
 */
export function EditorSheetFooter({
  more,
  secondary,
  actions,
}: {
  /** `DropdownMenuItem` children for rarely used or destructive actions. */
  more?: ReactNode;
  /** One frequently used secondary action kept visible next to the menu. */
  secondary?: ReactNode;
  /** Cancel and primary actions, right aligned. */
  actions: ReactNode;
}) {
  return (
    <SheetFooter className="shrink-0 flex-row items-center justify-between gap-2 border-t border-border/80 px-5 py-3.5 sm:justify-between sm:space-x-0">
      <ControlSizeProvider value="sm">
        <div className="flex min-w-0 items-center gap-1.5">
          {more ? (
            <ToolbarOverflowMenu label="更多操作" align="start" variant="ghost">
              {more}
            </ToolbarOverflowMenu>
          ) : null}
          {secondary}
        </div>
        <div className="flex shrink-0 items-center gap-2">{actions}</div>
      </ControlSizeProvider>
    </SheetFooter>
  );
}
