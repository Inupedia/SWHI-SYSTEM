import type { ReactNode } from 'react';
import { cn } from '@swhi/system-ui';
import { RowActions } from '@swhi/system-ui/patterns';

/**
 * Width tiers of the AI stage container (`@container/ai-stage` on the AppShell stage).
 * md ≥ 42rem · lg ≥ 48rem · xl ≥ 56rem · 2xl ≥ 64rem · 3xl ≥ 72rem.
 *
 * Tables reflow by container width, never by viewport and never by horizontal scroll:
 * a secondary column is shown from its tier up (`STAGE_COLUMN`), and below that tier its
 * data moves into the primary cell's meta line (`STAGE_FALLBACK` + `StageRowMeta`).
 */
export type StageTier = 'md' | 'lg' | 'xl' | '2xl' | '3xl';

export const STAGE_COLUMN: Readonly<Record<StageTier, string>> = {
  md: 'hidden @2xl/ai-stage:table-cell',
  lg: 'hidden @3xl/ai-stage:table-cell',
  xl: 'hidden @4xl/ai-stage:table-cell',
  '2xl': 'hidden @5xl/ai-stage:table-cell',
  '3xl': 'hidden @6xl/ai-stage:table-cell',
};

export const STAGE_FALLBACK: Readonly<Record<StageTier, string>> = {
  md: '@2xl/ai-stage:hidden',
  lg: '@3xl/ai-stage:hidden',
  xl: '@4xl/ai-stage:hidden',
  '2xl': '@5xl/ai-stage:hidden',
  '3xl': '@6xl/ai-stage:hidden',
};

const STAGE_INLINE_FLEX: Readonly<Record<StageTier, string>> = {
  md: 'hidden @2xl/ai-stage:inline-flex',
  lg: 'hidden @3xl/ai-stage:inline-flex',
  xl: 'hidden @4xl/ai-stage:inline-flex',
  '2xl': 'hidden @5xl/ai-stage:inline-flex',
  '3xl': 'hidden @6xl/ai-stage:inline-flex',
};

/** Destructive `DropdownMenuItem` styling shared by row and sheet overflow menus. */
export const DANGER_MENU_ITEM = 'text-danger focus:bg-danger-soft focus:text-danger';

/**
 * Secondary line under a row's primary cell carrying the data of currently hidden columns.
 * `hideFrom` is the tier of the last column to reappear, so the empty line never adds height.
 */
export function StageRowMeta({ hideFrom, children }: { hideFrom: StageTier; children: ReactNode }) {
  return (
    <div
      className={cn(
        'mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-muted-foreground',
        STAGE_FALLBACK[hideFrom]
      )}
    >
      {children}
    </div>
  );
}

/** One meta item that is only visible while its column (of `tier`) is hidden. */
export function StageMetaItem({
  tier,
  className,
  children,
}: {
  tier: StageTier;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-1.5', STAGE_FALLBACK[tier], className)}>
      {children}
    </span>
  );
}

/**
 * Row actions that stay inline from `tier` up and fold into a single「…」menu below it,
 * so the action column keeps a fixed, small footprint in narrow windows.
 */
export function StageRowActions({
  label,
  tier = 'md',
  inline,
  menu,
}: {
  label: string;
  tier?: StageTier;
  inline: ReactNode;
  menu: ReactNode;
}) {
  return (
    <>
      <div className={cn('items-center justify-end gap-1', STAGE_INLINE_FLEX[tier])}>{inline}</div>
      <RowActions label={label} className={cn('ml-auto', STAGE_FALLBACK[tier])}>
        {menu}
      </RowActions>
    </>
  );
}
