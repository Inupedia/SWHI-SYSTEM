"use client"

import { useRef } from "react"
import {
  useInView,
  useReducedMotion,
  type MotionProps,
  type UseInViewOptions,
  type Variants,
} from "motion/react"
import * as m from "motion/react-m"
import { motionTransitions } from "../lib/motion"

type MarginType = UseInViewOptions["margin"]

interface BlurFadeProps extends MotionProps {
  children: React.ReactNode
  className?: string
  variant?: {
    hidden: { y: number }
    visible: { y: number }
  }
  duration?: number
  delay?: number
  offset?: number
  direction?: "up" | "down" | "left" | "right"
  inView?: boolean
  inViewMargin?: MarginType
  blur?: string
}

const getFilter = (v: Variants[string]) =>
  typeof v === "function" ? undefined : v.filter

export function BlurFade({
  children,
  className,
  variant,
  duration = motionTransitions.reveal.duration,
  delay = 0,
  offset = 4,
  direction = "down",
  inView = false,
  inViewMargin = "-50px",
  blur = "2px",
  ...props
}: BlurFadeProps) {
  const ref = useRef(null)
  const reducedMotion = useReducedMotion()
  const inViewResult = useInView(ref, { once: true, margin: inViewMargin })
  const isInView = !inView || inViewResult
  const defaultVariants: Variants = {
    hidden: {
      [direction === "left" || direction === "right" ? "x" : "y"]:
        direction === "right" || direction === "down" ? -offset : offset,
      opacity: 0.88,
      filter: `blur(${blur})`,
    },
    visible: {
      [direction === "left" || direction === "right" ? "x" : "y"]: 0,
      opacity: 1,
      filter: `blur(0px)`,
    },
  }
  const combinedVariants = variant ?? defaultVariants

  const hiddenFilter = getFilter(combinedVariants.hidden)
  const visibleFilter = getFilter(combinedVariants.visible)

  const shouldTransitionFilter =
    hiddenFilter != null &&
    visibleFilter != null &&
    hiddenFilter !== visibleFilter

  return (
    <m.div
      ref={ref}
      initial={reducedMotion ? false : "hidden"}
      animate={reducedMotion || isInView ? "visible" : "hidden"}
      exit="hidden"
      variants={combinedVariants}
      transition={{
        ...motionTransitions.reveal,
        delay: reducedMotion ? 0 : Math.min(delay, 0.12),
        duration: reducedMotion ? 0 : duration,
        ...(shouldTransitionFilter && !reducedMotion ? { filter: { duration } } : {}),
      }}
      className={className}
      {...props}
    >
      {children}
    </m.div>
  )
}
