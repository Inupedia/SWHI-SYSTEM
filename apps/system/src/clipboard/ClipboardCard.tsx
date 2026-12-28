import React from 'react';
import {
  SWHI_CLIPBOARD_DRAG_MIME,
  SWHI_CLIPBOARD_FILE_DRAG_MIME,
  type ClipboardItemKind,
  type ClipboardPinboard,
} from '@swhi/system-contracts';
import {
  AppIcon,
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
  IconButton,
  MiddleTruncate,
  cn,
} from '@swhi/system-ui';
import {
  ClipboardPaste,
  Code2,
  Copy,
  ExternalLink,
  Eye,
  FileText,
  FolderOpen,
  Link2,
  Palette,
  Pin,
  PinOff,
  Trash2,
} from '@swhi/system-ui/icons';
import {
  CLIPBOARD_KIND_LABELS,
  formatCardMetaSummary,
  formatClipByteSize,
  formatRelativeClipTime,
  getPinboardSwatchCss,
  type ClipboardDisplayCard,
} from './clipboard-presentation';

export interface ClipboardCardProps {
  item: ClipboardDisplayCard;
  index: number;
  selected: boolean;
  nowMs: number;
  timezone: string;
  pinboards: readonly ClipboardPinboard[];
  onSelect: () => void;
  onActivatePaste: () => void;
  onCopyOnly: () => void;
  onPreview: () => void;
  onPinToBoard: (pinboardId?: string) => void;
  onUnpin: () => void;
  onRemoveHistory: () => void;
  onDragStartCard?: () => void;
  onDragEndCard?: (dropEffect: DataTransfer['dropEffect']) => void;
  onOpenExternalLink?: (href: string) => void;
  onPreviewFileRef?: (resourceId: string, versionId?: string | null) => void;
}

function KindIcon({ kind }: { kind: ClipboardItemKind }) {
  switch (kind) {
    case 'code':
      return <Code2 className="size-3.5 shrink-0 text-primary" aria-hidden="true" />;
    case 'link':
      return <Link2 className="size-3.5 shrink-0 text-primary" aria-hidden="true" />;
    case 'color':
      return <Palette className="size-3.5 shrink-0 text-primary" aria-hidden="true" />;
    case 'file-ref':
      return <FolderOpen className="size-3.5 shrink-0 text-primary" aria-hidden="true" />;
    case 'text':
    default:
      return <FileText className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />;
  }
}

const HEADER_TINT_BY_KIND: Record<ClipboardItemKind, string> = {
  text: 'bg-muted/75 border-b border-border/60',
  code: 'bg-primary/10 border-b border-primary/20',
  link: 'bg-info-soft/75 border-b border-border/60',
  color: 'bg-muted/75 border-b border-border/60',
  'file-ref': 'bg-primary/12 border-b border-primary/20',
};

