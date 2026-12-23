import { SafeRelativeRouteSchema } from '@swhi/system-contracts';

export interface PendingDeepLink {
  appId: string;
  route: string;
}

const PENDING_LINK_STORAGE_KEY = 'swhi:pending-open:v1';
const PENDING_LINK_TTL_MS = 600_000;

export function savePendingDeepLink(appId: string, route: string): void {
  const validRoute = SafeRelativeRouteSchema.safeParse(route);
  if (!validRoute.success) return;
  try {
    sessionStorage.setItem(
      PENDING_LINK_STORAGE_KEY,
      JSON.stringify({ appId, route: validRoute.data, ts: Date.now() })
    );
  } catch {
    // Ignore storage failures
  }
}

export function clearPendingDeepLink(): void {
  try {
    sessionStorage.removeItem(PENDING_LINK_STORAGE_KEY);
  } catch {
    // Ignore storage failures
  }
}

export function consumePendingDeepLink(): PendingDeepLink | null {
  try {
    const raw = sessionStorage.getItem(PENDING_LINK_STORAGE_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(PENDING_LINK_STORAGE_KEY);
    const parsed = JSON.parse(raw) as { appId?: string; route?: string; ts?: number };
    if (!parsed.appId || !parsed.route || !parsed.ts || Date.now() - parsed.ts > PENDING_LINK_TTL_MS) {
      return null;
    }
    return { appId: parsed.appId, route: parsed.route };
  } catch {
    return null;
  }
}
