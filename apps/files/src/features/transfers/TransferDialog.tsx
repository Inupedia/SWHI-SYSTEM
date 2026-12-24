import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Progress,
  ScrollArea,
} from '@swhi/system-ui';
import { formatBytes } from '../../file-handlers';
import {
  computeTransferProgressPercent,
  type UploadTask,
  type UploadTaskStatus,
} from './useUploads';
import type { DownloadTask } from './useDownloads';

const statusLabel: Record<UploadTaskStatus | DownloadTask['status'], string> = {
  queued: '排队中',
  waiting: '等待浏览器开始下载',
  downloading: '下载中',
  uploading: '上传中',
  verifying: '校验合并中',
  paused: '已暂停',
  restartRequired: '需重新上传',
  complete: '已完成',
  canceled: '已取消',
  failed: '失败',
  conflict: '目标目录已有同名项目',
};

interface TransferItem {
  id: string;
  label: string;
  direction: '上传' | '下载';
  status: UploadTaskStatus | DownloadTask['status'];
  transferred: number;
  total: number | null;
  bytesPerSecond?: number;
  hashingBytes?: number;
  instant?: boolean;
  error?: string;
  onPause?: () => void;
  onResume?: () => void;
  onRestart?: () => void;
  onCancel: () => void;
  onRetry: (keepBoth?: boolean) => void;
  onRemove: () => void;
}

function TransferRow({ item }: { item: TransferItem }) {
  const transferring = item.status === 'uploading' || item.status === 'downloading';
  const hashing =
    item.status === 'uploading' && item.hashingBytes !== undefined && item.transferred === 0;
  const showProgress = transferring || item.status === 'verifying' || item.status === 'paused';
  const progressPercent = hashing
    ? computeTransferProgressPercent(item.hashingBytes ?? 0, item.total, 'uploading')
    : computeTransferProgressPercent(item.transferred, item.total, item.status);
  const statusText =
    item.status === 'complete' && item.instant
      ? '秒传完成'
      : hashing
        ? '校验指纹中'
        : statusLabel[item.status];

  return (
    <li className="space-y-1.5 py-3" data-testid={`transfer-row-${item.id}`} data-status={item.status}>
      <div className="flex min-w-0 items-center justify-between gap-2">
        <span className="min-w-0 truncate text-control font-medium" title={item.label}>
          {item.label}
        </span>
        <span className="shrink-0 text-caption text-muted-foreground">
          {item.direction} · {statusText}
        </span>
      </div>
      {showProgress && (
        <Progress
          aria-label={`${item.label} ${item.direction}进度`}
          value={progressPercent}
          className="h-1.5 w-full"
        />
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="tabular text-caption text-muted-foreground">
          {item.status === 'verifying'
            ? '正在合并并校验文件完整性…'
            : hashing
              ? `正在计算文件指纹… ${formatBytes(item.hashingBytes ?? 0)}${item.total !== null ? ` / ${formatBytes(item.total)}` : ''}`
              : item.status === 'complete' && item.instant
                ? `已命中相同内容指纹，免流秒传${item.total !== null ? ` · ${formatBytes(item.total)}` : ''}`
                : (
                  <>
                    {formatBytes(item.transferred)}
                    {item.total !== null && ` / ${formatBytes(item.total)}`}
                    {!!item.bytesPerSecond && transferring && ` · ${formatBytes(item.bytesPerSecond)}/秒`}
                  </>
                )}
        </span>
        <div className="flex flex-wrap items-center gap-1">
          {item.onPause && (item.status === 'uploading' || item.status === 'queued') && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid={`transfer-pause-${item.id}`}
              onClick={item.onPause}
            >
              暂停
            </Button>
          )}
          {item.onResume && item.status === 'paused' && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid={`transfer-resume-${item.id}`}
              onClick={item.onResume}
            >
              继续
            </Button>
          )}
          {item.onRestart && item.status === 'restartRequired' && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid={`transfer-restart-${item.id}`}
              onClick={item.onRestart}
            >
              重新上传
            </Button>
          )}
          {(transferring ||
            item.status === 'queued' ||
            item.status === 'waiting' ||
            item.status === 'verifying' ||
            item.status === 'paused' ||
            item.status === 'conflict') && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid={`transfer-cancel-${item.id}`}
              onClick={item.onCancel}
            >
              {item.status === 'conflict' ? '跳过' : '取消'}
            </Button>
          )}
          {(item.status === 'failed' || item.status === 'canceled') && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid={`transfer-retry-${item.id}`}
              onClick={() => item.onRetry()}
            >
              重试
            </Button>
          )}
          {item.status === 'conflict' && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid={`transfer-keep-both-${item.id}`}
              onClick={() => item.onRetry(true)}
            >
              保留两者
            </Button>
          )}
          {(item.status === 'failed' ||
            item.status === 'canceled' ||
            item.status === 'complete' ||
            item.status === 'restartRequired') && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid={`transfer-remove-${item.id}`}
              onClick={item.onRemove}
            >
              移除
            </Button>
          )}
        </div>
      </div>
      {item.error && (item.status === 'failed' || item.status === 'restartRequired') && (
        <p className="text-caption text-danger">{item.error}</p>
      )}
    </li>
  );
}

