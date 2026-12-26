import React from 'react';
import type { ClipboardItemKind, ClipboardPinItem, ClipboardPinboard } from '@swhi/system-contracts';
import {
  Button,
  CloseButton,
  ControlSizeProvider,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyState,
  EmptyTitle,
  IconButton,
  Kbd,
  SearchInput,
  SegmentedControl,
  cn,
  type SegmentedOption,
} from '@swhi/system-ui';
import {
  ClipboardList,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from '@swhi/system-ui/icons';
import { getPinboardSwatchCss } from './clipboard-presentation';

export type ClipboardKindFilter = 'all' | ClipboardItemKind;

const KIND_FILTER_OPTIONS: ReadonlyArray<SegmentedOption<ClipboardKindFilter>> = [
  { value: 'all', label: '全部', testId: 'clipboard-filter-all' },
  { value: 'text', label: '文本', testId: 'clipboard-filter-text' },
  { value: 'code', label: '代码', testId: 'clipboard-filter-code' },
  { value: 'link', label: '链接', testId: 'clipboard-filter-link' },
  { value: 'color', label: '颜色', testId: 'clipboard-filter-color' },
  { value: 'file-ref', label: '文件', testId: 'clipboard-filter-file' },
];

export interface ClipboardShelfHeaderProps {
  activeBoardId: 'history' | string;
  activePinboard: ClipboardPinboard | null;
  historyCount: number;
  pinboards: readonly ClipboardPinboard[];
  pins: readonly ClipboardPinItem[];
  kindFilter: ClipboardKindFilter;
  query: string;
  syncingOs: boolean;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  onSelectBoard: (boardId: 'history' | string) => void;
  onKindFilterChange: (next: ClipboardKindFilter) => void;
  onQueryChange: (next: string) => void;
  onOpenCreateBoard: () => void;
  onOpenEditBoard: (board: ClipboardPinboard) => void;
  onDeleteActiveBoard: () => void;
  onSyncOsClipboard: () => void;
  onClearHistory: () => void;
  onClose: () => void;
}

export const ClipboardShelfHeader: React.FC<ClipboardShelfHeaderProps> = ({
  activeBoardId,
  activePinboard,
  historyCount,
  pinboards,
  pins,
  kindFilter,
  query,
  syncingOs,
  searchInputRef,
  onSelectBoard,
  onKindFilterChange,
  onQueryChange,
  onOpenCreateBoard,
  onOpenEditBoard,
  onDeleteActiveBoard,
  onSyncOsClipboard,
  onClearHistory,
  onClose,
}) => (
  <ControlSizeProvider value="xs">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/55 px-4 py-2.5">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
        <Button
          variant={activeBoardId === 'history' ? 'secondary' : 'ghost'}
          data-testid="clipboard-tab-history"
          onClick={() => onSelectBoard('history')}
          className={cn(
            'shrink-0 gap-1.5',
            activeBoardId === 'history' && 'border border-border/80 font-semibold shadow-soft'
          )}
        >
          <ClipboardList className="size-3.5 text-primary" />
          <span>剪贴历史</span>
          {historyCount > 0 && (
            <span className="tabular text-caption text-muted-foreground">
              {historyCount}
            </span>
          )}
        </Button>

        {pinboards.map((board) => {
          const isCurrent = activeBoardId === board.id;
          const count = pins.filter((p) => p.pinboardId === board.id).length;
          return (
            <Button
              key={board.id}
              variant={isCurrent ? 'secondary' : 'ghost'}
              data-testid={`clipboard-tab-board-${board.id}`}
              onClick={() => onSelectBoard(board.id)}
              className={cn(
                'max-w-40 shrink-0 gap-1.5',
                isCurrent && 'border border-border/80 font-semibold shadow-soft'
              )}
            >
              <span
                className="size-2 shrink-0 rounded-full"
                style={{ backgroundColor: getPinboardSwatchCss(board.color) }}
                aria-hidden="true"
              />
              <span className="truncate">{board.name}</span>
              {count > 0 && (
                <span className="tabular text-caption text-muted-foreground">
                  {count}
                </span>
              )}
            </Button>
          );
        })}

        <IconButton
          variant="ghost"
          aria-label="新建固定板"
          tooltip="新建固定板"
          data-testid="clipboard-create-board-btn"
          onClick={onOpenCreateBoard}
        >
          <Plus className="size-3.5" />
        </IconButton>

        {activePinboard && (
          <>
            <IconButton
              variant="ghost"
              aria-label="编辑当前固定板"
              tooltip="重命名或更改颜色"
              onClick={() => onOpenEditBoard(activePinboard)}
            >
              <Pencil className="size-3.5" />
            </IconButton>
            <IconButton
              variant="ghost"
              aria-label="删除当前固定板"
              tooltip="删除当前固定板"
              onClick={onDeleteActiveBoard}
            >
              <Trash2 className="size-3.5 text-destructive" />
            </IconButton>
          </>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <div className="hidden xl:block">
          <SegmentedControl
            size="xs"
            ariaLabel="按剪贴内容类型筛选"
            value={kindFilter}
            onValueChange={onKindFilterChange}
            options={KIND_FILTER_OPTIONS}
          />
        </div>
        <div className="xl:hidden">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" aria-label="按剪贴内容类型筛选">
                <span>
                  {KIND_FILTER_OPTIONS.find((opt) => opt.value === kindFilter)?.label ?? '全部'}
                </span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-32">
              <DropdownMenuRadioGroup
                value={kindFilter}
                onValueChange={(next) => onKindFilterChange(next as ClipboardKindFilter)}
              >
                {KIND_FILTER_OPTIONS.map((opt) => (
                  <DropdownMenuRadioItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <SearchInput
          ref={searchInputRef}
          size="xs"
          value={query}
          onChange={onQueryChange}
          onClear={() => onQueryChange('')}
          placeholder="搜索剪贴内容或来源…"
          aria-label="搜索粘贴板"
          data-testid="clipboard-search-input"
          className="w-48 sm:w-56"
        />

        <Button
          variant="outline"
          disabled={syncingOs}
          data-testid="clipboard-sync-os-btn"
          tooltip="读取系统外部刚复制的文本"
          onClick={onSyncOsClipboard}
        >
          <RefreshCw className={cn('size-3.5', syncingOs && 'animate-spin')} />
          <span className="hidden sm:inline">读取系统剪贴板</span>
        </Button>

        {activeBoardId === 'history' && historyCount > 0 && (
          <IconButton
            variant="ghost"
            aria-label="清空剪贴历史"
            tooltip="清空本次会话历史"
            data-testid="clipboard-clear-history-btn"
            onClick={onClearHistory}
          >
            <Trash2 className="size-3.5" />
          </IconButton>
        )}

        <CloseButton
          aria-label="关闭粘贴板"
          data-testid="clipboard-close-btn"
          onClick={onClose}
        />
      </div>
    </div>
  </ControlSizeProvider>
);

export const ClipboardShelfEmptyState: React.FC<{
  hasActiveFilter: boolean;
  activePinboard: ClipboardPinboard | null;
  isHistoryTab: boolean;
  syncingOs: boolean;
  onResetFilter: () => void;
  onSyncOsClipboard: () => void;
}> = ({
  hasActiveFilter,
  activePinboard,
  isHistoryTab,
  syncingOs,
  onResetFilter,
  onSyncOsClipboard,
}) => (
  <div className="px-4 py-3">
    <EmptyState className="min-h-48 border py-5 md:py-6" data-testid="clipboard-empty-state">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <ClipboardList className="size-5 text-primary" />
        </EmptyMedia>
        <EmptyTitle>
          {hasActiveFilter
            ? '没有匹配的剪贴记录'
            : activePinboard
              ? `「${activePinboard.name}」暂无固定片段`
              : '剪贴板历史为空'}
        </EmptyTitle>
        <EmptyDescription>
          {hasActiveFilter
            ? '尝试调整关键词或切换内容类型筛选条件。'
            : activePinboard
              ? '在剪贴历史卡片右下角点击图钉，即可将常用文本、链接或文件引用永久保存在此。'
              : '在桌面或任意受托管业务应用中复制内容会自动汇入此处；外部软件复制的文本可点击「读取系统剪贴板」导入。'}
        </EmptyDescription>
      </EmptyHeader>
      {hasActiveFilter ? (
        <EmptyContent>
          <Button size="xs" variant="outline" onClick={onResetFilter}>
            重置筛选条件
          </Button>
        </EmptyContent>
      ) : isHistoryTab ? (
        <EmptyContent>
          <Button
            size="xs"
            variant="outline"
            onClick={onSyncOsClipboard}
            disabled={syncingOs}
          >
            <RefreshCw className="size-3.5" />
            <span>读取系统剪贴板</span>
          </Button>
        </EmptyContent>
      ) : null}
    </EmptyState>
  </div>
);

export const ClipboardShelfFooter: React.FC<{
  activePinboard: ClipboardPinboard | null;
  pinsError: string | null;
}> = ({ activePinboard, pinsError }) => (
  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 px-4 py-1.5 text-caption text-muted-foreground">
    <div className="flex items-center gap-2">
      <span>
        {activePinboard
          ? `固定板「${activePinboard.name}」· 跨设备同步`
          : '会话级临时历史 · 退出登录自动清空'}
      </span>
      {pinsError && <span className="text-warning">· {pinsError}</span>}
    </div>
    <div className="hidden items-center gap-3 md:flex">
      <span className="inline-flex items-center gap-1">
        <Kbd>←</Kbd>
        <Kbd>→</Kbd>
        <span>选择</span>
      </span>
      <span className="inline-flex items-center gap-1">
        <Kbd>↵</Kbd>
        <span>粘贴</span>
      </span>
      <span className="inline-flex items-center gap-1">
        <Kbd>Space</Kbd>
        <span>预览</span>
      </span>
      <span className="inline-flex items-center gap-1">
        <Kbd>1-9</Kbd>
        <span>快选</span>
      </span>
      <span className="inline-flex items-center gap-1">
        <Kbd>⌥⇧V</Kbd>
        <span>开关</span>
      </span>
    </div>
  </div>
);
