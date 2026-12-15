import { PageTransitionShared } from '../ui/page-transition'
import type { ComponentType, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  FolderOpen,
  Lock,
  RotateCcw,
  SearchX,
  Shield,
} from 'lucide-react'
import { cn } from '../lib/cn'
import { SegmentedControl as PrimitiveSegmentedControl } from '../primitives/SegmentedControl'
import { Button } from '../ui/button'
import { ControlSizeProvider, type ControlSize } from '../ui/control-size'
import { Pagination, PaginationContent, PaginationItem } from '../ui/pagination'
import { ScrollArea } from '../ui/scroll-area'
import { Skeleton } from '../ui/skeleton'
import {
  Select as SelectPrimitive,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/select'
import { Alert, AlertDescription, AlertTitle } from '../ui/alert'
import { NumberTicker } from '../magicui/number-ticker'
import { DotPattern } from '../magicui/dot-pattern'
import { Card } from '../ui/card'
export interface ServiceError {
  code?: string
  message: string
}
import { FormField } from './form'

/* -------------------------------------------------------------------------- */
/*  Tone system                                                               */
/* -------------------------------------------------------------------------- */

import { ToneBadge, toneSurfaceClass, type Tone } from '../ui/tone-badge'
export { ToneBadge, type Tone }

const SUCCESS_STATUS = new Set([
  '已完成',
  '已关闭',
  '已审批',
  '已确认',
  '已发布',
  '质量已通过',
  '验收通过',
  '已评价',
  '需求已批准',
  '有效',
  '一致',
  '已同意',
  '已处理',
  '已核对',
  '已接收',
  '已批准',
  '在任',
  '启用',
  '已采纳',
  '已核验',
  '已通过校审',
  '已连接',
  '已建档',
  '已更正',
  '可安排',
  '已解决',
])

const DANGER_STATUS = new Set(['拒绝发布', '异常', '不一致', '已失效', 'Mock 核对异常'])

const WARNING_STATUS = new Set([
  '有争议',
  '待审查',
  '待评审',
  '待审议',
  '待校核',
  '待审批',
  '待正式审批',
  '待核对',
  '待专业核对',
  '待设总核对',
  '待财务核实',
  '待确认',
  '待经营确认',
  '需协调',
  '未接入',
  '部分接收',
  '待重核',
  '待变更校审',
  '待现场确认',
  '变更待审批',
])

const NEUTRAL_STATUS = new Set(['待开始', '未开始', '草稿', '已撤回', '已作废'])

const INFO_STATUS = new Set([
  '进行中',
  '设计中',
  '审查中',
  '校核中',
  '执行中',
  '办理中',
  '校审中',
  '跟踪中',
  '处理中',
  '专业处理中',
  '变更核对中',
  '重试已提交',
])

export function statusTone(value: string): Tone {
  if (SUCCESS_STATUS.has(value)) return 'success'
  if (DANGER_STATUS.has(value)) return 'danger'
  if (
    value.includes('修改') ||
    value.includes('退回') ||
    value.includes('整改') ||
    value.includes('逾期') ||
    WARNING_STATUS.has(value)
  ) {
    return 'warning'
  }
  if (NEUTRAL_STATUS.has(value)) return 'neutral'
  if (value.includes('待') || INFO_STATUS.has(value)) return 'info'
  return 'neutral'
}

export function Status({ value }: { value: string }) {
  const tone = statusTone(value)
  return (
    <ToneBadge tone={tone}>
      {value === '已完成' && <Check size={11} aria-hidden="true" />}
      {value}
    </ToneBadge>
  )
}

/* -------------------------------------------------------------------------- */
/*  Page scaffolding                                                          */
/* -------------------------------------------------------------------------- */

export function PageLayout({
  children,
  stackBelow = 'lg',
  contentClassName,
}: {
  children: ReactNode
  stackBelow?: 'lg' | 'xl'
  contentClassName?: string
}) {
  return (
    <ScrollArea
      className="h-full"
      contentClassName={cn(
        'min-h-full p-4 sm:p-5 lg:px-6 lg:py-5 print:block',
        stackBelow === 'xl'
          ? 'max-xl:space-y-4 xl:flex xl:h-full xl:flex-col xl:gap-4'
          : 'max-lg:space-y-4 lg:flex lg:h-full lg:flex-col lg:gap-4',
        contentClassName,
      )}
    >
      {children}
    </ScrollArea>
  )
}

export function PageCanvas({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return <ScrollArea className="flex-1" contentClassName={className}>{children}</ScrollArea>
}

export function PanelBody({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return <ScrollArea className="flex-1" contentClassName={className}>{children}</ScrollArea>
}

export interface PageHeaderProps {
  title: string
  transitionName?: string
  description?: string
  leading?: ReactNode
  eyebrow?: ReactNode
  meta?: ReactNode
  /** Page-level action controls; automatically wrapped in `ControlSizeProvider value="sm"` (`36px`). */
  actions?: ReactNode
  /** `'default'` (`text-page-title` 26px) or `'compact'` (`text-detail-title` 18px). Always rendered outside card frames. */
  size?: 'default' | 'compact'
  /** Backwards-compatible slot for action buttons (prefer `actions`). */
  children?: ReactNode
  className?: string
}

export function PageHeader({
  title,
  transitionName,
  description,
  leading,
  eyebrow,
  meta,
  actions,
  size = 'default',
  children,
  className,
}: PageHeaderProps) {
  const actionSlot = actions ?? children
  return (
    <header
      data-slot="page-header"
      data-size={size}
      className={cn(
        'flex shrink-0 flex-wrap items-start justify-between gap-x-6 gap-y-3',
        className,
      )}
    >
      <div className="grid min-w-0 flex-[1_1_16rem] gap-1.5">
        {eyebrow ? (
          <div className="flex flex-wrap items-center gap-2 text-supporting text-muted-foreground">{eyebrow}</div>
        ) : null}
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
          {leading ? <div data-slot="page-header-leading" className="flex shrink-0 items-center">{leading}</div> : null}
          <h1
            className={cn(
              'font-semibold wrap-anywhere text-foreground focus:outline-none',
              size === 'compact'
                ? 'text-detail-title tracking-[-0.01em]'
                : 'text-page-title tracking-[-0.015em]',
            )}
          >
            {transitionName ? <PageTransitionShared name={transitionName}>{title}</PageTransitionShared> : title}
          </h1>
          {meta ? <div className="flex flex-wrap items-center gap-2">{meta}</div> : null}
        </div>
        {description ? (
          <p className="max-w-[48ic] text-balance text-body break-words text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {actionSlot ? (
        <ControlSizeProvider value="sm">
          <div
            data-slot="page-header-actions"
            data-control-size="sm"
            className="flex min-w-0 max-w-full shrink-0 flex-wrap items-center gap-2"
          >
            {actions}
            {actions && children ? children : !actions ? children : null}
          </div>
        </ControlSizeProvider>
      ) : null}
    </header>
  )
}

export function SectionHeading({
  title,
  badge,
  description,
  actions,
  level = 2,
  className,
  icon: Icon,
}: {
  title: ReactNode
  badge?: ReactNode
  description?: ReactNode
  actions?: ReactNode
  level?: 2 | 3
  className?: string
  icon?: ComponentType<{ size?: number | string; className?: string }>
}) {
  const Heading = level === 2 ? 'h2' : 'h3'
  return (
    <div className={cn('flex flex-wrap items-start justify-between gap-3', className)}>
      <div className="grid min-w-0 gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <Heading
            className={cn(
              'flex items-start gap-2 font-semibold wrap-anywhere text-foreground',
              level === 2 ? 'text-section-title' : 'text-body',
            )}
          >
            {Icon ? <Icon size={16} className="mt-1 shrink-0 text-muted-foreground" aria-hidden="true" /> : null}
            {title}
          </Heading>
          {badge ? <span className="inline-flex shrink-0 items-center gap-1.5">{badge}</span> : null}
        </div>
        {description ? (
          <p className="max-w-[42ic] text-control wrap-anywhere text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  )
}

export function Panel({
  children,
  className,
  as: As = 'section',
  ...props
}: {
  children: ReactNode
  className?: string
  as?: 'section' | 'div' | 'aside' | 'article'
} & Omit<React.HTMLAttributes<HTMLElement>, 'children' | 'className'>) {
  return (
    <As {...props} className={cn('rounded-2xl border border-border/85 bg-card', className)}>
      {children}
    </As>
  )
}

/* -------------------------------------------------------------------------- */
/*  Feedback                                                                  */
/* -------------------------------------------------------------------------- */

const EMPTY_ICONS = { empty: FolderOpen, search: SearchX, locked: Lock } as const

export function Empty({
  title = '当前没有记录',
  detail = '这里暂时没有可显示的内容。',
  action,
  variant = 'empty',
  fill = false,
  className,
}: {
  title?: string
  detail?: string
  action?: ReactNode
  /** `empty`: nothing created yet · `search`: filters matched nothing · `locked`: no permission */
  variant?: keyof typeof EMPTY_ICONS
  /**
   * The empty state IS the primary content region (list / table / file browser).
   * It then tiles the whole region with its content centred, instead of a small dashed card
   * pinned to the top or bottom. Parents inside a ScrollArea are stretched by theme.css.
   */
  fill?: boolean
  className?: string
}) {
  const Icon = EMPTY_ICONS[variant]
  return (
    <div
      data-empty-fill={fill ? '' : undefined}
      className={cn(
        'relative flex flex-col items-center justify-center gap-4 overflow-hidden px-6 py-10 text-center',
        fill
          ? 'min-h-[min(22rem,60vh)] w-full flex-1 self-stretch'
          : 'min-h-[240px] rounded-2xl border border-dashed border-border bg-card/85',
        className,
      )}
    >
      <DotPattern
        width={18}
        height={18}
        cr={1}
        className="pointer-events-none absolute inset-0 size-full text-muted-foreground/25 [mask-image:radial-gradient(320px_circle_at_center,white,transparent)]"
        aria-hidden="true"
      />
      <span className="relative grid size-12 place-items-center rounded-xl border border-border bg-card text-muted-foreground shadow-soft">
        <Icon size={22} strokeWidth={1.5} aria-hidden="true" />
      </span>
      <div className="relative space-y-1">
        <h3 className="text-control font-semibold text-foreground">{title}</h3>
        <p className="max-w-md text-supporting leading-relaxed text-muted-foreground">{detail}</p>
      </div>
      {action ? <div className="relative">{action}</div> : null}
    </div>
  )
}

export function DetailPlaceholder({
  icon,
  title,
  detail,
  items = [],
}: {
  icon?: ReactNode
  title: string
  detail: string
  items?: { icon?: ReactNode; title: string; detail: string }[]
}) {
  return (
    <ScrollArea className="flex-1" contentClassName="flex min-h-full items-center justify-center p-6">
      <div className="w-full max-w-md">
        <span className="grid size-12 place-items-center rounded-2xl border border-border bg-card text-muted-foreground shadow-soft">
          {icon}
        </span>
        <h2 className="mt-5 text-detail-title font-semibold text-foreground">{title}</h2>
        <p className="mt-2 text-balance text-control leading-relaxed text-muted-foreground">{detail}</p>
        {items.length ? (
          <ul className="mt-6 divide-y divide-border border-y border-border">
            {items.map((item) => (
              <li key={item.title} className="flex gap-3 py-3">
                {item.icon ? (
                  <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg border border-border bg-muted/40 text-muted-foreground [&_svg]:size-4">
                    {item.icon}
                  </span>
                ) : null}
                <div className="min-w-0">
                  <strong className="block text-control font-medium text-foreground">{item.title}</strong>
                  <p className="mt-0.5 text-balance text-supporting leading-relaxed text-muted-foreground">{item.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </ScrollArea>
  )
}

export function Failure({ error, retry, action }: { error: ServiceError; retry: () => void; action?: ReactNode }) {
  const forbidden = error.code === 'FORBIDDEN'
  return (
    <Alert
      variant={forbidden ? 'default' : 'destructive'}
      className="flex items-start gap-3 rounded-xl border-border bg-card p-4 shadow-soft"
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-danger-soft text-danger">
        {forbidden ? <Shield size={18} /> : <AlertCircle size={18} />}
      </span>
      <div className="min-w-0 flex-1">
        <AlertTitle className="text-control font-semibold">
          {forbidden ? '没有访问权限' : '数据暂时无法加载'}
        </AlertTitle>
        <AlertDescription className="mt-1 text-supporting text-muted-foreground">
          {error.message}
        </AlertDescription>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {action}
        <Button type="button" variant="outline" size="sm" onClick={retry}>
          <RotateCcw size={14} />
          重试
        </Button>
      </div>
    </Alert>
  )
}

export function Notice({
  tone = 'info',
  icon: Icon,
  title,
  children,
  className,
  role,
}: {
  tone?: 'info' | 'success' | 'warning' | 'danger'
  icon?: ComponentType<{ size?: number | string; className?: string }>
  title?: ReactNode
  children: ReactNode
  className?: string
  role?: 'alert' | 'status'
}) {
  return (
    <Alert
      variant={tone === 'danger' ? 'destructive' : tone}
      role={role ?? (tone === 'danger' ? 'alert' : 'status')}
      className={cn(
        'flex items-start gap-2.5 rounded-xl px-3.5 py-2.5 text-supporting leading-relaxed',
        '[&>svg]:static [&>svg]:mt-0.5 [&>svg]:shrink-0 [&>svg+div]:translate-y-0 [&>svg~*]:pl-0',
        className,
      )}
    >
      {Icon ? <Icon size={15} aria-hidden="true" /> : null}
      <div className="min-w-0 flex-1">
        {title ? <p className="text-control font-medium">{title}</p> : null}
        <div className={cn(title && 'mt-0.5')}>{children}</div>
      </div>
    </Alert>
  )
}

export function Loading() {
  return (
    <div className="space-y-6" role="status" aria-label="正在加载数据">
      <span className="sr-only">正在加载数据</span>
      <div className="space-y-3">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((x) => (
          <Skeleton key={x} className="h-28 rounded-xl" />
        ))}
      </div>
      <div className="space-y-2 rounded-xl border border-border p-4">
        {[0, 1, 2, 3, 4].map((x) => (
          <Skeleton key={x} className="h-11 rounded-lg" />
        ))}
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/*  Form controls                                                             */
/* -------------------------------------------------------------------------- */

const selectWidth = {
  fluid: 'w-full',
  full: 'w-full',
  narrow: 'w-[124px]',
  compact: 'w-[152px]',
  standard: 'w-[176px]',
  wide: 'w-[240px]',
  stage: 'w-[250px]',
  scenario: 'w-[208px]',
  pager: 'w-[76px]',
} as const

export type SelectWidth = keyof typeof selectWidth
export type SelectSize = SelectWidth

const CONTROL_SIZES = new Set<string>(['xs', 'sm', 'default'])

function isControlSize(value: unknown): value is ControlSize {
  return typeof value === 'string' && CONTROL_SIZES.has(value)
}

export function SelectControl({
  label,
  value,
  onChange,
  options,
  className,
  disabled = false,
  width,
  controlSize,
  size,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  options: { value: string; label: string }[]
  className?: string
  disabled?: boolean
  /** Horizontal width preset (`'compact' | 'standard' | 'wide' | 'full' | 'fluid' | ...`). */
  width?: SelectWidth
  /** Explicit control height (`'xs' | 'sm' | 'default'`); inherits `ControlSizeContext` when omitted. */
  controlSize?: ControlSize
  /**
   * Accepts `ControlSize` (`'xs' | 'sm' | 'default'`) for height, or legacy `SelectWidth`
   * strings (`'compact' | 'standard' | 'wide' | 'fluid' | ...`) for backwards compatibility.
   * Prefer explicit `width` + `size?: ControlSize` (or `controlSize`).
   */
  size?: ControlSize | SelectWidth
}) {
  // Radix Select reserves the empty string for "no selection", so map the
  // application-level empty option to a private sentinel value only when such
  // an option actually exists; otherwise pass `undefined` so placeholder shows.
  const EMPTY = '__empty__'
  const hasEmptyOption = options.some((option) => option.value === '')
  const toRadix = (raw: string) => (raw === '' ? EMPTY : raw)
  const fromRadix = (raw: string) => (raw === EMPTY ? '' : raw)
  const radixValue = value === '' ? (hasEmptyOption ? EMPTY : undefined) : value

  const resolvedControlSize: ControlSize | undefined =
    controlSize ?? (isControlSize(size) ? size : undefined)
  const resolvedWidth: SelectWidth =
    width ?? (!isControlSize(size) && size ? size : 'fluid')

  return (
    <SelectPrimitive value={radixValue} onValueChange={(next) => onChange(fromRadix(next))} disabled={disabled}>
      <SelectTrigger
        aria-label={label}
        size={resolvedControlSize}
        className={cn(
          'border-input bg-card text-control shadow-none',
          resolvedWidth !== 'pager' && 'max-sm:w-full',
          selectWidth[resolvedWidth],
          className,
        )}
      >
        <SelectValue placeholder={label} />
      </SelectTrigger>
      <SelectContent
        position="popper"
        sideOffset={6}
        className="max-h-[min(320px,var(--radix-select-content-available-height))] rounded-xl border-border bg-popover p-1 shadow-float"
      >
        {options.map((option) => (
          <SelectItem
            key={option.value === '' ? EMPTY : option.value}
            value={toRadix(option.value)}
            className="min-h-9 rounded-lg text-control"
          >
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </SelectPrimitive>
  )
}

export function Select({
  label,
  ariaLabel,
  value,
  onChange,
  options,
  width,
  controlSize,
  size = 'standard',
  disabled = false,
  className,
}: {
  label: string
  ariaLabel?: string
  value: string
  onChange: (v: string) => void
  options: { value: string; label: string }[]
  width?: SelectWidth
  controlSize?: ControlSize
  size?: ControlSize | SelectWidth
  disabled?: boolean
  className?: string
}) {
  const isFullWidth = width === 'full' || width === 'fluid'
  return (
    <FormField label={label} className={cn(isFullWidth ? 'w-full' : 'w-auto', className)}>
      <SelectControl
        label={ariaLabel ?? label}
        value={value}
        onChange={onChange}
        options={options}
        disabled={disabled}
        width={width}
        controlSize={controlSize}
        size={size}
      />
    </FormField>
  )
}

export function BackLink({ to, label = '返回' }: { to: string; label?: string }) {
  return (
    <Button asChild variant="ghost" size="sm" className="-ml-2 h-8 gap-1.5 text-muted-foreground">
      <Link to={to}>
        <ArrowLeft size={15} />
        {label}
      </Link>
    </Button>
  )
}

export function Pager({
  page,
  total,
  size,
  onPage,
  onSize,
}: {
  page: number
  total: number
  size: number
  onPage: (p: number) => void
  onSize: (s: number) => void
}) {
  const pages = Math.max(1, Math.ceil(total / size))
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-supporting text-muted-foreground">
      <span aria-live="polite">
        共 <strong className="tabular font-semibold text-foreground">{total}</strong> 条记录
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-2">
          <span>每页</span>
          <SelectControl
            label="每页条数"
            value={String(size)}
            onChange={(v) => onSize(Number(v))}
            options={[20, 50, 100].map((n) => ({ value: String(n), label: String(n) }))}
            size="pager"
          />
          <span>条</span>
        </div>
        <Pagination aria-label="分页" className="mx-0 w-auto shrink-0 justify-end">
          <PaginationContent className="gap-2">
            <PaginationItem>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="上一页"
                disabled={page <= 1}
                onClick={() => onPage(page - 1)}
              >
                <ChevronLeft size={15} />
              </Button>
            </PaginationItem>
            <PaginationItem>
              <span className="tabular min-w-12 text-center text-foreground">
                {page} / {pages}
              </span>
            </PaginationItem>
            <PaginationItem>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="下一页"
                disabled={page >= pages}
                onClick={() => onPage(page + 1)}
              >
                <ChevronRight size={15} />
              </Button>
            </PaginationItem>
          </PaginationContent>
        </Pagination>
      </div>
    </div>
  )
}

/**
 * Business-app adapter over the single design-system segmented control
 * (`primitives/SegmentedControl`): same radiogroup semantics, roving focus and track border.
 * Inherits `ControlSizeContext` when `size` is omitted.
 * `layoutId` is kept for API compatibility; the primitive scopes its own indicator id.
 */
export function SegmentedControl<K extends string>({
  label,
  value,
  onChange,
  options,
  size,
  className = '',
}: {
  label: string
  value: K
  onChange: (value: K) => void
  options: readonly [K, string, ComponentType<{ size?: number; 'aria-hidden'?: boolean }>][]
  size?: ControlSize | 'md'
  className?: string
  layoutId?: string
}) {
  return (
    <PrimitiveSegmentedControl<K>
      ariaLabel={label}
      size={size}
      value={value}
      onValueChange={onChange}
      className={className}
      options={options.map(([key, text, Icon]) => ({
        value: key,
        label: text,
        icon: <Icon size={14} aria-hidden />,
      }))}
    />
  )
}

/* -------------------------------------------------------------------------- */
/*  Data display                                                              */
/* -------------------------------------------------------------------------- */

export function MetricCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'brand',
  compact = false,
}: {
  label: string
  value: number | string
  hint?: ReactNode
  icon?: ComponentType<{ size?: number | string; className?: string }>
  tone?: Tone
  compact?: boolean
}) {
  return (
    <Card className={cn('rounded-2xl border border-border/90 bg-card px-4 py-3.5 shadow-soft', compact && 'max-sm:p-3')}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-supporting font-medium leading-snug text-balance text-muted-foreground">{label}</p>
          <p className={cn('mt-1.5 text-metric font-semibold tabular text-foreground', compact && 'max-sm:mt-1')}>
            {typeof value === 'number' ? <NumberTicker value={value} /> : value}
          </p>
        </div>
        {Icon ? (
          <span className={cn('grid size-8 shrink-0 place-items-center rounded-lg', toneSurfaceClass[tone], compact && 'max-sm:hidden')}>
            <Icon size={16} />
          </span>
        ) : null}
      </div>
      {hint ? <p className="mt-1.5 text-supporting leading-relaxed text-muted-foreground">{hint}</p> : null}
    </Card>
  )
}

export function KeyValue({
  label,
  children,
  className,
}: {
  label: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <div className={cn('min-w-0 space-y-1', className)}>
      <dt className="text-supporting font-medium text-muted-foreground">{label}</dt>
      <dd className="text-control wrap-anywhere text-foreground">{children}</dd>
    </div>
  )
}
