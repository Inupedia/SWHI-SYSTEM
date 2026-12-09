import { useState, type FormEvent } from 'react';
import type { StorageLocation } from '@swhi/system-contracts';
import { Button, DatePicker, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Input } from '@swhi/system-ui';
import { SelectControl } from '@swhi/system-ui/patterns';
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
          <label className="block text-control">名称或路径
            <Input value={text} onChange={(event) => setText(event.target.value)} maxLength={120} autoFocus />
          </label>
          <div className="grid grid-cols-2 gap-3 text-control">
            <label>位置
              <SelectControl
                label="位置"
                value={filters.locationId ?? ''}
                onChange={(value) => update({ locationId: value || undefined })}
                options={[
                  { value: '', label: '全部可访问位置' },
                  ...locations.map((location) => ({ value: location.id, label: location.name })),
                ]}
              />
            </label>
            <label>项目类型
              <SelectControl
                label="项目类型"
                value={filters.kind ?? ''}
                onChange={(value) => update({ kind: (value || undefined) as FileSearchFilters['kind'] })}
                options={[
                  { value: '', label: '全部类型' },
                  { value: 'file', label: '文件' },
                  { value: 'folder', label: '文件夹' },
                ]}
              />
            </label>
            <label>扩展名 <Input value={filters.extension ?? ''} maxLength={24} placeholder="pdf" onChange={(event) => update({ extension: event.target.value.trim().replace(/^\./, '') })} /></label>
            <label>标签 <Input value={filters.tag ?? ''} maxLength={40} onChange={(event) => update({ tag: event.target.value })} /></label>
            <label>修改起始
              <DatePicker aria-label="修改起始" value={filters.modifiedFrom ?? ''} onChange={(value) => update({ modifiedFrom: value || undefined })} />
            </label>
            <label>修改截止
              <DatePicker aria-label="修改截止" value={filters.modifiedTo ?? ''} onChange={(value) => update({ modifiedTo: value || undefined })} />
            </label>
            <label>最小大小（字节）<Input type="number" min={0} step={1} value={filters.minSize ?? ''} onChange={(event) => update({
              minSize: event.target.value ? Number(event.target.value) : undefined,
            })} /></label>
            <label>最大大小（字节）<Input type="number" min={0} step={1} value={filters.maxSize ?? ''} onChange={(event) => update({
              maxSize: event.target.value ? Number(event.target.value) : undefined,
            })} /></label>
            <label>所有者账号 <Input value={filters.owner ?? ''} maxLength={80} onChange={(event) => update({ owner: event.target.value })} /></label>
          </div>
          {(invalidDate || invalidSize || invalidExtension) && <p role="alert" className="text-control text-danger">请检查日期范围、大小范围和扩展名。</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => { setFilters({}); setText(''); }}>清除筛选</Button>
            <Button type="submit" disabled={Boolean(invalidDate || invalidSize || invalidExtension)}>搜索</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
