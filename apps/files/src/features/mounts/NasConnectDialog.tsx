import { useState, type FormEvent } from 'react';
import type { StorageLocation } from '@swhi/system-contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  RadioGroup,
} from '@swhi/system-ui';
import { connectRemoteLocation } from '../../api';

export interface NasConnectDialogProps {
  location: StorageLocation;
  onClose: () => void;
  onConnected: (updated: StorageLocation) => void;
}

export function NasConnectDialog({ location, onClose, onConnected }: NasConnectDialogProps) {
  const [username, setUsername] = useState(location.connectedAccount ?? '');
  const [password, setPassword] = useState('');
  const [domain, setDomain] = useState('');
  const [persistence, setPersistence] = useState<'persistent' | 'session'>(
    location.credentialPersistence ?? 'persistent'
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const isSmb = location.backing === 'smb';
  const protocolLabel = location.backing === 'synology' ? '群晖 NAS' : 'SMB 共享';

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!username.trim() || !password) return;
    setBusy(true);
    setError('');
    try {
      const updated = await connectRemoteLocation(location.id, {
        username: username.trim(),
        password,
        domain: domain.trim() || undefined,
        persistence,
      });
      setPassword('');
      onConnected(updated);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '连接失败，请核对账号和密码');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent className="sm:max-w-md" data-testid="nas-connect-dialog">
        <DialogHeader>
          <DialogTitle>连接 {location.name}</DialogTitle>
          <DialogDescription>
            使用您本人的 {protocolLabel} 账号进行只读访问，文件服务仅展示您有权限查看的共享目录与文件。
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(event) => void handleSubmit(event)} className="space-y-3.5">
          <label className="block space-y-1 text-control">
            <span className="font-medium text-foreground">NAS 账号</span>
            <Input
              autoFocus
              required
              autoComplete="username"
              maxLength={120}
              value={username}
              disabled={busy}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="输入您的 NAS 用户名"
            />
          </label>

          <label className="block space-y-1 text-control">
            <span className="font-medium text-foreground">密码</span>
            <Input
              required
              type="password"
              autoComplete="off"
              maxLength={256}
              value={password}
              disabled={busy}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="输入对应的 NAS 密码"
            />
          </label>

          {isSmb && (
            <label className="block space-y-1 text-control">
              <span className="font-medium text-foreground">域 / 工作组（可选）</span>
              <Input
                maxLength={120}
                value={domain}
                disabled={busy}
                onChange={(event) => setDomain(event.target.value)}
                placeholder="如无 AD 域可留空"
              />
            </label>
          )}

          <RadioGroup
            label="凭据保存方式"
            value={persistence}
            disabled={busy}
            className="rounded-lg border border-border bg-surface-secondary/40 p-3"
            onValueChange={(value) => setPersistence(value === 'session' ? 'session' : 'persistent')}
            options={[
              {
                value: 'persistent',
                title: '加密保存凭据（推荐）',
                description: '后端使用 AES-256-GCM 按个人账号隔离加密存储，下次免输，可随时解绑。',
              },
              {
                value: 'session',
                title: '仅本次会话记住',
                description: '仅保存在当前服务端会话内存中，不落库，退出登录或重启后自动清除。',
              },
            ]}
          />

          {error && (
            <p role="alert" className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-caption text-danger">
              {error}
            </p>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              取消
            </Button>
            <Button type="submit" disabled={busy || !username.trim() || !password}>
              {busy ? '正在验证连接…' : '验证并连接'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
