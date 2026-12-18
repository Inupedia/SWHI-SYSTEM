import type { StorageLocation } from '@swhi/system-contracts';
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, ScrollArea, ToneBadge } from '@swhi/system-ui';
import { formatBytes } from '../../file-handlers';

export function scanInProgress(location: StorageLocation): boolean {
  return location.scan?.phase === 'queued' || location.scan?.phase === 'scanning' || location.scan?.phase === 'indexing';
}

export function isRemoteNetworkLocation(location: StorageLocation): boolean {
  return location.backing === 'smb' || location.backing === 'synology';
}

function backingLabel(location: StorageLocation): string {
  if (location.backing === 'wg_oss') return '企业对象存储 (wg-api)';
  if (location.backing === 's3') return 'S3 对象存储';
  if (location.mode === 'managed') return '企业存储';
  if (location.backing === 'synology') return '群晖 NAS';
  if (location.backing === 'smb') return 'SMB 共享';
  if (location.backing === 'mount') return '外部挂载';
  return '外部目录';
}

function statusBadge(location: StorageLocation): { label: string; tone: 'success' | 'brand' | 'danger' | 'neutral' } {
  if (location.connectionStatus === 'needs_credentials') return { label: '待绑定账号', tone: 'brand' };
  if (location.connectionStatus === 'auth_failed') return { label: '凭据失效', tone: 'danger' };
  if (location.status === 'online') return { label: '可访问', tone: 'success' };
  if (location.status === 'degraded') return { label: '状态异常', tone: 'danger' };
  return { label: '离线', tone: 'danger' };
}

function indexText(location: StorageLocation): string {
  const scan = location.scan;
  if (scan?.phase === 'queued') return scan.errorCode ? '连接异常，等待重试' : '等待扫描';
  if (scan?.phase === 'scanning') return `已扫描 ${scan.scanned} 项`;
  if (scan?.phase === 'indexing') return `索引 ${scan.indexed} / ${scan.scanned} 项`;
  if (scan?.phase === 'failed') return '索引失败，可重新扫描';
  if (!location.lastIndexedAt) return '尚无完整索引记录';
  const date = new Date(location.lastIndexedAt);
  const old = Date.now() - date.getTime() > 86_400_000;
  return `${old ? '索引超过 24 小时' : '已索引'} · ${date.toLocaleString('zh-CN')}`;
}

function remoteStatusText(location: StorageLocation): string {
  if (location.authMode === 'none') {
    return location.status === 'online' ? '免密只读直连 · 按需实时读取' : '无法连接共享目录，可检测重试';
  }
  if (location.connectionStatus === 'needs_credentials') {
    return '尚未绑定个人 NAS 账号（每位员工使用各自账号访问）';
  }
  const modeText = location.credentialPersistence === 'session' ? '仅本次会话' : '加密保存';
  if (location.connectionStatus === 'auth_failed') {
    return `账号 ${location.connectedAccount ?? ''} 认证已失效，请重新验证`;
  }
  return `已绑定账号 ${location.connectedAccount ?? ''} · ${modeText} · 按需实时读取`;
}

export function StorageLocationsDialog({
  open,
  onOpenChange,
  locations,
  syncing,
  onSync,
  onRefresh,
  onConnectRemote,
  onDisconnectRemote,
  onTestRemote,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  locations: StorageLocation[];
  syncing: boolean;
  onSync: (id: string) => void;
  onRefresh: () => void;
  onConnectRemote?: (location: StorageLocation) => void;
  onDisconnectRemote?: (location: StorageLocation) => void;
  onTestRemote?: (location: StorageLocation) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>存储位置</DialogTitle>
          <DialogDescription>查看各存储空间状态与可用容量，或管理个人 NAS 账号连接。</DialogDescription>
        </DialogHeader>
        <ScrollArea className="max-h-[65vh]">
          <ul className="divide-y">
          {locations.map((location) => {
            const badge = statusBadge(location);
            const remote = isRemoteNetworkLocation(location);
            const perUser = location.authMode === 'per_user';
            const bound = Boolean(location.connectedAccount);
            return (
              <li key={location.id} className="space-y-2 py-3">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="font-medium">{location.name}</span>
                  <ToneBadge tone={badge.tone}>{badge.label}</ToneBadge>
                </div>
                <div className="text-caption text-muted-foreground">
                  {backingLabel(location)}
                  {' · '}
                  {location.canCreate ? '读写' : '只读'}
                  {location.capacityBytes !== undefined && location.availableBytes !== undefined
                    ? ` · 可用 ${formatBytes(location.availableBytes)} / ${formatBytes(location.capacityBytes)}`
                    : remote && location.connectionStatus === 'needs_credentials'
                      ? ' · 绑定账号后读取容量'
                      : ' · 卷容量不可用'}
                </div>

                {remote ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span role="status" className="text-caption text-muted-foreground">{remoteStatusText(location)}</span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {perUser && onConnectRemote && (
                        <Button
                          type="button"
                          variant={bound && location.connectionStatus === 'connected' ? 'outline' : 'default'}
                          size="sm"
                          onClick={() => onConnectRemote(location)}
                        >
                          {bound ? '切换 / 更新账号' : '绑定个人账号'}
                        </Button>
                      )}
                      {(!perUser || bound) && onTestRemote && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={syncing}
                          onClick={() => onTestRemote(location)}
                        >
                          检测连接
                        </Button>
                      )}
                      {perUser && bound && onDisconnectRemote && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={syncing}
                          onClick={() => onDisconnectRemote(location)}
                        >
                          解绑
                        </Button>
                      )}
                    </div>
                  </div>
                ) : location.mode === 'external_ro' ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span role="status" className="text-caption text-muted-foreground">{indexText(location)}</span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={syncing || scanInProgress(location)}
                      onClick={() => onSync(location.id)}
                    >
                      {location.status === 'online' ? '重新扫描' : '重新连接并扫描'}
                    </Button>
                  </div>
                ) : null}
              </li>
            );
          })}
          </ul>
        </ScrollArea>
        <Button type="button" variant="outline" className="justify-self-end" onClick={onRefresh}>刷新状态</Button>
      </DialogContent>
    </Dialog>
  );
}