export function TransferDialog({
  open,
  onOpenChange,
  uploads,
  downloads,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  uploads: {
    tasks: UploadTask[];
    pause?: (task: UploadTask) => void;
    resume?: (task: UploadTask) => void;
    restart?: (task: UploadTask) => void;
    cancel: (task: UploadTask) => void;
    retry: (task: UploadTask, keepBoth?: boolean) => void;
    remove: (task: UploadTask) => void;
    clearFinished: () => void;
  };
  downloads: {
    tasks: DownloadTask[];
    cancel: (task: DownloadTask) => void;
    retry: (task: DownloadTask) => void;
    remove: (task: DownloadTask) => void;
    clearFinished: () => void;
  };
}) {
  const items: TransferItem[] = [
    ...uploads.tasks.map(
      (task): TransferItem => ({
        ...task,
        direction: '上传',
        total: task.sizeBytes,
        transferred: task.uploadedBytes,
        onPause: uploads.pause ? () => uploads.pause!(task) : undefined,
        onResume: uploads.resume ? () => uploads.resume!(task) : undefined,
        onRestart: uploads.restart ? () => uploads.restart!(task) : undefined,
        onCancel: () => uploads.cancel(task),
        onRetry: (keepBoth) => uploads.retry(task, keepBoth),
        onRemove: () => uploads.remove(task),
      })
    ),
    ...downloads.tasks.map(
      (task): TransferItem => ({
        ...task,
        direction: '下载',
        onCancel: () => downloads.cancel(task),
        onRetry: () => downloads.retry(task),
        onRemove: () => downloads.remove(task),
      })
    ),
  ];

  const pending = items.filter((task) =>
    ['queued', 'waiting', 'downloading', 'uploading', 'verifying'].includes(task.status)
  ).length;
  const paused = items.filter((task) => task.status === 'paused').length;
  const needsAttention = items.filter(
    (task) => task.status === 'failed' || task.status === 'conflict' || task.status === 'restartRequired'
  ).length;
  const completed = items.filter((task) => task.status === 'complete').length;

  const summaryParts = [
    pending ? `${pending} 项正在传输或排队` : null,
    paused ? `${paused} 项已暂停` : null,
    needsAttention ? `${needsAttention} 项需要处理` : null,
    completed ? `${completed} 项已完成` : null,
  ].filter(Boolean);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-lg">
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
              {items.map((item) => (
                <TransferRow key={item.id} item={item} />
              ))}
            </ul>
          </ScrollArea>
        )}
        {items.some((item) => item.status === 'complete' || item.status === 'canceled') && (
          <Button
            type="button"
            variant="outline"
            className="justify-self-end"
            onClick={() => {
              uploads.clearFinished();
              downloads.clearFinished();
            }}
          >
            清理已结束
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
