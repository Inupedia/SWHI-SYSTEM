import { BuiltinThemeIdSchema, type BuiltinThemeId, type ThemeMode } from '@swhi/system-contracts';
import {
  RuntimeError,
  type CachedPreferencesRecord,
  type CrossTabSignal,
  type RuntimeCapabilities,
  type SystemRuntime,
} from '../ports.js';

const DEVICE_THEME_KEY = 'swhi:device:theme:v1';
const DEVICE_THEME_ID_KEY = 'swhi:device:theme-id:v1';
const USER_PREFS_PREFIX = 'swhi:prefs:v1:';
const BROADCAST_CHANNEL_NAME = 'swhi:system:sync:v1';

export function createWebRuntime(): SystemRuntime {
  const disposers: Array<() => void> = [];
  let channel: BroadcastChannel | null = null;
  const signalListeners = new Set<(signal: CrossTabSignal) => void>();

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      channel.onmessage = (event: MessageEvent) => {
        const data = event.data as CrossTabSignal | undefined;
        if (!data || typeof data !== 'object' || typeof data.type !== 'string') return;
        // Security invariant: never trust tokens or identity from BroadcastChannel; only trigger server re-verification.
        if (
          data.type === 'session.logged_out' ||
          data.type === 'session.locked' ||
          data.type === 'session.unlocked' ||
          data.type === 'preferences.updated'
        ) {
          signalListeners.forEach((listener) => {
            try {
              listener(data);
            } catch {
              // Isolate listener errors
            }
          });
        }
      };
      disposers.push(() => {
        channel?.close();
        channel = null;
      });
    } catch {
      channel = null;
    }
  }

  const safeStorage = (): Storage | null => {
    try {
      return typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null;
    } catch {
      return null;
    }
  };

  return {
    kind: 'web',

    async getCapabilities(): Promise<RuntimeCapabilities> {
      return {
        clipboard:
          typeof navigator !== 'undefined' &&
          typeof navigator.clipboard !== 'undefined' &&
          typeof navigator.clipboard.writeText === 'function',
        systemNotifications: typeof Notification !== 'undefined',
        // Web runtime MUST strictly report false for native capabilities (ADR-008)
        localFilesystem: false,
        localProcess: false,
        localSandbox: false,
      };
    },

    storage: {
      readUserPreferences(userId: string): CachedPreferencesRecord | null {
        const store = safeStorage();
        if (!store) return null;
        try {
          const raw = store.getItem(`${USER_PREFS_PREFIX}${userId}`);
          if (!raw) return null;
          const parsed = JSON.parse(raw) as CachedPreferencesRecord;
          if (parsed?.schemaVersion !== 1 || parsed.userId !== userId) return null;
          return parsed;
        } catch {
          return null;
        }
      },
      writeUserPreferences(record: CachedPreferencesRecord): void {
        const store = safeStorage();
        if (!store) return;
        try {
          store.setItem(`${USER_PREFS_PREFIX}${record.userId}`, JSON.stringify(record));
        } catch {
          // Ignore quota errors on non-authoritative cache
        }
      },
      clearUserPreferences(userId?: string): void {
        const store = safeStorage();
        if (!store) return;
        try {
          if (userId) {
            store.removeItem(`${USER_PREFS_PREFIX}${userId}`);
            return;
          }
          const toDelete: string[] = [];
          for (let i = 0; i < store.length; i++) {
            const key = store.key(i);
            if (key && key.startsWith(USER_PREFS_PREFIX)) {
              toDelete.push(key);
            }
          }
          toDelete.forEach((k) => store.removeItem(k));
        } catch {
          // Ignore storage errors during logout cleanup
        }
      },
      readDeviceTheme(): ThemeMode | null {
        const store = safeStorage();
        if (!store) return null;
        const val = store.getItem(DEVICE_THEME_KEY);
        if (val === 'light' || val === 'dark' || val === 'system') return val;
        return null;
      },
      writeDeviceTheme(theme: ThemeMode): void {
        const store = safeStorage();
        if (!store) return;
        try {
          store.setItem(DEVICE_THEME_KEY, theme);
        } catch {
          // Ignore
        }
      },
      readDeviceThemeId(): BuiltinThemeId | null {
        const store = safeStorage();
        if (!store) return null;
        const parsed = BuiltinThemeIdSchema.safeParse(store.getItem(DEVICE_THEME_ID_KEY));
        return parsed.success ? parsed.data : null;
      },
      writeDeviceThemeId(themeId: string): void {
        const parsed = BuiltinThemeIdSchema.safeParse(themeId);
        if (!parsed.success) return;
        const store = safeStorage();
        if (!store) return;
        try {
          store.setItem(DEVICE_THEME_ID_KEY, parsed.data);
        } catch {
          // Ignore
        }
      },
    },

    clipboard: {
      async writeText(text: string): Promise<void> {
        if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
          throw new RuntimeError('NOT_SUPPORTED', 'Clipboard API is not available in this browser context');
        }
        await navigator.clipboard.writeText(text);
      },
    },

    externalLinks: {
      async openExternal(url: string): Promise<void> {
        let parsed: URL;
        try {
          parsed = new URL(url);
        } catch {
          throw new RuntimeError('INVALID_URL', 'Invalid external URL');
        }
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
          throw new RuntimeError('INVALID_URL', 'Only http(s) external links are permitted');
        }
        if (typeof window === 'undefined') {
          throw new RuntimeError('NOT_SUPPORTED', 'Window object unavailable');
        }
        window.open(parsed.toString(), '_blank', 'noopener,noreferrer');
      },
    },

    notifications: {
      getPermission() {
        if (typeof Notification === 'undefined') return 'unsupported';
        return Notification.permission;
      },
      async notify(title: string, body: string): Promise<void> {
        if (typeof Notification === 'undefined') {
          throw new RuntimeError('NOT_SUPPORTED', 'Browser Notification API is not supported');
        }
        if (Notification.permission !== 'granted') {
          throw new RuntimeError('PERMISSION_DENIED', 'Browser notification permission not granted');
        }
        new Notification(title, { body });
      },
    },

    lifecycle: {
      onVisibilityChange(cb) {
        if (typeof document === 'undefined') return () => {};
        const handler = () => cb(document.visibilityState === 'visible');
        document.addEventListener('visibilitychange', handler);
        return () => document.removeEventListener('visibilitychange', handler);
      },
      onOnlineChange(cb) {
        if (typeof window === 'undefined') return () => {};
        const onOnline = () => cb(true);
        const onOffline = () => cb(false);
        window.addEventListener('online', onOnline);
        window.addEventListener('offline', onOffline);
        return () => {
          window.removeEventListener('online', onOnline);
          window.removeEventListener('offline', onOffline);
        };
      },
      onWindowResize(cb) {
        if (typeof window === 'undefined') return () => {};
        const handler = () => cb({ width: window.innerWidth, height: window.innerHeight });
        window.addEventListener('resize', handler);
        return () => window.removeEventListener('resize', handler);
      },
      onCrossTabSignal(cb) {
        signalListeners.add(cb);
        return () => {
          signalListeners.delete(cb);
        };
      },
      broadcastSignal(signal: CrossTabSignal) {
        try {
          channel?.postMessage(signal);
        } catch {
          // Ignore closed channel errors
        }
      },
      isOnline() {
        return typeof navigator === 'undefined' ? true : navigator.onLine;
      },
      getViewportSize() {
        if (typeof window === 'undefined') return { width: 1366, height: 768 };
        return { width: window.innerWidth, height: window.innerHeight };
      },
    },

    native: {
      async openLocalFile(): Promise<never> {
        throw new RuntimeError('NOT_SUPPORTED', 'Local filesystem access is not supported in Web Runtime');
      },
      async spawnLocalProcess(): Promise<never> {
        throw new RuntimeError('NOT_SUPPORTED', 'Local process execution is not supported in Web Runtime');
      },
      async createLocalSandbox(): Promise<never> {
        throw new RuntimeError('NOT_SUPPORTED', 'Local sandbox is not supported in Web Runtime');
      },
    },

    dispose() {
      signalListeners.clear();
      for (const fn of disposers.splice(0)) fn();
    },
  };
}
