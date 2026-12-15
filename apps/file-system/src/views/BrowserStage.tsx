import { useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  ColumnMillerView,
  FileGlyph,
  FsEntryTable,
  MasonryPhotoWall,
  type FsEntryActivateEvent,
  type FsViewMode,
} from '@swhi/system-ui';
import type { FsEntry } from '@swhi/file-system-contracts';
import type { CompareMark } from '@swhi/file-system-core';
import {
  formatBytes,
  formatModified,
  isImageEntry,
  monthGroupLabel,
  typeLabelFor,
} from '../lib/format';
import { encodeFsEntriesDrag, FS_ENTRIES_DRAG_MIME } from '../lib/fsDrag';
import { isLocalMountRootEntryId, type LocalMount } from '../lib/local-grants';
import { FsBackgroundContextMenu } from '../menu/FsBackgroundContextMenu';
import { FsEntryContextMenu } from '../menu/FsEntryContextMenu';
import type { MenuCapabilities, MenuSource } from '../menu/types';
import { WEB_MENU_CAPABILITIES } from '../menu/types';
import { FsStageBody, FsStageEmpty } from './FsStageBody';

export interface BrowserStageProps {
  viewMode: FsViewMode;
  entries: FsEntry[];
  selectedIds: ReadonlySet<string>;
  selectionCount: number;
  listLoading: boolean;
  listError: string | null;
  paneFocused?: boolean;
  photoSrcById?: Record<string, string>;
  menuSource: MenuSource;
  canWrite: boolean;
  hasClipboard: boolean;
  hasLocalMount?: boolean;
  hasActiveLocalMount?: boolean;
  localMounts?: readonly LocalMount[];
  splitActive?: boolean;
  peerCanWrite?: boolean;
  /** When set, entries are draggable onto the staging shelf. */
  dragSection?: string;
  shelfDragEnabled?: boolean;
  capabilities?: MenuCapabilities;
  onActivate: (id: string, mode: FsEntryActivateEvent['mode']) => void;
  onOpen: (entry: FsEntry) => void;
  onPreview?: (entry: FsEntry) => void;
  onOpenTab?: (entry: FsEntry) => void;
  onOpenSplit?: (entry: FsEntry) => void;
  onCopyPeer?: () => void;
  onMovePeer?: () => void;
  onAddToShelf?: () => void;
  onInspect?: () => void;
  onCopyRef?: () => void;
  onDownload?: () => void;
  onTrash?: () => void;
  onRestore?: () => void;
  onPurge?: () => void;
  onCut?: () => void;
  onCopy?: () => void;
  onRename?: () => void;
  onBatchRename?: () => void;
  onClearSelection?: () => void;
  onPaste?: () => void;
  onRefresh?: () => void;
  onSelectAll?: () => void;
  onAuthorizeLocal?: () => void;
  onRemoveLocalMount?: (mountId?: string) => void;
  onViewMode?: (mode: FsViewMode) => void;
  compareMarks?: Map<string, CompareMark>;
  millerColumns?: {
    id: string;
    title: string;
    items: FsEntry[];
    selectedId: string | null;
  }[];
  onMillerSelect?: (columnIndex: number, itemId: string) => void;
}

function extensionOf(name: string): string {
  const i = name.lastIndexOf('.');
  if (i <= 0 || i === name.length - 1) return '';
  return name.slice(i + 1);
}

function gridEntryClass(selected: boolean, paneFocused: boolean): string {
  if (!selected) return 'hover:bg-muted/55';
  return paneFocused ? 'bg-secondary' : 'bg-muted';
}

