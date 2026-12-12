import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Progress, ScrollArea } from '@swhi/system-ui';
import { formatBytes } from '../../file-handlers';
import type { UploadTask } from './useUploads';
import type { DownloadTask } from './useDownloads';

const statusLabel: Record<UploadTask['status'] | DownloadTask['status'], string> = {
  queued: '排队中',
  waiting: '等待浏览器开始下载',
  downloading: '下载中',
  uploading: '上传中',
  complete: '已完成',
  canceled: '已取消',
  failed: '失败',
  conflict: '目标目录已有同名项目',
};

interface TransferItem {
  id: string;
  label: string;
  direction: '上传' | '下载';
  status: UploadTask['status'] | DownloadTask['status'];
  transferred: number;
  total: number | null;
  bytesPerSecond?: number;
  error?: string;
  onCancel: () => void;
  onRetry: (keepBoth?: boolean) => void;
  onRemove: () => void;
}

function TransferRow({ item }: { item: TransferItem }) {
  const transferring = item.status === 'uploading' || item.status === 'downloading';
  const progressPercent =
    item.total !== null && item.total > 0
      ? Math.min(100, Math.round((item.transferred / item.total) * 100))
      : undefined;
  return (
    <li className="space-y-1.5 py-3">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-control font-medium" title={item.label}>{item.label}</span>
        <span className="shrink-0 text-caption text-muted-foreground">{item.direction} · {statusLabel[item.status]}</span>
      </div>
      {transferring && (
        <Progress
          aria-label={`${item.label} ${item.direction}进度`}
          value={progressPercent ?? 0}
          className="h-1.5 w-full"
        />
      )}
      <div className="flex items-center justify-between gap-2">
        <span className="tabular text-caption text-muted-foreground">
          {formatBytes(item.transferred)}
          {item.total !== null && ` / ${formatBytes(item.total)}`}
          {!!item.bytesPerSecond && transferring && ` · ${formatBytes(item.bytesPerSecond)}/秒`}
        </span>
        <div className="flex gap-1">
          {(transferring || item.status === 'queued' || item.status === 'waiting' || item.status === 'conflict') &&
            <Button type="button" variant="ghost" size="sm" onClick={item.onCancel}>{item.status === 'conflict' ? '跳过' : '取消'}</Button>}
          {(item.status === 'failed' || item.status === 'canceled') &&
            <Button type="button" variant="outline" size="sm" onClick={() => item.onRetry()}>重试</Button>}
          {item.status === 'conflict' &&
            <Button type="button" variant="outline" size="sm" onClick={() => item.onRetry(true)}>保留两者</Button>}
          {(item.status === 'failed' || item.status === 'canceled' || item.status === 'complete') &&
            <Button type="button" variant="ghost" size="sm" onClick={item.onRemove}>移除</Button>}
        </div>
      </div>
      {item.error && item.status === 'failed' && <p className="text-caption text-danger">{item.error}</p>}
    </li>
  );
}

export function TransferDialog({
  open, onOpenChange, uploads, downloads,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  uploads: { tasks: UploadTask[]; cancel: (task: UploadTask) => void; retry: (task: UploadTask, keepBoth?: boolean) => void; remove: (task: UploadTask) => void; clearFinished: () => void };
  downloads: { tasks: DownloadTask[]; cancel: (task: DownloadTask) => void; retry: (task: DownloadTask) => void; remove: (task: DownloadTask) => void; clearFinished: () => void };
}) {
  const items: TransferItem[] = [
    ...uploads.tasks.map((task): TransferItem => ({
      ...task, direction: '上传', total: task.sizeBytes, transferred: task.uploadedBytes,
      onCancel: () => uploads.cancel(task),
      onRetry: (keepBoth) => uploads.retry(task, keepBoth),
      onRemove: () => uploads.remove(task),
    })),
    ...downloads.tasks.map((task): TransferItem => ({
      ...task, direction: '下载',
      onCancel: () => downloads.cancel(task),
      onRetry: () => downloads.retry(task),
      onRemove: () => downloads.remove(task),
    })),
  ];
  const pending = items.filter((task) => ['queued', 'waiting', 'downloading', 'uploading'].includes(task.status)).length;
  const failed = items.filter((task) => task.status === 'failed' || task.status === 'conflict').length;
  const completed = items.filter((task) => task.status === 'complete').length;
  const summaryParts = [
    pending ? `${pending} 项正在传输或排队` : null,
    failed ? `${failed} 项需要处理` : null,
    completed ? `${completed} 项已完成` : null,
  ].filter(Boolean);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>文件传输</DialogTitle>
          <DialogDescription aria-live="polite">
            {summaryParts.length ? summaryParts.join(' · ') : '没有正在进行的传输'}
          </DialogDescription>
        </DialogHeader>
        {items.length === 0 ? (
          <p className="py-6 text-center text-control text-muted-foreground">暂无上传或下载记录</p>
        ) : (
          <ScrollArea className="max-h-[55vh]">
            <ul className="divide-y">
              {items.map((item) => <TransferRow key={item.id} item={item} />)}
            </ul>
          </ScrollArea>
        )}
        {items.some((item) => item.status === 'complete' || item.status === 'canceled') &&
          <Button type="button" variant="outline" className="justify-self-end" onClick={() => {
            uploads.clearFinished();
            downloads.clearFinished();
          }}>清理已结束</Button>}
      </DialogContent>
    </Dialog>
  );
}
