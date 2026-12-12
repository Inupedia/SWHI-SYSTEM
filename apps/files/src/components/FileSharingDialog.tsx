import { useEffect, useState, type FormEvent } from 'react';
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Input, ScrollArea } from '@swhi/system-ui';
import { SelectControl } from '@swhi/system-ui/patterns';
import type { FileNode } from '@swhi/system-contracts';
import { fetchFileSharing, revokeNodeShare, shareNode, type FileSharing } from '../api';

export function FileSharingDialog({ node, onClose }: { node: FileNode; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('');
  const [sharing, setSharing] = useState<FileSharing>();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void fetchFileSharing(node.id, query, controller.signal).then((data) => {
        if (controller.signal.aborted) return;
        setSharing(data);
      }).catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setSharing(undefined);
        setError(err instanceof Error ? err.message : '读取共享权限失败');
      }).finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    }, query ? 200 : 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [node.id, query, revision]);

  const save = async (action: () => Promise<void>) => {
    setSaving(true);
    setError('');
    try {
      await action();
      setSelected('');
      setLoading(true);
      setRevision((current) => current + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : '更新共享权限失败');
    } finally {
      setSaving(false);
    }
  };

  const grant = (event: FormEvent) => {
    event.preventDefault();
    if (selected) void save(() => shareNode(node.id, selected));
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>共享「{node.name}」</DialogTitle>
          <DialogDescription>向已登录过 Files 的同事授予此文件的只读访问权限。</DialogDescription>
        </DialogHeader>
        {error && <p role="alert" className="text-control text-danger">{error}</p>}
        {loading && <p role="status" className="text-control text-muted-foreground">正在查询共享权限…</p>}
        {sharing && (
          <>
            <form onSubmit={grant} className="space-y-2">
              <Input
                type="search" aria-label="搜索同事" maxLength={80} placeholder="按姓名或登录名搜索"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setSelected('');
                  setLoading(true);
                  setError('');
                }}
              />
              <div className="flex gap-2">
                <SelectControl
                  label="共享接收人"
                  value={selected}
                  disabled={loading || saving}
                  className="min-w-0 flex-1"
                  onChange={setSelected}
                  options={[
                    { value: '', label: sharing.recipients.length ? '选择接收人' : '没有符合条件的同事' },
                    ...sharing.recipients.map((user) => ({
                      value: user.id,
                      label: `${user.displayName}（${user.login}）`,
                    })),
                  ]}
                />
                <Button type="submit" disabled={!selected || loading || saving}>授予只读权限</Button>
              </div>
            </form>
            {sharing.grants.length > 0 && (
              <ScrollArea className="max-h-52">
                <ul aria-label="共享授权" className="divide-y">
                  {sharing.grants.map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-2 py-2 text-control">
                      <span className="min-w-0 truncate">
                        {item.login} · {item.active ? '只读' : '未生效'} · {item.sharedBy} 授予
                      </span>
                      <Button type="button" variant="ghost" disabled={loading || saving}
                        aria-label={`撤销 ${item.login} 的共享`}
                        onClick={() => void save(() => revokeNodeShare(node.id, item.id))}>
                        撤销
                      </Button>
                    </li>
                  ))}
                </ul>
              </ScrollArea>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
