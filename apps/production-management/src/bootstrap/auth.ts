import type { SdkUserSummary } from '@swhi/system-sdk';

export interface S01SessionDisplayContext {
  /** Display-only summary from System SDK (ADR-011: NEVER used to authenticate backend writes). */
  displayName: string;
  login: string | null;
  authBoundaryMode: 'mock-review' | 'launch-ticket-bff';
  hostConnected: boolean;
}

/**
 * Establishes S01's display identity from the System Host without trusting client-passed actorIds.
 * In Phase 2 S9, real backend writes will redeem a single-use Launch Assertion Ticket from
 * Platform API (`POST /api/v1/apps/s01.production/launch-ticket`) via S01's BFF server.
 */
export function resolveSessionDisplayContext(
  userSummary: SdkUserSummary | null,
  hostConnected: boolean
): S01SessionDisplayContext {
  return {
    displayName: userSummary?.displayName ?? '设计评审视图（未登录业务会话）',
    login: userSummary?.login ?? null,
    authBoundaryMode: 'mock-review',
    hostConnected,
  };
}
