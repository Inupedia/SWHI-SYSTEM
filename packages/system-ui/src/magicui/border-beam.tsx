"use client"

import * as React from "react"
import { AnimatePresence, type MotionStyle, type Transition } from "motion/react"
import * as m from "motion/react-m"

import { cn } from "../lib/cn"
import { useEffectiveReduceMotion } from "../provider"

export interface BorderBeamProps {
  /**
   * Length of the travelling comet beam in pixels.
   * @default 110
   */
  size?: number
  /**
   * Seconds per full 360° perimeter lap.
   * @default 3.6
   */
  duration?: number
  /**
   * Phase offset in seconds.
   * @default 0
   */
  delay?: number
  /**
   * Leading edge color token of the beam.
   * @default "var(--primary)"
   */
  colorFrom?: string
  /**
   * Mid-tail color token of the beam (theme-derived dual-tone primary -> info mix).
   * @default "color-mix(in oklab, var(--primary) 38%, var(--info))"
   */
  colorTo?: string
  /**
   * Custom Motion transition override.
   */
  transition?: Transition
  /**
   * Extra class name for the travelling beam element.
   */
  className?: string
  /**
   * Extra inline styles for the travelling beam element.
   */
  style?: React.CSSProperties
  /**
   * Reverse travel direction (counter-clockwise).
   * @default false
   */
  reverse?: boolean
  /**
   * Initial offset percentage along perimeter (0-100).
   * @default 0
   */
  initialOffset?: number
  /**
   * Perimeter ring stroke thickness in pixels.
   * @default 1.5
   */
  borderWidth?: number
  /**
   * Concentric corner radius in pixels for `offset-path` so corners never clip.
   * @default 14
   */
  cornerRadius?: number
}

export const BorderBeam = ({
  className,
  size = 110,
  delay = 0,
  duration = 3.6,
  colorFrom = "var(--primary)",
  colorTo = "color-mix(in oklab, var(--primary) 38%, var(--info))",
  transition,
  style,
  reverse = false,
  initialOffset = 0,
  borderWidth = 1.5,
  cornerRadius = 14,
}: BorderBeamProps) => {
  const reduceMotion = useEffectiveReduceMotion()
  if (reduceMotion) return null

  return (
    <div
      aria-hidden="true"
      data-slot="border-beam"
      className="pointer-events-none absolute inset-0 rounded-[inherit]"
      style={{
        padding: `${borderWidth}px`,
        WebkitMask: "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
        mask: "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
        WebkitMaskComposite: "xor",
        maskComposite: "exclude",
      }}
    >
      <m.div
        className={cn(
          "absolute aspect-square",
          "bg-linear-to-l from-(--color-from) via-(--color-to) to-transparent",
          className
        )}
        style={
          {
            width: size,
            offsetPath: `rect(0 auto auto 0 round ${cornerRadius}px)`,
            "--color-from": colorFrom,
            "--color-to": colorTo,
            ...style,
          } as MotionStyle
        }
        initial={{ offsetDistance: `${initialOffset}%` }}
        animate={{
          offsetDistance: reverse
            ? [`${100 - initialOffset}%`, `${-initialOffset}%`]
            : [`${initialOffset}%`, `${100 + initialOffset}%`],
        }}
        transition={{
          repeat: Infinity,
          ease: "linear",
          duration,
          delay: -delay,
          ...transition,
        }}
      />
    </div>
  )
}

export type AiBorderBeamPreset = "shell" | "composer" | "card"

const AI_BEAM_PRESETS: Record<
  AiBorderBeamPreset,
  { size: number; duration: number; borderWidth: number; cornerRadius: number }
> = {
  shell: { size: 170, duration: 4.2, borderWidth: 1.5, cornerRadius: 16 },
  composer: { size: 115, duration: 3.6, borderWidth: 1.5, cornerRadius: 12 },
  card: { size: 78, duration: 2.8, borderWidth: 1.25, cornerRadius: 10 },
}

export interface AiBorderBeamProps {
  /** Whether AI inference / probing / execution is currently in flight on this surface. */
  active?: boolean
  /** Circumference-calibrated velocity & stroke preset. */
  preset?: AiBorderBeamPreset
  /** Optional override for corner turn radius in pixels (e.g. `2` for flat list rows). */
  cornerRadius?: number
  /** Optional counter-clockwise direction. */
  reverse?: boolean
  /** Optional test ID for deterministic E2E/unit assertions. */
  testId?: string
  /** Optional extra class name on the overlay container. */
  className?: string
}

/**
 * Unified SWHI AI runtime perimeter energy indicator:
 * - Illuminates ONLY while AI computation/streaming/probing is actively in flight.
 * - Uses theme-derived `--primary -> --info` dual-tone comet across all 6 Theme System v3 skins.
 * - Smoothly fades in (180ms) and fades out (220ms) on completion; degrades to a steady
 *   static ring when OS or InupediaOS reduced-motion is enabled.
 */
export const AiBorderBeam = React.memo(function AiBorderBeam({
  active = false,
  preset = "card",
  cornerRadius,
  reverse = false,
  testId,
  className,
}: AiBorderBeamProps) {
  const reduceMotion = useEffectiveReduceMotion()
  const cfg = AI_BEAM_PRESETS[preset]

  if (reduceMotion) {
    if (!active) return null
    return (
      <div
        aria-hidden="true"
        data-slot="ai-border-beam"
        data-preset={preset}
        data-reduced-motion="true"
        data-testid={testId}
        className={cn(
          "pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-inset ring-primary/45",
          className
        )}
      />
    )
  }

  return (
    <AnimatePresence initial={false}>
      {active ? (
        <m.div
          key="ai-beam"
          aria-hidden="true"
          data-slot="ai-border-beam"
          data-preset={preset}
          data-testid={testId}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: 0.18, ease: "easeOut" } }}
          exit={{ opacity: 0, transition: { duration: 0.22, ease: "easeIn" } }}
          className={cn(
            "pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-inset ring-primary/16",
            className
          )}
        >
          <BorderBeam
            size={cfg.size}
            duration={cfg.duration}
            borderWidth={cfg.borderWidth}
            cornerRadius={cornerRadius ?? cfg.cornerRadius}
            reverse={reverse}
          />
        </m.div>
      ) : null}
    </AnimatePresence>
  )
})
