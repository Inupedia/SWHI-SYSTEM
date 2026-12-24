import { useEffect, useRef, type MouseEvent } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  Button,
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
  DropdownMenuItem,
  DropdownMenuSeparator,
  Empty,
  FeedbackModal,
  Input,
  MiddleTruncate,
  PageToolbar,
  ScrollArea,
  SelectControl,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  ToneBadge,
  ToolbarGroup,
  ToolbarOverflowMenu,
  useConfirm,
} from '@swhi/system-ui';
import { Eye, FolderOpen, Laptop, Upload } from '@swhi/system-ui/icons';
import { formatBytes } from '../../file-handlers';
import { resolveRovingTabStopId } from '../../hooks/useFilesShortcuts';
import {
  requestLocalDirectoryPermission,
  type LocalEntry,
  type LocalMountState,
} from '../../local-fs';
import { FileGlyph } from '../browser/FileGlyph';
import { FilesLoadingSkeleton } from '../browser/FilesLoadingSkeleton';
import type { LocalPermissionStatus } from './useLocalLocations';

export interface LocalLocationsViewProps {
  directoryMode: 'native' | 'embedded' | 'compatibility';
  showDirectoryFallback: boolean;
  mounts: LocalMountState[];
  mount?: LocalMountState;
  permissions: Record<string, LocalPermissionStatus>;
  entries: LocalEntry[];
  loading?: boolean;
  listingError?: string;
  requiresPermission?: boolean;
  selectedIds: string[];
  activeId?: string | null;
  focusNonce?: number;
  onSelectMount: (mountId?: string) => void;
  onConnectDirectory: () => void;
  onPickFallback: () => void;
  onRefresh: () => void;
  onRemoveMount: (mount: LocalMountState) => void;
  onSelectEntry: (entry: LocalEntry, event: MouseEvent) => void;
  onClearSelection?: () => void;
  onOpenEntry: (entry: LocalEntry) => void;
  onUploadLocalFiles?: (files: File[]) => void;
  onNotify: (message: string) => void;
}

function mountStatusLabel(mount: LocalMountState, permission?: LocalPermissionStatus): { label: string; tone: 'success' | 'neutral' | 'danger' } {
  if (mount.mode === 'snapshot') return { label: '本次选择 · 只读', tone: 'neutral' };
  if (permission === 'granted') return { label: '已授权 · 只读', tone: 'success' };
  return { label: '需要重新授权', tone: 'danger' };
}

function formatLocalDate(updatedAt: string): string {
  if (!updatedAt) return '—';
  const parsed = new Date(updatedAt);
  return Number.isNaN(parsed.getTime()) ? '—' : parsed.toLocaleDateString('zh-CN');
}

function focusLocalEntryElement(id: string): boolean {
  if (typeof document === 'undefined') return false;
  const element = document.getElementById(`local-node-${id}`);
  if (!element) return false;
  element.focus({ preventScroll: true });
  return true;
}