export const ClipboardCard: React.FC<ClipboardCardProps> = ({
  item,
  index,
  selected,
  nowMs,
  timezone,
  pinboards,
  onSelect,
  onActivatePaste,
  onCopyOnly,
  onPreview,
  onPinToBoard,
  onUnpin,
  onRemoveHistory,
  onDragStartCard,
  onDragEndCard,
  onOpenExternalLink,
  onPreviewFileRef,
}) => {
  const { classified } = item;
  const shortcutNum = index < 9 ? index + 1 : null;
  const firstFile = classified.files?.[0];

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          role="option"
          aria-selected={selected}
          tabIndex={selected ? 0 : -1}
          draggable
          style={{ WebkitUserDrag: 'element' } as React.CSSProperties}
          data-testid={`clipboard-card-${index}`}
          data-clip-kind={classified.kind}
          onDragStart={(e) => {
            onSelect();
            e.dataTransfer.effectAllowed = 'copy';
            e.dataTransfer.setData('text/plain', item.contentText);
            try {
              e.dataTransfer.setData(
                SWHI_CLIPBOARD_DRAG_MIME,
                JSON.stringify({
                  kind: classified.kind,
                  previewText: classified.previewText,
                  sourceAppId: item.sourceAppId,
                  sourceLabel: item.sourceLabel,
                })
              );
              if (classified.kind === 'file-ref') {
                e.dataTransfer.setData(SWHI_CLIPBOARD_FILE_DRAG_MIME, '1');
              }
            } catch {
              // Custom MIME types may be restricted in non-standard engines
            }
            if (classified.kind === 'link' && classified.linkMeta?.href) {
              try {
                e.dataTransfer.setData('text/uri-list', classified.linkMeta.href);
              } catch {
                // Ignore if text/uri-list is unsupported
              }
            }
            onDragStartCard?.();
          }}
          onDragEnd={(e) => {
            onDragEndCard?.(e.dataTransfer?.dropEffect ?? 'none');
          }}
          onClick={() => {
            onSelect();
            onActivatePaste();
          }}
          onFocus={onSelect}
          onMouseEnter={onSelect}
          className={cn(
            'group relative flex h-48 w-64 shrink-0 cursor-grab active:cursor-grabbing flex-col overflow-hidden rounded-xl border bg-card/95 text-left text-card-foreground shadow-soft outline-none select-none transition-[transform,box-shadow,border-color] duration-150',
            selected
              ? '-translate-y-0.5 border-primary ring-2 ring-primary/35 shadow-float'
              : 'border-border/80 hover:border-border'
          )}
        >
          {/* Paste-style Source & Type Header */}
          <div
            className={cn(
              'pointer-events-none flex h-8 shrink-0 items-center justify-between gap-2 px-3',
              HEADER_TINT_BY_KIND[classified.kind]
            )}
          >
            <div className="flex min-w-0 items-center gap-1.5">
              {item.sourceIcon ? (
                <AppIcon icon={item.sourceIcon} name={item.sourceLabel} size={16} />
              ) : (
                <KindIcon kind={classified.kind} />
              )}
              <span className="shrink-0 text-supporting font-semibold text-foreground">
                {CLIPBOARD_KIND_LABELS[classified.kind]}
              </span>
              <span className="truncate text-caption text-muted-foreground">
                · {item.sourceLabel}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <span className="tabular text-caption text-muted-foreground">
                {formatRelativeClipTime(item.timestampIso, nowMs, timezone)}
              </span>
              {shortcutNum !== null && (
                <span className="tabular inline-flex h-4 min-w-4 items-center justify-center rounded-xs bg-foreground/10 px-1 text-caption font-semibold text-foreground/80">
                  {shortcutNum}
                </span>
              )}
            </div>
          </div>

          {/* Type-Specific Visual Preview Body */}
          <div className="pointer-events-none flex min-h-0 flex-1 flex-col justify-between px-3 py-2.5">
            {item.title && (
              <div className="mb-1 truncate text-supporting font-semibold text-primary">
                {item.title}
              </div>
            )}

            {classified.kind === 'color' && classified.colorValue ? (
              <div className="flex flex-1 flex-col justify-between gap-2">
                <div
                  data-testid="clipboard-color-swatch"
                  className="h-16 w-full rounded-lg border border-border/70 shadow-soft"
                  style={{ backgroundColor: classified.colorValue }}
                />
                <div className="truncate font-mono text-control font-semibold text-foreground">
                  {classified.colorValue}
                </div>
              </div>
            ) : classified.kind === 'file-ref' && classified.files ? (
              <div className="flex flex-1 flex-col justify-center gap-1.5">
                {classified.files.slice(0, 2).map((file) => (
                  <div
                    key={file.resourceId}
                    className="flex items-center gap-2 rounded-md border border-border/60 bg-muted/45 px-2.5 py-1.5"
                  >
                    <FolderOpen className="size-4 shrink-0 text-primary" aria-hidden="true" />
                    <div className="min-w-0 flex-1 text-supporting font-medium text-foreground">
                      <MiddleTruncate text={file.name} />
                    </div>
                    {file.sizeBytes !== undefined && (
                      <span className="tabular shrink-0 text-caption text-muted-foreground">
                        {formatClipByteSize(file.sizeBytes)}
                      </span>
                    )}
                  </div>
                ))}
                {classified.files.length > 2 && (
                  <div className="text-caption text-muted-foreground">
                    另有 {classified.files.length - 2} 个文件引用
                  </div>
                )}
              </div>
            ) : classified.kind === 'link' && classified.linkMeta ? (
              <div className="flex flex-1 flex-col justify-between gap-1.5">
                <div className="inline-flex max-w-full items-center gap-1.5 self-start rounded-md bg-muted/70 px-2 py-0.5 text-caption font-medium text-foreground">
                  <Link2 className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                  <span className="truncate">{classified.linkMeta.hostname}</span>
                </div>
                <p className="line-clamp-3 break-all text-supporting leading-relaxed text-muted-foreground">
                  {classified.linkMeta.href}
                </p>
              </div>
            ) : classified.kind === 'code' ? (
              <pre className="min-h-0 flex-1 overflow-hidden rounded-md bg-muted/65 px-2.5 py-1.5 font-mono text-caption leading-relaxed whitespace-pre-wrap break-all text-foreground">
                {classified.previewText}
              </pre>
            ) : (
              <p className="line-clamp-4 min-h-0 flex-1 text-control leading-snug whitespace-pre-wrap break-words text-foreground">
                {classified.previewText}
              </p>
            )}
          </div>

          {/* Card Footer: Metadata + Single Non-Overlapping Pin Button */}
          <div className="flex h-7 shrink-0 items-center justify-between gap-2 border-t border-border/50 px-3 text-caption text-muted-foreground">
            <span className="tabular truncate">{formatCardMetaSummary(classified)}</span>
            <div
              draggable={false}
              onDragStart={(e) => e.preventDefault()}
              className="flex shrink-0 items-center gap-0.5"
              onClick={(e) => e.stopPropagation()}
            >
              <IconButton
                size="xs"
                variant="ghost"
                aria-label="快速预览"
                tooltip="快速预览 (Space)"
                data-testid={`clipboard-card-preview-${index}`}
                onClick={onPreview}
              >
                <Eye className="size-3.5" />
              </IconButton>
              <IconButton
                size="xs"
                variant="ghost"
                aria-label={item.isPinned ? '取消固定' : '固定到常用看板'}
                tooltip={item.isPinned ? '取消固定' : '固定到常用看板'}
                data-testid={`clipboard-card-pin-${index}`}
                onClick={() => {
                  if (item.isPinned && item.pinId) {
                    onUnpin();
                  } else {
                    onPinToBoard();
                  }
                }}
                className={item.isPinned ? 'text-primary' : undefined}
              >
                <Pin className="size-3.5" />
              </IconButton>
            </div>
          </div>
        </div>
      </ContextMenuTrigger>

      <ContextMenuContent className="w-52">
        <ContextMenuItem onSelect={onActivatePaste}>
          <ClipboardPaste className="size-4" />
          <span>粘贴至当前焦点</span>
          <ContextMenuShortcut>↵</ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuItem onSelect={onCopyOnly}>
          <Copy className="size-4" />
          <span>仅复制到剪贴板</span>
        </ContextMenuItem>
        <ContextMenuItem onSelect={onPreview}>
          <Eye className="size-4" />
          <span>快速预览全文</span>
          <ContextMenuShortcut>Space</ContextMenuShortcut>
        </ContextMenuItem>

        {classified.kind === 'link' && classified.linkMeta && onOpenExternalLink && (
          <ContextMenuItem onSelect={() => onOpenExternalLink(classified.linkMeta!.href)}>
            <ExternalLink className="size-4" />
            <span>在新标签页打开链接</span>
          </ContextMenuItem>
        )}

        {classified.kind === 'file-ref' && firstFile && onPreviewFileRef && (
          <ContextMenuItem
            onSelect={() => onPreviewFileRef(firstFile.resourceId, firstFile.versionId)}
          >
            <FolderOpen className="size-4" />
            <span>打开系统文件预览</span>
          </ContextMenuItem>
        )}

        <ContextMenuSeparator />

        {pinboards.length > 1 ? (
          <ContextMenuSub>
            <ContextMenuSubTrigger>
              <Pin className="size-4" />
              <span>固定到看板…</span>
            </ContextMenuSubTrigger>
            <ContextMenuSubContent className="w-44">
              {pinboards.map((board) => (
                <ContextMenuItem
                  key={board.id}
                  onSelect={() => onPinToBoard(board.id)}
                >
                  <span
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: getPinboardSwatchCss(board.color) }}
                    aria-hidden="true"
                  />
                  <span className="truncate">{board.name}</span>
                </ContextMenuItem>
              ))}
            </ContextMenuSubContent>
          </ContextMenuSub>
        ) : (
          !item.isPinned && (
            <ContextMenuItem onSelect={() => onPinToBoard(pinboards[0]?.id)}>
              <Pin className="size-4" />
              <span>{pinboards[0] ? `固定到「${pinboards[0].name}」` : '固定到常用片段'}</span>
            </ContextMenuItem>
          )
        )}

        {item.isPinned && item.pinId && (
          <ContextMenuItem onSelect={onUnpin}>
            <PinOff className="size-4" />
            <span>从固定板移除</span>
          </ContextMenuItem>
        )}

        {item.originKind === 'history' && (
          <ContextMenuItem
            className="text-destructive focus:text-destructive"
            onSelect={onRemoveHistory}
          >
            <Trash2 className="size-4" />
            <span>从历史记录删除</span>
          </ContextMenuItem>
        )}
      </ContextMenuContent>
    </ContextMenu>
  );
};
