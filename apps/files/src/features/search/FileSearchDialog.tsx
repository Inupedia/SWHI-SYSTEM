import { useState, type FormEvent } from 'react';
import type { StorageLocation } from '@swhi/system-contracts';
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Input } from '@swhi/system-ui';
import type { FileSearchFilters } from '../../api';

export function FileSearchDialog({ locations, initialText, initialFilters, onClose, onApply }: {
  locations: StorageLocation[];
  initialText: string;
  initialFilters?: FileSearchFilters;
  onClose: () => void;
  onApply: (text: string, filters: FileSearchFilters) => void;
}) {
  const [text, setText] = useState(initialText);
  const [filters, setFilters] = useState<FileSearchFilters>(initialFilters ?? {});
  const update = (patch: Partial<FileSearchFilters>) => setFilters((previous) => ({ ...previous, ...patch }));
  const invalidSize = filters.minSize !== undefined && filters.maxSize !== undefined && filters.minSize > filters.maxSize;
  const invalidDate = filters.modifiedFrom && filters.modifiedTo && filters.modifiedFrom > filters.modifiedTo;
  const invalidExtension = filters.extension && !/^[a-z\d]{1,24}$/i.test(filters.extension);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!invalidDate && !invalidSize && !invalidExtension) onApply(text.trim(), filters);
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>高级文件搜索</DialogTitle>
          <DialogDescription>在可访问的位置中查找文件和文件夹。</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <label className="block text-sm">名称或路径
            <Input value={text} onChange={(event) => setText(event.target.value)} maxLength={120} autoFocus />
          </label>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <label>位置
              <select className="block h-9 w-full rounded-md border border-input bg-background" value={filters.locationId ?? ''}
                onChange={(event) => update({ locationId: event.target.value || undefined })}>
                <option value="">全部可访问位置</option>
                {locations.map((location) => <option value={location.id} key={location.id}>{location.name}</option>)}
              </select>
            </label>
            <label>项目类型
              <select className="block h-9 w-full rounded-md border border-input bg-background" value={filters.kind ?? ''}
                onChange={(event) => update({ kind: event.target.value as FileSearchFilters['kind'] || undefined })}>
                <option value="">全部类型</option>
                <option value="file">文件</option>
                <option value="folder">文件夹</option>
              </select>
            </label>
            <label>扩展名 <Input value={filters.extension ?? ''} maxLength={24} placeholder="pdf" onChange={(event) => update({ extension: event.target.value.trim().replace(/^\./, '') })} /></label>
            <label>标签 <Input value={filters.tag ?? ''} maxLength={40} onChange={(event) => update({ tag: event.target.value })} /></label>
            <label>修改起始 <Input type="date" value={filters.modifiedFrom ?? ''} onChange={(event) => update({ modifiedFrom: event.target.value || undefined })} /></label>
            <label>修改截止 <Input type="date" value={filters.modifiedTo ?? ''} onChange={(event) => update({ modifiedTo: event.target.value || undefined })} /></label>
            <label>最小大小（字节）<Input type="number" min={0} step={1} value={filters.minSize ?? ''} onChange={(event) => update({
              minSize: event.target.value ? Number(event.target.value) : undefined,
            })} /></label>
            <label>最大大小（字节）<Input type="number" min={0} step={1} value={filters.maxSize ?? ''} onChange={(event) => update({
              maxSize: event.target.value ? Number(event.target.value) : undefined,
            })} /></label>
            <label>所有者账号 <Input value={filters.owner ?? ''} maxLength={80} onChange={(event) => update({ owner: event.target.value })} /></label>
          </div>
          {(invalidDate || invalidSize || invalidExtension) && <p role="alert" className="text-sm text-danger">请检查日期范围、大小范围和扩展名。</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => { setFilters({}); setText(''); }}>清除筛选</Button>
            <Button type="submit" disabled={Boolean(invalidDate || invalidSize || invalidExtension)}>搜索</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
