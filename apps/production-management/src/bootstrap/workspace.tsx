import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ProductionRepository } from '@swhi/production-domain';
import type { SdkThemeState, WorkspaceClient, WorkspaceContextRef } from '@swhi/system-sdk';
import { resolveSessionDisplayContext, type S01SessionDisplayContext } from './auth';
import { MockProductionRepository } from '../data/mock/mock-repository';
import {
  connectToSystemHost,
  safePublishContext,
  safeSetWindowDirty,
  safeSetWindowTitle,
} from '../integration/sdk-bridge';
import { useS01UiStore } from '../stores/ui-store';

export interface S01WorkspaceContextValue {
  repository: ProductionRepository;
  client: WorkspaceClient | null;
  hostMode: 'hosted' | 'standalone';
  sessionDisplay: S01SessionDisplayContext;
  theme: SdkThemeState;
  setWindowTitle: (title: string) => void;
  setWindowDirty: (dirty: boolean) => void;
  publishContext: (ctx: WorkspaceContextRef) => void;
}

const S01WorkspaceContext = createContext<S01WorkspaceContextValue | null>(null);

export const S01WorkspaceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  const repoRef = useRef<ProductionRepository | null>(null);
  if (!repoRef.current) {
    repoRef.current = new MockProductionRepository();
  }

  const [client, setClient] = useState<WorkspaceClient | null>(null);
  const [hostMode, setHostMode] = useState<'hosted' | 'standalone'>('standalone');
  const [sessionDisplay, setSessionDisplay] = useState<S01SessionDisplayContext>(() =>
    resolveSessionDisplayContext(null, false)
  );
  const [theme, setTheme] = useState<SdkThemeState>({
    resolvedTheme: 'light',
    reducedMotion: false,
  });

  useEffect(() => {
    const ac = new AbortController();
    let disposeConn = () => {};

    void connectToSystemHost({
      signal: ac.signal,
      onThemeChange: (next) => setTheme(next),
      onOpenRoute: (route) => {
        if (route && route.startsWith('/')) {
          navigateRef.current(route);
        }
      },
    }).then((conn) => {
      if (ac.signal.aborted) {
        conn.dispose();
        return;
      }
      disposeConn = conn.dispose;
      setClient(conn.client);
      setHostMode(conn.mode);
      setTheme(conn.theme);
      setSessionDisplay(resolveSessionDisplayContext(conn.userSummary, conn.mode === 'hosted'));
      if (conn.bootInfo?.initialRoute && conn.bootInfo.initialRoute !== '/') {
        navigateRef.current(conn.bootInfo.initialRoute, { replace: true });
      }
    });

    return () => {
      ac.abort();
      disposeConn();
    };
  }, []);

  // Global Enterprise App keyboard shortcuts: Ctrl/Cmd+\ (Navigator) & Ctrl/Cmd+I (Inspector)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === '\\') {
        e.preventDefault();
        useS01UiStore.getState().toggleNavigator();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'i') {
        e.preventDefault();
        useS01UiStore.getState().toggleInspector();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const lastTitleRef = useRef<string | null>(null);
  const lastDirtyRef = useRef<boolean | null>(null);
  const lastContextRef = useRef<string | null>(null);

  const value = useMemo<S01WorkspaceContextValue>(
    () => ({
      repository: repoRef.current!,
      client,
      hostMode,
      sessionDisplay,
      theme,
      setWindowTitle: (title) => {
        if (!client || lastTitleRef.current === title) return;
        lastTitleRef.current = title;
        safeSetWindowTitle(client, title);
      },
      setWindowDirty: (dirty) => {
        if (!client || lastDirtyRef.current === dirty) return;
        lastDirtyRef.current = dirty;
        safeSetWindowDirty(client, dirty);
      },
      publishContext: (ctx) => {
        if (!client) return;
        const serialized = JSON.stringify(ctx);
        if (lastContextRef.current === serialized) return;
        lastContextRef.current = serialized;
        safePublishContext(client, ctx);
      },
    }),
    [client, hostMode, sessionDisplay, theme]
  );

  return <S01WorkspaceContext.Provider value={value}>{children}</S01WorkspaceContext.Provider>;
};

export function useS01Workspace(): S01WorkspaceContextValue {
  const ctx = useContext(S01WorkspaceContext);
  if (!ctx) {
    throw new Error('useS01Workspace must be used inside S01WorkspaceProvider');
  }
  return ctx;
}
