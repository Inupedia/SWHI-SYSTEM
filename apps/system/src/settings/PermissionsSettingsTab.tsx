import React, { useEffect, useMemo, useState } from 'react';
import type { PlatformSdk } from '@swhi/api-client/platform';
import type { UserRole } from '@swhi/system-contracts';
import {
  Button,
  FeedbackModal,
  Input,
  SettingsGroup,
  SettingsRow,
  notify,
  useConfirm,
} from '@swhi/system-ui';
import { RefreshCw, ShieldCheck, ShieldOff, UserPlus } from '@swhi/system-ui/icons';
import {
  filterGrantableCapabilities,
  PermissionsStore,
  usePermissionsStore,
  type AdminUserItem,
} from './permissions-store';

export interface PermissionsSettingsTabProps {
  sdk: PlatformSdk;
  currentUserId?: string;
  /** When true, roles & app grants are synced from the enterprise IdP (read-only locally). */
  enterpriseManaged?: boolean;
}

const ROLE_LABELS: Record<UserRole, string> = {
  platform_admin: '平台管理员',
  employee: '普通员工',
};

function formatRoles(roles: readonly UserRole[]): string {
  if (roles.length === 0) return '普通员工';
  return roles.map((role) => ROLE_LABELS[role] ?? role).join('、');
}

