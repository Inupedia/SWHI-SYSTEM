import { create } from 'zustand'
import type { AppCapability, SdkUserSummary, WorkspaceClient } from '@swhi/system-sdk'

export interface SystemHostState {
  hosted: boolean
  connected: boolean
  businessAuth: 'idle' | 'authenticated' | 'sdk_only'
  runtimeState: 'active' | 'idle'
  userSummary: SdkUserSummary | null
  capabilities: AppCapability[]
}

let activeWorkspaceClient: WorkspaceClient | null = null

export function setPmWorkspaceClient(client: WorkspaceClient | null): void {
  activeWorkspaceClient = client
}

export function getPmWorkspaceClient(): WorkspaceClient | null {
  return activeWorkspaceClient
}

function detectHosted(): boolean {
  try {
    return typeof window !== 'undefined' && Boolean(window.parent && window.parent !== window)
  } catch {
    return false
  }
}

export const useSystemHostStatus = create<SystemHostState>(() => ({
  hosted: detectHosted(),
  connected: false,
  businessAuth: 'idle',
  runtimeState: 'active',
  userSummary: null,
  capabilities: [],
}))
