import React from 'react';
import type { FileNode, StorageLocation } from '@swhi/system-contracts';
import { useConfirm, useFeedbackDialog } from '@swhi/system-ui';
import {
  disconnectRemoteLocation,
  getFileVersionContentUrl,
  testRemoteLocation,
  type FileSearchFilters,
  type FileVersion,
} from '../../api';
import { triggerDirectDownload } from '../../app/filesWorkspaceHelpers';
import { FileOperationDialogs } from '../file-operations/FileOperationDialogs';
import { FileSourcesDialog } from '../file-operations/FileSourcesDialog';
import type { useFileOperations } from '../file-operations/useFileOperations';
import { FileInspectorDialog } from '../inspector/FileInspectorDialog';
import { buildPreviewTargetFromVersion } from '../intents/files-intent';
import { NasConnectDialog } from '../mounts/NasConnectDialog';
import { StorageLocationsDialog } from '../mounts/StorageLocationsDialog';
import type { Directory } from '../navigator/useFilesNavigation';
import type { PreviewTarget } from '../preview/types';
import { FileSearchDialog } from '../search/FileSearchDialog';
import { TransferDialog } from '../transfers/TransferDialog';
import type { useDownloads } from '../transfers/useDownloads';
import type { useUploads } from '../transfers/useUploads';

