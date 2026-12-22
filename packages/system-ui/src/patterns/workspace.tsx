import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { ChevronDown, LayoutGrid, ListFilter, MoreHorizontal, Search, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button, IconButton } from '../ui/button'
import { ControlSizeProvider, useControlSize, type ControlSize } from '../ui/control-size'
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '../ui/dropdown-menu'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '../ui/dialog'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '../ui/input-group'
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover'
import { ScrollArea } from '../ui/scroll-area'
import { TabsList } from '../ui/tabs'
import { Table, TableRow } from '../ui/table'
import { cn } from '../lib/cn'
import { PAGE_TOOLBAR_DENSITY_TO_CONTROL_SIZE, type PageToolbarDensity } from './page'

export function WorkspaceToolbar({
  search,
  primaryFilters,
  filters,
  filterActions,
  filterCount = 0,
  onResetFilters,
  onApplySearch,
  views,
  compactViewsLabel,
  className,
  standalone = false,
  density = 'toolbar',
}: {
  search?: ReactNode
  primaryFilters?: ReactNode
  filters?: ReactNode
  filterActions?: ReactNode
  filterCount?: number
  onResetFilters?: () => void
  onApplySearch?: () => void
  views?: ReactNode
  compactViewsLabel?: string
  className?: string
  standalone?: boolean
  /** Control height density (`'toolbar'` = `36px` default, `'comfortable'` = `40px`, `'compact'` = `32px`). */
  density?: PageToolbarDensity
}) {
  const controlSize = PAGE_TOOLBAR_DENSITY_TO_CONTROL_SIZE[density]
  const rowRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [viewsOpen, setViewsOpen] = useState(false)
  const compactViewWidth = search ? 600 : 680
  const inlineFilters = width >= 820
  const compactViews = width < compactViewWidth
  const iconOnly = width < 440
  const filtersInDialog = !inlineFilters ? primaryFilters : undefined
  const showFilterDialog = Boolean(filters || filtersInDialog || filterActions)
  const hasLeadingContent = Boolean(search || showFilterDialog)

  useLayoutEffect(() => {
    const row = rowRef.current
    if (!row) return
    const update = (nextWidth: number) => {
      const breakpoint = [820, compactViewWidth, 440].find((value) => nextWidth >= value) ?? 0
      setWidth(breakpoint)
    }
    const observer = new ResizeObserver(([entry]) => {
      if (entry) update(entry.contentRect.width)
    })
    update(row.clientWidth)
    observer.observe(row)
    return () => observer.disconnect()
  }, [compactViewWidth])

  return (
    <ControlSizeProvider value={controlSize}>
      <div
        data-slot="workspace-toolbar"
        data-control-size={controlSize}
        className={cn(
          'shrink-0',
          standalone ? 'p-0' : 'border-b border-border/80 px-4 py-2.5',
          className,
        )}
      >
        <div ref={rowRef} data-slot="workspace-toolbar-row" className="flex min-w-0 flex-wrap items-center gap-2">
          {search && (
            <div className={cn('min-w-0 max-w-80 flex-1', iconOnly && 'max-w-none basis-full')}>{search}</div>
          )}
          {inlineFilters && primaryFilters && (
            <div className="flex shrink-0 items-center gap-2 [&_[data-slot=field-label]]:sr-only">
              {primaryFilters}
            </div>
          )}
          {showFilterDialog && (
            <Dialog>
              <DialogTrigger asChild>
                {iconOnly ? (
                  <IconButton
                    type="button"
                    variant="outline"
                    className="relative shrink-0"
                    aria-label={filterCount ? `更多筛选，已启用 ${filterCount} 项` : '更多筛选'}
                  >
                    <ListFilter size={16} aria-hidden="true" />
                    {filterCount > 0 && (
                      <span
                        key={filterCount}
                        className="app-view absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-primary text-caption text-primary-foreground"
                        aria-hidden="true"
                      >
                        {filterCount}
                      </span>
                    )}
                  </IconButton>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    className="relative shrink-0"
                    aria-label={filterCount ? `更多筛选，已启用 ${filterCount} 项` : '更多筛选'}
                  >
                    <ListFilter size={16} aria-hidden="true" />
                    更多筛选
                    {filterCount > 0 && (
                      <span
                        key={filterCount}
                        className="app-view grid size-5 place-items-center rounded-full bg-primary text-caption text-primary-foreground"
                        aria-hidden="true"
                      >
                        {filterCount}
                      </span>
                    )}
                  </Button>
                )}
              </DialogTrigger>
              <ControlSizeProvider value="default">
                <DialogContent
                  className="sm:max-w-xl"
                  footer={
                    <DialogFooter>
                      {onResetFilters && (
                        <Button type="button" variant="outline" onClick={onResetFilters}>清除筛选</Button>
                      )}
                      <DialogClose asChild>
                        <Button type="button" onClick={onApplySearch}>{onApplySearch ? '应用筛选' : '完成'}</Button>
                      </DialogClose>
                    </DialogFooter>
                  }
                >
                  <DialogHeader>
                    <DialogTitle>更多筛选</DialogTitle>
                    <DialogDescription className="sr-only">
                      {onApplySearch ? '调整筛选条件后，点击应用筛选更新结果。' : '调整筛选条件，结果会随选择更新。'}
                    </DialogDescription>
                  </DialogHeader>
                  {(filtersInDialog || filters) && (
                    <FilterPanel>
                      {filtersInDialog}
                      {filters}
                    </FilterPanel>
                  )}
                  {filterActions && <div className="space-y-3 border-t border-border pt-4">{filterActions}</div>}
                </DialogContent>
              </ControlSizeProvider>
            </Dialog>
          )}
          {onApplySearch && (
            <Button type="button" variant="secondary" className="shrink-0 px-3 font-medium" onClick={onApplySearch}>
              搜索
            </Button>
          )}
          {views && (
            <div data-slot="workspace-views" className={cn('shrink-0', hasLeadingContent && 'ml-auto')}>
              {compactViews ? (
                <Popover open={viewsOpen} onOpenChange={setViewsOpen}>
                  <PopoverTrigger asChild>
                    {iconOnly && !compactViewsLabel ? (
                      <IconButton
                        type="button"
                        variant="outline"
                        aria-label="切换视图"
                      >
                        <LayoutGrid size={16} aria-hidden="true" />
                      </IconButton>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        className={compactViewsLabel ? 'gap-1.5' : undefined}
                        aria-label={compactViewsLabel ? `切换视图，当前${compactViewsLabel}` : '切换视图'}
                      >
                        <LayoutGrid size={16} aria-hidden="true" />
                        {compactViewsLabel ? <span>{compactViewsLabel}</span> : !iconOnly ? '切换视图' : null}
                        {compactViewsLabel ? <ChevronDown size={14} aria-hidden="true" /> : null}
                      </Button>
                    )}
                  </PopoverTrigger>
                  <PopoverContent
                    align={hasLeadingContent ? 'end' : 'start'}
                    aria-label="切换视图"
                    className="w-fit max-w-[calc(100vw-2rem)] p-1 [&_[role=group]]:flex-wrap"
                    onCloseAutoFocus={(event) => {
                      const active = document.activeElement
                      const content = event.currentTarget
                      if (active && active !== document.body && content instanceof Element && !content.contains(active)) {
                        event.preventDefault()
                      }
                    }}
                    onClick={(event) => {
                      if (event.target instanceof Element && event.target.closest('[role=tab], button[aria-pressed]')) {
                        setViewsOpen(false)
                      }
                    }}
                  >
                    {views}
                  </PopoverContent>
                </Popover>
              ) : views}
            </div>
          )}
        </div>
      </div>
    </ControlSizeProvider>
  )
}

