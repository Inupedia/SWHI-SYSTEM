import type { ReactNode } from 'react'
import { Upload } from 'lucide-react'
import { cn } from '../lib/cn'
import { Button } from '../ui/button'
import { SegmentedControl } from '../primitives/SegmentedControl'
import { ArkeIcon } from './arke-icon'

export type FsViewMode = 'details' | 'list' | 'grid' | 'photos' | 'columns'

export interface FsPaneToolbarProps {
  pathSlot?: ReactNode
  onGoUp?: () => void
  canGoUp?: boolean
  onRefresh?: () => void
  onNewFolder?: () => void
  onUpload?: () => void
  newFolderDisabled?: boolean
  uploadDisabled?: boolean
  viewMode: FsViewMode
  onViewModeChange: (mode: FsViewMode) => void
  splitActive?: boolean
  onToggleSplit?: () => void
  syncActive?: boolean
  onToggleSync?: () => void
  compareActive?: boolean
  onToggleCompare?: () => void
  /** LayoutEditor: hide buttons by id */
  hiddenButtons?: readonly string[]
  /** Optional slot beside the path. File-system no longer mounts search here (system Spotlight). */
  searchSlot?: ReactNode
  trailing?: ReactNode
  className?: string
}

/**
 * Pane-level browser toolbar: up / path / create / upload / view modes / split.
 * Chrome icons: vendored Arke SVGs via ArkeIcon (token-colored).
 */
export function FsPaneToolbar({
  pathSlot,
  onGoUp,
  canGoUp = true,
  onRefresh,
  onNewFolder,
  onUpload,
  newFolderDisabled = true,
  uploadDisabled = true,
  viewMode,
  onViewModeChange,
  splitActive = false,
  onToggleSplit,
  syncActive = false,
  onToggleSync,
  compareActive = false,
  onToggleCompare,
  hiddenButtons = [],
  searchSlot,
  trailing,
  className,
}: FsPaneToolbarProps) {
  const hidden = new Set(hiddenButtons)
  const show = (id: string) => !hidden.has(id)

  return (
    <div
      data-slot="fs-pane-toolbar"
      role="toolbar"
      aria-label="窗格工具栏"
      className={cn(
        'flex h-8 min-h-8 flex-nowrap items-center gap-1 overflow-hidden border-b border-border/40 bg-transparent px-1.5',
        className
      )}
    >
      <div className="flex shrink-0 items-center gap-0.5">
        {show('goUp') ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="上级目录"
            disabled={!canGoUp}
            onClick={onGoUp}
          >
            <ArkeIcon name="arrow-up" className="text-foreground" />
          </Button>
        ) : null}
        {show('refresh') ? (
          <Button type="button" variant="ghost" size="icon-sm" aria-label="刷新" onClick={onRefresh}>
            <ArkeIcon name="refresh" className="text-foreground" />
          </Button>
        ) : null}
      </div>

      <div className="min-w-0 flex-1 overflow-hidden">{pathSlot}</div>

      {searchSlot ? (
        <div className="flex w-[min(14rem,28vw)] shrink-0 items-center">{searchSlot}</div>
      ) : null}

      <div className="flex shrink-0 items-center gap-0.5">
        {show('newFolder') ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            disabled={newFolderDisabled}
            title={newFolderDisabled ? '当前空间不支持新建（演示）' : '新建文件夹'}
            aria-label="新建"
            onClick={onNewFolder}
          >
            <ArkeIcon name="plus" className="text-foreground" />
          </Button>
        ) : null}
        {show('upload') ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            disabled={uploadDisabled}
            title={uploadDisabled ? '当前空间不可上传' : '上传'}
            aria-label="上传"
            onClick={onUpload}
          >
            <Upload className="size-3.5 text-muted-foreground" aria-hidden="true" />
          </Button>
        ) : null}
      </div>

      {show('viewMode') ? (
        <SegmentedControl
          ariaLabel="视图模式"
          size="sm"
          value={viewMode}
          onValueChange={onViewModeChange}
          options={[
            {
              value: 'details',
              label: '详细信息',
              icon: <ArkeIcon name="view-list" className="text-foreground" />,
              iconOnly: true,
            },
            {
              value: 'list',
              label: '列表',
              icon: <ArkeIcon name="view-list" className="text-foreground" />,
              iconOnly: true,
            },
            {
              value: 'grid',
              label: '图标',
              icon: <ArkeIcon name="view-grid" className="text-foreground" />,
              iconOnly: true,
            },
            {
              value: 'columns',
              label: '分栏',
              icon: <ArkeIcon name="view-columns" className="text-foreground" />,
              iconOnly: true,
            },
            {
              value: 'photos',
              label: '照片',
              icon: <ArkeIcon name="view-photos" className="text-foreground" />,
              iconOnly: true,
            },
          ]}
        />
      ) : null}

      {show('split') && onToggleSplit ? (
        <Button
          type="button"
          variant={splitActive ? 'secondary' : 'ghost'}
          size="icon-sm"
          aria-label="分栏"
          aria-pressed={splitActive}
          onClick={onToggleSplit}
        >
          <ArkeIcon name="split" className="text-foreground" />
        </Button>
      ) : null}

      {splitActive && onToggleSync ? (
        <Button
          type="button"
          variant={syncActive ? 'secondary' : 'ghost'}
          size="sm"
          aria-pressed={syncActive}
          onClick={onToggleSync}
        >
          同步
        </Button>
      ) : null}

      {splitActive && onToggleCompare ? (
        <Button
          type="button"
          variant={compareActive ? 'secondary' : 'ghost'}
          size="sm"
          aria-pressed={compareActive}
          onClick={onToggleCompare}
        >
          比对
        </Button>
      ) : null}

      {trailing}
    </div>
  )
}
