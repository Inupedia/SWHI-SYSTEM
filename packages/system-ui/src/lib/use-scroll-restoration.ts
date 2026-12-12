import { useEffect, useLayoutEffect, useRef } from 'react'

type ScrollAxis = 'vertical' | 'horizontal'

function findScroller(viewportId: string, axis: ScrollAxis) {
  let element: HTMLElement | null = document.getElementById(viewportId)
  while (element) {
    if (axis === 'horizontal' ? element.scrollWidth > element.clientWidth + 1 : element.scrollHeight > element.clientHeight + 1) return element
    element = element.parentElement
  }
  return null
}

/**
 * Keeps a long list at the same position when the user opens a record and
 * comes back. The viewport may be the window at narrow widths, so the nearest
 * scrollable ancestor is resolved at read/write time instead of on mount.
 */
export function useScrollRestoration(viewportId: string, storageKey: string, contentKey?: string | number, axis: ScrollAxis = 'vertical') {
  const restoredKey = useRef('')
  const pendingTargetRef = useRef<number | null>(null)
  const lastStorageKeyRef = useRef<string | null>(null)

  useEffect(() => {
    let frame = 0
    const persist = () => {
      if (restoredKey.current !== storageKey) return
      const scroller = findScroller(viewportId, axis)
      if (!scroller && axis === 'horizontal') return
      const top = scroller ? (axis === 'horizontal' ? scroller.scrollLeft : scroller.scrollTop) : (axis === 'horizontal' ? window.scrollX : window.scrollY)
      pendingTargetRef.current = null
      try {
        sessionStorage.setItem(storageKey, String(top))
      } catch {
        // Storage can be unavailable in private or restricted contexts.
      }
    }
    const onScroll = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(persist)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    document.addEventListener('scroll', onScroll, { capture: true, passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      document.removeEventListener('scroll', onScroll, { capture: true })
      cancelAnimationFrame(frame)
    }
  }, [viewportId, storageKey, contentKey, axis])

  useLayoutEffect(() => {
    const isNewKey = lastStorageKeyRef.current !== storageKey
    if (isNewKey) {
      lastStorageKeyRef.current = storageKey
      let saved = 0
      try {
        saved = Number(sessionStorage.getItem(storageKey)) || 0
      } catch {
        saved = 0
      }
      pendingTargetRef.current = saved
    }

    const target = pendingTargetRef.current
    restoredKey.current = storageKey
    if (target === null) return

    const scroller = findScroller(viewportId, axis)
    if (scroller) {
      const maxScroll = axis === 'horizontal'
        ? scroller.scrollWidth - scroller.clientWidth
        : scroller.scrollHeight - scroller.clientHeight
      if (axis === 'horizontal') scroller.scrollLeft = target
      else scroller.scrollTop = target
      if (target === 0 || maxScroll >= target) {
        pendingTargetRef.current = null
      }
    } else if (axis === 'vertical') {
      window.scrollTo(0, target)
      if (target === 0 || document.documentElement.scrollHeight - window.innerHeight >= target) {
        pendingTargetRef.current = null
      }
    }
  }, [viewportId, storageKey, contentKey, axis])
}
