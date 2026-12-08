import { type ComponentProps } from 'react'
import { useIsPresent, useReducedMotion } from 'motion/react'
import * as m from 'motion/react-m'
import { motionTransitions } from '../lib/motion'

type RecordMotionItemProps = Pick<ComponentProps<'div'>, 'children' | 'ref' | 'className' | 'id' | 'role'> & { animateLayout?: boolean }

export function RecordMotionItem({ ref, animateLayout = true, ...props }: RecordMotionItemProps) {
  const present = useIsPresent()
  const reduced = useReducedMotion()
  const animate = animateLayout && !reduced

  return (
    <m.div
      {...props}
      ref={ref}
      inert={!present}
      aria-hidden={present ? undefined : true}
      layout={animate ? 'position' : false}
      initial={animate ? { opacity: 0.65 } : false}
      animate={{ opacity: 1 }}
      exit={animate ? { opacity: 0, transition: motionTransitions.exit } : undefined}
      transition={{ opacity: motionTransitions.feedback, layout: motionTransitions.selection }}
    />
  )
}
