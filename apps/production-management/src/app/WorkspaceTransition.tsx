import type { ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { StageTransition } from '@swhi/system-ui'

export function WorkspaceTransition({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()

  return (
    <StageTransition
      transitionKey={pathname}
      role="region"
      aria-label="页面工作区"
      className="h-full min-h-0"
    >
      {children}
    </StageTransition>
  )
}
