import type { ComponentProps } from 'react'
import { cn } from '../lib/cn'
import { ProgressiveBlur } from '../magicui/progressive-blur'
import { ScrollArea } from './scroll-area'

export function Sidebar({
  collapsed = false,
  className,
  ...props
}: ComponentProps<'aside'> & { collapsed?: boolean }) {
  return (
    <aside
      {...props}
      data-slot="sidebar"
      data-state={collapsed ? 'collapsed' : 'expanded'}
      className={cn(
        'macos-sidebar-glass hidden w-60 shrink-0 flex-col overflow-hidden border-r border-sidebar-border transition-[width] duration-(--motion-feedback) ease-out-soft motion-reduce:transition-none data-[state=collapsed]:w-16 lg:flex',
        className,
      )}
    />
  )
}

export function SidebarContent({
  className,
  contentClassName,
  progressiveBlur = true,
  ...props
}: ComponentProps<typeof ScrollArea> & { progressiveBlur?: boolean }) {
  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      <ScrollArea
        {...props}
        data-slot="sidebar-content"
        className={cn('flex-1', className)}
        contentClassName={cn('pb-5', contentClassName)}
      />
      {progressiveBlur && (
        <>
          <ProgressiveBlur
            position="top"
            height="20px"
            blurLevels={[0.5, 1, 2, 4, 8, 12]}
          />
          <ProgressiveBlur
            position="bottom"
            height="32px"
            blurLevels={[0.5, 1, 2, 4, 8, 16]}
          />
        </>
      )}
    </div>
  )
}
