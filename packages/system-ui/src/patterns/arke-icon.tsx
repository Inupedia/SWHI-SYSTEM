import { cn } from '../lib/cn'
import { arkeChromeIconUrl, type ArkeChromeIconId } from '../lib/arke-fs-assets'

export interface ArkeIconProps {
  name: ArkeChromeIconId
  className?: string
  /** Accessible name; omit for decorative */
  label?: string
}

/**
 * Arke chrome SVG via &lt;img&gt; (stroke art). Tint with opacity / parent text color
 * is limited; icons render as designed black strokes on transparent (SWHI chrome).
 * Do not use CSS mask — stroke-only SVGs mask to empty → solid color squares.
 */
export function ArkeIcon({ name, className, label }: ArkeIconProps) {
  const url = arkeChromeIconUrl(name)
  return (
    <img
      src={url}
      alt={label ?? ''}
      role={label ? 'img' : undefined}
      aria-hidden={label ? undefined : true}
      data-slot="arke-icon"
      data-arke-icon={name}
      draggable={false}
      className={cn('inline-block size-3.5 shrink-0 object-contain', className)}
    />
  )
}
