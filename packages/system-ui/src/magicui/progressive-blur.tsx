"use client"

import React from "react"

import { cn } from "../lib/cn"

export interface ProgressiveBlurProps {
  className?: string
  height?: string
  position?: "top" | "bottom" | "both"
  blurLevels?: number[]
  style?: React.CSSProperties
  children?: React.ReactNode
}

export function ProgressiveBlur({
  className,
  height = "30%",
  position = "bottom",
  blurLevels = [0.5, 1, 2, 4, 8, 16, 32, 64],
  style,
}: ProgressiveBlurProps) {
  if (blurLevels.length < 2) return null

  const count = blurLevels.length
  const step = 100 / count
  const divElements = Array(count - 2).fill(null)

  const buildMask = (start: number, mid: number, end: number, fadeEnd?: number) => {
    if (position === "both") {
      return `linear-gradient(rgba(0,0,0,0) 0%, rgba(0,0,0,1) 5%, rgba(0,0,0,1) 95%, rgba(0,0,0,0) 100%)`
    }
    const dir = position === "bottom" ? "to bottom" : "to top"
    if (fadeEnd === undefined) {
      return `linear-gradient(${dir}, rgba(0,0,0,0) ${start}%, rgba(0,0,0,1) ${end}%)`
    }
    return `linear-gradient(${dir}, rgba(0,0,0,0) ${start}%, rgba(0,0,0,1) ${mid}%, rgba(0,0,0,1) ${end}%, rgba(0,0,0,0) ${fadeEnd}%)`
  }

  const firstMask = buildMask(0, step, step * 2, Math.min(100, step * 3))
  const lastMask = buildMask(Math.max(0, 100 - step), 100, 100)

  return (
    <div
      data-slot="progressive-blur"
      aria-hidden="true"
      className={cn(
        "gradient-blur pointer-events-none absolute inset-x-0 z-10",
        className,
        position === "top"
          ? "top-0"
          : position === "bottom"
            ? "bottom-0"
            : "inset-y-0"
      )}
      style={{
        height: position === "both" ? "100%" : height,
        ...style,
      }}
    >
      {/* First blur layer */}
      <div
        className="absolute inset-0"
        style={{
          zIndex: 1,
          WebkitBackdropFilter: `blur(${blurLevels[0]}px)`,
          backdropFilter: `blur(${blurLevels[0]}px)`,
          maskImage: firstMask,
          WebkitMaskImage: firstMask,
        }}
      />

      {/* Middle blur layers */}
      {divElements.map((_, index) => {
        const blurIndex = index + 1
        const startPercent = blurIndex * step
        const midPercent = (blurIndex + 1) * step
        const endPercent = Math.min(100, (blurIndex + 2) * step)
        const fadeEnd = Math.min(100, (blurIndex + 3) * step)
        const maskGradient = buildMask(startPercent, midPercent, endPercent, fadeEnd)

        return (
          <div
            key={`blur-${index}`}
            className="absolute inset-0"
            style={{
              zIndex: index + 2,
              WebkitBackdropFilter: `blur(${blurLevels[blurIndex]}px)`,
              backdropFilter: `blur(${blurLevels[blurIndex]}px)`,
              maskImage: maskGradient,
              WebkitMaskImage: maskGradient,
            }}
          />
        )
      })}

      {/* Last blur layer */}
      <div
        className="absolute inset-0"
        style={{
          zIndex: count,
          WebkitBackdropFilter: `blur(${blurLevels[count - 1]}px)`,
          backdropFilter: `blur(${blurLevels[count - 1]}px)`,
          maskImage: lastMask,
          WebkitMaskImage: lastMask,
        }}
      />
    </div>
  )
}
