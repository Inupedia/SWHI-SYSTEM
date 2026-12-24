import { useMemo, useState } from 'react';
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FeedbackModal, ScrollArea, SelectControl } from '@swhi/system-ui';
import type { FileNode, StorageLocation } from '@swhi/system-contracts';
import { useDirectoryListing } from '../navigator/useDirectoryListing';
import type { TransferResult } from './useFileOperations';

export interface FileDestination {
  locationId: string;
  parentId: string | null;
}

export function isFolderBlockedForMove(folder: Pick<FileNode, 'id' | 'locationId' | 'virtualPath'>, movingItems: FileNode[]): boolean {
  return movingItems.some((item) => {
    if (item.id === folder.id) return true;
    return (
      item.kind === 'folder' &&
      item.locationId === folder.locationId &&
      folder.virtualPath.startsWith(`${item.virtualPath}/`)
    );
  });
}

export function DestinationDialog({
  locations, suggested, count, movingItems = [], onClose, onMove, action = 'move',
}: {
  locations: StorageLocation[];
  action?: 'move' | 'upload';
  suggested?: string;
  count: number;
  movingItems?: FileNode[];
  onClose: () => void;
  onMove: (destination: FileDestination, destinationPath?: string) => Promise<TransferResult | void>;
}) {
  const uploading = action === 'upload';
  const writable = locations.filter((location) => location.canCreate);
  const [locationId, setLocationId] = useState(
    writable.find((location) => location.id === suggested)?.id ?? writable[0]?.id ?? ''
  );
  const [parentId, setParentId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const { listing, error, loading, loadNext } = useDirectoryListing(
    locationId ? { view: 'browse', locationId, parentId, pageSize: 80, foldersOnly: true } : null
  );

  const currentVirtualPath = useMemo(() => {
    if (!listing?.breadcrumbs.length) return '';
    const parts = listing.breadcrumbs.slice(1).map((c) => c.name);
    return parts.length ? `/${parts.join('/')}` : '';
  }, [listing?.breadcrumbs]);

  const alreadyInDestination = useMemo(() => {
    if (uploading || !movingItems.length) return false;
    return movingItems.every((item) => item.locationId === locationId && item.parentId === parentId);
  }, [locationId, movingItems, parentId, uploading]);

  const destinationIsSelfOrDescendant = useMemo(() => {
    if (uploading || !movingItems.length || !parentId) return false;
    return movingItems.some(
      (item) =>
        item.id === parentId ||
        (item.kind === 'folder' &&
          item.locationId === locationId &&
          Boolean(currentVirtualPath) &&
          currentVirtualPath.startsWith(`${item.virtualPath}/`))
    );
  }, [currentVirtualPath, locationId, movingItems, parentId, uploading]);

  const chooseDestination = async () => {
    setBusy(true);
    setSubmitError('');
    try {
      const result = await onMove({ locationId, parentId }, currentVirtualPath || undefined);
      if (result && result.completed === 0 && result.duplicateCount === 0 && result.failed.length > 0) {
        setSubmitError(result.failed[0] ?? '操作失败，请更换目标目录重试');
        return;
      }
      onClose();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : '操作失败，请重试');
    } finally {
      setBusy(false);
    }
  };

  const writableFolders = listing?.items.filter((node) => node.capabilities.includes('createChild')) ?? [];

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent
        className="sm:max-w-md"
        hideCloseButton={busy}
        footer={
          <DialogFooter>
            <Button
              type="button"
              disabled={busy || loading || !listing?.canCreate || alreadyInDestination || destinationIsSelfOrDescendant}
              onClick={() => void chooseDestination()}
            >
              {busy ? (uploading ? '正在加入上传…' : '正在移动…') : uploading ? '上传到这里' : '移到这里'}
            </Button>
          </DialogFooter>
        }
      >
        <DialogHeader>
          <DialogTitle>{uploading ? '上传到企业空间' : '移动到'}</DialogTitle>
          <DialogDescription className="truncate">
            {movingItems.length === 1 ? movingItems[0]!.name : `共 ${count} 项`}
          </DialogDescription>
        </DialogHeader>
        {writable.length ? (
          <>
            <SelectControl
              label="目标空间"
              value={locationId}
              disabled={busy}
              onChange={(value) => { setLocationId(value); setParentId(null); setSubmitError(''); }}
              options={writable.map((location) => ({ value: location.id, label: location.name }))}
            />
            <nav aria-label="目标目录" className="flex flex-wrap gap-1">
              {listing?.breadcrumbs.map((crumb) => (
                <Button key={crumb.id ?? locationId} type="button" variant="ghost" size="sm" disabled={busy}
                  onClick={() => { setParentId(crumb.id); setSubmitError(''); }}>{crumb.name}</Button>
              ))}
            </nav>
            <ScrollArea className="max-h-56">
              {writableFolders.map((folder) => {
                const blocked = !uploading && isFolderBlockedForMove(folder, movingItems);
                return (
                  <Button
                    key={folder.id}
                    type="button"
                    variant="ghost"
                    disabled={busy || blocked}
                    tooltip={blocked ? '不能移动到待移动文件夹自身或其子目录' : undefined}
                    className="flex w-full justify-start"
                    onClick={() => { setParentId(folder.id); setSubmitError(''); }}
                  >
                    <span className="truncate">{folder.name}</span>
                    {blocked && <span className="ms-auto shrink-0 text-caption text-muted-foreground">不可选</span>}
                  </Button>
                );
              })}
              {!loading && writableFolders.length === 0 && !error && (
                <p className="px-2 py-3 text-caption text-muted-foreground">当前目录下暂无可进入的子文件夹</p>
              )}
              {loadNext && <Button type="button" variant="ghost" size="sm" disabled={loading || busy} onClick={() => void loadNext()}>加载更多目录</Button>}
            </ScrollArea>
            {alreadyInDestination && (
              <p className="text-caption text-muted-foreground">所选项目已在当前目录中，请选择其他目录。</p>
            )}
            <FeedbackModal
              open={Boolean(error)}
              resetKey={error}
              tone="error"
              title="读取目标目录失败"
              message={error ?? ''}
            />
            <FeedbackModal
              open={Boolean(submitError)}
              resetKey={submitError}
              tone="error"
              title={uploading ? '选择上传目录失败' : '移动文件失败'}
              message={submitError}
              onDismiss={() => setSubmitError('')}
            />
          </>
        ) : <p className="text-control text-muted-foreground">没有可写空间。</p>}
      </DialogContent>
    </Dialog>
  );
}
