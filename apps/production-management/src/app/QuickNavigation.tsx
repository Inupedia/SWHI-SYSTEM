import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { ArrowUpRight, Search, type LucideIcon } from '@swhi/system-ui/icons'
import { useLocation, useNavigate } from 'react-router-dom'
import { Button } from '@swhi/system-ui/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@swhi/system-ui/ui/dialog'
import { Input } from '@swhi/system-ui/ui/input'
import { ScrollArea } from '@swhi/system-ui/ui/scroll-area'
import { cn } from '@swhi/system-ui/lib/cn'
import { matchesWorkspaceSearch } from '@swhi/system-ui/lib/workspace-search'
import { preloadRoute } from './preload'

export type NavigationItem = {
  to: string
  label: string
  group: string
  icon: LucideIcon
}

export function QuickNavigation({ items, onNavigateStart }: { items: NavigationItem[]; onNavigateStart?: (to: string) => void }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const previousFocus = useRef<HTMLElement | null>(null)
  const listId = useId()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const results = items.filter((item) => matchesWorkspaceSearch(query, item.label, item.group))
  const safeActiveIndex = results.length ? Math.min(activeIndex, results.length - 1) : -1
  const active = safeActiveIndex >= 0 ? results[safeActiveIndex] : undefined
  const activeTo = active?.to
  const shortcut = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'

  useEffect(() => {
    if (activeTo) preloadRoute(activeTo)
  }, [activeTo])

  function changeOpen(next: boolean) {
    if (next) {
      previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      setQuery('')
      setActiveIndex(0)
    }
    setOpen(next)
  }

  useEffect(() => {
    function shortcutPressed(event: globalThis.KeyboardEvent) {
      if (event.repeat || event.isComposing || event.defaultPrevented || event.altKey || event.shiftKey ||
        !(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k') return
      if (document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]')) return
      event.preventDefault()
      changeOpen(true)
    }

    document.addEventListener('keydown', shortcutPressed)
    return () => document.removeEventListener('keydown', shortcutPressed)
  }, [])

  function select(to: string) {
    onNavigateStart?.(to)
    preloadRoute(to)
    changeOpen(false)
    navigate(to)
  }

  function onSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!active || event.nativeEvent.isComposing) return
    if (event.key === 'Enter') {
      event.preventDefault()
      select(active.to)
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const direction = event.key === 'ArrowDown' ? 1 : -1
      const base = safeActiveIndex >= 0 ? safeActiveIndex : 0
      const next = (base + direction + results.length) % results.length
      setActiveIndex(next)
      document.getElementById(`${listId}-${next}`)?.scrollIntoView({ block: 'nearest' })
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="ghost" className="h-9 gap-2 px-2 text-muted-foreground" aria-label="快速导航" aria-keyshortcuts="Meta+K Control+K" title="快速导航">
          <Search aria-hidden="true" />
          <span className="hidden md:inline">快速导航</span>
          <kbd className="hidden rounded border border-border bg-muted px-1.5 text-caption lg:inline">{shortcut}</kbd>
        </Button>
      </DialogTrigger>
      <DialogContent
        className="max-w-md"
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          inputRef.current?.focus()
        }}
        onCloseAutoFocus={(event) => {
          const previous = previousFocus.current
          if (previous?.isConnected) {
            event.preventDefault()
            previous.focus({ preventScroll: true })
          }
        }}
      >
        <div className="pr-6">
          <DialogTitle>快速导航</DialogTitle>
          <DialogDescription className="sr-only">搜索项目、当前阶段模块或工作空间页面，使用方向键选择，按 Enter 打开。</DialogDescription>
        </div>
        <Input
          ref={inputRef}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setActiveIndex(0)
          }}
          onKeyDown={onSearchKeyDown}
          placeholder="搜索项目或工作空间页面"
          role="combobox"
          aria-label="搜索页面"
          aria-expanded={Boolean(active)}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active ? `${listId}-${activeIndex}` : undefined}
          autoComplete="off"
        />
        <div className="flex min-h-[264px] flex-col">
          <ScrollArea className={cn('max-h-64', !active && 'hidden')} viewportProps={{ asChild: true, disableImplicitContentElement: true }}>
            <ul id={listId} role="listbox" aria-label="可打开的页面" className="space-y-0.5">
              {results.map(({ icon: Icon, ...item }, index) => (
                <li
                  key={item.to}
                  role="option"
                  id={`${listId}-${index}`}
                  aria-selected={index === activeIndex}
                  aria-current={item.to.split('?')[0] === pathname ? 'page' : undefined}
                  className={cn(
                    'flex min-h-10 cursor-pointer select-none items-center gap-3 rounded-md px-2.5 text-control transition-colors',
                    index === activeIndex ? 'bg-accent text-accent-foreground' : 'text-foreground',
                  )}
                  onPointerEnter={() => preloadRoute(item.to)}
                  onPointerMove={(event) => {
                    if (event.pointerType === 'mouse') setActiveIndex(index)
                  }}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => select(item.to)}
                >
                  <Icon size={16} className="shrink-0" aria-hidden="true" />
                  <span className="min-w-0 flex-1">{item.label}</span>
                  <span className="text-supporting text-muted-foreground">{item.group}</span>
                  <ArrowUpRight size={14} className="app-option-arrow shrink-0" aria-hidden="true" />
                </li>
              ))}
            </ul>
          </ScrollArea>
          {!active && (
            <div className="app-view flex flex-1 flex-col items-center justify-center gap-2 py-8 text-center" role="status">
              <p className="text-control text-foreground">
                {query.trim() ? `没有找到与「${query.trim()}」匹配的页面` : '没有可打开的页面'}
              </p>
              <p className="text-supporting text-muted-foreground">
                {query.trim() ? '换一个关键词，或清除搜索查看全部入口。' : '当前身份可访问的页面会显示在这里。'}
              </p>
              {query.trim() ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="mt-1"
                  onClick={() => {
                    setQuery('')
                    setActiveIndex(0)
                    inputRef.current?.focus()
                  }}
                >
                  清除搜索
                </Button>
              ) : null}
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-supporting text-muted-foreground">
          <span aria-live="polite">{results.length} 个可打开页面</span>
          <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-border bg-muted px-1 py-0.5 text-caption leading-none">↑↓</kbd>
              选择
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-border bg-muted px-1 py-0.5 text-caption leading-none">↵</kbd>
              打开
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-border bg-muted px-1 py-0.5 text-caption leading-none">esc</kbd>
              关闭
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-border bg-muted px-1 py-0.5 text-caption leading-none">/</kbd>
              页内搜索
            </span>
          </span>
        </div>
      </DialogContent>
    </Dialog>
  )
}
