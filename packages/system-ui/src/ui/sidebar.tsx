import { useCallback, useState, type ComponentProps, type CSSProperties } from 'react'
import { cn } from '../lib/cn'
import { ProgressiveBlur } from '../magicui/progressive-blur'
import { ScrollArea, type ScrollAreaMetrics } from './scroll-area'

export function Sidebar({
  collapsed = false,
  width = 'default',
  className,
  ...props
}: ComponentProps<'aside'> & {
  collapsed?: boolean
  /** Expanded sidebar width preset: 'default' (240px / w-60) or 'wide' (288px / w-72 for master-detail lists). Both collapse to 64px (w-16). */
  width?: 'default' | 'wide'
}) {
  return (
    <aside
      {...props}
      data-slot="sidebar"
      data-state={collapsed ? 'collapsed' : 'expanded'}
      data-width={width}
      className={cn(
        'macos-sidebar-glass hidden shrink-0 flex-col overflow-hidden border-r border-sidebar-border transition-[width] duration-(--motion-collapse) ease-out-soft motion-reduce:transition-none data-[state=collapsed]:w-16 lg:flex',
        width === 'wide' ? 'w-72' : 'w-60',
        className,
      )}
    />
  )
}

export function SidebarContent({
  className,
  contentClassName,
  progressiveBlur = false,
  edgeStyle = 'none',
  viewportProps,
  onScrollMetrics,
  ...props
}: ComponentProps<typeof ScrollArea> & {
  /** Opt-in scroll-edge fade/blur. Off by default so sidebars keep crisp, unobstructed items. */
  progressiveBlur?: boolean
  /**
   * 'none' (default) keeps sidebar edges crisp without alpha masking or blur overlays.
   * 'mask' applies a scroll-activated alpha dissolve on the viewport when `progressiveBlur` is enabled.
   * 'blur' mounts scroll-activated ProgressiveBlur overlays only when that edge is actually scrolled.
   */
  edgeStyle?: 'mask' | 'blur' | 'none'
}) {
  const [metrics, setMetrics] = useState<ScrollAreaMetrics>({
    top: 0,
    bottom: 0,
    overflow: false,
  })

  const handleMetrics = useCallback(
    (next: ScrollAreaMetrics) => {
      setMetrics(next)
      onScrollMetrics?.(next)
    },
    [onScrollMetrics],
  )

  const resolvedEdgeStyle = !progressiveBlur ? 'none' : edgeStyle === 'none' ? 'mask' : edgeStyle
  const topActive = metrics.overflow && metrics.top > 0.02
  const bottomActive = metrics.overflow && metrics.bottom > 0.02

  // Dynamic alpha mask: zero effect at rest (scrollTop === 0), silky fade only on scrolled-off edges
  let viewportMaskStyle: CSSProperties | undefined
  if (resolvedEdgeStyle === 'mask' && (topActive || bottomActive)) {
    const topPx = topActive ? Math.round(metrics.top * 24) : 0
    const bottomPx = bottomActive ? Math.round(metrics.bottom * 28) : 0
    const stops: string[] = []
    if (topPx > 0) {
      stops.push('transparent 0px', `black ${topPx}px`)
    } else {
      stops.push('black 0px')
    }
    if (bottomPx > 0) {
      stops.push(`black calc(100% - ${bottomPx}px)`, 'transparent 100%')
    } else {
      stops.push('black 100%')
    }
    const mask = `linear-gradient(to bottom, ${stops.join(', ')})`
    viewportMaskStyle = {
      WebkitMaskImage: mask,
      maskImage: mask,
    }
  }

  return (
    <div className="relative isolate flex min-h-0 flex-1 flex-col overflow-hidden">
      <ScrollArea
        {...props}
        showFade={false}
        onScrollMetrics={handleMetrics}
        data-slot="sidebar-content"
        className={cn('flex-1', className)}
        contentClassName={cn('pb-5', contentClassName)}
        viewportProps={{
          ...viewportProps,
          style: viewportMaskStyle
            ? { ...viewportProps?.style, ...viewportMaskStyle }
            : viewportProps?.style,
        }}
      />
      {resolvedEdgeStyle === 'blur' && topActive && (
        <ProgressiveBlur
          position="top"
          height="24px"
          blurLevels={[0.5, 1, 2, 4, 8, 12]}
          style={{ opacity: metrics.top }}
        />
      )}
      {resolvedEdgeStyle === 'blur' && bottomActive && (
        <ProgressiveBlur
          position="bottom"
          height="28px"
          blurLevels={[0.5, 1, 2, 4, 8, 14]}
          style={{ opacity: metrics.bottom }}
        />
      )}
    </div>
  )
}
