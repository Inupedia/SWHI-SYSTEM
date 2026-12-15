import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { cn } from '../lib/cn'
import { Button } from '../ui/button'
import { Input } from '../ui/input'

export interface SearchToken {
  id: string
  /** Display label e.g. ext:pdf */
  label: string
  /** Optional raw query fragment */
  raw?: string
}

export interface TokenSearchFieldProps {
  tokens: SearchToken[]
  onTokensChange: (tokens: SearchToken[]) => void
  draft: string
  onDraftChange: (draft: string) => void
  placeholder?: string
  /** Shown when tokens are collapsed on narrow layouts */
  collapsedTokenCount?: number
  footer?: ReactNode
  className?: string
  ariaLabel?: string
  onSubmit?: () => void
}

export function TokenSearchField({
  tokens,
  onTokensChange,
  draft,
  onDraftChange,
  placeholder = '搜索…',
  collapsedTokenCount,
  footer,
  className,
  ariaLabel = '结构化搜索',
  onSubmit,
}: TokenSearchFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const inputId = useId()
  const showCollapsed = collapsedTokenCount !== undefined && collapsedTokenCount > 0

  const removeToken = (id: string) => {
    onTokensChange(tokens.filter((token) => token.id !== id))
    inputRef.current?.focus()
  }

  const commitDraftAsToken = () => {
    const trimmed = draft.trim()
    if (!trimmed) return
    const id = `${trimmed}-${tokens.length}`
    onTokensChange([...tokens, { id, label: trimmed, raw: trimmed }])
    onDraftChange('')
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === ' ' && draft.trim().length > 0) {
      event.preventDefault()
      commitDraftAsToken()
      return
    }
    if (event.key === 'Backspace' && draft.length === 0 && tokens.length > 0) {
      event.preventDefault()
      onTokensChange(tokens.slice(0, -1))
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      if (draft.trim()) commitDraftAsToken()
      onSubmit?.()
    }
  }

  return (
    <div
      data-slot="token-search-field"
      className={cn(
        'flex min-w-0 flex-col gap-1 rounded-xl border border-border bg-card px-2 py-1.5 focus-within:ring-2 focus-within:ring-ring/20',
        className
      )}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        {showCollapsed ? (
          <span className="rounded-md border border-border bg-secondary px-2 py-0.5 text-supporting tabular text-secondary-foreground">
            +{collapsedTokenCount} 条件
          </span>
        ) : (
          tokens.map((token) => (
            <span
              key={token.id}
              className="inline-flex max-w-full items-center gap-1 rounded-md border border-border bg-secondary px-2 py-0.5 text-supporting text-secondary-foreground"
            >
              <span className="truncate">{token.label}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                className="size-5 shrink-0"
                aria-label={`移除 ${token.label}`}
                onClick={() => removeToken(token.id)}
              >
                <X className="size-3" aria-hidden="true" />
              </Button>
            </span>
          ))
        )}
        <label htmlFor={inputId} className="sr-only">
          {ariaLabel}
        </label>
        <Input
          ref={inputRef}
          id={inputId}
          value={draft}
          onChange={(e) => onDraftChange(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={tokens.length === 0 ? placeholder : undefined}
          className="h-8 min-w-[6rem] flex-1 border-0 bg-transparent px-1 shadow-none focus-visible:ring-0"
          autoComplete="off"
          spellCheck={false}
        />
      </div>
      {footer ? <div className="border-t border-border/80 pt-1.5">{footer}</div> : null}
    </div>
  )
}