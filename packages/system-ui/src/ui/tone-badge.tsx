import * as React from 'react'
import { cn } from '../lib/cn'
import { Badge } from './badge'

export type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'brand'

export const toneClass: Record<Tone, string> = {
  neutral: 'border-neutral/15 bg-neutral-soft text-neutral',
  success: 'border-success/15 bg-success-soft text-success',
  warning: 'border-warning/20 bg-warning-soft text-warning',
  danger: 'border-danger/15 bg-danger-soft text-danger',
  info: 'border-info/15 bg-info-soft text-info',
  brand: 'border-primary/15 bg-accent text-accent-foreground',
}

export const toneSurfaceClass: Record<Tone, string> = {
  neutral: 'bg-neutral-soft text-neutral',
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
  info: 'bg-info-soft text-info',
  brand: 'bg-accent text-accent-foreground',
}

export function ToneBadge({
  children,
  tone = 'neutral',
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & {
  children: React.ReactNode
  tone?: Tone | string
  className?: string
}) {
  const resolved = (tone in toneClass ? tone : 'neutral') as Tone
  return (
    <Badge
      data-slot="tone-badge"
      variant="outline"
      className={cn(
        'min-h-5 shrink-0 gap-1 whitespace-nowrap rounded-full border px-2 text-supporting font-medium',
        toneClass[resolved],
        className,
      )}
      {...props}
    >
      {children}
    </Badge>
  )
}
