import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react'
import { cn } from '../lib/cn'

export type SplitPaneSide = 'left' | 'right'

export interface SplitPaneProps {
  left: ReactNode
  right: ReactNode
  /** Initial left pane ratio 0–1. Default 0.5 */
  defaultRatio?: number
  ratio?: number
  onRatioChange?: (ratio: number) => void
  minLeftWidth?: number
  minRightWidth?: number
  onActivePaneChange?: (pane: SplitPaneSide) => void
  className?: string
  dividerLabel?: string
}

function clampRatio(
  ratio: number,
  containerWidth: number,
  minLeft: number,
  minRight: number
): number {
  if (containerWidth <= 0) return ratio
  const minLeftRatio = minLeft / containerWidth
  const minRightRatio = minRight / containerWidth
  return Math.min(1 - minRightRatio, Math.max(minLeftRatio, ratio))
}

export function SplitPane({
  left,
  right,
  defaultRatio = 0.5,
  ratio: controlledRatio,
  onRatioChange,
  minLeftWidth = 120,
  minRightWidth = 120,
  onActivePaneChange,
  className,
  dividerLabel = '调整窗格比例',
}: SplitPaneProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const [uncontrolledRatio, setUncontrolledRatio] = useState(defaultRatio)
  const ratio = controlledRatio ?? uncontrolledRatio
  const [activePane, setActivePane] = useState<SplitPaneSide>('left')
  const dragRef = useRef<{ startX: number; startRatio: number } | null>(null)
  const labelId = useId()

  const setRatio = useCallback(
    (next: number) => {
      const width = rootRef.current?.getBoundingClientRect().width ?? 0
      const clamped = clampRatio(next, width, minLeftWidth, minRightWidth)
      if (controlledRatio === undefined) setUncontrolledRatio(clamped)
      onRatioChange?.(clamped)
    },
    [controlledRatio, minLeftWidth, minRightWidth, onRatioChange]
  )

  const bumpActive = useCallback(
    (pane: SplitPaneSide) => {
      setActivePane(pane)
      onActivePaneChange?.(pane)
    },
    [onActivePaneChange]
  )

  useEffect(() => {
    const onMove = (event: MouseEvent) => {
      const drag = dragRef.current
      const root = rootRef.current
      if (!drag || !root) return
      const width = root.getBoundingClientRect().width
      if (width <= 0) return
      const delta = (event.clientX - drag.startX) / width
      setRatio(drag.startRatio + delta)
    }
    const onUp = () => {
      dragRef.current = null
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
  }, [setRatio])

  const onDividerPointerDown = (event: ReactMouseEvent<HTMLDivElement>) => {
    event.preventDefault()
    dragRef.current = { startX: event.clientX, startRatio: ratio }
  }

  const onDividerKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 0.1 : 0.02
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      setRatio(ratio - step)
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      setRatio(ratio + step)
    } else if (event.key === 'Home') {
      event.preventDefault()
      setRatio(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      setRatio(1)
    }
  }

  return (
    <div
      ref={rootRef}
      className={cn('flex min-h-0 min-w-0 flex-1', className)}
      data-slot="split-pane"
    >
      <section
        data-slot="split-pane-left"
        data-active={activePane === 'left' ? 'true' : 'false'}
        className={cn(
          'flex min-h-0 min-w-0 flex-col overflow-hidden outline-none',
          activePane === 'left' && 'ring-1 ring-inset ring-ring/25'
        )}
        style={{ flexBasis: `${ratio * 100}%`, flexGrow: 0, flexShrink: 0 }}
        tabIndex={0}
        onFocus={() => bumpActive('left')}
      >
        {left}
      </section>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-labelledby={labelId}
        aria-valuenow={Math.round(ratio * 100)}
        aria-valuemin={0}
        aria-valuemax={100}
        tabIndex={0}
        className="relative z-[1] w-1 shrink-0 cursor-col-resize bg-border transition-[background-color] hover:bg-muted-foreground/30 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
        onMouseDown={onDividerPointerDown}
        onDoubleClick={() => setRatio(0.5)}
        onKeyDown={onDividerKeyDown}
      >
        <span id={labelId} className="sr-only">
          {dividerLabel}
        </span>
      </div>
      <section
        data-slot="split-pane-right"
        data-active={activePane === 'right' ? 'true' : 'false'}
        className={cn(
          'flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden outline-none',
          activePane === 'right' && 'ring-1 ring-inset ring-ring/25'
        )}
        tabIndex={0}
        onFocus={() => bumpActive('right')}
      >
        {right}
      </section>
    </div>
  )
}