export function LocalLocationsView({
  directoryMode,
  showDirectoryFallback,
  mounts,
  mount,
  permissions,
  entries,
  loading,
  listingError,
  requiresPermission,
  selectedIds,
  activeId,
  focusNonce = 0,
  onSelectMount,
  onConnectDirectory,
  onPickFallback,
  onRefresh,
  onRemoveMount,
  onSelectEntry,
  onClearSelection,
  onOpenEntry,
  onUploadLocalFiles,
  onNotify,
}: LocalLocationsViewProps) {
  const confirm = useConfirm();
  const handleRemoveMount = async (target: LocalMountState) => {
    const ok = await confirm({
      title: `移除本地位置「${target.rootName}」？`,
      description: '仅从本应用列表中移除授权引用，不会删除您电脑上的原始文件。',
      confirmLabel: '确认移除',
      tone: 'danger',
    });
    if (ok) onRemoveMount(target);
  };
  const scrollRef = useRef<HTMLDivElement>(null);
  const pendingFocusIdRef = useRef<string | null>(null);
  const lastFocusNonceRef = useRef<number>(focusNonce);
  const rovingTabStopId = resolveRovingTabStopId(entries, activeId);

  const virtualizer = useVirtualizer({
    count: entries.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 44,
    initialRect: { width: 960, height: 480 },
    overscan: 8,
    useFlushSync: false,
  });

  useEffect(() => {
    if (pendingFocusIdRef.current && pendingFocusIdRef.current !== activeId) {
      pendingFocusIdRef.current = null;
    }
    const viewport = scrollRef.current;
    if (!activeId || !viewport) return;
    const index = entries.findIndex((item) => item.id === activeId);
    if (index >= 0) virtualizer.scrollToIndex(index, { align: 'auto' });
  }, [activeId, entries, virtualizer]);

  useEffect(() => {
    if (focusNonce === lastFocusNonceRef.current) return;
    lastFocusNonceRef.current = focusNonce;
    if (!activeId) return;

    const index = entries.findIndex((item) => item.id === activeId);
    if (index >= 0) virtualizer.scrollToIndex(index, { align: 'auto' });
    if (focusLocalEntryElement(activeId)) {
      pendingFocusIdRef.current = null;
    } else {
      pendingFocusIdRef.current = activeId;
    }
  }, [activeId, entries, focusNonce, virtualizer]);

  useEffect(() => {
    const pendingId = pendingFocusIdRef.current;
    if (!pendingId) return;
    if (focusLocalEntryElement(pendingId)) {
      pendingFocusIdRef.current = null;
    }
  });

  const virtualRows = virtualizer.getVirtualItems();
  const end = virtualRows.at(-1)?.end ?? 0;

  const reauthorize = (target: LocalMountState) => {
    void requestLocalDirectoryPermission(target)
      .then((allowed) => {
        if (allowed) {
          onRefresh();
          onSelectMount(target.id);
        } else {
          onNotify('目录仍需授权');
        }
      })
      .catch(() => onNotify('可使用兼容目录选择重新打开此目录'));
  };

  return (
    <>
      <PageToolbar
        variant="attached"
        collapseBelow={780}
        aria-label="本地位置操作"
        start={
          <SelectControl
            label="本地位置"
            width="wide"
            value={mount?.id ?? ''}
            onChange={(value) => onSelectMount(value || undefined)}
            options={[
              { value: '', label: '本地位置' },
              ...mounts.map((item) => ({
                value: item.id,
                label: `${item.rootName}${item.mode === 'snapshot' ? '（本次选择）' : ''}`,
              })),
            ]}
          />
        }
        end={({ isCompact }) => {
          const hasSecondary = directoryMode === 'native' || mount?.mode === 'native' || Boolean(mount);
          return (
            <ToolbarGroup>
              <Button type="button" variant="outline" onClick={onConnectDirectory}>添加本地目录</Button>
              {!isCompact ? (
                <>
                  {directoryMode === 'native' && (
                    <Button type="button" variant="outline" onClick={onPickFallback}>兼容目录选择</Button>
                  )}
                  {mount?.mode === 'native' && (
                    <Button type="button" variant="ghost" onClick={onRefresh}>刷新目录</Button>
                  )}
                  {mount && (
                    <Button type="button" variant="ghost" onClick={() => void handleRemoveMount(mount)}>移除位置</Button>
                  )}
                </>
              ) : hasSecondary ? (
                <ToolbarOverflowMenu label="更多本地位置操作">
                  {directoryMode === 'native' && (
                    <DropdownMenuItem onSelect={onPickFallback}>兼容目录选择</DropdownMenuItem>
                  )}
                  {mount?.mode === 'native' && (
                    <DropdownMenuItem onSelect={onRefresh}>刷新目录</DropdownMenuItem>
                  )}
                  {mount && (
                    <>
                      {(directoryMode === 'native' || mount.mode === 'native') && <DropdownMenuSeparator />}
                      <DropdownMenuItem onSelect={() => void handleRemoveMount(mount)}>移除位置</DropdownMenuItem>
                    </>
                  )}
                </ToolbarOverflowMenu>
              ) : null}
            </ToolbarGroup>
          );
        }}
      />

      <FeedbackModal
        open={Boolean(listingError)}
        tone="error"
        title="无法读取本地目录"
        message={listingError ?? ''}
        testId="files-local-error-dialog"
        retryLabel={mount && requiresPermission && directoryMode === 'native' ? '重新授权' : undefined}
        onRetry={mount && requiresPermission && directoryMode === 'native' ? () => void reauthorize(mount) : undefined}
      />

      {directoryMode === 'embedded' && (
        <label className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2 text-supporting text-muted-foreground">
          持久授权请在独立标签页打开
          <Input
            aria-label="Files 独立标签页地址"
            readOnly
            value={new URL('/local', window.location.origin).href}
            onFocus={(event) => event.currentTarget.select()}
            className="min-w-48 max-w-full flex-1"
          />
        </label>
      )}

      {!mount ? (
        mounts.length > 0 ? (
          <ScrollArea className="min-h-0 flex-1" contentClassName="flex flex-col gap-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-detail-title font-semibold text-foreground">已添加的本地位置</h2>
                <p className="text-supporting text-muted-foreground">
                  仅读取已授权目录，原件保留在本地。
                </p>
              </div>
              <Button type="button" size="md" data-testid="btn-authorize-local-dir" onClick={onConnectDirectory}>
                <FolderOpen className="size-4" />
                {directoryMode === 'native' ? '添加本地文件夹' : '选择本地目录（兼容模式）'}
              </Button>
            </div>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {mounts.map((item) => {
                const badge = mountStatusLabel(item, permissions[item.id]);
                const needsReauth = item.mode === 'native' && permissions[item.id] !== 'granted' && directoryMode === 'native';
                return (
                  <li key={item.id} className="flex flex-col justify-between gap-3 rounded-lg border border-border bg-card p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <FolderOpen className="size-5 shrink-0 text-primary" />
                        <MiddleTruncate text={item.rootName} className="font-medium text-foreground" />
                      </div>
                      <ToneBadge tone={badge.tone}>{badge.label}</ToneBadge>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {needsReauth ? (
                        <Button type="button" size="md" onClick={() => reauthorize(item)}>重新授权</Button>
                      ) : (
                        <Button type="button" size="md" variant="outline" onClick={() => onSelectMount(item.id)}>打开目录</Button>
                      )}
                      <Button type="button" size="md" variant="ghost" onClick={() => onRemoveMount(item)}>移除</Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </ScrollArea>
        ) : (
          <div className="mx-auto my-12 flex max-w-lg flex-col items-center rounded-lg border border-border bg-surface-secondary/50 p-8 text-center">
            <div className="mb-4 grid size-12 place-items-center rounded-lg bg-accent text-accent-foreground">
              <Laptop className="size-6" />
            </div>
            <h2 className="text-detail-title font-semibold text-foreground">
              访问本地电脑文件夹
            </h2>
            <p className="mt-2 text-body leading-relaxed text-muted-foreground">
              仅读取您主动授权的本地目录，支持直接快速预览常见文档与图片，
              <strong className="font-medium text-foreground">原件保留在本地，不会自动上传</strong>。
            </p>
            <Button
              type="button"
              data-testid="btn-authorize-local-dir"
              onClick={onConnectDirectory}
              className="mt-5"
            >
              <FolderOpen className="size-4" />
              {directoryMode === 'native' ? '授权打开本地目录' : '选择本地目录（兼容模式）'}
            </Button>
            {directoryMode === 'native' && (
              <Button
                type="button"
                variant="outline"
                className="mt-2"
                autoFocus={showDirectoryFallback}
                onClick={onPickFallback}
              >
                选择目录（兼容模式）
              </Button>
            )}
            {directoryMode !== 'native' && (
              <p className="mt-3 text-supporting text-muted-foreground">兼容模式仅在本次打开期间保留所选目录。</p>
            )}
          </div>
        )
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex shrink-0 items-center justify-between border-b border-border/70 bg-surface-secondary/60 px-4 py-2 text-supporting">
            <span className="text-muted-foreground">
              本地目录 <strong className="font-medium text-foreground">{mount.rootName}</strong>（
              {mount.mode === 'native' ? '已授权 · 只读' : '本次选择 · 只读'} · 原件保留在本地）
            </span>
            <Button
              type="button"
              variant="link"
              size="md"
              onClick={onConnectDirectory}
            >
              更换目录
            </Button>
          </div>
          {loading && entries.length === 0 ? (
            <FilesLoadingSkeleton mode="list" />
          ) : entries.length === 0 && !listingError ? (
            <Empty fill title="当前目录为空" detail="该本地目录下没有匹配的文件或子文件夹" />
          ) : (
            <ScrollArea
              axis="both"
              scrollHeader="[data-slot=table] > thead"
              data-files-browser="true"
              className="min-h-0 flex-1"
              viewportProps={{
                ref: scrollRef,
                className: 'overscroll-contain',
                onClick: (event) => {
                  if (!onClearSelection || selectedIds.length === 0) return;
                  const target = event.target as HTMLElement | null;
                  if (!target?.closest('[data-local-item="true"], button, a, input, thead')) {
                    onClearSelection();
                  }
                },
              }}
            >
              <Table containerProps={null} aria-label="本地文件列表" aria-rowcount={entries.length + 1}>
                <TableHeader>
                  <TableRow>
                    <TableHead>名称</TableHead>
                    <TableHead className="w-28">来源</TableHead>
                    <TableHead className="w-28">大小</TableHead>
                    <TableHead className="w-40">修改时间</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {!!virtualRows[0]?.start && (
                    <TableRow aria-hidden="true">
                      <TableCell colSpan={4} className="border-0 p-0" style={{ height: virtualRows[0].start }} />
                    </TableRow>
                  )}
                  {virtualRows.map((row) => {
                    const entry = entries[row.index]!;
                    const isSelected = selectedIds.includes(entry.id);
                    const isRoving = entry.id === rovingTabStopId;
                    const uploadableFiles = isSelected
                      ? entries.flatMap((item) =>
                          selectedIds.includes(item.id) && item.file ? [item.file] : []
                        )
                      : entry.file
                        ? [entry.file]
                        : [];
                    return (
                      <ContextMenu key={entry.id}>
                        <ContextMenuTrigger asChild>
                          <TableRow
                            id={`local-node-${entry.id}`}
                            data-node-id={entry.id}
                            data-local-item="true"
                            data-index={row.index}
                            ref={virtualizer.measureElement}
                            tabIndex={isRoving ? 0 : -1}
                            aria-selected={isSelected}
                            data-state={isSelected ? 'selected' : undefined}
                            onClick={(event) => {
                              event.stopPropagation();
                              onSelectEntry(entry, event);
                            }}
                            onDoubleClick={() => onOpenEntry(entry)}
                            className="h-11 cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                          >
                            <TableCell className="max-w-0 font-medium">
                              <div className="flex min-w-0 items-center gap-2.5">
                                <FileGlyph kind={entry.kind} extension={entry.extension} className="shrink-0" />
                                <MiddleTruncate text={entry.name} className="min-w-0" />
                              </div>
                            </TableCell>
                            <TableCell className="text-muted-foreground">本地</TableCell>
                            <TableCell className="tabular font-mono text-supporting text-muted-foreground">
                              {entry.kind === 'folder' ? '—' : formatBytes(entry.sizeBytes)}
                            </TableCell>
                            <TableCell className="tabular text-supporting text-muted-foreground">
                              {formatLocalDate(entry.updatedAt)}
                            </TableCell>
                          </TableRow>
                        </ContextMenuTrigger>
                        <ContextMenuContent className="w-52">
                          <ContextMenuItem onSelect={() => onOpenEntry(entry)} className="gap-2">
                            <Eye className="size-4" />
                            {entry.kind === 'folder' ? '打开文件夹' : '快速预览'}
                          </ContextMenuItem>
                          {onUploadLocalFiles && uploadableFiles.length > 0 && (
                            <ContextMenuItem
                              onSelect={() => onUploadLocalFiles(uploadableFiles)}
                              className="gap-2"
                            >
                              <Upload className="size-4" />
                              {uploadableFiles.length > 1
                                ? `上传所选 ${uploadableFiles.length} 个本地文件…`
                                : '上传到企业空间…'}
                            </ContextMenuItem>
                          )}
                        </ContextMenuContent>
                      </ContextMenu>
                    );
                  })}
                  {end < virtualizer.getTotalSize() && (
                    <TableRow aria-hidden="true">
                      <TableCell colSpan={4} className="border-0 p-0" style={{ height: virtualizer.getTotalSize() - end }} />
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </ScrollArea>
          )}
        </div>
      )}
    </>
  );
}
