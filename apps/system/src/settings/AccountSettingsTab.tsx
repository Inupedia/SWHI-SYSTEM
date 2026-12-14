import React from 'react';
import { Button, SettingsGroup, SettingsRow } from '@swhi/system-ui';
import type { SessionInfo } from '@swhi/system-contracts';
import { Lock, LogOut } from '@swhi/system-ui/icons';

export interface AccountSettingsTabProps {
  session: SessionInfo | null;
  onLock: () => void;
  onLogout: () => void;
}

export const AccountSettingsTab: React.FC<AccountSettingsTabProps> = ({
  session,
  onLock,
  onLogout,
}) => (
  <SettingsGroup title="账户与会话">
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
          {session?.user?.login}
        </span>
      }
    />
    <SettingsRow
      label="角色"
      control={
        <span className="text-control text-muted-foreground">
          {session?.user?.roles.join(', ') || 'employee'}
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
);
