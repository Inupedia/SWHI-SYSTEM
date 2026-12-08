import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'
import { PageTransition } from '@swhi/system-ui/ui/page-transition'

export function WorkspaceTransition({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const navigationType = useNavigationType()
  const surfaceRef = useRef<HTMLDivElement>(null)
  const previousPath = useRef(pathname)

  useLayoutEffect(() => {
    if (previousPath.current === pathname) return
    previousPath.current = pathname

    const surface = surfaceRef.current
    const inIframe = typeof window !== 'undefined' && window.parent !== window
    if (!surface || (!inIframe && navigationType !== 'POP' && typeof document.startViewTransition === 'function')) return

    // History traversal can commit synchronously in React Router.
    const frame = requestAnimationFrame(() => {
      if (document.documentElement.hasAttribute('data-page-transition')) return
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      surface.animate?.([{ opacity: 0.84 }, { opacity: 1 }], reduced ? 80 : 150)
    })
    return () => cancelAnimationFrame(frame)
  }, [pathname, navigationType])

  return (
    <PageTransition ref={surfaceRef} className="h-full min-h-0 bg-card" role="region" aria-label="页面工作区">
      {children}
    </PageTransition>
  )
}
