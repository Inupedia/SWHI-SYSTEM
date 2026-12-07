import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'
import { ScrollArea } from '@/components/ui/scroll-area'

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
        'hidden w-60 shrink-0 flex-col overflow-hidden border-r border-sidebar-border bg-sidebar transition-[width] duration-(--motion-feedback) ease-out-soft motion-reduce:transition-none data-[state=collapsed]:w-16 lg:flex',
        className,
      )}
    />
  )
}

export function SidebarContent({ className, ...props }: ComponentProps<typeof ScrollArea>) {
  return (
    <ScrollArea
      {...props}
      data-slot="sidebar-content"
      className={cn('flex-1', className)}
      contentClassName="pb-2"
    />
  )
}
