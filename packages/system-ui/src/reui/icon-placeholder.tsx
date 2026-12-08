import type { SVGProps } from 'react'
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  Minus,
  Plus,
  Repeat,
} from 'lucide-react'

const icons = {
  CalendarIcon: Calendar,
  CheckIcon: Check,
  ChevronDownIcon: ChevronDown,
  ChevronLeftIcon: ChevronLeft,
  ChevronRightIcon: ChevronRight,
  GripVerticalIcon: GripVertical,
  MinusIcon: Minus,
  PlusIcon: Plus,
  RepeatIcon: Repeat,
} as const

type Props = SVGProps<SVGSVGElement> & {
  lucide?: keyof typeof icons | string
  tabler?: string
  hugeicons?: string
  phosphor?: string
  remixicon?: string
}

/** ReUI registry sources reference the docs-only icon switcher; this project uses Lucide only. */
export function IconPlaceholder({ lucide, tabler: _tabler, hugeicons: _hugeicons, phosphor: _phosphor, remixicon: _remixicon, ...props }: Props) {
  const Icon = icons[(lucide as keyof typeof icons) ?? 'CheckIcon'] ?? Check
  return <Icon {...props} />
}
