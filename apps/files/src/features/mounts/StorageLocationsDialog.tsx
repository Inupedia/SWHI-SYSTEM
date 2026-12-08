import type { StorageLocation } from '@swhi/system-contracts';
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@swhi/system-ui';
import { ToneBadge } from '@swhi/system-ui/patterns';
import { formatBytes } from '../../file-handlers';

export function scanInProgress(location: StorageLocation): boolean {
  return location.scan?.phase === 'queued' || location.scan?.phase === 'scanning' || location.scan?.phase === 'indexing';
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

export function StorageLocationsDialog({
  open, onOpenChange, locations, syncing, onSync, onRefresh,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  locations: StorageLocation[];
  syncing: boolean;
  onSync: (id: string) => void;
  onRefresh: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>存储位置</DialogTitle>
          <DialogDescription>容量来自存储卷，索引进度来自文件服务。</DialogDescription>
        </DialogHeader>
        <ul className="max-h-[65vh] divide-y overflow-y-auto">
          {locations.map((location) => (
            <li key={location.id} className="space-y-2 py-3">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="font-medium">{location.name}</span>
                <ToneBadge tone={location.status === 'online' ? 'success' : 'danger'}>
                  {location.status === 'online' ? '可访问' : location.status === 'degraded' ? '状态异常' : '离线'}
                </ToneBadge>
              </div>
              <div className="text-xs text-muted-foreground">
                {location.mode === 'managed' ? '托管存储' : location.backing === 'mount' ? '外部挂载' : '外部目录'}
                {' · '}{location.canCreate ? '读写' : '只读'}
                {location.capacityBytes !== undefined && location.availableBytes !== undefined
                  ? ` · 卷可用 ${formatBytes(location.availableBytes)} / ${formatBytes(location.capacityBytes)}`
                  : ' · 卷容量不可用'}
              </div>
              {location.mode === 'external_ro' && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span role="status" className="text-xs text-muted-foreground">{indexText(location)}</span>
                  <Button type="button" variant="outline" size="sm" disabled={syncing || scanInProgress(location)}
                    onClick={() => onSync(location.id)}>{location.status === 'online' ? '重新扫描' : '重新连接并扫描'}</Button>
                </div>
              )}
            </li>
          ))}
        </ul>
        <Button type="button" variant="outline" className="justify-self-end" onClick={onRefresh}>刷新状态</Button>
      </DialogContent>
    </Dialog>
  );
}
