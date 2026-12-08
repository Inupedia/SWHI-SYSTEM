import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'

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
  const savedTop = useMemo(() => {
    try {
      return Number(sessionStorage.getItem(storageKey)) || 0
    } catch {
      return 0
    }
  }, [storageKey])
  const restoredKey = useRef('')

  useEffect(() => {
    let frame = 0
    const persist = () => {
      if (restoredKey.current !== storageKey) return
      const scroller = findScroller(viewportId, axis)
      if (!scroller && axis === 'horizontal') return
      const top = scroller ? (axis === 'horizontal' ? scroller.scrollLeft : scroller.scrollTop) : (axis === 'horizontal' ? window.scrollX : window.scrollY)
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
    restoredKey.current = storageKey
    const scroller = findScroller(viewportId, axis)
    if (scroller) {
      if (axis === 'horizontal') scroller.scrollLeft = savedTop
      else scroller.scrollTop = savedTop
    } else if (axis === 'vertical') {
      window.scrollTo(0, savedTop)
    }
  }, [viewportId, storageKey, savedTop, contentKey, axis])
}
