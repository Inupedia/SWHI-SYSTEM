import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@swhi/system-ui';
import { formatBytes } from '../../file-handlers';
import type { UploadTask } from './useUploads';

const statusLabel: Record<UploadTask['status'], string> = {
  queued: '等待上传',
  uploading: '上传中',
  complete: '已完成',
  canceled: '已取消',
  failed: '失败',
  conflict: '目标目录已有同名项目',
};

export function TransferDialog({
  open, onOpenChange, tasks, onCancel, onRetry, onClear,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tasks: UploadTask[];
  onCancel: (task: UploadTask) => void;
  onRetry: (task: UploadTask, keepBoth?: boolean) => void;
  onClear: () => void;
}) {
  const pending = tasks.filter((task) => task.status === 'queued' || task.status === 'uploading').length;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>文件传输</DialogTitle>
          <DialogDescription>{pending ? `${pending} 项待完成，最多同时上传 2 个文件` : '没有正在进行的上传'}</DialogDescription>
        </DialogHeader>
        <ul className="max-h-[55vh] divide-y overflow-y-auto">
          {tasks.map((item) => (
            <li key={item.id} className="space-y-1 py-3">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-sm font-medium">{[...item.directories, item.file.name].join('/')}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{statusLabel[item.status]}</span>
              </div>
              {item.status === 'uploading' && (
                <progress className="w-full" aria-label={`${item.file.name} 上传进度`} value={item.uploadedBytes} max={item.file.size || 1} />
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">
                  {formatBytes(item.uploadedBytes)} / {formatBytes(item.file.size)}
                </span>
                <div className="flex gap-1">
                  {(item.status === 'queued' || item.status === 'uploading' || item.status === 'conflict') &&
                    <Button type="button" variant="ghost" size="sm" onClick={() => onCancel(item)}>{item.status === 'conflict' ? '跳过' : '取消'}</Button>}
                  {(item.status === 'failed' || item.status === 'canceled') &&
                    <Button type="button" variant="outline" size="sm" onClick={() => onRetry(item)}>重试</Button>}
                  {item.status === 'conflict' &&
                    <Button type="button" variant="outline" size="sm" onClick={() => onRetry(item, true)}>保留两者</Button>}
                </div>
              </div>
              {item.error && item.status === 'failed' && <p className="text-xs text-danger">{item.error}</p>}
            </li>
          ))}
        </ul>
        {tasks.some((item) => item.status === 'complete' || item.status === 'canceled') &&
          <Button type="button" variant="outline" className="justify-self-end" onClick={onClear}>清理已结束</Button>}
      </DialogContent>
    </Dialog>
  );
}