export interface FilesModalsHostProps {
  section: Directory;
  locations: StorageLocation[];
  searchInput: string;
  searchDialogOpen: boolean;
  onSearchDialogOpenChange: (open: boolean) => void;
  onApplySearch: (text: string, filters: FileSearchFilters) => void;
  mountsOpen: boolean;
  onMountsOpenChange: (open: boolean) => void;
  connectNasTarget: StorageLocation | null;
  onConnectNasTargetChange: (target: StorageLocation | null) => void;
  transfersOpen: boolean;
  onTransfersOpenChange: (open: boolean) => void;
  inspectorNode: FileNode | null;
  inspectorOpen: boolean;
  transferOwner: string | null;
  onCloseInspector: () => void;
  onPreviewNode: (node: FileNode) => void;
  onOpenDirectPreview: (target: PreviewTarget, mode?: 'quick' | 'document') => void;
  onOpenApp: (appId: string, route?: string) => Promise<boolean>;
  sourcesTarget: FileNode | null;
  onCloseSources: () => void;
  onOpenSourceLocation: (target: {
    locationId: string;
    parentId: string | null;
    nodeId: string;
  }) => void;
  onJumpToMessage: (conversationId: string, messageId: string) => void;
  ops: ReturnType<typeof useFileOperations>;
  uploads: ReturnType<typeof useUploads>;
  downloads: ReturnType<typeof useDownloads>;
  onSelectId: (id: string | null) => void;
  onRefreshNodes: () => Promise<void>;
  onRefreshLocations: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export const FilesModalsHost: React.FC<FilesModalsHostProps> = ({
  section,
  locations,
  searchInput,
  searchDialogOpen,
  onSearchDialogOpenChange,
  onApplySearch,
  mountsOpen,
  onMountsOpenChange,
  connectNasTarget,
  onConnectNasTargetChange,
  transfersOpen,
  onTransfersOpenChange,
  inspectorNode,
  inspectorOpen,
  transferOwner,
  onCloseInspector,
  onPreviewNode,
  onOpenDirectPreview,
  onOpenApp,
  sourcesTarget,
  onCloseSources,
  onOpenSourceLocation,
  onJumpToMessage,
  ops,
  uploads,
  downloads,
  onSelectId,
  onRefreshNodes,
  onRefreshLocations,
  onNotify,
}) => {
  const confirm = useConfirm();
  const feedback = useFeedbackDialog();
  const purgePromptingRef = React.useRef(false);

  React.useEffect(() => {
    if (ops.purgeTarget.length === 0 || purgePromptingRef.current) return;
    purgePromptingRef.current = true;
    const targets = ops.purgeTarget;
    const summary = `${targets.slice(0, 5).map((item) => item.name).join('、')}${
      targets.length > 5 ? ` 等 ${targets.length} 项` : ''
    }`;
    void confirm({
      title: `彻底删除 ${targets.length} 项？`,
      description: `将从您的文件空间彻底移除并释放空间统计，且无法恢复：${summary}。已通过会话或共享发出的有效访问不受影响，待所有授权失效或撤销后系统自动回收物理存储。`,
      confirmLabel: '彻底删除',
      tone: 'danger',
    }).then((ok) => {
      purgePromptingRef.current = false;
      ops.setPurgeTarget([]);
      if (ok) {
        void ops.removeFiles(targets, true);
      }
    });
  }, [confirm, ops]);

  return (
  <>
    <FileOperationDialogs
      locations={locations}
      suggestedLocationId={section.kind === 'location' ? section.locationId : undefined}
      folderDialogOpen={ops.folderDialogOpen}
      onFolderDialogOpenChange={ops.setFolderDialogOpen}
      newFolderName={ops.newFolderName}
      onNewFolderNameChange={ops.setNewFolderName}
      folderBusy={ops.folderBusy}
      folderError={ops.folderError}
      onCreateFolderSubmit={(e) => void ops.handleCreateFolderSubmit(e)}
      renameTarget={ops.renameTarget}
      onCloseRename={() => ops.setRenameTarget(null)}
      renameValue={ops.renameValue}
      onRenameValueChange={ops.setRenameValue}
      renameBusy={ops.renameBusy}
      renameError={ops.renameError}
      onRenameSubmit={(e) => void ops.handleRenameSubmit(e)}
      shareTarget={ops.shareTarget}
      onCloseShare={() => ops.setShareTarget(null)}
      localUploadTarget={ops.localUploadTarget}
      onCloseLocalUpload={() => ops.setLocalUploadTarget([])}
      onUploadLocalFiles={async (files, destination) => {
        uploads.enqueue(files, destination);
        onNotify(`已加入上传队列，共 ${files.length} 个文件`);
      }}
      batchRename={ops.batchRename}
      onCloseBatchRename={() => ops.setBatchRename([])}
      onBatchRename={ops.handleBatchRename}
      archiveTask={ops.archiveTask}
      onCloseArchive={() => ops.setArchiveTask(null)}
      onArchiveComplete={(id, kind) => {
        ops.setArchiveTask(null);
        onSelectId(id);
        onNotify(kind === 'compress' ? 'ZIP 已保存' : 'ZIP 已解压');
        void onRefreshNodes();
      }}
      moveTarget={ops.moveTarget}
      onCloseMove={() => ops.setMoveTarget([])}
      onMoveFiles={(items, destination, destinationPath) =>
        ops.transferFiles({ mode: 'move', items }, destination, 'fail', destinationPath)
      }
      conflicts={ops.conflicts}
      onCloseConflicts={() => ops.setConflicts(null)}
      onResolveConflictsKeepBoth={(clipboard, destination) => {
        void ops.transferFiles(clipboard, destination, 'keepBoth');
      }}
    />

    {searchDialogOpen && (
      <FileSearchDialog
        locations={locations}
        initialText={searchInput}
        initialFilters={section.kind === 'smart' && section.view === 'search' ? section.filters : undefined}
        onClose={() => onSearchDialogOpenChange(false)}
        onApply={(text, filters) => {
          onApplySearch(text, filters);
          onSearchDialogOpenChange(false);
        }}
      />
    )}

    <StorageLocationsDialog
      open={mountsOpen}
      onOpenChange={onMountsOpenChange}
      locations={locations}
      syncing={ops.syncingNas}
      onSync={(id) => void ops.handleSyncNas(id)}
      onRefresh={() => void onRefreshLocations()}
      onConnectRemote={(location) => {
        onMountsOpenChange(false);
        onConnectNasTargetChange(location);
      }}
      onDisconnectRemote={(location) => {
        void confirm({
          title: `解绑「${location.name}」的个人账号？`,
          description: '解绑后将断开该外部存储位置的访问凭据，可随时重新连接。',
          confirmLabel: '确认解绑',
          tone: 'danger',
        }).then((ok) => {
          if (!ok) return;
          void disconnectRemoteLocation(location.id)
            .then(async () => {
              onNotify(`已解绑「${location.name}」的个人账号`);
              await onRefreshLocations();
            })
            .catch((err: unknown) =>
              feedback.error({
                title: '解绑存储账号失败',
                message: err instanceof Error ? err.message : '解绑失败',
              })
            );
        });
      }}
      onTestRemote={(location) => {
        void testRemoteLocation(location.id)
          .then(async (updated) => {
            if (updated.connectionStatus === 'connected') {
              onNotify(`「${location.name}」连接正常`);
            } else {
              feedback.warning({
                title: `「${location.name}」连接异常`,
                message:
                  updated.connectionStatus === 'auth_failed'
                    ? '凭据已失效，请重新验证账号后使用。'
                    : '该存储位置当前离线或不可达，请检查网络或服务状态。',
              });
            }
            await onRefreshLocations();
          })
          .catch((err: unknown) =>
            feedback.error({
              title: '连接检测失败',
              message: err instanceof Error ? err.message : '连接检测失败',
            })
          );
      }}
    />

    {connectNasTarget && (
      <NasConnectDialog
        location={connectNasTarget}
        onClose={() => onConnectNasTargetChange(null)}
        onConnected={() => {
          onNotify(`已成功连接「${connectNasTarget.name}」`);
          void Promise.all([onRefreshLocations(), onRefreshNodes()]);
        }}
      />
    )}

    <TransferDialog
      open={transfersOpen}
      onOpenChange={onTransfersOpenChange}
      uploads={uploads}
      downloads={downloads}
    />

    {sourcesTarget && (
      <FileSourcesDialog
        key={sourcesTarget.id}
        node={sourcesTarget}
        onClose={onCloseSources}
        onOpenLocation={onOpenSourceLocation}
        onJumpToMessage={onJumpToMessage}
        onManageShare={ops.setShareTarget}
      />
    )}

    {inspectorOpen && inspectorNode && (
      <FileInspectorDialog
        key={`${transferOwner ?? 'anon'}:${inspectorNode.id}`}
        node={inspectorNode}
        location={locations.find((l) => l.id === inspectorNode.locationId)?.name ?? inspectorNode.locationId}
        isManagedLocation={locations.find((l) => l.id === inspectorNode.locationId)?.mode === 'managed'}
        onPreview={() => onPreviewNode(inspectorNode)}
        onTrash={() => void ops.removeFiles([inspectorNode], false)}
        onChange={onRefreshNodes}
        onClose={onCloseInspector}
        onVersionPreview={(version: FileVersion) => {
          const locName = locations.find((l) => l.id === inspectorNode.locationId)?.name ?? inspectorNode.locationId;
          onOpenDirectPreview(buildPreviewTargetFromVersion(inspectorNode, version, locName), 'document');
        }}
        onVersionDownload={(version: FileVersion) => {
          triggerDirectDownload(
            getFileVersionContentUrl(inspectorNode.id, version.versionId, { download: true, recordRecent: false }),
            inspectorNode.name
          );
          onNotify(`已开始下载历史版本 V${version.version}`);
        }}
        onOpenBusinessLink={(link) => {
          if (!link.projectId) return;
          void onOpenApp('production.management', '/collab')
            .then((ok) => {
              if (!ok) onNotify('请在桌面宿主环境中打开以跨应用跳转');
            })
            .catch((err: unknown) => onNotify(err instanceof Error ? err.message : '无法打开生产管理'));
        }}
        onVersionUpload={(file) => {
          uploads.enqueue(
            [file],
            { locationId: inspectorNode.locationId, parentId: inspectorNode.parentId },
            false,
            inspectorNode.id,
            inspectorNode.etag ?? undefined
          );
          onTransfersOpenChange(true);
        }}
      />
    )}
  </>
  );
};
