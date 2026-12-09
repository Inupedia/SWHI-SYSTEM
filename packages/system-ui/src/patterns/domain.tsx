import type { ReactNode } from 'react'
import { cn } from '../lib/cn'
import { Status } from './patterns'

export const DOMAIN_SWATCH = {
  water: 'bg-domain-water',
  hydro: 'bg-domain-hydro',
  watch: 'bg-domain-watch',
  warning: 'bg-domain-warning',
  emergency: 'bg-domain-emergency',
  selected: 'bg-domain-gis',
  neutral: 'bg-neutral',
} as const

export type DomainSwatch = keyof typeof DOMAIN_SWATCH

export function ProjectStatus({ value, className }: { value: string; className?: string }) {
  return (
    <span data-slot="project-status" className={className}>
      <Status value={value} />
    </span>
  )
}

export function ProjectPhase({ name, current = false }: { name: string; current?: boolean }) {
  return (
    <span
      data-slot="project-phase"
      className={cn(
        'inline-flex items-center gap-1.5 text-caption',
        current ? 'font-medium text-foreground' : 'text-muted-foreground',
      )}
    >
      <span aria-hidden="true" className={cn('size-1.5 rounded-full', current ? DOMAIN_SWATCH.water : DOMAIN_SWATCH.neutral)} />
      {name}
    </span>
  )
}

export function TaskProgress({
  value,
  label = '办理进度',
  emptyLabel = '—',
  detail,
  header = true,
  ariaLabel,
  className,
}: {
  value: number | null
  label?: string
  emptyLabel?: string
  detail?: ReactNode
  header?: boolean
  ariaLabel?: string
  className?: string
}) {
  const empty = value === null || !Number.isFinite(value)
  const amount = empty ? 0 : Math.max(0, Math.min(100, value))
  const shown = Math.round(amount)
  return (
    <div data-slot="task-progress" className={cn(header || detail ? 'space-y-1.5' : undefined, className)}>
      {header ? (
        <div className="flex items-center justify-between gap-3 text-supporting">
          <span className="text-muted-foreground">{label}</span>
          <span className="tabular font-medium text-foreground">{empty ? emptyLabel : `${shown}%`}</span>
        </div>
      ) : null}
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={empty ? undefined : shown}
        aria-label={ariaLabel ?? (empty ? `${label}暂无` : `${label} ${shown}%`)}
        className="h-1.5 overflow-hidden rounded-full bg-info-soft"
      >
        <div className="h-full rounded-full bg-info" style={{ width: `${amount}%` }} />
      </div>
      {detail ? <div className="text-supporting text-muted-foreground">{detail}</div> : null}
    </div>
  )
}

export type ApprovalStepState = 'done' | 'current' | 'pending' | 'rejected'

export interface ApprovalTimelineStep {
  id: string
  title: string
  detail?: string
  at?: string
  state: ApprovalStepState
}

const APPROVAL_DOT: Record<ApprovalStepState, string> = {
  done: DOMAIN_SWATCH.hydro,
  current: DOMAIN_SWATCH.water,
  pending: DOMAIN_SWATCH.neutral,
  rejected: DOMAIN_SWATCH.emergency,
}

export function ApprovalTimeline({
  steps,
  label = '审批过程',
}: {
  steps: readonly ApprovalTimelineStep[]
  label?: string
}) {
  return (
    <ol data-slot="approval-timeline" aria-label={label} className="grid gap-3">
      {steps.map((step) => (
        <li key={step.id} className="grid grid-cols-[0.75rem_minmax(0,1fr)] gap-3">
          <span aria-hidden="true" className={cn('mt-1.5 size-2.5 rounded-full', APPROVAL_DOT[step.state])} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
              <span className="text-control font-medium text-foreground">{step.title}</span>
              {step.at ? <time className="text-caption tabular text-muted-foreground">{step.at}</time> : null}
            </div>
            {step.detail ? <p className="mt-0.5 text-caption text-muted-foreground">{step.detail}</p> : null}
          </div>
        </li>
      ))}
    </ol>
  )
}

export type EngineeringLevel = 'watch' | 'warning' | 'emergency'

const ENGINEERING_LEVEL: Record<EngineeringLevel, { title: string; className: string }> = {
  watch: { title: '关注', className: 'border-domain-watch/40 bg-domain-watch/10 text-domain-watch' },
  warning: { title: '预警', className: 'border-domain-warning/40 bg-domain-warning/10 text-domain-warning' },
  emergency: { title: '险情', className: 'border-domain-emergency/40 bg-domain-emergency/10 text-domain-emergency' },
}

export function EngineeringAlert({
  level,
  title,
  children,
  className,
}: {
  level: EngineeringLevel
  title?: string
  children: ReactNode
  className?: string
}) {
  const spec = ENGINEERING_LEVEL[level]
  return (
    <div
      data-slot="engineering-alert"
      data-level={level}
      role={level === 'emergency' ? 'alert' : 'status'}
      className={cn('rounded-xl border px-3.5 py-2.5 text-supporting leading-relaxed', spec.className, className)}
    >
      <p className="font-medium">{title ?? spec.title}</p>
      <div className="mt-1">{children}</div>
    </div>
  )
}

export interface GisLegendItem {
  id: string
  label: string
  swatch: DomainSwatch
}

export function GisLegend({ items, title = '图例' }: { items: readonly GisLegendItem[]; title?: string }) {
  return (
    <ul data-slot="gis-legend" aria-label={title} className="flex flex-wrap gap-x-3 gap-y-1.5">
      {items.map((item) => (
        <li key={item.id} className="inline-flex items-center gap-1.5 text-caption text-foreground">
          <span aria-hidden="true" className={cn('size-2.5 rounded-sm', DOMAIN_SWATCH[item.swatch])} />
          {item.label}
        </li>
      ))}
    </ul>
  )
}

export function ObjectStatus({ label, swatch = 'neutral' }: { label: string; swatch?: DomainSwatch }) {
  return (
    <span data-slot="object-status" className="inline-flex items-center gap-1.5 text-caption text-foreground">
      <span aria-hidden="true" className={cn('size-2 rounded-sm', DOMAIN_SWATCH[swatch])} />
      {label}
    </span>
  )
}