export const PermissionsSettingsTab: React.FC<PermissionsSettingsTabProps> = ({
  sdk,
  currentUserId,
  enterpriseManaged = false,
}) => {
  const confirm = useConfirm();
  const store = useMemo(() => new PermissionsStore(sdk), [sdk]);
  const state = usePermissionsStore(store);

  const [login, setLogin] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [asAdmin, setAsAdmin] = useState(false);

  useEffect(() => {
    void store.load();
    return () => store.reset();
  }, [store]);

  useEffect(() => {
    if (state.notice) {
      notify.success(state.notice);
    }
  }, [state.notice]);

  const selectedUser: AdminUserItem | null =
    state.users.find((u) => u.id === state.selectedUserId) ?? null;

  const handleCreateUser = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!login.trim() || !displayName.trim() || password.length < 10) return;
    try {
      await store.createUser({
        login,
        displayName,
        password,
        roles: asAdmin ? ['platform_admin', 'employee'] : ['employee'],
      });
      setLogin('');
      setDisplayName('');
      setPassword('');
      setAsAdmin(false);
    } catch {
      // Error surfaced in store snapshot
    }
  };

  const handleToggleAdminRole = async (user: AdminUserItem) => {
    const isAdmin = user.roles.includes('platform_admin');
    if (isAdmin) {
      const ok = await confirm({
        title: `撤销「${user.displayName}」的平台管理员角色？`,
        description: '撤销后该账号将仅保留普通员工权限，无法继续管理平台账号与应用授权。',
        confirmLabel: '确认撤销',
        tone: 'danger',
      });
      if (!ok) return;
    }
    const nextRoles: UserRole[] = isAdmin
      ? ['employee']
      : Array.from(new Set<UserRole>([...user.roles, 'platform_admin', 'employee']));
    void store.updateUserRoles(user.id, nextRoles).catch(() => {});
  };

  const handleToggleStatus = async (user: AdminUserItem) => {
    const nextStatus = user.status === 'active' ? 'disabled' : 'active';
    if (nextStatus === 'disabled') {
      const ok = await confirm({
        title: `停用账号「${user.displayName} (${user.login})」？`,
        description: '停用后该账号将无法登录 InupediaOS 工作空间，可随时重新启用。',
        confirmLabel: '确认停用',
        tone: 'danger',
      });
      if (!ok) return;
    }
    void store.setUserStatus(user.id, nextStatus).catch(() => {});
  };

  const handleGrantApp = (appId: string, capabilities: readonly string[]) => {
    if (!selectedUser) return;
    void store
      .grantApp({
        userId: selectedUser.id,
        appId,
        allowedCapabilities: filterGrantableCapabilities(capabilities),
      })
      .catch(() => {});
  };

  const handleRevokeApp = async (appId: string, appName: string) => {
    if (!selectedUser) return;
    const ok = await confirm({
      title: `撤销「${selectedUser.displayName}」对「${appName}」的授权？`,
      description: '撤销后该应用将从其启动台与授权列表中移除，可随时重新授权。',
      confirmLabel: '确认撤权',
      tone: 'danger',
    });
    if (!ok) return;
    void store.revokeApp(selectedUser.id, appId).catch(() => {});
  };

  return (
    <div className="space-y-4" data-testid="settings-permissions-tab">
      <div className="flex items-center justify-between gap-2">
        <p className="text-supporting text-muted-foreground">
          {enterpriseManaged
            ? '当前环境已接入企业统一权限中心，角色与应用授权由企业后台实时同步（本地视图只读）。'
            : '管理平台账号角色与应用授权（基于 OpenAPI 生成的 Platform SDK 直连）。'}
        </p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={state.loading}
          onClick={() => void store.load()}
          className="gap-1.5"
        >
          <RefreshCw size={14} />
          {state.loading ? '刷新中…' : '刷新'}
        </Button>
      </div>

      <FeedbackModal
        open={Boolean(state.error)}
        resetKey={state.error}
        tone="error"
        title="权限管理操作失败"
        message={state.error ?? ''}
        onRetry={() => void store.load()}
        testId="permissions-error-dialog"
      />

      <SettingsGroup title={`用户与角色 (${state.users.length})`}>
        {state.users.length === 0 ? (
          <p className="p-3.5 text-control text-muted-foreground">
            {state.loading ? '正在加载用户列表…' : '暂无用户账号记录。'}
          </p>
        ) : (
          state.users.map((user) => {
            const isSelf = user.id === currentUserId;
            const isAdmin = user.roles.includes('platform_admin');
            const isSelected = user.id === selectedUser?.id;
            return (
              <SettingsRow
                key={user.id}
                label={`${user.displayName} (${user.login})${isSelf ? ' · 当前' : ''}`}
                hint={`${formatRoles(user.roles)} · ${user.status === 'active' ? '正常' : '已停用'}`}
                control={
                  <div className="flex flex-wrap items-center justify-end gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant={isSelected ? 'default' : 'outline'}
                      onClick={() => store.selectUser(user.id)}
                    >
                      {isSelected ? '已选授权对象' : '管理授权'}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={state.saving || isSelf || enterpriseManaged}
                      onClick={() => void handleToggleAdminRole(user)}
                    >
                      {isAdmin ? '撤销管理员' : '设为管理员'}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={user.status === 'active' ? 'destructive' : 'outline'}
                      disabled={state.saving || isSelf || enterpriseManaged}
                      onClick={() => void handleToggleStatus(user)}
                    >
                      {user.status === 'active' ? '停用' : '启用'}
                    </Button>
                  </div>
                }
              />
            );
          })
        )}
      </SettingsGroup>

      {!enterpriseManaged && (
        <SettingsGroup title="新建本地用户">
          <form onSubmit={(event) => void handleCreateUser(event)} className="space-y-3 p-3.5">
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="space-y-1 text-supporting text-muted-foreground">
                <span className="block font-medium text-foreground">登录名</span>
                <Input
                  value={login}
                  onChange={(e) => setLogin(e.target.value)}
                  placeholder="例如 zhangsan"
                />
              </label>
              <label className="space-y-1 text-supporting text-muted-foreground">
                <span className="block font-medium text-foreground">显示姓名</span>
                <Input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="例如 张三"
                />
              </label>
              <label className="space-y-1 text-supporting text-muted-foreground">
                <span className="block font-medium text-foreground">初始密码（至少 10 位）</span>
                <Input
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="输入高强度密码"
                />
              </label>
            </div>
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-supporting text-foreground">
                <input
                  type="checkbox"
                  checked={asAdmin}
                  onChange={(e) => setAsAdmin(e.target.checked)}
                />
                同时授予平台管理员角色
              </label>
              <Button
                type="submit"
                size="sm"
                disabled={state.saving || !login.trim() || !displayName.trim() || password.length < 10}
                className="gap-1.5"
              >
                <UserPlus size={14} />
                创建用户
              </Button>
            </div>
          </form>
        </SettingsGroup>
      )}

      <SettingsGroup
        title={
          selectedUser
            ? `应用授权：${selectedUser.displayName} (${selectedUser.login})`
            : '应用授权（请先在上方选择用户）'
        }
      >
        {state.apps.length === 0 ? (
          <p className="p-3.5 text-control text-muted-foreground">暂无注册应用。</p>
        ) : (
          state.apps.map((app) => (
            <SettingsRow
              key={app.id}
              label={app.manifest.name}
              hint={`${app.id} · ${app.enabled ? '已启用' : '已停用'} · 声明能力 ${app.manifest.capabilities.length} 项`}
              control={
                <div className="flex gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={state.saving || !selectedUser || enterpriseManaged}
                    onClick={() => handleGrantApp(app.id, app.manifest.capabilities)}
                    className="gap-1"
                  >
                    <ShieldCheck size={14} />
                    授权
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={state.saving || !selectedUser || enterpriseManaged}
                    onClick={() => void handleRevokeApp(app.id, app.manifest.name)}
                    className="gap-1"
                  >
                    <ShieldOff size={14} />
                    撤权
                  </Button>
                </div>
              }
            />
          ))
        )}
      </SettingsGroup>
    </div>
  );
};
