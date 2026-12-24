import React, { useState } from 'react';
import { Button, FeedbackModal, Input, SettingsGroup, SettingsRow, UserAvatar, notify } from '@swhi/system-ui';
import type { SessionInfo, UserAvatarSpec } from '@swhi/system-contracts';
import { KeyRound, Lock, LogOut, Pencil } from '@swhi/system-ui/icons';
import { AvatarEditorDialog } from './AvatarEditorDialog';

const ROLE_LABELS: Record<string, string> = {
  platform_admin: '平台管理员',
  employee: '普通员工',
};

function formatUserRoles(roles: readonly string[] | undefined): string {
  const list = roles && roles.length > 0 ? roles : ['employee'];
  return list.map((role) => ROLE_LABELS[role] ?? role).join('、');
}

export interface AccountSettingsTabProps {
  session: SessionInfo | null;
  onLock: () => void;
  onLogout: () => void;
  onChangePassword?: (currentPassword: string, newPassword: string) => Promise<void>;
  onUpdateAvatar?: (avatar: UserAvatarSpec) => Promise<void>;
}

export const AccountSettingsTab: React.FC<AccountSettingsTabProps> = ({
  session,
  onLock,
  onLogout,
  onChangePassword,
  onUpdateAvatar,
}) => {
  const [avatarDialogOpen, setAvatarDialogOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    nonce: number;
    kind: 'error' | 'success';
    title: string;
    text: string;
  } | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFeedback(null);
    if (!currentPassword || !newPassword || !confirmPassword) {
      setFeedback({
        nonce: Date.now(),
        kind: 'error',
        title: '密码信息不完整',
        text: '请完整填写当前密码、新密码及确认密码。',
      });
      return;
    }
    if (newPassword.length < 8) {
      setFeedback({
        nonce: Date.now(),
        kind: 'error',
        title: '新密码不符合要求',
        text: '新密码长度不能少于 8 位。',
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setFeedback({
        nonce: Date.now(),
        kind: 'error',
        title: '两次密码输入不一致',
        text: '两次输入的新密码不一致，请重新核对。',
      });
      return;
    }
    if (newPassword === currentPassword) {
      setFeedback({
        nonce: Date.now(),
        kind: 'error',
        title: '新密码不能与旧密码相同',
        text: '新密码不能与当前密码相同。',
      });
      return;
    }
    if (!onChangePassword) return;
    setBusy(true);
    try {
      await onChangePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setFeedback({
        nonce: Date.now(),
        kind: 'success',
        title: '登录密码已更新',
        text: '下次登录与解锁请使用新密码。',
      });
    } catch (err) {
      setFeedback({
        nonce: Date.now(),
        kind: 'error',
        title: '修改密码失败',
        text: err instanceof Error ? err.message : '修改密码失败，请检查当前密码后重试。',
      });
    } finally {
      setBusy(false);
    }
  };

  const user = session?.user ?? null;
  const userHandle = user?.enterpriseLogin ?? user?.login ?? '';
  const avatarKindLabel =
    user?.avatar?.kind === 'bot'
      ? '2.5D 形象'
      : user?.avatar?.kind === 'waterline'
        ? '水脉系列'
        : '姓名头像';

  return (
    <div className="space-y-4">
      <SettingsGroup title="个人中心与会话">
        {user && (
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/75 px-3.5 py-3.5">
            <div className="flex min-w-0 items-center gap-3.5">
              {onUpdateAvatar ? (
                <button
                  type="button"
                  data-testid="account-avatar-trigger"
                  data-bot-zone=""
                  aria-label="自定义个人头像"
                  onClick={() => {
                    setAvatarDialogOpen(true);
                  }}
                  className="group relative shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  <UserAvatar
                    avatar={user.avatar}
                    displayName={user.displayName}
                    seed={user.id || user.login}
                    size="2xl"
                    interactive="hover"
                    decorative
                  />
                  <span
                    aria-hidden="true"
                    className="absolute -bottom-0.5 -right-0.5 grid size-6 place-items-center rounded-full border border-border bg-card text-foreground shadow-soft transition-transform duration-150 group-hover:scale-105"
                  >
                    <Pencil size={12} />
                  </span>
                </button>
              ) : (
                <UserAvatar
                  avatar={user.avatar}
                  displayName={user.displayName}
                  seed={user.id || user.login}
                  size="2xl"
                  decorative
                />
              )}
              <div className="min-w-0">
                <div className="truncate text-detail-title font-semibold text-foreground">
                  {user.displayName}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-supporting text-muted-foreground">
                  <span className="font-mono">@{userHandle}</span>
                  <span aria-hidden="true">·</span>
                  <span>{avatarKindLabel}</span>
                </div>
              </div>
            </div>
            {onUpdateAvatar && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-testid="account-edit-avatar-btn"
                onClick={() => {
                  setAvatarDialogOpen(true);
                }}
              >
                更换头像
              </Button>
            )}
          </div>
        )}
        <SettingsRow
          label="姓名"
          control={
            <span className="text-control font-medium text-foreground">
              {session?.user?.displayName}
            </span>
          }
        />
        <SettingsRow
          label="账号"
          control={
            <span className="font-mono text-control text-muted-foreground">
              {session?.user?.enterpriseLogin ?? session?.user?.login}
            </span>
          }
        />
        <SettingsRow
          label="角色"
          control={
            <span className="text-control text-muted-foreground">
              {formatUserRoles(session?.user?.roles)}
            </span>
          }
        />
        <SettingsRow
          label="会话到期"
          control={
            <span className="tabular font-mono text-supporting text-muted-foreground">
              {session?.expiresAt ? new Date(session.expiresAt).toLocaleString('zh-CN') : '-'}
            </span>
          }
        />
        <SettingsRow
          label="会话操作"
          control={
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={onLock}>
                <Lock size={15} />
                锁定屏幕
              </Button>
              <Button size="sm" variant="destructive" onClick={onLogout}>
                <LogOut size={15} />
                退出登录
              </Button>
            </div>
          }
        />
      </SettingsGroup>

      {session?.user?.enterpriseLogin && (
        <SettingsGroup title="登录密码">
          <p className="p-3.5 text-control text-muted-foreground">请在企业账号系统中修改密码。</p>
        </SettingsGroup>
      )}
      {!session?.user?.enterpriseLogin && onChangePassword && (
        <SettingsGroup title="修改登录密码">
          <form onSubmit={(event) => void handleSubmit(event)} className="space-y-3 p-3.5">
            <div className="grid gap-3 @[36rem]/settings:grid-cols-3">
              <label className="space-y-1 text-supporting text-muted-foreground">
                <span className="block font-medium text-foreground">当前密码</span>
                <Input
                  type="password"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="输入当前密码"
                />
              </label>
              <label className="space-y-1 text-supporting text-muted-foreground">
                <span className="block font-medium text-foreground">新密码（至少 8 位）</span>
                <Input
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="输入新密码"
                />
              </label>
              <label className="space-y-1 text-supporting text-muted-foreground">
                <span className="block font-medium text-foreground">确认新密码</span>
                <Input
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="再次输入新密码"
                />
              </label>
            </div>
            <FeedbackModal
              open={Boolean(feedback)}
              resetKey={feedback?.nonce}
              tone={feedback?.kind ?? 'error'}
              title={feedback?.title ?? ''}
              message={feedback?.text ?? ''}
              testId="account-password-feedback-dialog"
              onDismiss={() => setFeedback(null)}
            />
            <div className="flex justify-end">
              <Button type="submit" size="sm" disabled={busy} className="gap-1.5">
                <KeyRound size={14} />
                {busy ? '正在保存…' : '更新密码'}
              </Button>
            </div>
          </form>
        </SettingsGroup>
      )}
      {user && onUpdateAvatar && (
        <AvatarEditorDialog
          open={avatarDialogOpen}
          onOpenChange={setAvatarDialogOpen}
          displayName={user.displayName}
          userSeed={user.id || user.login}
          currentAvatar={user.avatar}
          onSave={async (nextAvatar) => {
            await onUpdateAvatar(nextAvatar);
            notify.success('头像已更新并同步至所有应用');
          }}
        />
      )}
    </div>
  );
};
