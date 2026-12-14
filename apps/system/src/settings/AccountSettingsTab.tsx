import React, { useState } from 'react';
import { Button, Input, SettingsGroup, SettingsRow } from '@swhi/system-ui';
import type { SessionInfo } from '@swhi/system-contracts';
import { KeyRound, Lock, LogOut } from '@swhi/system-ui/icons';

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
}

export const AccountSettingsTab: React.FC<AccountSettingsTabProps> = ({
  session,
  onLock,
  onLogout,
  onChangePassword,
}) => {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFeedback(null);
    if (!currentPassword || !newPassword || !confirmPassword) {
      setFeedback({ kind: 'error', text: '请完整填写当前密码、新密码及确认密码。' });
      return;
    }
    if (newPassword.length < 8) {
      setFeedback({ kind: 'error', text: '新密码长度不能少于 8 位。' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setFeedback({ kind: 'error', text: '两次输入的新密码不一致，请重新核对。' });
      return;
    }
    if (newPassword === currentPassword) {
      setFeedback({ kind: 'error', text: '新密码不能与当前密码相同。' });
      return;
    }
    if (!onChangePassword) return;
    setBusy(true);
    try {
      await onChangePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setFeedback({ kind: 'success', text: '登录密码已更新，下次登录与解锁请使用新密码。' });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : '修改密码失败，请检查当前密码后重试。',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <SettingsGroup title="个人中心与会话">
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
            <div className="flex gap-2">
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
            <div className="grid gap-3 sm:grid-cols-3">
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
            {feedback && (
              <p
                role={feedback.kind === 'error' ? 'alert' : 'status'}
                className={
                  feedback.kind === 'error'
                    ? 'text-supporting text-danger'
                    : 'text-supporting text-success'
                }
              >
                {feedback.text}
              </p>
            )}
            <div className="flex justify-end">
              <Button type="submit" size="sm" disabled={busy} className="gap-1.5">
                <KeyRound size={14} />
                {busy ? '正在保存…' : '更新密码'}
              </Button>
            </div>
          </form>
        </SettingsGroup>
      )}
    </div>
  );
};
