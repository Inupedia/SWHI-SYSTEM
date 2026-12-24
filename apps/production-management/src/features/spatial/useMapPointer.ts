import { useRef, useState, type PointerEvent } from 'react'
import { worldXToLng, worldYToLat } from './mapGeometry'
import type { Vertex } from './drawingGeometry'

type MapPointer = PointerEvent<HTMLDivElement>

export function useMapPointer(
  centerX: number, centerY: number, zoom: number, setCenter: (point: Vertex) => void,
  onVertex?: (point: Vertex) => void,
) {
  const start = useRef<{ id: number; x: number; y: number; cx: number; cy: number; moved: boolean } | null>(null)
  const [dragging, setDragging] = useState(false)

  function onPointerDown(e: MapPointer) {
    if (e.button !== 0 || start.current || (e.target as Element).closest('button, a, [data-feature]')) return
    e.currentTarget.setPointerCapture?.(e.pointerId)
    start.current = { id: e.pointerId, x: e.clientX, y: e.clientY, cx: centerX, cy: centerY, moved: false }
  }

  function onPointerMove(e: MapPointer) {
    const origin = start.current
    if (!origin || origin.id !== e.pointerId) return
    const dx = e.clientX - origin.x, dy = e.clientY - origin.y
    if (!origin.moved && Math.hypot(dx, dy) < 4) return
    origin.moved = true
    setDragging(true)
    setCenter([
      Math.max(-179, Math.min(179, worldXToLng(origin.cx - dx, zoom))),
      Math.max(-82, Math.min(82, worldYToLat(origin.cy - dy, zoom))),
    ])
  }

  function reset(e: MapPointer) {
    if (start.current?.id !== e.pointerId) return
    start.current = null
    setDragging(false)
  }

  function onPointerUp(e: MapPointer) {
    const origin = start.current
    reset(e)
    if (e.button !== 0 || !onVertex || !origin || origin.id !== e.pointerId || origin.moved ||
        Math.hypot(e.clientX - origin.x, e.clientY - origin.y) >= 4) return
    const rect = e.currentTarget.getBoundingClientRect()
    onVertex([
      worldXToLng(centerX + e.clientX - rect.left - rect.width / 2, zoom),
      worldYToLat(centerY + e.clientY - rect.top - rect.height / 2, zoom),
    ])
  }

  return { dragging, handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: reset, onLostPointerCapture: reset } }
}
