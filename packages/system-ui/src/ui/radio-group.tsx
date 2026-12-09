import { useRef, type KeyboardEvent } from 'react'
import { cn } from '../lib/cn'

export interface RadioOption {
  value: string
  title: string
  description?: string
}

export function nextRadioIndex(current: number, count: number, key: string): number | null {
  if (count <= 0) return null
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  if (key === 'ArrowDown' || key === 'ArrowRight') return (current + 1) % count
  if (key === 'ArrowUp' || key === 'ArrowLeft') return (current - 1 + count) % count
  return null
}

export function RadioGroup({
  label,
  value,
  onValueChange,
  options,
  disabled = false,
  className,
}: {
  label: string
  value: string
  onValueChange: (value: string) => void
  options: readonly RadioOption[]
  disabled?: boolean
  className?: string
}) {
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([])
  const selected = options.findIndex((option) => option.value === value)
  const tabIndex = selected >= 0 ? selected : 0

  function choose(index: number) {
    const option = options[index]
    if (!option) return
    onValueChange(option.value)
    itemRefs.current[index]?.focus()
  }

  function onKeyDown(index: number, event: KeyboardEvent<HTMLButtonElement>) {
    const next = nextRadioIndex(index, options.length, event.key)
    if (next === null) return
    event.preventDefault()
    choose(next)
  }

  return (
    <div role="radiogroup" aria-label={label} className={cn('space-y-1', className)}>
      {options.map((option, index) => {
        const checked = option.value === value
        return (
          <button
            key={option.value}
            ref={(node) => {
              itemRefs.current[index] = node
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={index === tabIndex ? 0 : -1}
            disabled={disabled}
            onClick={() => onValueChange(option.value)}
            onKeyDown={(event) => onKeyDown(index, event)}
            className={cn(
              'flex w-full items-start gap-2 rounded-lg border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50',
              checked ? 'border-primary bg-card' : 'border-transparent hover:bg-secondary/60',
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                'mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border',
                checked ? 'border-primary' : 'border-input',
              )}
            >
              {checked ? <span className="size-2 rounded-full bg-primary" /> : null}
            </span>
            <span className="min-w-0">
              <span className="block text-control font-medium text-foreground">{option.title}</span>
              {option.description ? (
                <span className="mt-0.5 block text-caption leading-relaxed text-muted-foreground">
                  {option.description}
                </span>
              ) : null}
            </span>
          </button>
        )
      })}
    </div>
  )
}
