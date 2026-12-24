import * as React from 'react';

/**
 * Unified 2-tier Liquid Glass geometric control height scale for `@swhi/system-ui`:
 * - `'md'` (`40px`, `--control-height: 2.5rem`) — default for buttons, inputs, tabs, toolbars, and forms
 * - `'lg'` (`48px`, `--control-height-lg: 3rem`) — prominent controls and rows paired with `Select`
 */
export type ControlSize = 'md' | 'lg';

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
 * explicit prop > nearest `ControlSizeProvider` > fallback (`'md'`).
 */
export function useControlSize(
  explicit?: ControlSize | null,
  fallback: ControlSize = 'md'
): ControlSize {
  const inherited = React.useContext(ControlSizeContext);
  return explicit ?? inherited ?? fallback;
}
