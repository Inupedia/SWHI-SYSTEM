import * as React from 'react';

/**
 * Unified 3-tier geometric control height scale for `@swhi/system-ui`:
 * - `'xs'`: `32px` (`--control-height-xs: 2rem`, radius `8px` / `rounded-sm`) — inline table actions, paginators, narrow inspectors
 * - `'sm'`: `36px` (`--control-height-sm: 2.25rem`, radius `10px` / `rounded-md`) — default for ALL toolbars (`PageToolbar`) & page header actions (`PageHeader`)
 * - `'default'`: `40px` (`--control-height: 2.5rem`, radius `10px` / `rounded-md`) — forms, dialogs, standalone hero CTAs
 */
export type ControlSize = 'xs' | 'sm' | 'default';

export const ControlSizeContext = React.createContext<ControlSize | undefined>(undefined);

export interface ControlSizeProviderProps {
  value: ControlSize;
  children: React.ReactNode;
}

export function ControlSizeProvider({ value, children }: ControlSizeProviderProps) {
  return <ControlSizeContext.Provider value={value}>{children}</ControlSizeContext.Provider>;
}

/**
 * Resolves the effective `ControlSize` for an interactive control:
 * explicit prop > nearest `ControlSizeProvider` > fallback (`'default'`).
 */
export function useControlSize(
  explicit?: ControlSize | null,
  fallback: ControlSize = 'default'
): ControlSize {
  const inherited = React.useContext(ControlSizeContext);
  return explicit ?? inherited ?? fallback;
}
