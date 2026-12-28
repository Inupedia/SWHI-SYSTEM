import { useEffect, useMemo, useState } from 'react';
import type { NotificationItem } from '@swhi/system-contracts';
import { useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';

const MESSAGE_APP_ID = 'system.message';
const MESSAGE_UNREAD_WIDGET_ID = 'system.message.unread';

export function computeDockAppBadges(
  notifications: readonly Pick<NotificationItem, 'sourceAppId' | 'readAt'>[],
  liveOverrides: Readonly<Record<string, number>> = {}
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of notifications) {
    if (item.readAt || !item.sourceAppId) continue;
    out[item.sourceAppId] = (out[item.sourceAppId] ?? 0) + 1;
  }
  for (const [appId, count] of Object.entries(liveOverrides)) {
    if (count > 0) out[appId] = count;
    else delete out[appId];
  }
  return out;
}

export function parseMetricWidgetUnreadCount(data: unknown): number | null {
  if (!data || typeof data !== 'object') return null;
  const candidate = data as { kind?: unknown; value?: unknown };
  if (candidate.kind !== 'metric' || typeof candidate.value !== 'string') return null;
  const parsed = Number.parseInt(candidate.value, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export function useDockAppBadges(): Record<string, number> {
  const workspace = useWorkspace();
  const session = useWorkspaceSnapshot((s) => s.session);
  const notifications = useWorkspaceSnapshot((s) => s.notifications);
  const online = useWorkspaceSnapshot((s) => s.online);
  const catalog = useSystemSelector((s) => s.catalog);
  const focusedWindowId = useSystemSelector((s) => s.focusedWindowId);

  const hasMessageGrant = Boolean(catalog[MESSAGE_APP_ID]?.enabled);
  const canPoll = Boolean(session?.status === 'authenticated' && online);
  const [liveOverrides, setLiveOverrides] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!canPoll) {
      setLiveOverrides({});
      return;
    }

    let cancelled = false;
    const syncOnce = async () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void workspace.refreshNotifications();
      if (!hasMessageGrant || typeof workspace.api?.getWidgetData !== 'function') return;
      try {
        const res = await workspace.api.getWidgetData(MESSAGE_UNREAD_WIDGET_ID);
        if (cancelled) return;
        const count = parseMetricWidgetUnreadCount(res?.data);
        if (count !== null) {
          setLiveOverrides((prev) =>
            prev[MESSAGE_APP_ID] === count ? prev : { ...prev, [MESSAGE_APP_ID]: count }
          );
        }
      } catch {
        // Degrade gracefully to notification-derived unread counts
      }
    };

    void syncOnce();
    const timer = window.setInterval(() => void syncOnce(), 30_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void syncOnce();
    };
    document.addEventListener('visibilitychange', onVisible);
    const unsubSync = workspace.sync?.subscribe?.((event) => {
      if (
        event.topic === 'message.unread.changed' ||
        event.topic === 'notifications.changed'
      ) {
        void syncOnce();
      }
    });

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      unsubSync?.();
    };
  }, [canPoll, focusedWindowId, hasMessageGrant, workspace]);

  return useMemo(
    () => computeDockAppBadges(notifications, liveOverrides),
    [liveOverrides, notifications]
  );
}
