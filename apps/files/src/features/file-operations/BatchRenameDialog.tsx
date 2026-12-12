import { useState, type FormEvent } from 'react';
import type { FileNode } from '@swhi/system-contracts';
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Input, ScrollArea } from '@swhi/system-ui';
import { SelectControl } from '@swhi/system-ui/patterns';

export function BatchRenameDialog({ items, onClose, onRename }: {
  items: FileNode[];
  onClose: () => void;
  onRename: (items: { node: FileNode; newName: string }[]) => Promise<void>;
}) {
  const [find, setFind] = useState('');
  const [replace, setReplace] = useState('');
  const [prefix, setPrefix] = useState('');
  const [mode, setMode] = useState<'replace' | 'sequence'>('replace');
  const [busy, setBusy] = useState(false);
  const width = String(items.length).length;

  const targets = items.map((node, index) => {
    const extension = node.kind === 'file' && node.extension ? '.' + node.extension : '';
    const newName = mode === 'replace'
      ? find ? node.name.replaceAll(find, replace).trim() : node.name
      : prefix.trim() ? `${prefix.trim()}${String(index + 1).padStart(width, '0')}${extension}` : node.name;
    return { node, newName };
  }).filter(({ node, newName }) => node.name !== newName);
  const invalid = targets.some(({ newName }) =>
    !newName.length || newName.length > 200 || newName === '.' || newName === '..' || /[/\\]/.test(newName)
  );

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (invalid || !targets.length) return;
    setBusy(true);
    try {
      await onRename(targets);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>批量重命名</DialogTitle>
          <DialogDescription>逐项预览新名称，重名项目需要单独处理。</DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void submit(event)} className="space-y-3">
          <SelectControl
            label="命名方式"
            value={mode}
            onChange={(value) => setMode(value === 'sequence' ? 'sequence' : 'replace')}
            options={[
              { value: 'replace', label: '查找与替换' },
              { value: 'sequence', label: '前缀与序号' },
            ]}
          />
          {mode === 'replace' ? (
            <div className="grid grid-cols-2 gap-2">
              <label className="text-control">查找<Input value={find} onChange={(event) => setFind(event.target.value)} /></label>
              <label className="text-control">替换为<Input value={replace} onChange={(event) => setReplace(event.target.value)} /></label>
            </div>
          ) : <label className="text-control">文件名前缀<Input value={prefix} onChange={(event) => setPrefix(event.target.value)} /></label>}
          <ScrollArea className="max-h-48">
            <ul className="divide-y text-control">
              {targets.map(({ node, newName }) => (
                <li className="flex flex-wrap items-center justify-between gap-1 py-2" key={node.id}>
                  <span className="max-w-[48%] truncate text-muted-foreground">{node.name}</span>
                  <span className="max-w-[48%] truncate">{newName}</span>
                </li>
              ))}
            </ul>
          </ScrollArea>
          {invalid && <p role="alert" className="text-control text-danger">请修正空名称或包含路径分隔符的名称。</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>取消</Button>
            <Button type="submit" disabled={busy || invalid || !targets.length}>重命名 {targets.length} 项</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
