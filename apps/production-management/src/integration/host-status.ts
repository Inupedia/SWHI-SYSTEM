import { create } from 'zustand'
import type { SdkUserSummary } from '@swhi/system-sdk'

export interface SystemHostState {
  hosted: boolean
  connected: boolean
  userSummary: SdkUserSummary | null
}

export const useSystemHostStatus = create<SystemHostState>(() => ({
  hosted: false,
  connected: false,
  userSummary: null,
}))
