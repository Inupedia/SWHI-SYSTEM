import { useState } from 'react';
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, ScrollArea } from '@swhi/system-ui';
import { SelectControl } from '@swhi/system-ui/patterns';
import type { StorageLocation } from '@swhi/system-contracts';
import { useDirectoryListing } from '../navigator/useDirectoryListing';

export interface FileDestination {
  locationId: string;
  parentId: string | null;
}

export function DestinationDialog({
  locations, suggested, count, onClose, onMove, action = 'move',
}: {
  locations: StorageLocation[];
  action?: 'move' | 'upload';
  suggested?: string;
  count: number;
  onClose: () => void;
  onMove: (destination: FileDestination) => Promise<void>;
}) {
  const uploading = action === 'upload';
  const writable = locations.filter((location) => location.canCreate);
  const [locationId, setLocationId] = useState(
    writable.find((location) => location.id === suggested)?.id ?? writable[0]?.id ?? ''
  );
  const [parentId, setParentId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { listing, error, loading, loadNext } = useDirectoryListing(
    locationId ? { view: 'browse', locationId, parentId, pageSize: 80, foldersOnly: true } : null
  );

  const chooseDestination = async () => {
    setBusy(true);
    try {
      await onMove({ locationId, parentId });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{uploading ? '上传' : '移动'} {count} 个项目</DialogTitle>
          <DialogDescription>{uploading ? '将选中的本地文件上传到企业空间。' : '选择可写目录。跨空间移动会撤销原有直接共享。'}</DialogDescription>
        </DialogHeader>
        {writable.length ? (
          <>
            <SelectControl
              label="目标空间"
              value={locationId}
              disabled={busy}
              onChange={(value) => { setLocationId(value); setParentId(null); }}
              options={writable.map((location) => ({ value: location.id, label: location.name }))}
            />
            <nav aria-label="目标目录" className="flex flex-wrap gap-1">
              {listing?.breadcrumbs.map((crumb) => (
                <Button key={crumb.id ?? locationId} type="button" variant="ghost" size="sm" disabled={busy}
                  onClick={() => setParentId(crumb.id)}>{crumb.name}</Button>
              ))}
            </nav>
            <ScrollArea className="max-h-56">
              {listing?.items.filter((node) => node.capabilities.includes('createChild')).map((folder) => (
                <Button key={folder.id} type="button" variant="ghost" disabled={busy} className="flex w-full justify-start"
                  onClick={() => setParentId(folder.id)}>{folder.name}</Button>
              ))}
              {loadNext && <Button type="button" variant="ghost" size="sm" disabled={loading || busy} onClick={() => void loadNext()}>加载更多目录</Button>}
              {error && <p role="alert" className="text-control text-danger">{error}</p>}
            </ScrollArea>
          </>
        ) : <p className="text-control text-muted-foreground">没有可写空间。</p>}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>取消</Button>
          <Button type="button" disabled={busy || loading || !listing?.canCreate} onClick={() => void chooseDestination()}>{uploading ? '上传到这里' : '移到这里'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
