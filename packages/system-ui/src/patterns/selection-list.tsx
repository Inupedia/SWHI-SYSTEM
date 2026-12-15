import { useId, type KeyboardEvent, type ReactNode } from 'react'
import { SearchX } from 'lucide-react'
import { cn } from '../lib/cn'
import { Panel } from './patterns'
import { ScrollArea } from '../ui/scroll-area'
import { onTableViewportKeyDown, WorkspaceChoice, WorkspaceChoiceLink } from './workspace'

/**
 * Shared master-list shell for workspaces that select one record and show its
 * detail beside it. Pages keep their own record content, while header rhythm,
 * row states, empty/error presentation and scroll behavior stay identical.
 */
export function SelectionList({
  title,
  count,
  icon,
  ariaLabel,
  toolbar,
  children,
  empty,
  footer,
  className,
  scrollClassName,
  contentClassName,
}: {
  title: ReactNode
  count?: ReactNode
  icon?: ReactNode
  ariaLabel: string
  toolbar?: ReactNode
  children: ReactNode
  empty?: ReactNode
  footer?: ReactNode
  className?: string
  scrollClassName?: string
  contentClassName?: string
}) {
  const titleId = useId()
  return (
    <Panel as="aside" aria-label={ariaLabel} className={cn('flex min-h-0 min-w-0 flex-col overflow-hidden', className)}>
      <div className="flex shrink-0 items-center gap-2 border-b border-border/80 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          {icon ? (
            <span className="shrink-0 text-muted-foreground [&_svg]:size-3.5" aria-hidden="true">
              {icon}
            </span>
          ) : null}
          <h2 id={titleId} className="truncate text-supporting font-semibold text-foreground">
            {title}
          </h2>
          {count !== undefined ? (
            <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-supporting tabular text-muted-foreground" aria-live="polite">
              {count}
            </span>
          ) : null}
        </div>
      </div>
      {toolbar ? (
        <div className="shrink-0 border-b border-border/70 px-3 py-2.5">
          {toolbar}
        </div>
      ) : null}
      <ScrollArea
        className={cn('min-h-0 flex-1', scrollClassName)}
        contentClassName={cn('p-2', contentClassName)}
        viewportProps={{
          tabIndex: 0,
          'aria-labelledby': titleId,
          onKeyDown: onTableViewportKeyDown,
        }}
      >
        {empty ?? (
          <div role="list" aria-labelledby={titleId}>
            {children}
          </div>
        )}
      </ScrollArea>
      {footer ? (
        <div className="shrink-0 border-t border-border px-3.5 py-2.5 text-supporting text-muted-foreground">
          {footer}
        </div>
      ) : null}
    </Panel>
  )
}


function moveWithinList(event: KeyboardEvent<HTMLElement>) {
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
  const row = event.currentTarget.closest<HTMLElement>('[role="listitem"]')
  const list = row?.closest<HTMLElement>('[role="list"]') ?? row?.parentElement
  if (!row || !list) return
  const rows = [...list.querySelectorAll<HTMLElement>('[role="listitem"]')]
  const index = rows.indexOf(row)
  if (index < 0) return
  const nextIndex = event.key === 'Home'
    ? 0
    : event.key === 'End'
      ? rows.length - 1
      : event.key === 'ArrowDown'
        ? Math.min(rows.length - 1, index + 1)
        : Math.max(0, index - 1)
  if (nextIndex === index) return
  const target = rows[nextIndex]?.querySelector<HTMLElement>('a,button,[role="button"]')
  if (!target) return
  event.preventDefault()
  target.focus()
  target.scrollIntoView({ block: 'nearest' })
}

export function SelectionRow({
  selected,
  title,
  status,
  overline,
  meta,
  footer,
  leading,
  to,
  onClick,
  ariaLabel,
  className,
  children,
}: {
  selected: boolean
  title: ReactNode
  status?: ReactNode
  overline?: ReactNode
  meta?: ReactNode
  footer?: ReactNode
  leading?: ReactNode
  to?: string
  onClick?: () => void
  ariaLabel?: string
  className?: string
  children?: ReactNode
}) {
  const rowClass = cn(
    'group flex w-full items-start gap-2.5 rounded-xl px-3 py-2.5 text-left',
    'data-[selected=true]:ring-1 data-[selected=true]:ring-inset data-[selected=true]:ring-primary/20',
    className,
  )
  const content = (
    <>
      {leading ? <span className="mt-0.5 shrink-0">{leading}</span> : null}
      <span className="min-w-0 flex-1">
        {overline ? (
          <span className="mb-1 flex min-w-0 items-center gap-1.5 text-supporting text-muted-foreground">
            {overline}
          </span>
        ) : null}
        <span className="flex min-w-0 items-start justify-between gap-2">
          <strong className="line-clamp-2 min-w-0 text-control font-semibold leading-5 text-foreground">{title}</strong>
          {status ? <span className="flex shrink-0 items-center gap-1.5">{status}</span> : null}
        </span>
        {meta ? <span className="mt-0.5 block min-w-0 space-y-0.5 text-supporting leading-relaxed text-muted-foreground">{meta}</span> : null}
        {footer ? (
          <span className="mt-0.5 flex min-w-0 items-center justify-between gap-2 text-supporting leading-relaxed text-muted-foreground">
            {footer}
          </span>
        ) : null}
        {children}
      </span>
    </>
  )
  return (
    <div role="listitem" className="mb-0.5 last:mb-0">
      {to ? (
        <WorkspaceChoiceLink to={to} selected={selected} className={rowClass} aria-label={ariaLabel} onKeyDown={moveWithinList}>
          {content}
        </WorkspaceChoiceLink>
      ) : (
        <WorkspaceChoice selected={selected} className={rowClass} onClick={onClick} aria-label={ariaLabel} onKeyDown={moveWithinList}>
          {content}
        </WorkspaceChoice>
      )}
    </div>
  )
}

export function SelectionListEmpty({
  title,
  detail,
  action,
  icon,
}: {
  title: string
  detail?: string
  action?: ReactNode
  icon?: ReactNode
}) {
  return (
    // Always the whole list body when shown: tile the list region (theme.css stretches the scroll content)
    <div data-empty-fill="" className="flex min-h-[14rem] w-full flex-1 flex-col items-center justify-center gap-3 self-stretch px-5 py-12 text-center">
      <span className="grid size-10 place-items-center rounded-lg border border-border bg-muted/40 text-muted-foreground">
        {icon ?? <SearchX size={18} strokeWidth={1.75} aria-hidden="true" />}
      </span>
      <div className="space-y-1">
        <p className="text-control font-medium text-foreground">{title}</p>
        {detail ? <p className="text-supporting leading-relaxed text-muted-foreground">{detail}</p> : null}
      </div>
      {action ? <div>{action}</div> : null}
    </div>
  )
}
