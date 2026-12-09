import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/**
 * Custom tailwind-merge instance aware of all @swhi/system-ui @theme tokens.
 * Without registering custom `text-*` font-size utilities, tailwind-merge treats them
 * as text-color utilities and silently strips `text-supporting` / `text-control` /
 * `text-body` whenever paired with a color class like `text-success` or `text-muted-foreground`.
 */
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [
        {
          text: [
            'display',
            'page-title',
            'detail-title',
            'section-title',
            'body',
            'control',
            'supporting',
            'caption',
            'metric',
          ],
        },
      ],
      shadow: [
        {
          shadow: ['soft', 'card', 'float', 'modal'],
        },
      ],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
