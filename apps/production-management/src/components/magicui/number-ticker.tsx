import { useEffect, useMemo, type ComponentPropsWithoutRef } from 'react'
import { animate, useMotionValue, useReducedMotion, useTransform } from 'motion/react'
import * as m from 'motion/react-m'
import { cn } from '@/lib/utils'
import { motionTransitions } from '@/lib/motion'

interface NumberTickerProps extends ComponentPropsWithoutRef<'span'> {
  value: number
  startValue?: number
  direction?: 'up' | 'down'
  delay?: number
  decimalPlaces?: number
  animateOnMount?: boolean
}

export function NumberTicker({
  value,
  startValue = 0,
  direction = 'up',
  delay = 0,
  decimalPlaces = 0,
  animateOnMount = false,
  className,
  ...props
}: NumberTickerProps) {
  const reduceMotion = useReducedMotion()
  const target = direction === 'down' ? startValue : value
  const start = animateOnMount ? (direction === 'down' ? value : startValue) : target
  const count = useMotionValue(reduceMotion ? target : start)
  const formatter = useMemo(
    () => new Intl.NumberFormat('zh-CN', {
      minimumFractionDigits: decimalPlaces,
      maximumFractionDigits: decimalPlaces,
    }),
    [decimalPlaces],
  )
  const formatted = useTransform(count, (current) => formatter.format(current))
  const actual = formatter.format(target)

  useEffect(() => {
    if (reduceMotion) {
      count.jump(target)
      return
    }
    if (count.get() === target) return
    const animation = animate(count, target, { ...motionTransitions.metric, delay })
    return () => animation.stop()
  }, [count, delay, reduceMotion, target])

  return (
    <span className={cn('inline-block tabular-nums', className)} {...props}>
      {reduceMotion ? actual : (
        <>
          <span className="sr-only">{actual}</span>
          <m.span aria-hidden="true">{formatted}</m.span>
        </>
      )}
    </span>
  )
}
