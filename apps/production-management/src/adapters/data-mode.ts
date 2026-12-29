import { useShallow } from 'zustand/react/shallow'
import type { SdkUserSummary } from '@swhi/system-sdk'
import { useSystemHostStatus } from '@/integration/host-status'

export type PmDataMode = 'enterprise' | 'preview'

export interface PmDataModeSnapshot {
  /** `'enterprise'` inside SWHI System iframe host; `'preview'` in standalone reference mode. */
  mode: PmDataMode
  /** True when embedded inside SWHI System iframe host (`hosted === true`). */
  isEnterpriseHost: boolean
  /** True when running standalone offline UI reference mode (`!hosted`). */
  isPreviewMode: boolean
  /** True when embedded inside host AND enterprise business session is authenticated. */
  enterpriseSessionReady: boolean
  businessAuth: 'idle' | 'authenticated' | 'sdk_only'
  userSummary: SdkUserSummary | null
}

/**
 * Single source of truth for runtime data mode & enterprise session readiness.
 * Centralizes `hosted` vs `!hosted` branching so unified UI views consume clean capability flags.
 */
export function usePmDataMode(): PmDataModeSnapshot {
  return useSystemHostStatus(
    useShallow((state) => ({
      mode: state.hosted ? 'enterprise' : 'preview',
      isEnterpriseHost: state.hosted,
      isPreviewMode: !state.hosted,
      enterpriseSessionReady: state.hosted && state.businessAuth === 'authenticated',
      businessAuth: state.businessAuth,
      userSummary: state.userSummary,
    })),
  )
}
