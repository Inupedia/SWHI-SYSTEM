import { useEffect, useRef, useState, type DragEvent, type MouseEvent, type ReactNode } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { FileNode } from '@swhi/system-contracts';
import {
  Button,
  ContextMenu,
  ContextMenuTrigger,
  ScrollArea,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  ToneBadge,
  cn,
} from '@swhi/system-ui';
import { Eye, RotateCcw, Star, Trash2 } from '@swhi/system-ui/icons';
import { formatBytes } from '../../file-handlers';
import { resolveRovingTabStopId } from '../../hooks/useFilesShortcuts';
import { TAG_COLORS } from '../inspector/FileInspector';
import {
  formatAccessTierLabel,
  formatGrantSourceLabel,
} from '../preview/permission-labels';
import { FileGlyph } from './FileGlyph';
import type { FileDropHandlers } from './useFileDrag';

export interface PickerItemVisualState {
  eligible: boolean;
  selected: boolean;
  reason?: string;
}

export interface NodesBrowserProps {
  mode: 'grid' | 'list';
  nodes: FileNode[];
  activeId: string | null;
  focusNonce?: number;
  total: number;
  selected: string[];
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
  pickerItemState?: (node: FileNode) => PickerItemVisualState;
  onSelect: (node: FileNode, event: MouseEvent) => void;
  onClearSelection?: () => void;
  onColumnsChange?: (columns: number) => void;
  onOpen: (node: FileNode) => void;
  onContextSelect: (node: FileNode) => void;
  onDragStart: (node: FileNode, event: DragEvent) => void;
  onDragEnd: () => void;
  dropHandlers: (node: FileNode) => FileDropHandlers;
  renderMenu: (node: FileNode) => ReactNode;
  thumbnail?: (node: FileNode) => string | undefined;
  onPreview: (node: FileNode) => void;
  onFavorite: (node: FileNode) => void;
  onTrash: (node: FileNode) => void;
  onPurge: (node: FileNode) => void;
  onRestore: (node: FileNode) => void;
}

const dateFormat = new Intl.DateTimeFormat('zh-CN', {
  month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
});

export function focusBrowserNodeElement(id: string): boolean {
  if (typeof document === 'undefined') return false;
  const element = document.getElementById(`file-node-${id}`);
  if (!element) return false;
  element.focus({ preventScroll: true });
  return true;
}

