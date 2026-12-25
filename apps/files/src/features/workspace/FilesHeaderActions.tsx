import React from 'react';
import type { FileNode, StorageLocation } from '@swhi/system-contracts';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  IconButton,
  SplitButton,
  cn,
} from '@swhi/system-ui';
import {
  ArrowUpDown,
  CheckSquare,
  ClipboardPaste,
  FolderPlusAnimatedIcon,
  FolderUp,
  HardDrive,
  KeyRound,
  ListChecks,
  MoreHorizontal,
  RefreshCw,
  SlidersHorizontalAnimatedIcon,
  Trash2,
  UploadAnimatedIcon,
} from '@swhi/system-ui/icons';
import type { FileClipboard } from '../file-operations/useFileOperations';
import { isRemoteNetworkLocation, scanInProgress } from '../mounts/StorageLocationsDialog';
import type { Directory } from '../navigator/useFilesNavigation';

export interface FilesHeaderActionsProps {
  section: Directory;
  currentLocation: StorageLocation | null;
  canWriteHere: boolean;
  activeTransfers: number;
  clipboard: FileClipboard | null;
  currentDestination: { locationId: string; parentId: string | null } | null;
  hasSelectableItems: boolean;
  multiSelectMode?: boolean;
  selectingAll: boolean;
  syncingNas: boolean;
  onNewFolder: () => void;
  onUploadFileClick: () => void;
  onUploadDirectoryClick: () => void;
  onOpenTransfers: () => void;
  onPasteClipboard: (
    clipboard: FileClipboard,
    destination: { locationId: string; parentId: string | null }
  ) => void;
  onOpenSearch: () => void;
  onToggleMultiSelect?: () => void;
  onSelectAll: () => void;
  onOpenMounts: () => void;
  onSyncNas: (locationId: string) => void;
  onConnectNas: (location: StorageLocation) => void;
  purgeableNodesCount?: number;
  onEmptyTrash?: () => void;
}

export const FilesHeaderActions: React.FC<FilesHeaderActionsProps> = ({
  section,
  currentLocation,
  canWriteHere,
  activeTransfers,
  clipboard,
  currentDestination,
  hasSelectableItems,
  multiSelectMode = false,
  selectingAll,
  syncingNas,
  onNewFolder,
  onUploadFileClick,
  onUploadDirectoryClick,
  onOpenTransfers,
  onPasteClipboard,
  onOpenSearch,
  onToggleMultiSelect,
  onSelectAll,
  onOpenMounts,
  onSyncNas,
  onConnectNas,
  purgeableNodesCount = 0,
  onEmptyTrash,
}) => (
  <>
    {section.kind === 'smart' && section.view === 'trash' && purgeableNodesCount > 0 && onEmptyTrash && (
      <Button
        type="button"
        variant="outline"
        data-testid="btn-empty-trash"
        className="border-danger/40 text-danger hover:bg-danger-soft hover:text-danger"
        onClick={onEmptyTrash}
      >
        <Trash2 className="size-4" />
        清空回收站
      </Button>
    )}
    {canWriteHere && (
      <>
        <Button
          type="button"
          variant="outline"
          data-testid="btn-new-folder"
          onClick={onNewFolder}
        >
          <FolderPlusAnimatedIcon className="size-4" />
          新建文件夹
        </Button>
        <SplitButton
          primaryTestId="btn-upload-file"
          menuTestId="btn-upload-menu"
          menuAriaLabel="更多上传选项"
          menuContentClassName="w-40"
          onClick={onUploadFileClick}
          menuContent={
            <>
              <DropdownMenuItem onSelect={onUploadFileClick}>
                <UploadAnimatedIcon className="size-4" />
                上传文件
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onUploadDirectoryClick}>
                <FolderUp className="size-4" />
                上传文件夹
              </DropdownMenuItem>
            </>
          }
        >
          <UploadAnimatedIcon className="size-4" />
          上传
        </SplitButton>
      </>
    )}

    {activeTransfers > 0 && (
      <Button
        type="button"
        variant="outline"
        data-testid="btn-active-transfers"
        className="tabular"
        onClick={onOpenTransfers}
      >
        <ArrowUpDown className="size-4" />
        传输 {activeTransfers}
      </Button>
    )}

    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton
          type="button"
          variant="outline"
          aria-label="更多操作"
          data-testid="files-more-actions"
        >
          <MoreHorizontal className="size-4" />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        {clipboard && currentDestination && canWriteHere && (
          <>
            <DropdownMenuItem
              data-testid="menu-paste-files"
              onSelect={() => onPasteClipboard(clipboard, currentDestination)}
            >
              <ClipboardPaste className="size-4" />
              粘贴 {clipboard.items.length} 项
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem data-testid="menu-advanced-search" onSelect={onOpenSearch}>
          <SlidersHorizontalAnimatedIcon className="size-4" />
          高级搜索
        </DropdownMenuItem>
        {hasSelectableItems && onToggleMultiSelect && (
          <DropdownMenuItem
            data-testid="menu-toggle-multiselect"
            onSelect={onToggleMultiSelect}
          >
            <ListChecks className="size-4" />
            {multiSelectMode ? '退出多选' : '多选文件'}
          </DropdownMenuItem>
        )}
        {hasSelectableItems && (
          <DropdownMenuItem
            disabled={selectingAll}
            data-testid="menu-select-all"
            onSelect={onSelectAll}
          >
            <CheckSquare className="size-4" />
            {selectingAll ? '正在选择…' : '全选当前目录'}
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem data-testid="menu-transfers" onSelect={onOpenTransfers}>
          <ArrowUpDown className="size-4" />
          文件传输{activeTransfers > 0 ? ` · ${activeTransfers}` : ''}
        </DropdownMenuItem>
        <DropdownMenuItem data-testid="menu-storage-locations" onSelect={onOpenMounts}>
          <HardDrive className="size-4" />
          存储位置
        </DropdownMenuItem>
        {section.kind === 'location' &&
          currentLocation?.mode === 'external_ro' &&
          !isRemoteNetworkLocation(currentLocation) && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                data-testid="nas-sync-button"
                disabled={syncingNas || scanInProgress(currentLocation)}
                onSelect={() => onSyncNas(currentLocation.id)}
              >
                <RefreshCw className={cn('size-4', syncingNas && 'animate-spin')} />
                {scanInProgress(currentLocation) ? '正在同步索引…' : '同步目录索引'}
              </DropdownMenuItem>
            </>
          )}
        {section.kind === 'location' && currentLocation?.authMode === 'per_user' && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              data-testid="nas-account-button"
              onSelect={() => onConnectNas(currentLocation)}
            >
              <KeyRound className="size-4" />
              {currentLocation.connectedAccount
                ? `NAS 账号：${currentLocation.connectedAccount}`
                : '绑定 NAS 账号'}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  </>
);

export type { FileNode };
