import type { BuiltinThemeId, ThemeMode, UserPreferences } from '@swhi/system-contracts';

export class RuntimeError extends Error {
  readonly code: 'NOT_SUPPORTED' | 'PERMISSION_DENIED' | 'INVALID_URL' | 'STORAGE_ERROR';

  constructor(
    code: 'NOT_SUPPORTED' | 'PERMISSION_DENIED' | 'INVALID_URL' | 'STORAGE_ERROR',
    message: string
  ) {
    super(message);
    this.name = 'RuntimeError';
    this.code = code;
  }
}

export interface RuntimeCapabilities {
  clipboard: boolean;
  systemNotifications: boolean;
  localFilesystem: boolean;
  localProcess: boolean;
  localSandbox: boolean;
}

export interface CachedPreferencesRecord {
  schemaVersion: 1;
  userId: string;
  revision: number;
  preferences: UserPreferences;
  cachedAt: number;
}

export interface PreferenceCachePort {
  readUserPreferences(userId: string): CachedPreferencesRecord | null;
  writeUserPreferences(record: CachedPreferencesRecord): void;
  clearUserPreferences(userId?: string): void;
  readDeviceTheme(): ThemeMode | null;
  writeDeviceTheme(theme: ThemeMode): void;
  readDeviceThemeId(): BuiltinThemeId | null;
  writeDeviceThemeId(themeId: string): void;
}

export interface ClipboardPort {
  writeText(text: string): Promise<void>;
}

export interface ExternalLinkPort {
  openExternal(url: string): Promise<void>;
}

export interface DeviceNotificationPort {
  getPermission(): 'default' | 'granted' | 'denied' | 'unsupported';
  notify(title: string, body: string): Promise<void>;
}

export type CrossTabSignal =
  | { type: 'session.logged_out'; timestamp: number }
  | { type: 'session.locked'; timestamp: number }
  | { type: 'session.unlocked'; timestamp: number }
  | { type: 'preferences.updated'; revision: number; timestamp: number };

export interface EnvironmentLifecyclePort {
  onVisibilityChange(cb: (visible: boolean) => void): () => void;
  onOnlineChange(cb: (online: boolean) => void): () => void;
  onWindowResize(cb: (size: { width: number; height: number }) => void): () => void;
  onCrossTabSignal(cb: (signal: CrossTabSignal) => void): () => void;
  broadcastSignal(signal: CrossTabSignal): void;
  isOnline(): boolean;
  getViewportSize(): { width: number; height: number };
}

export interface NativeCapabilitiesPort {
  openLocalFile(): Promise<never>;
  spawnLocalProcess(): Promise<never>;
  createLocalSandbox(): Promise<never>;
}

export interface SystemRuntime {
  readonly kind: 'web' | 'desktop';
  getCapabilities(): Promise<RuntimeCapabilities>;
  storage: PreferenceCachePort;
  clipboard: ClipboardPort;
  externalLinks: ExternalLinkPort;
  notifications: DeviceNotificationPort;
  lifecycle: EnvironmentLifecyclePort;
  native: NativeCapabilitiesPort;
  dispose(): void;
}
