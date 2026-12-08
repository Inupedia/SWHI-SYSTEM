import type { Transition } from 'motion/react'

const easeOut = [0.16, 1, 0.3, 1] as const

export const motionTransitions = {
  feedback: { duration: 0.15, ease: easeOut },
  view: { duration: 0.18, ease: easeOut },
  exit: { duration: 0.12, ease: easeOut },
  reveal: { duration: 0.22, ease: easeOut },
  metric: { duration: 0.32, ease: easeOut },
  selection: { type: 'spring', stiffness: 460, damping: 38 },
} satisfies Record<string, Transition>