const WORKSPACE_TABS_SIZE_CLASSES: Record<ControlSize, string> = {
  xs: 'min-h-(--control-height-xs) [&>[role=tab]]:h-[calc(var(--control-height-xs)-6px)]',
  sm: 'min-h-(--control-height-sm) [&>[role=tab]]:h-[calc(var(--control-height-sm)-6px)]',
  default: 'min-h-(--control-height) [&>[role=tab]]:h-[calc(var(--control-height)-10px)]',
}

export function WorkspaceTabs({ className, size, ...props }: ComponentProps<typeof TabsList>) {
  const resolvedSize = useControlSize(size)
  return (
    <TabsList
      size={resolvedSize}
      {...props}
      className={cn(
        'h-auto max-w-full flex-wrap justify-start [&>[role=tab]]:flex-none [&>[role=tab]]:rounded-sm [&>[role=tab]]:px-3',
        WORKSPACE_TABS_SIZE_CLASSES[resolvedSize],
        className,
      )}
    />
  )
}

export function WorkspaceSearch({
  id,
  label,
  placeholder,
  value,
  onChange,
  onSubmit,
  size,
  className,
}: {
  id: string
  label: string
  placeholder: string
  value: string
  onChange: (value: string) => void
  onSubmit?: () => void
  size?: ControlSize
  className?: string
}) {
  const resolvedSize = useControlSize(size)
  const inputRef = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState(value)
  const prevPropValueRef = useRef(value)
  const inputValue = onSubmit ? value : draft

  useEffect(() => {
    if (prevPropValueRef.current !== value) {
      prevPropValueRef.current = value
      setDraft(value)
    }
  }, [value])

  const commit = (next: string) => {
    setDraft(next)
    onChange(next)
  }

  return (
    <InputGroup
      size={resolvedSize}
      data-slot="workspace-search"
      className={cn('min-w-0 bg-card shadow-none', className)}
    >
      <InputGroupAddon>
        <Search aria-hidden="true" />
      </InputGroupAddon>
      <InputGroupInput
        id={id}
        ref={inputRef}
        type="search"
        aria-label={label}
        aria-keyshortcuts="/"
        value={inputValue}
        placeholder={placeholder}
        onChange={(event) => commit(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || event.keyCode === 229) return
          if (event.key === 'Enter' && onSubmit) {
            event.preventDefault()
            onSubmit()
            return
          }
          if (event.key !== 'Escape' || !inputValue) return
          event.preventDefault()
          commit('')
        }}
        className="min-w-0 [&::-webkit-search-cancel-button]:appearance-none"
      />
      {inputValue && (
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            size="icon-xs"
            aria-label="清除搜索"
            onClick={() => {
              commit('')
              inputRef.current?.focus()
            }}
          >
            <X aria-hidden="true" />
          </InputGroupButton>
        </InputGroupAddon>
      )}
    </InputGroup>
  )
}

