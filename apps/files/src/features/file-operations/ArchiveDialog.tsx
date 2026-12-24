import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FeedbackModal, Input } from '@swhi/system-ui';
import { FileApiError, organizeArchive, type ArchiveAction } from '../../api';
import type { FileDestination } from './DestinationDialog';

export function ArchiveDialog({ action, destination, suggestedName, onClose, onComplete }: {
  action: ArchiveAction;
  destination: FileDestination;
  suggestedName: string;
  onClose: () => void;
  onComplete: (nodeId: string) => void;
}) {
  const [name, setName] = useState(suggestedName);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [duplicate, setDuplicate] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const saving = action.kind === 'compress';
  const title = saving ? '压缩为 ZIP' : '解压 ZIP';

  const submit = async (keepBoth = false) => {
    if (pending.current || !name.trim()) return;
    let chosen = name.trim();
    if (saving && !/\.zip$/i.test(chosen)) chosen += '.zip';
    if (chosen.length > 200 || chosen === '.' || chosen === '..' || /[/\\]/.test(chosen)) {
      setMessage('请输入有效名称，最多 200 个字符');
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setMessage('');
    setDuplicate(false);
    try {
      const { nodeId } = await organizeArchive(action, { ...destination, name: chosen, conflict: keepBoth ? 'keepBoth' : 'fail' }, controller.signal);
      if (!controller.signal.aborted) onComplete(nodeId);
    } catch (error) {
      if (!controller.signal.aborted) {
        setDuplicate(error instanceof FileApiError && error.code === 'DUPLICATE_NAME');
        setMessage(error instanceof Error ? error.message : '归档操作失败');
      }
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-md" hideCloseButton={busy}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="truncate">
            {saving ? `共 ${action.ids.length} 项` : suggestedName}
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(event: FormEvent) => { event.preventDefault(); void submit(); }}>
          <label className="grid gap-2 text-control" htmlFor="files-archive-name">
            {saving ? 'ZIP 文件名' : '解压文件夹名称'}
            <Input id="files-archive-name" value={name} maxLength={200} autoFocus disabled={busy} onChange={(event) => {
              setName(event.target.value);
              setDuplicate(false);
              setMessage('');
            }} />
          </label>
          {busy && <div role="status" className="text-control text-muted-foreground">{saving ? '正在压缩…' : '正在解压…'}</div>}
          <FeedbackModal
            open={Boolean(message)}
            resetKey={message}
            tone="error"
            title={saving ? '压缩文件失败' : '解压文件失败'}
            message={message}
            onDismiss={() => setMessage('')}
          />
          <DialogFooter>
            {duplicate && <Button type="button" variant="outline" onClick={() => void submit(true)}>保留两者</Button>}
            <Button type="submit" disabled={busy || !name.trim()}>{saving ? '压缩' : '解压'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
