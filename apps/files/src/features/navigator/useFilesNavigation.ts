import { useCallback, useState } from 'react';
import { fetchNode, type FileSearchFilters } from '../../api';

export const smartViewLabels = {
  search: '搜索结果',
  recent: '最近使用',
  favorites: '收藏',
  shared: '与我共享',
  trash: '回收站',
} as const;
export type SmartView = keyof typeof smartViewLabels;

export type Directory =
  | { kind: 'smart'; view: SmartView; label: string; focusId?: string; filters?: FileSearchFilters; query?: string }
  | { kind: 'location'; locationId: string; parentId?: string | null; focusId?: string }
  | { kind: 'local'; mountId?: string; path?: string };

export const personalRoot: Directory = { kind: 'location', locationId: 'space.personal' };

export interface NavigationHistoryState {
  history: Directory[];
  index: number;
}

function canonicalDirectoryKey(directory: Directory): string {
  if (directory.kind === 'location') {
    return JSON.stringify({
      kind: 'location',
      locationId: directory.locationId,
      parentId: directory.parentId ?? null,
      focusId: directory.focusId ?? null,
    });
  }
  if (directory.kind === 'local') {
    return JSON.stringify({
      kind: 'local',
      mountId: directory.mountId ?? null,
      path: directory.path ?? '',
    });
  }
  const sortedFilters = directory.filters
    ? Object.fromEntries(
        Object.entries(directory.filters)
          .filter(([, value]) => value !== undefined && value !== '')
          .sort(([a], [b]) => a.localeCompare(b))
      )
    : null;
  return JSON.stringify({
    kind: 'smart',
    view: directory.view,
    focusId: directory.focusId ?? null,
    query: directory.query ?? '',
    filters: sortedFilters,
  });
}

export function pushNavigationHistory(
  previous: NavigationHistoryState,
  directory: Directory
): NavigationHistoryState {
  const current = previous.history[previous.index];
  if (current && canonicalDirectoryKey(current) === canonicalDirectoryKey(directory)) return previous;
  const history = [...previous.history.slice(0, previous.index + 1), directory].slice(-100);
  return { history, index: history.length - 1 };
}

export function stepNavigationHistory(
  previous: NavigationHistoryState,
  direction: -1 | 1
): NavigationHistoryState {
  return {
    ...previous,
    index: Math.max(0, Math.min(previous.history.length - 1, previous.index + direction)),
  };
}

export async function resolveFilesRoute(route: string, signal: AbortSignal): Promise<Directory | null> {
  const url = new URL(route, 'https://files.invalid');
  if (url.pathname.startsWith('/location/')) {
    const locationId = decodeURIComponent(url.pathname.slice('/location/'.length));
    if (!locationId) return null;
    const focusId = url.searchParams.get('node');
    if (!focusId) return { kind: 'location', locationId };

    const node = await fetchNode(focusId, signal);
    if (!node.canBrowseLocation) {
      return { kind: 'smart', view: 'shared', label: smartViewLabels.shared, focusId: node.id };
    }
    // Location and parent may have changed since the link was created.
    return { kind: 'location', locationId: node.locationId, parentId: node.parentId, focusId: node.id };
  }
  if (url.pathname === '/local') return { kind: 'local' };
  const view = url.pathname.slice('/view/'.length);
  if (url.pathname.startsWith('/view/') && Object.hasOwn(smartViewLabels, view)) {
    const smartView = view as SmartView;
    const query = smartView === 'search' ? url.searchParams.get('q')?.trim() || undefined : undefined;
    return {
      kind: 'smart',
      view: smartView,
      label: smartViewLabels[smartView],
      ...(query ? { query } : {}),
    };
  }
  return null;
}

export function useFilesNavigation() {
  const [state, setState] = useState<NavigationHistoryState>({
    history: [personalRoot],
    index: 0,
  });
  const visit = useCallback((directory: Directory) => {
    setState((previous) => pushNavigationHistory(previous, directory));
  }, []);
  const go = useCallback((direction: -1 | 1) => {
    setState((previous) => stepNavigationHistory(previous, direction));
  }, []);
  const reset = useCallback(() => {
    setState({ history: [personalRoot], index: 0 });
  }, []);
  return {
    directory: state.history[state.index]!,
    visit, go, reset,
    canGoBack: state.index > 0,
    canGoForward: state.index + 1 < state.history.length,
  };
}