export function WorkspaceSplit({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="workspace-split"
      className={cn(
        'grid min-h-0 min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-4 max-lg:auto-rows-max max-lg:[&>*:first-child]:max-h-72 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]',
        className,
      )}
      {...props}
    />
  )
}

export function onTableViewportKeyDown(event: KeyboardEvent<HTMLElement>) {
  if (event.target !== event.currentTarget || event.altKey || event.ctrlKey || event.metaKey) return
  const viewport = event.currentTarget
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    if (viewport.scrollWidth <= viewport.clientWidth) return
    event.preventDefault()
    viewport.scrollBy({ left: event.key === 'ArrowRight' ? 180 : -180 })
  } else if (event.key === 'Home' || event.key === 'End') {
    if (viewport.scrollHeight <= viewport.clientHeight) return
    event.preventDefault()
    viewport.scrollTop = event.key === 'Home' ? 0 : viewport.scrollHeight
  } else if (event.key === 'PageUp' || event.key === 'PageDown') {
    if (viewport.scrollHeight <= viewport.clientHeight) return
    event.preventDefault()
    viewport.scrollTop += (event.key === 'PageDown' ? 1 : -1) * viewport.clientHeight
  }
}

export function TableViewport({ className, children, ...props }: ComponentProps<'div'>) {
  const named = props['aria-label'] || props['aria-labelledby']
  const { onKeyDown, ...viewportProps } = props
  return (
    <ScrollArea
      axis="both"
      data-slot="table-frame"
      className={cn(
        'rounded-lg border border-border bg-card',
        '[--table-inner-radius:calc(var(--radius-lg)_-_1px)]',
        className,
      )}
      viewportProps={{
        role: named ? 'region' : undefined,
        tabIndex: 0,
        className: 'rounded-[var(--table-inner-radius)] [clip-path:inset(0_round_var(--table-inner-radius))] focus-visible:-outline-offset-2',
        ...viewportProps,
        onKeyDown: (event) => {
          onTableViewportKeyDown(event)
          onKeyDown?.(event)
        },
      }}
    >
      {children}
    </ScrollArea>
  )
}

