import { useMemo, useRef, type ReactNode } from 'react'
import { Search } from 'lucide-react'
import { cn } from '../lib/cn'
import { containTabKey } from '../lib/focus-trap'
import { Button } from '../ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog'
import { Input } from '../ui/input'
import { Kbd } from '../ui/kbd'
import { ScrollArea } from '../ui/scroll-area'

export interface CommandPaletteItem {
  id: string
  label: string
  group?: string
  keywords?: string[]
  shortcut?: ReactNode
  onSelect: () => void
}

export interface CommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  commands: CommandPaletteItem[]
  query: string
  onQueryChange: (query: string) => void
  title?: string
  description?: string
  emptyLabel?: string
  className?: string
}

function normalize(value: string) {
  return value.trim().toLowerCase()
}

function matchCommand(item: CommandPaletteItem, query: string) {
  const q = normalize(query)
  if (!q) return true
  if (normalize(item.label).includes(q)) return true
  if (item.keywords?.some((word) => normalize(word).includes(q))) return true
  if (q.startsWith('>') && normalize(item.label).includes(q.slice(1).trim())) return true
  return false
}

export function CommandPalette({
  open,
  onOpenChange,
  commands,
  query,
  onQueryChange,
  title = '命令面板',
  description = '输入关键词筛选命令，Enter 执行选中项',
  emptyLabel = '没有匹配的命令',
  className,
}: CommandPaletteProps) {
  const contentRef = useRef<HTMLDivElement>(null)

  const filtered = useMemo(() => commands.filter((item) => matchCommand(item, query)), [commands, query])

  const groups = useMemo(() => {
    const map = new Map<string, CommandPaletteItem[]>()
    for (const item of filtered) {
      const key = item.group ?? '命令'
      const list = map.get(key) ?? []
      list.push(item)
      map.set(key, list)
    }
    return [...map.entries()]
  }, [filtered])

  const run = (item: CommandPaletteItem) => {
    item.onSelect()
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        ref={contentRef}
        scrollable={false}
        className={cn('max-w-xl gap-0 p-0', className)}
        onKeyDown={(event) => {
          if (contentRef.current) containTabKey(event.nativeEvent, contentRef.current)
        }}
      >
        <DialogHeader className="space-y-0 border-b border-border px-4 pb-3 pt-4">
          <DialogTitle className="text-section-title">{title}</DialogTitle>
          <DialogDescription className="sr-only">{description}</DialogDescription>
          <div className="mt-3 flex items-center gap-2">
            <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <Input
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder="搜索或输入 > 限定命令"
              className="border-0 bg-transparent shadow-none focus-visible:ring-0"
              autoComplete="off"
              spellCheck={false}
              aria-label="筛选命令"
            />
          </div>
        </DialogHeader>

        <ScrollArea className="max-h-[min(24rem,55dvh)]" contentClassName="p-2">
          {groups.length === 0 ? (
            <p className="px-3 py-8 text-center text-supporting text-muted-foreground">{emptyLabel}</p>
          ) : (
            groups.map(([group, items]) => (
              <div key={group} className="mb-2 last:mb-0">
                <p className="px-2 py-1.5 text-caption font-medium text-muted-foreground">{group}</p>
                <ul role="listbox" aria-label={group} className="flex flex-col gap-0.5">
                  {items.map((item) => (
                    <li key={item.id} role="option">
                      <Button
                        type="button"
                        variant="ghost"
                        className="h-auto w-full justify-between gap-3 px-2 py-2 text-left font-normal"
                        onClick={() => run(item)}
                      >
                        <span className="min-w-0 truncate text-control">{item.label}</span>
                        {item.shortcut ? (
                          <span className="shrink-0 text-muted-foreground">{item.shortcut}</span>
                        ) : null}
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </ScrollArea>

        <footer className="flex items-center justify-between border-t border-border px-4 py-2 text-caption text-muted-foreground">
          <span>方向键与 Enter 在完整集成中可选用；当前点击执行</span>
          <Kbd>Esc</Kbd>
        </footer>
      </DialogContent>
    </Dialog>
  )
}