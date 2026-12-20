import { useEffect, useRef, useState } from 'react';
import type { AppId, BusinessResourceRef } from '@swhi/system-contracts';
import { searchCollaborationSpotlightHits } from './collaboration-provider';
import type { SpotlightQueryHit } from './providers';

export function resolveTargetAppForResource(ref: BusinessResourceRef): AppId | null {
  switch (ref.type) {
    case 'app':
      return ref.id;
    case 'user':
    case 'message':
    case 'conversation':
      return 'system.message';
    case 'file':
    case 'drawing':
    case 'submission':
      return 'files.workspace';
    case 'project':
    case 'task':
    case 'department':
    case 'engineering_object':
    case 'discipline':
      return 'production.management';
    default:
      return null;
  }
}

export function resolveResourceRoute(ref: BusinessResourceRef): string | undefined {
  if (ref.route) return ref.route;
  switch (ref.type) {
    case 'conversation':
      return `/conversations/${encodeURIComponent(ref.id)}`;
    case 'message':
      return `/messages/${encodeURIComponent(ref.id)}`;
    case 'project':
      return `/projects/${encodeURIComponent(ref.projectId ?? ref.id)}`;
    case 'task':
      return `/tasks/${encodeURIComponent(ref.id)}`;
    case 'file':
    case 'drawing':
    case 'submission':
      return `/files/${encodeURIComponent(ref.id)}`;
    default:
      return undefined;
  }
}

export function useCollaborationSpotlightHits(params: {
  open: boolean;
  query: string;
  onLaunchApp: (appId: AppId, route?: string) => void;
}): SpotlightQueryHit[] {
  const { open, query, onLaunchApp } = params;
  const [hits, setHits] = useState<SpotlightQueryHit[]>([]);
  const onLaunchAppRef = useRef(onLaunchApp);
  onLaunchAppRef.current = onLaunchApp;

  useEffect(() => {
    const trimmed = query.trim();
    if (!open || trimmed.length < 2) {
      setHits((prev) => (prev.length === 0 ? prev : []));
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void searchCollaborationSpotlightHits({
        query: trimmed,
        limit: 8,
        onOpenResource: (ref) => {
          const targetApp = resolveTargetAppForResource(ref);
          if (targetApp) {
            onLaunchAppRef.current(targetApp, resolveResourceRoute(ref));
          }
        },
      })
        .then((res) => {
          if (!cancelled) setHits(res);
        })
        .catch(() => {
          if (!cancelled) setHits((prev) => (prev.length === 0 ? prev : []));
        });
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, query]);

  return hits;
}
