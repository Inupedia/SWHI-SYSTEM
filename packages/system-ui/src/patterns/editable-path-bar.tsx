import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '../lib/cn'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '../ui/breadcrumb'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { Kbd } from '../ui/kbd'

export interface EditablePathSegment {
  id: string
  label: string
  onActivate?: () => void
}

export interface EditablePathBarProps {
  segments: EditablePathSegment[]
  /** Text shown in edit mode; defaults to joined segment labels */
  editValue?: string
  onEditValueChange?: (value: string) => void
  onSubmitPath?: (value: string) => void
  onCancelEdit?: () => void
  /** Optional history menu trigger beside the trail */
  historyMenu?: ReactNode
  className?: string
  ariaLabel?: string
}

export function EditablePathBar({
  segments,
  editValue: controlledEditValue,
  onEditValueChange,
  onSubmitPath,
  onCancelEdit,
  historyMenu,
  className,
  ariaLabel = '路径栏',
}: EditablePathBarProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [editing, setEditing] = useState(false)
  const joined = segments.map((s) => s.label).join('/')
  const [draft, setDraft] = useState(joined)
  const editValue = controlledEditValue ?? draft
  const inputId = useId()

  const beginEdit = useCallback(() => {
    const next = controlledEditValue ?? joined
    if (controlledEditValue === undefined) setDraft(next)
    onEditValueChange?.(next)
    setEditing(true)
  }, [controlledEditValue, joined, onEditValueChange])

  const endEdit = useCallback(
    (cancel: boolean) => {
      setEditing(false)
      if (cancel) {
        onCancelEdit?.()
        if (controlledEditValue === undefined) setDraft(joined)
      }
    },
    [controlledEditValue, joined, onCancelEdit]
  )

  useEffect(() => {
    if (!editing) return
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [editing])

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (editing) return
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'l') {
        event.preventDefault()
        beginEdit()
      }
      if (event.altKey && event.key.toLowerCase() === 'd') {
        event.preventDefault()
        beginEdit()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [beginEdit, editing])

  const setEditValue = (value: string) => {
    if (controlledEditValue === undefined) setDraft(value)
    onEditValueChange?.(value)
  }

  const onInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      endEdit(true)
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      onSubmitPath?.(editValue)
      endEdit(false)
    }
  }

  if (editing) {
    return (
      <div
        data-slot="editable-path-bar"
        className={cn(
          'flex h-7 min-w-0 items-center gap-1.5 rounded-[2px] border border-border bg-card px-1.5',
          className
        )}
        aria-label={ariaLabel}
      >
        <label htmlFor={inputId} className="sr-only">
          编辑路径
        </label>
        <Input
          ref={inputRef}
          id={inputId}
          value={editValue}
          onChange={(e) => setEditValue(e.target.value)}
          onKeyDown={onInputKeyDown}
          className="h-6 border-0 bg-transparent px-1 text-control shadow-none focus-visible:ring-0"
          autoComplete="off"
          spellCheck={false}
        />
        <span className="hidden shrink-0 items-center gap-1 text-caption text-muted-foreground sm:inline-flex">
          <Kbd>Esc</Kbd> 取消
        </span>
      </div>
    )
  }

  return (
    <div
      data-slot="editable-path-bar"
      className={cn(
        'flex h-7 min-w-0 items-center gap-0.5 rounded-[2px] border border-border bg-card px-1.5',
        'hover:border-border',
        'focus-within:border-ring focus-within:ring-1 focus-within:ring-ring/40',
        className
      )}
      aria-label={ariaLabel}
    >
      <Breadcrumb className="min-w-0 flex-1 overflow-hidden">
        <BreadcrumbList className="flex-nowrap gap-0.5 text-control">
          {segments.map((segment, index) => {
            const isLast = index === segments.length - 1
            return (
              <span key={segment.id} className="contents">
                <BreadcrumbItem className="max-w-[10rem] truncate sm:max-w-[14rem]">
                  {isLast ? (
                    <BreadcrumbPage className="truncate font-semibold">{segment.label}</BreadcrumbPage>
                  ) : segment.onActivate ? (
                    <BreadcrumbLink
                      href="#"
                      className="truncate text-muted-foreground hover:text-foreground"
                      onClick={(event) => {
                        event.preventDefault()
                        segment.onActivate?.()
                      }}
                    >
                      {segment.label}
                    </BreadcrumbLink>
                  ) : (
                    <span className="truncate text-muted-foreground">{segment.label}</span>
                  )}
                </BreadcrumbItem>
                {!isLast ? <BreadcrumbSeparator className="text-muted-foreground/70" /> : null}
              </span>
            )
          })}
        </BreadcrumbList>
      </Breadcrumb>
      {historyMenu ? (
        <div className="shrink-0 opacity-80 hover:opacity-100">{historyMenu}</div>
      ) : (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="shrink-0 text-muted-foreground"
          aria-label="路径历史"
          disabled
        >
          <ChevronDown className="size-3.5" aria-hidden="true" />
        </Button>
      )}
      <button
        type="button"
        className="min-w-4 shrink-0 self-stretch rounded-md px-1 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
        aria-label="点击或按 Ctrl+L 编辑路径"
        onClick={beginEdit}
      />
    </div>
  )
}