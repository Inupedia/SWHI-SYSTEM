import React from 'react';
import type { FileNode, StorageLocation } from '@swhi/system-contracts';
import { useConfirm, useFeedbackDialog } from '@swhi/system-ui';
import {
  disconnectRemoteLocation,
  testRemoteLocation,
  type FileSearchFilters,
} from '../../api';
import { FileOperationDialogs } from '../file-operations/FileOperationDialogs';
import { FileSourcesDialog } from '../file-operations/FileSourcesDialog';
import type { useFileOperations } from '../file-operations/useFileOperations';
import { NasConnectDialog } from '../mounts/NasConnectDialog';
import { StorageLocationsDialog } from '../mounts/StorageLocationsDialog';
import type { Directory } from '../navigator/useFilesNavigation';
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
      description: `彻底删除后无法从回收站恢复。将删除：${summary}。`,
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
  </>
  );
};
