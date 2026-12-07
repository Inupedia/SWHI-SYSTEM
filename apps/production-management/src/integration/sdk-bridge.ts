import {
  createWorkspaceClient,
  type BootInfo,
  type SdkThemeState,
  type SdkUserSummary,
  type WorkspaceClient,
  type WorkspaceContextRef,
} from '@swhi/system-sdk';

export interface SystemHostConnection {
  mode: 'hosted' | 'standalone';
  client: WorkspaceClient | null;
  bootInfo: BootInfo | null;
  userSummary: SdkUserSummary | null;
  theme: SdkThemeState;
  dispose: () => void;
}

export function applyHostThemeToDocument(theme: SdkThemeState): void {
  const root = document.documentElement;
  if (theme.resolvedTheme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  root.setAttribute('data-reduce-motion', String(theme.reducedMotion));
}

export async function connectToSystemHost(options: {
  signal?: AbortSignal;
  onThemeChange: (theme: SdkThemeState) => void;
  onOpenRoute: (route: string) => void;
}): Promise<SystemHostConnection> {
  const inIframe = typeof window !== 'undefined' && window.parent && window.parent !== window;
  const fallbackTheme: SdkThemeState = {
    resolvedTheme: window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
    reducedMotion: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
  };

  if (!inIframe) {
    applyHostThemeToDocument(fallbackTheme);
    return {
      mode: 'standalone',
      client: null,
      bootInfo: null,
      userSummary: null,
      theme: fallbackTheme,
      dispose: () => {},
    };
  }

  try {
    const client = await createWorkspaceClient({
      timeoutMs: 10_000,
      signal: options.signal,
    });
    const bootInfo = await client.app.getBootInfo();
    const theme = await client.theme.get();
    applyHostThemeToDocument(theme);
    options.onThemeChange(theme);

    let userSummary: SdkUserSummary | null = null;
    if (bootInfo.capabilities.includes('session:summary')) {
      try {
        userSummary = await client.session.getUserSummary();
      } catch {
        userSummary = null;
      }
    }

    const unsubTheme = client.theme.subscribe((next) => {
      applyHostThemeToDocument(next);
      options.onThemeChange(next);
    });
    const unsubRoute = client.navigation.onOpenRoute((route) => {
      options.onOpenRoute(route);
    });

    return {
      mode: 'hosted',
      client,
      bootInfo,
      userSummary,
      theme,
      dispose: () => {
        unsubTheme();
        unsubRoute();
        client.dispose();
      },
    };
  } catch {
    applyHostThemeToDocument(fallbackTheme);
    return {
      mode: 'standalone',
      client: null,
      bootInfo: null,
      userSummary: null,
      theme: fallbackTheme,
      dispose: () => {},
    };
  }
}

export function safeSetWindowTitle(client: WorkspaceClient | null, title: string): void {
  if (!client) return;
  void client.window.setTitle(title).catch(() => {});
}

export function safeSetWindowDirty(client: WorkspaceClient | null, dirty: boolean): void {
  if (!client) return;
  void client.window.setDirty(dirty).catch(() => {});
}

export function safePublishContext(
  client: WorkspaceClient | null,
  ctx: WorkspaceContextRef
): void {
  if (!client) return;
  void client.context.publish(ctx).catch(() => {});
}
