import { useState } from 'react'
import { format, parseISO, startOfMonth, subDays, subMonths, subYears } from 'date-fns'
import { today } from '@/app/utils'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'

export function PresetCalendar({
  selected,
  min,
  max,
  onSelect,
}: {
  selected?: Date
  min?: Date
  max?: Date
  onSelect: (date: Date) => void
}) {
  const currentDate = parseISO(today())
  const earliest = min && startOfMonth(min)
  const latest = max && startOfMonth(max)
  const [month, setMonth] = useState(() => {
    const initial = selected ?? currentDate
    if (min && initial < min) return min
    if (max && initial > max) return max
    return initial
  })
  const presets = [
    ['今天', currentDate],
    ['昨天', subDays(currentDate, 1)],
    ['7 天前', subDays(currentDate, 7)],
    ['1 个月前', subMonths(currentDate, 1)],
    ['1 年前', subYears(currentDate, 1)],
  ] as const
  const isUnavailable = (date: Date) => Boolean((min && date < min) || (max && date > max))
  const selectedKey = selected && format(selected, 'yyyy-MM-dd')

  return (
    <div className="flex max-sm:flex-col">
      <div className="px-2 py-3 max-sm:order-1 max-sm:border-t sm:w-32 sm:shrink-0 sm:border-e">
        <div className="grid grid-cols-2 gap-1 sm:grid-cols-1">
          {presets.map(([label, date]) => {
            const active = format(date, 'yyyy-MM-dd') === selectedKey
            return (
              <Button
                key={label}
                type="button"
                size="sm"
                variant={active ? 'secondary' : 'ghost'}
                aria-pressed={active}
                className="justify-start whitespace-nowrap"
                disabled={isUnavailable(date)}
                onClick={() => onSelect(date)}
              >
                {label}
              </Button>
            )
          })}
        </div>
      </div>
      <Calendar
        mode="single"
        today={currentDate}
        month={month}
        onMonthChange={setMonth}
        startMonth={earliest}
        endMonth={latest}
        disabled={isUnavailable}
        selected={selected}
        onSelect={(date) => { if (date) onSelect(date) }}
        autoFocus
      />
    </div>
  )
}
