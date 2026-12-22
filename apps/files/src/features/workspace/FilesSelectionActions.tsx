import React from 'react';
import type { FileNode } from '@swhi/system-contracts';
import { Button } from '@swhi/system-ui';
import { Eye, Info } from '@swhi/system-ui/icons';
import type { LocalEntry } from '../../local-fs';
import type { Directory } from '../navigator/useFilesNavigation';

export interface FilesSelectionActionsProps {
  section: Directory;
  selectionCount: number;
  cachedSelectionCount: number;
  selectionIds: string[];
  selectedNodes: FileNode[];
  selectedNode: FileNode | null;
  localVisibleEntries: LocalEntry[];
  canWriteHere: boolean;
  currentDestination: { locationId: string; parentId: string | null } | null;
  viewMode: 'list' | 'grid' | 'split';
  inspectorOpen: boolean;
  onLocalUpload: (files: File[]) => void;
  onBatchRename: (nodes: FileNode[]) => void;
  onDownload: (nodes: FileNode[]) => void;
  onCompress: (nodes: FileNode[]) => void;
  onRestoreMany: (nodes: FileNode[]) => void;
  onTrash: (nodes: FileNode[]) => void;
  onPurge: (nodes: FileNode[]) => void;
  onQuickPreview: (node: FileNode) => void;
  onToggleInspector: () => void;
  onClearSelection: () => void;
}

export const FilesSelectionActions: React.FC<FilesSelectionActionsProps> = ({
  section,
  selectionCount,
  cachedSelectionCount,
  selectionIds,
  selectedNodes,
  selectedNode,
  localVisibleEntries,
  canWriteHere,
  currentDestination,
  viewMode,
  inspectorOpen,
  onLocalUpload,
  onBatchRename,
  onDownload,
  onCompress,
  onRestoreMany,
  onTrash,
  onPurge,
  onQuickPreview,
  onToggleInspector,
  onClearSelection,
}) => (
  <>
    <span className="tabular shrink-0 text-caption font-medium text-accent-foreground">
      已选 {selectionCount > 0 ? selectionCount : cachedSelectionCount} 项
    </span>
    {section.kind === 'local' &&
      localVisibleEntries.some((entry) => selectionIds.includes(entry.id) && entry.file) && (
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            onLocalUpload(
              localVisibleEntries.flatMap((entry) =>
                selectionIds.includes(entry.id) && entry.file ? [entry.file] : []
              )
            )
          }
        >
          上传所选本地文件…
        </Button>
      )}
    {selectedNodes.filter((node) => node.capabilities.includes('rename')).length > 1 && (
      <Button
        type="button"
        variant="outline"
        onClick={() =>
          onBatchRename(selectedNodes.filter((node) => node.capabilities.includes('rename')))
        }
      >
        批量重命名…
      </Button>
    )}
    {selectedNodes.length > 1 &&
      selectedNodes.some(
        (node) =>
          node.capabilities.includes('download') ||
          (node.kind === 'folder' &&
            node.capabilities.includes('open') &&
            node.accessTier !== 'preview_only' &&
            node.accessTier !== 'preview_only_timed')
      ) && (
        <Button type="button" variant="outline" onClick={() => onDownload(selectedNodes)}>
          下载所选项目
        </Button>
      )}
    {selectedNodes.length > 1 && canWriteHere && currentDestination && (
      <Button type="button" variant="outline" onClick={() => onCompress(selectedNodes)}>
        压缩为 ZIP…
      </Button>
    )}
    {selectedNodes.some((node) => node.capabilities.includes('restore')) && (
      <Button type="button" variant="outline" onClick={() => onRestoreMany(selectedNodes)}>
        {selectedNodes.length > 1 ? '批量恢复' : '恢复'}
      </Button>
    )}
    {selectedNodes.length > 1 &&
      selectedNodes.some((node) => node.capabilities.includes('trash')) && (
        <Button type="button" variant="outline" onClick={() => onTrash(selectedNodes)}>
          移至回收站
        </Button>
      )}
    {selectedNodes.length > 1 &&
      selectedNodes.some((node) => node.capabilities.includes('purge')) && (
        <Button
          type="button"
          variant="outline"
          className="text-destructive"
          onClick={() => onPurge(selectedNodes.filter((node) => node.capabilities.includes('purge')))}
        >
          彻底删除…
        </Button>
      )}
    {selectedNode?.capabilities.includes('preview') && (
      <Button
        type="button"
        variant="secondary"
        data-testid="btn-quicklook"
        onClick={() => onQuickPreview(selectedNode)}
        className="bg-accent text-accent-foreground hover:bg-accent/80"
      >
        <Eye className="size-4" />
        快速预览
      </Button>
    )}
    {selectedNode && viewMode !== 'split' && (
      <Button
        type="button"
        variant={inspectorOpen ? 'secondary' : 'outline'}
        aria-pressed={inspectorOpen}
        onClick={onToggleInspector}
      >
        <Info className="size-4" />
        属性与版本
      </Button>
    )}
    <Button type="button" variant="ghost" className="ms-auto" onClick={onClearSelection}>
      取消选择
    </Button>
  </>
);