export function NodesBrowser(props: NodesBrowserProps) {
  const {
    nodes,
    selected,
    mode,
    activeId,
    focusNonce = 0,
    total,
    hasMore = false,
    loadingMore = false,
    onLoadMore,
    pickerItemState,
    renderMenu,
    thumbnail,
    onClearSelection,
    onColumnsChange,
  } = props;
  const inPickerMode = Boolean(pickerItemState);
  const scroll = useRef<HTMLDivElement>(null);
  const pendingFocusIdRef = useRef<string | null>(null);
  const lastFocusNonceRef = useRef<number>(focusNonce);
  const [columns, setColumns] = useState(2);
  const grid = mode === 'grid';
  const rovingTabStopId = resolveRovingTabStopId(nodes, activeId);

  useEffect(() => {
    const element = scroll.current;
    if (!grid || !element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) {
        const next = Math.max(2, Math.min(6, Math.floor(entry.contentRect.width / 148)));
        setColumns(next);
        onColumnsChange?.(next);
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [grid, onColumnsChange]);

  const virtualizer = useVirtualizer({
    count: grid ? Math.ceil(nodes.length / columns) : nodes.length,
    getScrollElement: () => scroll.current,
    estimateSize: () => (grid ? 138 : 44),
    initialRect: { width: 960, height: 480 },
    overscan: grid ? 3 : 8,
    useFlushSync: false,
  });

  useEffect(() => {
    if (pendingFocusIdRef.current && pendingFocusIdRef.current !== activeId) {
      pendingFocusIdRef.current = null;
    }
    const viewport = scroll.current;
    if (!activeId || !viewport) return;
    const active = document.getElementById(`file-node-${activeId}`);
    if (active && viewport.contains(active)) {
      const box = active.getBoundingClientRect();
      const visible = viewport.getBoundingClientRect();
      if (box.top >= visible.top && box.bottom <= visible.bottom) return;
    }
    const index = nodes.findIndex((item) => item.id === activeId);
    if (index >= 0) virtualizer.scrollToIndex(grid ? Math.floor(index / columns) : index, { align: 'auto' });
  }, [activeId, columns, grid, nodes, virtualizer]);

  useEffect(() => {
    if (focusNonce === lastFocusNonceRef.current) return;
    lastFocusNonceRef.current = focusNonce;
    if (!activeId) return;

    const index = nodes.findIndex((item) => item.id === activeId);
    if (index >= 0) {
      virtualizer.scrollToIndex(grid ? Math.floor(index / columns) : index, { align: 'auto' });
    }
    if (focusBrowserNodeElement(activeId)) {
      pendingFocusIdRef.current = null;
    } else {
      pendingFocusIdRef.current = activeId;
    }
  }, [activeId, columns, focusNonce, grid, nodes, virtualizer]);

  useEffect(() => {
    const pendingId = pendingFocusIdRef.current;
    if (!pendingId) return;
    if (focusBrowserNodeElement(pendingId)) {
      pendingFocusIdRef.current = null;
    }
  });

  const interaction = (node: FileNode) => {
    const isRoving = node.id === rovingTabStopId;
    const pickerState = pickerItemState?.(node);
    const isDisabledInPicker = Boolean(pickerState && !pickerState.eligible && node.kind !== 'folder');
    const isSelected = pickerState ? pickerState.selected : selected.includes(node.id);
    return {
      id: `file-node-${node.id}`,
      'data-node-id': node.id,
      'aria-selected': isSelected,
      ...(isDisabledInPicker ? { 'aria-disabled': true as const, 'data-picker-disabled': 'true' } : {}),
      ...(pickerState?.reason ? { title: pickerState.reason } : {}),
      tabIndex: isRoving ? 0 : -1,
      draggable: !inPickerMode && node.capabilities.includes('move'),
      onClick: (event: MouseEvent) => {
        event.stopPropagation();
        props.onSelect(node, event);
      },
      onDoubleClick: () => props.onOpen(node),
      onContextMenu: () => props.onContextSelect(node),
      onDragStart: (event: DragEvent) => {
        if (!inPickerMode) props.onDragStart(node, event);
      },
      onDragEnd: props.onDragEnd,
      ...(!inPickerMode && node.capabilities.includes('createChild') ? props.dropHandlers(node) : {}),
    };
  };

  const handleViewportClick = (event: MouseEvent<HTMLDivElement>) => {
    if (!onClearSelection || selected.length === 0) return;
    const target = event.target as HTMLElement | null;
    if (!target?.closest('[data-file-item="true"], button, a, input, thead')) {
      onClearSelection();
    }
  };

  const handleViewportScroll = () => {
    if (!hasMore || loadingMore || !onLoadMore) return;
    const viewport = scroll.current;
    if (!viewport) return;
    if (
      viewport.scrollHeight > viewport.clientHeight &&
      viewport.scrollTop > 0 &&
      viewport.scrollTop + viewport.clientHeight >= viewport.scrollHeight - 240
    ) {
      onLoadMore();
    }
  };

  const virtualRows = virtualizer.getVirtualItems();
  const end = virtualRows.at(-1)?.end ?? 0;

  return (
    <ScrollArea
      axis={grid ? 'vertical' : 'both'}
      scrollHeader={grid ? undefined : '[data-slot=table] > thead'}
      data-files-browser="true"
      className="min-h-0 flex-1"
      viewportProps={{
        ref: scroll,
        onClick: handleViewportClick,
        onScroll: handleViewportScroll,
        className: 'overscroll-contain',
        ...({ 'data-testid': 'files-browser-viewport' } as Record<string, string>),
      }}
    >
      {grid ? (
        <div
          role="listbox"
          aria-label="文件图标"
          aria-multiselectable="true"
          className="relative"
          style={{ height: virtualizer.getTotalSize() }}
        >
          {virtualRows.map((row) => (
            <div
              key={row.key}
              data-index={row.index}
              ref={virtualizer.measureElement}
              className="absolute inset-x-0 top-0 grid gap-3 px-4 py-1.5"
              style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, transform: `translateY(${row.start}px)` }}
            >
              {nodes.slice(row.index * columns, (row.index + 1) * columns).map((node) => {
                const image = thumbnail?.(node);
                const pickerState = pickerItemState?.(node);
                const isSelected = pickerState ? pickerState.selected : selected.includes(node.id);
                const isDisabledInPicker = Boolean(pickerState && !pickerState.eligible && node.kind !== 'folder');
                return (
                  <ContextMenu key={node.id}>
                    <ContextMenuTrigger asChild>
                      <div
                        {...interaction(node)}
                        data-file-item="true"
                        role="option"
                        data-testid={`file-item-${node.name}`}
                        className={cn(
                          'app-lift flex min-w-0 select-none flex-col items-center rounded-xl border p-3 text-center transition-[background-color,border-color,box-shadow] duration-(--motion-feedback) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[drop-target=true]:border-primary data-[drop-target=true]:bg-accent/80 data-[drop-target=true]:ring-2 data-[drop-target=true]:ring-primary/35',
                          isDisabledInPicker ? 'cursor-not-allowed opacity-50' : 'cursor-pointer',
                          isSelected ? 'border-primary bg-accent/60' : 'border-border bg-card hover:bg-surface-secondary/50'
                        )}
                      >
                        {image ? (
                          <img src={image} alt="" className="mb-2 h-16 w-full rounded-md object-contain" />
                        ) : (
                          <FileGlyph kind={node.kind} extension={node.extension} className="mb-2 size-8" />
                        )}
                        <span className="w-full truncate text-control font-medium" title={node.name}>{node.name}</span>
                        {node.tags.length > 0 && (
                          <span className="mt-1 inline-flex items-center gap-1" aria-label={`标签：${node.tags.map((t) => t.name).join('、')}`}>
                            {node.tags.slice(0, 4).map((tag) => (
                              <span
                                key={tag.name}
                                title={tag.name}
                                style={{ backgroundColor: TAG_COLORS[tag.color]?.swatch ?? 'var(--primary)' }}
                                className="size-2 rounded-full"
                              />
                            ))}
                          </span>
                        )}
                        <span className="mt-1 w-full truncate text-supporting text-muted-foreground">
                          {node.kind === 'folder' ? '文件夹' : formatBytes(node.sizeBytes)}
                          {!node.capabilities.includes('rename') && node.status === 'active' ? ' · 只读' : ''}
                        </span>
                      </div>
                    </ContextMenuTrigger>
                    {renderMenu(node)}
                  </ContextMenu>
                );
              })}
            </div>
          ))}
        </div>
      ) : (
        <Table containerProps={null} className="table-fixed" aria-label="文件列表" aria-rowcount={total + 1}>
          <TableHeader>
            <TableRow>
              <TableHead>名称</TableHead>
              <TableHead className="hidden w-28 md:table-cell">大小</TableHead>
              <TableHead className="hidden w-36 lg:table-cell">类型 / 状态</TableHead>
              <TableHead className="hidden w-40 sm:table-cell">更新时间</TableHead>
              <TableHead className="w-28 text-right sm:w-32">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {!!virtualRows[0]?.start && (
              <TableRow aria-hidden="true">
                <TableCell colSpan={5} className="border-0 p-0" style={{ height: virtualRows[0].start }} />
              </TableRow>
            )}
            {virtualRows.map((row) => {
              const node = nodes[row.index]!;
              const actionTabIndex = node.id === rovingTabStopId ? 0 : -1;
              const pickerState = pickerItemState?.(node);
              const isSelected = pickerState ? pickerState.selected : selected.includes(node.id);
              const isDisabledInPicker = Boolean(pickerState && !pickerState.eligible && node.kind !== 'folder');
              return (
                <ContextMenu key={node.id}>
                  <ContextMenuTrigger asChild>
                    <TableRow
                      {...interaction(node)}
                      data-file-item="true"
                      data-index={row.index}
                      ref={virtualizer.measureElement}
                      data-testid={`file-row-${node.name}`}
                      data-state={isSelected ? 'selected' : undefined}
                      className={cn(
                        'h-11 select-none transition-[background-color,box-shadow] duration-(--motion-feedback) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring data-[drop-target=true]:bg-accent/75 data-[drop-target=true]:ring-2 data-[drop-target=true]:ring-inset data-[drop-target=true]:ring-primary/45',
                        isDisabledInPicker ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'
                      )}
                    >
                      <TableCell className="max-w-0 truncate font-medium">
                        <div className="flex min-w-0 items-center gap-2">
                          <FileGlyph kind={node.kind} extension={node.extension} className="size-4 shrink-0" />
                          <span className="truncate" title={node.name}>{node.name}</span>
                          {node.tags.length > 0 && (
                            <span className="inline-flex shrink-0 items-center gap-1" aria-label={`标签：${node.tags.map((t) => t.name).join('、')}`}>
                              {node.tags.slice(0, 4).map((tag) => (
                                <span
                                  key={tag.name}
                                  title={tag.name}
                                  style={{ backgroundColor: TAG_COLORS[tag.color]?.swatch ?? 'var(--primary)' }}
                                  className="size-2 rounded-full"
                                />
                              ))}
                            </span>
                          )}
                          {node.isFavorite && <Star className="size-3.5 shrink-0 fill-warning text-warning" />}
                          {node.status === 'missing' && <ToneBadge tone="danger">已缺失</ToneBadge>}
                          {node.grantSourceType ? (
                            <ToneBadge tone="brand">
                              {formatGrantSourceLabel(node.grantSourceType)}
                              {node.sharedBy ? ` · ${node.sharedBy}` : ''}
                            </ToneBadge>
                          ) : (
                            node.sharedBy && <ToneBadge tone="brand">来自 {node.sharedBy}</ToneBadge>
                          )}
                          {node.pinnedVersionId && <ToneBadge tone="neutral">固定版</ToneBadge>}
                          {node.accessTier && node.accessTier !== 'full' && (
                            <ToneBadge tone="warning">{formatAccessTierLabel(node.accessTier)}</ToneBadge>
                          )}
                          {isDisabledInPicker && <ToneBadge tone="neutral">不可选</ToneBadge>}
                        </div>
                      </TableCell>
                      <TableCell className="hidden font-mono text-supporting text-muted-foreground tabular md:table-cell">
                        {node.kind === 'folder' ? '—' : formatBytes(node.sizeBytes)}
                      </TableCell>
                      <TableCell className="hidden text-supporting text-muted-foreground lg:table-cell">
                        {node.kind === 'folder' ? '文件夹' : node.extension.toUpperCase() || '文件'}
                        {!node.capabilities.includes('rename') && node.status === 'active' && <ToneBadge tone="neutral" className="ms-1">只读</ToneBadge>}
                      </TableCell>
                      <TableCell className="hidden text-supporting text-muted-foreground tabular sm:table-cell">
                        {dateFormat.format(new Date(node.updatedAt))}
                      </TableCell>
                      <TableCell
                        className="text-right"
                        onClick={(event) => event.stopPropagation()}
                        onDoubleClick={(event) => event.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-0.5">
                          {node.capabilities.includes('preview') && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              tabIndex={actionTabIndex}
                              aria-label={`快速预览 ${node.name}`}
                              title="快速预览 (Space)"
                              onClick={() => props.onPreview(node)}
                            >
                              <Eye className="size-4" />
                            </Button>
                          )}
                          {!inPickerMode && node.capabilities.includes('favorite') && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              tabIndex={actionTabIndex}
                              aria-label={node.isFavorite ? `取消收藏 ${node.name}` : `收藏 ${node.name}`}
                              aria-pressed={node.isFavorite}
                              title={node.isFavorite ? '取消收藏' : '收藏'}
                              onClick={() => props.onFavorite(node)}
                            >
                              <Star className={cn('size-4', node.isFavorite && 'fill-warning text-warning')} />
                            </Button>
                          )}
                          {!inPickerMode && node.capabilities.includes('trash') && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              tabIndex={actionTabIndex}
                              aria-label={`移至回收站 ${node.name}`}
                              title="移至回收站"
                              onClick={() => props.onTrash(node)}
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          )}
                          {!inPickerMode && node.capabilities.includes('restore') && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              tabIndex={actionTabIndex}
                              aria-label={`恢复 ${node.name}`}
                              title="恢复"
                              onClick={() => props.onRestore(node)}
                            >
                              <RotateCcw className="size-4" />
                            </Button>
                          )}
                          {!inPickerMode && node.capabilities.includes('purge') && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              tabIndex={actionTabIndex}
                              aria-label={`彻底删除 ${node.name}`}
                              title="彻底删除"
                              onClick={() => props.onPurge(node)}
                            >
                              <Trash2 className="size-4 text-danger" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  </ContextMenuTrigger>
                  {renderMenu(node)}
                </ContextMenu>
              );
            })}
            {end < virtualizer.getTotalSize() && (
              <TableRow aria-hidden="true">
                <TableCell colSpan={5} className="border-0 p-0" style={{ height: virtualizer.getTotalSize() - end }} />
              </TableRow>
            )}
          </TableBody>
        </Table>
      )}
    </ScrollArea>
  );
}
