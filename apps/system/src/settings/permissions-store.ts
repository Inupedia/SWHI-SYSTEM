import { useSyncExternalStore } from 'react';
import type { PlatformSdk } from '@swhi/api-client/platform';
import type { UserRole, UserStatus } from '@swhi/system-contracts';

export type AdminUserItem = Awaited<
  ReturnType<PlatformSdk['admin']['listAdminUsers']>
>['users'][number];

export type AdminAppItem = Awaited<
  ReturnType<PlatformSdk['admin']['listAdminApps']>
>['apps'][number];

export type GrantableCapability = NonNullable<
  Parameters<PlatformSdk['admin']['upsertAdminGrant']>[0]['allowedCapabilities']
>[number];

const GRANTABLE_CAPABILITIES: ReadonlySet<string> = new Set<GrantableCapability>([
  'window:title',
  'window:control',
  'theme:read',
  'notification:create',
  'context:write',
  'navigation:receive',
  'session:summary',
]);

export function filterGrantableCapabilities(
  capabilities: readonly string[]
): GrantableCapability[] {
  return capabilities.filter((cap): cap is GrantableCapability =>
    GRANTABLE_CAPABILITIES.has(cap)
  );
}

export interface CreateAdminUserInput {
  login: string;
  displayName: string;
  password: string;
  roles: UserRole[];
}

export interface UpsertGrantInput {
  userId: string;
  appId: string;
  allowedCapabilities: GrantableCapability[];
}

export interface PermissionsSnapshot {
  loaded: boolean;
  loading: boolean;
  saving: boolean;
  users: AdminUserItem[];
  apps: AdminAppItem[];
  selectedUserId: string | null;
  error: string | null;
  notice: string | null;
}

const INITIAL_SNAPSHOT: PermissionsSnapshot = {
  loaded: false,
  loading: false,
  saving: false,
  users: [],
  apps: [],
  selectedUserId: null,
  error: null,
  notice: null,
};

function errorMessageOf(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim().length > 0) {
    return err.message;
  }
  return fallback;
}

/**
 * Platform permissions & app-grant store built directly on top of the
 * auto-generated `PlatformSdk` (`sdk.admin.*`) with zero hand-written HTTP glue.
 */
export class PermissionsStore {
  private readonly sdk: PlatformSdk;
  private state: PermissionsSnapshot = { ...INITIAL_SNAPSHOT };
  private readonly listeners = new Set<() => void>();
  private loadSeq = 0;

  constructor(sdk: PlatformSdk) {
    this.sdk = sdk;
  }

  getSnapshot = (): PermissionsSnapshot => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private setState(patch: Partial<PermissionsSnapshot>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) {
      listener();
    }
  }

  selectUser(userId: string | null): void {
    this.setState({ selectedUserId: userId, error: null, notice: null });
  }

  clearFeedback(): void {
    this.setState({ error: null, notice: null });
  }

  reset(): void {
    this.loadSeq += 1;
    this.state = { ...INITIAL_SNAPSHOT };
    for (const listener of this.listeners) {
      listener();
    }
  }

  async load(): Promise<void> {
    const seq = ++this.loadSeq;
    this.setState({ loading: true, error: null });
    try {
      const [usersRes, appsRes] = await Promise.all([
        this.sdk.admin.listAdminUsers(),
        this.sdk.admin.listAdminApps(),
      ]);
      if (seq !== this.loadSeq) return;
      const users = usersRes.users;
      const apps = appsRes.apps;
      const currentSelected = this.state.selectedUserId;
      const nextSelected =
        currentSelected && users.some((u) => u.id === currentSelected)
          ? currentSelected
          : (users[0]?.id ?? null);
      this.setState({
        loaded: true,
        loading: false,
        users,
        apps,
        selectedUserId: nextSelected,
        error: null,
      });
    } catch (err) {
      if (seq !== this.loadSeq) return;
      this.setState({
        loading: false,
        error: errorMessageOf(err, '加载用户与应用授权目录失败'),
      });
    }
  }

  async createUser(input: CreateAdminUserInput): Promise<AdminUserItem> {
    this.setState({ saving: true, error: null, notice: null });
    try {
      const created = await this.sdk.admin.createAdminUser({
        login: input.login.trim(),
        displayName: input.displayName.trim(),
        password: input.password,
        roles: input.roles.length > 0 ? input.roles : ['employee'],
      });
      this.setState({
        saving: false,
        users: [...this.state.users, created],
        selectedUserId: created.id,
        notice: `已创建账号「${created.displayName}」(${created.login})`,
      });
      return created;
    } catch (err) {
      this.setState({
        saving: false,
        error: errorMessageOf(err, '创建账号失败'),
      });
      throw err;
    }
  }

  async updateUserRoles(userId: string, roles: UserRole[]): Promise<void> {
    if (roles.length === 0) {
      const err = new Error('用户至少需要保留一个角色');
      this.setState({ error: err.message, notice: null });
      throw err;
    }
    this.setState({ saving: true, error: null, notice: null });
    try {
      await this.sdk.admin.updateAdminUser({
        path: { id: userId },
        body: { roles },
      });
      this.setState({
        saving: false,
        users: this.state.users.map((u) => (u.id === userId ? { ...u, roles } : u)),
        notice: '已更新用户角色权限',
      });
    } catch (err) {
      this.setState({
        saving: false,
        error: errorMessageOf(err, '更新用户角色失败'),
      });
      throw err;
    }
  }

  async setUserStatus(userId: string, status: UserStatus): Promise<void> {
    this.setState({ saving: true, error: null, notice: null });
    try {
      await this.sdk.admin.updateAdminUser({
        path: { id: userId },
        body: { status },
      });
      this.setState({
        saving: false,
        users: this.state.users.map((u) => (u.id === userId ? { ...u, status } : u)),
        notice: status === 'active' ? '已启用该账号' : '已停用该账号',
      });
    } catch (err) {
      this.setState({
        saving: false,
        error: errorMessageOf(err, '更新账号状态失败'),
      });
      throw err;
    }
  }

  async grantApp(input: UpsertGrantInput): Promise<void> {
    this.setState({ saving: true, error: null, notice: null });
    try {
      await this.sdk.admin.upsertAdminGrant({
        userId: input.userId,
        appId: input.appId,
        allowedCapabilities: input.allowedCapabilities,
      });
      this.setState({
        saving: false,
        notice: `已授予应用「${input.appId}」访问权限`,
      });
    } catch (err) {
      this.setState({
        saving: false,
        error: errorMessageOf(err, '更新应用授权失败'),
      });
      throw err;
    }
  }

  async revokeApp(userId: string, appId: string): Promise<void> {
    this.setState({ saving: true, error: null, notice: null });
    try {
      await this.sdk.admin.revokeAdminGrant({ userId, appId });
      this.setState({
        saving: false,
        notice: `已撤销应用「${appId}」访问权限`,
      });
    } catch (err) {
      this.setState({
        saving: false,
        error: errorMessageOf(err, '撤销应用授权失败'),
      });
      throw err;
    }
  }
}

export function usePermissionsStore(store: PermissionsStore): PermissionsSnapshot {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}