function VirtualGridEntries({
  entries,
  selectedIds,
  paneFocused,
  markLabel,
  renderMenu,
  onActivate,
  onOpen,
}: {
  entries: FsEntry[];
  selectedIds: ReadonlySet<string>;
  paneFocused: boolean;
  markLabel: (id: string) => string | null;
  renderMenu: (entry: FsEntry, child: ReactNode) => ReactNode;
  onActivate: (id: string, mode: FsEntryActivateEvent['mode']) => void;
  onOpen: (entry: FsEntry) => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState(4);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      setColumns(Math.max(3, Math.min(6, Math.floor(entry.contentRect.width / 120))));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const rowCount = Math.ceil(entries.length / columns) || 0;
  const virtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 108,
    overscan: 4,
    useFlushSync: false,
  });

  if (entries.length === 0) {
    return <FsStageEmpty title="空目录" detail="当前文件夹没有可见节点。" />;
  }

  return (
    <div ref={scrollRef} className="min-h-0 flex-1 overflow-auto bg-card p-2">
      <div className="relative w-full" style={{ height: `${virtualizer.getTotalSize()}px` }}>
        {virtualizer.getVirtualItems().map((vRow) => {
          const start = vRow.index * columns;
          const slice = entries.slice(start, start + columns);
          return (
            <div
              key={vRow.key}
              className="absolute left-0 top-0 grid w-full gap-1"
              style={{
                height: `${vRow.size}px`,
                transform: `translateY(${vRow.start}px)`,
                gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
              }}
            >
              {slice.map((entry) => {
                const selected = selectedIds.has(entry.id);
                return (
                  <div key={entry.id}>
                    {renderMenu(
                      entry,
                      <button
                        type="button"
                        className={`flex w-full flex-col items-center gap-1 rounded-[2px] px-1.5 py-2 text-center transition-[background-color] ${gridEntryClass(selected, paneFocused)}`}
                        onClick={(event) => {
                          const mode = event.shiftKey
                            ? 'range'
                            : event.ctrlKey || event.metaKey
                              ? 'toggle'
                              : 'replace';
                          onActivate(entry.id, mode);
                        }}
                        onDoubleClick={() => onOpen(entry)}
                      >
                        <FileGlyph
                          kind={entry.kind}
                          name={entry.name}
                          mimeType={entry.mimeType}
                          size="lg"
                        />
                        <span
                          className="line-clamp-2 w-full min-w-0 text-caption font-medium leading-tight text-foreground"
                          title={entry.name}
                        >
                          {entry.name}
                        </span>
                        {markLabel(entry.id) ? (
                          <span className="text-caption text-primary">{markLabel(entry.id)}</span>
                        ) : null}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function VirtualListEntries({
  entries,
  selectedIds,
  paneFocused,
  markLabel,
  renderMenu,
  onActivate,
  onOpen,
}: {
  entries: FsEntry[];
  selectedIds: ReadonlySet<string>;
  paneFocused: boolean;
  markLabel: (id: string) => string | null;
  renderMenu: (entry: FsEntry, child: ReactNode) => ReactNode;
  onActivate: (id: string, mode: FsEntryActivateEvent['mode']) => void;
  onOpen: (entry: FsEntry) => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: entries.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 32,
    overscan: 16,
    useFlushSync: false,
  });

  if (entries.length === 0) {
    return <FsStageEmpty title="空目录" detail="当前文件夹没有可见节点。" />;
  }

  return (
    <div
      ref={scrollRef}
      className="min-h-0 flex-1 overflow-auto bg-card p-1.5"
      data-testid="fs-list-view"
    >
      <ul className="relative w-full" style={{ height: `${virtualizer.getTotalSize()}px` }}>
        {virtualizer.getVirtualItems().map((vRow) => {
          const entry = entries[vRow.index];
          if (!entry) return null;
          const selected = selectedIds.has(entry.id);
          return (
            <li
              key={entry.id}
              className="absolute left-0 top-0 w-full"
              style={{
                height: `${vRow.size}px`,
                transform: `translateY(${vRow.start}px)`,
              }}
            >
              {renderMenu(
                entry,
                <button
                  type="button"
                  className={`flex min-h-8 w-full items-center gap-1.5 rounded-[2px] px-2 py-1 text-left text-control transition-[background-color] ${
                    selected
                      ? paneFocused
                        ? 'bg-secondary'
                        : 'bg-muted'
                      : 'hover:bg-muted/55'
                  }`}
                  onClick={(event) => {
                    const mode = event.shiftKey
                      ? 'range'
                      : event.ctrlKey || event.metaKey
                        ? 'toggle'
                        : 'replace';
                    onActivate(entry.id, mode);
                  }}
                  onDoubleClick={() => onOpen(entry)}
                >
                  <FileGlyph
                    kind={entry.kind}
                    name={entry.name}
                    mimeType={entry.mimeType}
                    size="sm"
                  />
                  <span
                    className="min-w-0 flex-1 truncate text-control font-medium text-foreground"
                    title={entry.name}
                  >
                    {entry.name}
                  </span>
                  {markLabel(entry.id) ? (
                    <span className="shrink-0 text-caption text-primary">{markLabel(entry.id)}</span>
                  ) : null}
                  <span className="shrink-0 text-caption tabular text-muted-foreground">
                    {entry.kind === 'folder' ? '文件夹' : formatBytes(entry.sizeBytes)}
                  </span>
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function BrowserStage({
  viewMode,
  entries,
  selectedIds,
  selectionCount,
  listLoading,
  listError,
  paneFocused = true,
  photoSrcById = {},
  menuSource,
  canWrite,
  hasClipboard,
  hasLocalMount = false,
  hasActiveLocalMount = false,
  localMounts = [],
  splitActive = false,
  peerCanWrite = false,
  dragSection,
  shelfDragEnabled = false,
  capabilities = WEB_MENU_CAPABILITIES,
  onActivate,
  onOpen,
  onPreview,
  onOpenTab,
  onOpenSplit,
  onCopyPeer,
  onMovePeer,
  onAddToShelf,
  onInspect,
  onCopyRef,
  onDownload,
  onTrash,
  onRestore,
  onPurge,
  onCut,
  onCopy,
  onRename,
  onBatchRename,
  onClearSelection,
  onPaste,
  onRefresh,
  onSelectAll,
  onAuthorizeLocal,
  onRemoveLocalMount,
  onViewMode,
  compareMarks,
  millerColumns = [],
  onMillerSelect,
}: BrowserStageProps) {
  const markLabel = (id: string) => {
    const mark = compareMarks?.get(id);
    if (!mark || mark === 'Same') return null;
    const map: Record<string, string> = {
      Unique: '仅此侧',
      Newer: '较新',
      Older: '较旧',
      Differs: '不同',
    };
    return map[mark] ?? mark;
  };

  const entryHandlers = {
    onActivate,
    onOpen,
    onPreview,
    onOpenTab,
    onOpenSplit,
    onCopyPeer,
    onMovePeer,
    onShelf: onAddToShelf,
    onInspect,
    onCopyRef,
    onDownload,
    onCut,
    onCopy,
    onRename,
    onBatchRename,
    onTrash,
    onRestore,
    onPurge,
  };

  const entriesForDrag = (primary: FsEntry): FsEntry[] => {
    if (selectedIds.has(primary.id) && selectionCount > 0) {
      return entries.filter((e) => selectedIds.has(e.id));
    }
    return [primary];
  };

  const onEntryDragStart = (event: DragEvent, entry: FsEntry) => {
    if (!shelfDragEnabled || !dragSection || dragSection === 'trash') {
      event.preventDefault();
      return;
    }
    const payload = encodeFsEntriesDrag(dragSection, entriesForDrag(entry));
    event.dataTransfer.setData(FS_ENTRIES_DRAG_MIME, payload);
    event.dataTransfer.setData('text/plain', entry.name);
    event.dataTransfer.effectAllowed = 'copy';
  };

  const renderMenu = (entry: FsEntry, child: ReactNode) => (
    <FsEntryContextMenu
      entry={entry}
      menuSource={menuSource}
      canWrite={canWrite}
      selectedIds={selectedIds}
      selectionCount={selectionCount}
      hasClipboard={hasClipboard}
      splitActive={splitActive}
      peerCanWrite={peerCanWrite}
      capabilities={capabilities}
      isLocalMountRoot={isLocalMountRootEntryId(entry.id, localMounts)}
      onRemoveLocalMount={(mountId) => onRemoveLocalMount?.(mountId)}
      {...entryHandlers}
    >
      <div
        data-fs-entry-id={entry.id}
        className="min-w-0 w-full"
        draggable={shelfDragEnabled && dragSection !== 'trash'}
        onDragStart={(event) => onEntryDragStart(event, entry)}
      >
        {child}
      </div>
    </FsEntryContextMenu>
  );

  const withBackground = (body: ReactNode) => (
    <FsStageBody>
      <FsBackgroundContextMenu
        menuSource={menuSource}
        canWrite={canWrite}
        hasClipboard={hasClipboard}
        hasLocalMount={hasLocalMount}
        hasActiveLocalMount={hasActiveLocalMount}
        onClearSelection={() => onClearSelection?.()}
        onPaste={onPaste}
        onRefresh={onRefresh}
        onSelectAll={onSelectAll}
        onAuthorizeLocal={onAuthorizeLocal}
        onRemoveLocalMount={() => onRemoveLocalMount?.()}
        onViewMode={onViewMode}
      >
        {body}
      </FsBackgroundContextMenu>
    </FsStageBody>
  );

  if (listLoading) {
    return (
      <FsStageBody>
        <FsStageEmpty title="加载中" detail="正在从 filesystem-api 拉取目录…" />
      </FsStageBody>
    );
  }
  if (listError) {
    return (
      <FsStageBody>
        <FsStageEmpty title="无法连接 API" detail={listError} />
      </FsStageBody>
    );
  }

  if (viewMode === 'columns') {
    return withBackground(
      <ColumnMillerView
        className="min-h-0 flex-1"
        columns={millerColumns.map((col) => ({
          id: col.id,
          title: col.title,
          items: col.items.map((entry) => ({
            id: entry.id,
            name: entry.name,
            kind: entry.kind,
            extension: extensionOf(entry.name),
            mimeType: entry.mimeType,
            selected: col.selectedId === entry.id || selectedIds.has(entry.id),
            detail: markLabel(entry.id),
          })),
        }))}
        onSelectItem={(columnIndex, itemId) => onMillerSelect?.(columnIndex, itemId)}
        onOpenItem={(columnIndex, itemId) => {
          const entry = millerColumns[columnIndex]?.items.find((e) => e.id === itemId);
          if (entry) onOpen(entry);
        }}
      />
    );
  }

  if (viewMode === 'photos') {
    const photos = entries.filter(isImageEntry);
    return withBackground(
      <MasonryPhotoWall
        className="min-h-0 flex-1"
        items={photos.map((entry, index) => ({
          id: entry.id,
          name: entry.name,
          groupLabel: monthGroupLabel(entry.modifiedAt),
          aspectRatio: 0.85 + (index % 3) * 0.2,
          selected: selectedIds.has(entry.id),
          src: photoSrcById[entry.id],
        }))}
        selectedId={[...selectedIds][0] ?? null}
        onSelect={(id) => onActivate(id, 'replace')}
        onOpen={(id) => {
          const entry = photos.find((e) => e.id === id);
          if (entry) onOpen(entry);
        }}
        empty={<FsStageEmpty title="没有照片" detail="打开「现场影像」或切换到含图片的目录。" />}
      />
    );
  }

  if (viewMode === 'grid') {
    return withBackground(
      <VirtualGridEntries
        entries={entries}
        selectedIds={selectedIds}
        paneFocused={paneFocused}
        markLabel={markLabel}
        renderMenu={renderMenu}
        onActivate={onActivate}
        onOpen={onOpen}
      />
    );
  }

  if (viewMode === 'list') {
    return withBackground(
      <VirtualListEntries
        entries={entries}
        selectedIds={selectedIds}
        paneFocused={paneFocused}
        markLabel={markLabel}
        renderMenu={renderMenu}
        onActivate={onActivate}
        onOpen={onOpen}
      />
    );
  }

  return withBackground(
    <FsEntryTable
      className="min-h-0 flex-1"
      rows={entries.map((entry) => ({
        id: entry.id,
        name: entry.name,
        kind: entry.kind,
        extension: extensionOf(entry.name),
        mimeType: entry.mimeType,
        modifiedLabel: formatModified(entry.modifiedAt),
        sizeLabel: formatBytes(entry.sizeBytes),
        typeLabel: markLabel(entry.id)
          ? `${typeLabelFor(entry)} · ${markLabel(entry.id)}`
          : typeLabelFor(entry),
        selected: selectedIds.has(entry.id),
      }))}
      selectedIds={selectedIds}
      paneFocused={paneFocused}
      onActivate={({ id, mode }) => onActivate(id, mode)}
      onOpen={(id) => {
        const entry = entries.find((e) => e.id === id);
        if (entry) onOpen(entry);
      }}
      wrapRow={(row, children) => {
        const entry = entries.find((e) => e.id === row.id);
        if (!entry) return children;
        return renderMenu(entry, children);
      }}
      empty={<FsStageEmpty title="空目录" detail="当前文件夹没有可见节点。" />}
    />
  );
}
