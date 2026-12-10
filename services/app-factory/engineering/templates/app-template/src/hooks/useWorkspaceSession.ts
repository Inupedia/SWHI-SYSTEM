import { useEffect, useRef, useState } from 'react';
import {
  createWorkspaceClient,
  type BootInfo,
  type WorkspaceClient,
} from '@swhi/system-sdk';
import {
  bindStandaloneTheme,
  bindWorkspaceTheme,
  shadcnAdapter,
} from '@swhi/system-theme-adapters';

export type WorkspaceSessionMode = 'connecting' | 'hosted' | 'standalone' | 'error';

export interface WorkspaceSessionState {
  mode: WorkspaceSessionMode;
  bootInfo: BootInfo | null;
  route: string;
  error: string | null;
}

export interface UseWorkspaceSessionOptions {
  /** Window title published to the host; also used as `document.title` in standalone mode. */
  appTitle: string;
  /** Optional observer for host deep-link routes. The generated app can drive its own routing from it. */
  onRouteChange?: (route: string) => void;
}

export function isEmbeddedHost(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.parent !== window;
  } catch {
    // Accessing parent can throw for a cross-origin parent, which still means "embedded".
    return true;
  }
}

export function normalizeRoute(route: string | undefined): string {
  if (!route || !route.startsWith('/') || route.startsWith('//') || route.includes('..')) {
    return '/';
  }
  return route;
}

/**
 * Owns the SWHI workspace contract for the generated app:
 * - `createWorkspaceClient` handshake in the host iframe;
 * - first theme snapshot via `bindWorkspaceTheme` + `shadcnAdapter`, live updates included;
 * - explicit `app.ready` only after theme + route subscribers are installed;
 * - window title and navigation route;
 * - `bindStandaloneTheme` fallback outside the host;
 * - teardown of every subscription and the SDK client.
 *
 * The Build agent must keep these responsibilities when it replaces `App.tsx`.
 */
export function useWorkspaceSession({
  appTitle,
  onRouteChange,
}: UseWorkspaceSessionOptions): WorkspaceSessionState {
  const [session, setSession] = useState<WorkspaceSessionState>({
    mode: 'connecting',
    bootInfo: null,
    route: '/',
    error: null,
  });
  const onRouteChangeRef = useRef(onRouteChange);

  useEffect(() => {
    onRouteChangeRef.current = onRouteChange;
  }, [onRouteChange]);

  useEffect(() => {
    let disposed = false;
    let client: WorkspaceClient | null = null;
    let unsubscribeTheme: (() => void) | null = null;
    let unsubscribeRoute: (() => void) | null = null;
    let standaloneTeardown: (() => void) | null = null;
    const abortController = new AbortController();

    const applyRoute = (route: string | undefined) => {
      const safeRoute = normalizeRoute(route);
      setSession((current) =>
        current.route === safeRoute ? current : { ...current, route: safeRoute }
      );
      onRouteChangeRef.current?.(safeRoute);
    };

    document.title = appTitle;

    if (!isEmbeddedHost()) {
      standaloneTeardown = bindStandaloneTheme({ adapter: shadcnAdapter() });
      setSession({
        mode: 'standalone',
        bootInfo: null,
        route: normalizeRoute(window.location.pathname),
        error: null,
      });
      return () => {
        disposed = true;
        standaloneTeardown?.();
      };
    }

    void (async () => {
      try {
        // `autoReady: false` lets us install theme and route subscribers before app.ready.
        const connected = await createWorkspaceClient({
          timeoutMs: 10_000,
          signal: abortController.signal,
          autoReady: false,
        });
        if (disposed) {
          connected.dispose();
          return;
        }
        client = connected;

        unsubscribeTheme = bindWorkspaceTheme(connected, {
          adapter: shadcnAdapter(),
        });
        unsubscribeRoute = connected.navigation.onOpenRoute((route) => {
          if (route) applyRoute(route);
        });

        const bootInfo = await connected.app.getBootInfo();
        if (disposed) return;

        applyRoute(bootInfo.initialRoute);
        await connected.app.ready();
        await connected.window.setTitle(appTitle).catch(() => undefined);
        if (disposed) return;

        setSession((current) => ({
          ...current,
          mode: 'hosted',
          bootInfo,
          route: normalizeRoute(bootInfo.initialRoute),
          error: null,
        }));
      } catch (error) {
        if (disposed) return;
        const message = error instanceof Error ? error.message : String(error);
        setSession((current) => ({ ...current, mode: 'error', error: message }));
        // Keep the window usable with OS-driven appearance even if the host handshake failed.
        if (!unsubscribeTheme) {
          standaloneTeardown = bindStandaloneTheme({ adapter: shadcnAdapter() });
        }
      }
    })();

    return () => {
      disposed = true;
      abortController.abort();
      unsubscribeRoute?.();
      unsubscribeTheme?.();
      standaloneTeardown?.();
      client?.dispose();
      client = null;
    };
  }, [appTitle]);

  return session;
}
