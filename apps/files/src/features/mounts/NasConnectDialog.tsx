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
          <label className="block space-y-1 text-sm">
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

          <label className="block space-y-1 text-sm">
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
            <label className="block space-y-1 text-sm">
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

          <fieldset className="space-y-2 rounded-lg border border-border bg-surface-secondary/40 p-3 text-sm">
            <legend className="px-1 text-xs font-medium text-muted-foreground">凭据保存方式</legend>
            <label className="flex cursor-pointer items-start gap-2">
              <input
                type="radio"
                name="nas-persistence"
                value="persistent"
                checked={persistence === 'persistent'}
                disabled={busy}
                onChange={() => setPersistence('persistent')}
                className="mt-1"
              />
              <span>
                <strong className="block font-medium text-foreground">加密保存凭据（推荐）</strong>
                <span className="text-xs text-muted-foreground">
                  后端使用 AES-256-GCM 按个人账号隔离加密存储，下次免输，可随时解绑。
                </span>
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-2">
              <input
                type="radio"
                name="nas-persistence"
                value="session"
                checked={persistence === 'session'}
                disabled={busy}
                onChange={() => setPersistence('session')}
                className="mt-1"
              />
              <span>
                <strong className="block font-medium text-foreground">仅本次会话记住</strong>
                <span className="text-xs text-muted-foreground">
                  仅保存在当前服务端会话内存中，不落库，退出登录或重启后自动清除。
                </span>
              </span>
            </label>
          </fieldset>

          {error && (
            <p role="alert" className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-xs text-danger">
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
