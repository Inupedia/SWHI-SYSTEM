'use client';

import * as React from 'react';
import { GlassToaster, type GlassToasterProps } from '#liquid-glass/glass-toast';

export interface ToasterProps extends Omit<GlassToasterProps, 'offset'> {
  /** Legacy-compatible vertical offset (number or `{ top }`). */
  offset?: number | { top?: number; bottom?: number; left?: number; right?: number };
  /** Ignored mobile offset kept only for provider call compatibility. */
  mobileOffset?: number | { top?: number; bottom?: number; left?: number; right?: number };
  /** Legacy Sonner position prop mapped to `side` + `align`. */
  position?: 'top-left' | 'top-center' | 'top-right' | 'bottom-left' | 'bottom-center' | 'bottom-right';
}

function resolvePosition(position?: ToasterProps['position']): {
  side: 'top' | 'bottom';
  align: 'start' | 'center' | 'end';
} {
  switch (position) {
    case 'top-left':
      return { side: 'top', align: 'start' };
    case 'top-right':
      return { side: 'top', align: 'end' };
    case 'bottom-left':
      return { side: 'bottom', align: 'start' };
    case 'bottom-center':
      return { side: 'bottom', align: 'center' };
    case 'bottom-right':
      return { side: 'bottom', align: 'end' };
    case 'top-center':
    default:
      return { side: 'top', align: 'center' };
  }
}

/**
 * 全站唯一的 Liquid Glass Toast 容器（基于 `bilalgursen/liquid-glass` `GlassToaster`）。
 */
export function Toaster({
  position = 'top-center',
  offset = 16,
  mobileOffset: _mobileOffset,
  side,
  align,
  title = '通知',
  labels = { less: '收起', clear: '清空' },
  gather = false,
  ...props
}: ToasterProps) {
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) return null;

  const mapped = resolvePosition(position);
  const resolvedOffset =
    typeof offset === 'number' ? offset : (offset?.top ?? offset?.bottom ?? 16);

  return (
    <GlassToaster
      side={side ?? mapped.side}
      align={align ?? mapped.align}
      offset={resolvedOffset}
      title={title}
      labels={labels}
      gather={gather}
      aria-label="通知"
      {...props}
    />
  );
}
