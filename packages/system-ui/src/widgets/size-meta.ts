import type { WidgetSize } from '@swhi/system-contracts';

export interface WidgetSizeMeta {
  readonly size: WidgetSize;
  readonly shortLabel: string;
  readonly label: string;
  readonly gridLabel: string;
  readonly dimensionsLabel: string;
}

export const WIDGET_SIZE_META: Readonly<Record<WidgetSize, WidgetSizeMeta>> = {
  sm: {
    size: 'sm',
    shortLabel: '小',
    label: '小 (1×1)',
    gridLabel: '1×1 紧凑',
    dimensionsLabel: '164 × 164',
  },
  md: {
    size: 'md',
    shortLabel: '中',
    label: '中 (2×1)',
    gridLabel: '2×1 宽幅',
    dimensionsLabel: '344 × 164',
  },
  lg: {
    size: 'lg',
    shortLabel: '大',
    label: '大 (2×2)',
    gridLabel: '2×2 完整',
    dimensionsLabel: '344 × 344',
  },
};

export const WIDGET_SIZE_ORDER: readonly WidgetSize[] = ['sm', 'md', 'lg'];

export function formatWidgetSizeLabel(size: WidgetSize): string {
  return WIDGET_SIZE_META[size].gridLabel;
}