export function FilterPanel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div data-slot="filter-panel" className={cn('grid grid-cols-1 gap-4 sm:grid-cols-2 [&_[role=combobox]]:w-full', className)}>
      {children}
    </div>
  )
}

export function RecordTable({
  viewportLabel,
  viewportClassName,
  viewportDescriptionId,
  ...props
}: Omit<ComponentProps<typeof Table>, 'containerProps'> & {
  viewportLabel: string
  viewportClassName?: string
  viewportDescriptionId?: string
}) {
  return (
    <Table
      {...props}
      containerProps={{
        role: 'region',
        tabIndex: 0,
        'aria-label': viewportLabel,
        'aria-describedby': viewportDescriptionId,
        className: cn(
          'w-auto rounded-lg border border-border bg-card',
          'max-lg:max-h-[65dvh] lg:flex-1 [&_thead_th]:whitespace-nowrap [&_thead]:bg-surface-secondary [&_thead]:backdrop-blur-none',
          viewportClassName,
        ),
        onKeyDown: (event) => onTableViewportKeyDown(event),
      }}
    />
  )
}

export { RecordTable as DataTable }

export function RecordTableLink({
  code,
  secondary,
  className,
  children,
  ...props
}: ComponentProps<typeof Link> & { code?: string; secondary?: ReactNode }) {
  return (
    <>
      <Link {...props} data-row-action className={cn('font-medium text-foreground hover:text-primary', className)}>
        {children}
      </Link>
      {(code || secondary) && (
        <span className={cn('mt-0.5 block text-supporting text-muted-foreground', code && 'font-mono')}>
          {code || secondary}
        </span>
      )}
    </>
  )
}

const choiceClasses =
  'app-press-row w-full min-w-0 text-left hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring data-[selected=true]:bg-accent data-[selected=true]:hover:bg-accent'

export function WorkspaceChoice({
  selected,
  className,
  ...props
}: Omit<ComponentProps<'button'>, 'aria-pressed'> & { selected: boolean }) {
  return (
    <button
      {...props}
      type="button"
      aria-pressed={selected}
      data-selected={selected}
      className={cn(choiceClasses, className)}
    />
  )
}

export function WorkspaceChoiceLink({
  selected,
  className,
  ...props
}: Omit<ComponentProps<typeof Link>, 'aria-current'> & { selected: boolean }) {
  return (
    <Link
      {...props}
      aria-current={selected || undefined}
      data-selected={selected}
      className={cn(choiceClasses, className)}
    />
  )
}

const interactive =
  'a,button,input,select,textarea,label,summary,[role="button"],[role="checkbox"],[role="link"],[tabindex],[contenteditable],[data-row-ignore]'

function activateRow(event: MouseEvent<HTMLElement>) {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.altKey ||
    event.shiftKey ||
    event.ctrlKey ||
    event.metaKey
  )
    return
  const target = event.target
  if (!(target instanceof Element) || !event.currentTarget.contains(target)) return
  const control = target.closest(interactive)
  if (control && control !== event.currentTarget && event.currentTarget.contains(control)) return
  const selection = event.currentTarget.ownerDocument.getSelection()
  if (selection && !selection.isCollapsed && event.currentTarget.contains(selection.anchorNode))
    return
  event.currentTarget.querySelector<HTMLElement>('[data-row-action]')?.click()
}

const recordClasses =
  'cursor-pointer active:bg-muted/70 focus-within:bg-muted/50 [&_[data-row-action]]:font-medium [&_[data-row-action]]:hover:text-primary'

export function RecordTableRow({
  className,
  ...props
}: Omit<ComponentProps<typeof TableRow>, 'onClick'>) {
  return <TableRow {...props} className={cn(recordClasses, className)} onClick={activateRow} />
}

export function RecordListRow({ className, ...props }: Omit<ComponentProps<'article'>, 'onClick'>) {
  return <article {...props} className={cn(recordClasses, className)} onClick={activateRow} />
}


export function RowActions({
  label,
  children,
  className,
}: {
  label: string
  children: ReactNode
  className?: string
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className={cn('size-8 text-muted-foreground', className)}
          aria-label={label}
          tooltip={label}
        >
          <MoreHorizontal size={16} aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-40 rounded-xl border-border p-1 shadow-float">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
