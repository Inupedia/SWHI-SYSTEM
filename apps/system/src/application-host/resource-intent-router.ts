import type { ResourcePickResult, ResourceRef } from '@swhi/system-contracts';

export const FILESYSTEM_WORKSPACE_APP_ID = 'filesystem.workspace';

type PendingPick = {
  requestId: string;
  requestingAppId: string;
  multiple: boolean;
  createdAt: number;
  resolve: (result: ResourcePickResult) => void;
  reject: (error: Error) => void;
};

/** Cross-window pending Intent Sessions (caller EmbeddedAppHost ↔ filesystem.workspace). */
const pendingPicks = new Map<string, PendingPick>();

export function beginResourcePick(input: {
  intentSessionId: string;
  requestId: string;
  requestingAppId: string;
  multiple: boolean;
}): Promise<ResourcePickResult> {
  if (pendingPicks.has(input.intentSessionId)) {
    return Promise.reject(new Error('Intent session already pending'));
  }
  return new Promise<ResourcePickResult>((resolve, reject) => {
    pendingPicks.set(input.intentSessionId, {
      requestId: input.requestId,
      requestingAppId: input.requestingAppId,
      multiple: input.multiple,
      createdAt: Date.now(),
      resolve,
      reject,
    });
  });
}

export function resolveResourcePick(input: {
  intentSessionId: string;
  requestId: string;
  resources: ResourceRef[];
}): boolean {
  const pending = pendingPicks.get(input.intentSessionId);
  if (!pending) return false;
  if (pending.requestId !== input.requestId) return false;
  if (!pending.multiple && input.resources.length > 1) return false;
  pendingPicks.delete(input.intentSessionId);
  pending.resolve({
    intentSessionId: input.intentSessionId,
    requestId: input.requestId,
    resources: input.resources,
  });
  return true;
}

export function cancelResourcePick(
  intentSessionId: string,
  requestId?: string,
  reason = 'Intent cancelled'
): boolean {
  const pending = pendingPicks.get(intentSessionId);
  if (!pending) return false;
  if (requestId && pending.requestId !== requestId) return false;
  pendingPicks.delete(intentSessionId);
  pending.reject(new Error(reason));
  return true;
}

export function cancelAllResourcePicks(reason = 'Intent cancelled'): number {
  const ids = [...pendingPicks.keys()];
  for (const id of ids) {
    cancelResourcePick(id, undefined, reason);
  }
  return ids.length;
}

export function hasPendingResourcePick(intentSessionId: string): boolean {
  return pendingPicks.has(intentSessionId);
}

/** Test helper — clears the in-memory map. */
export function __resetResourceIntentRouterForTests(): void {
  pendingPicks.clear();
}
