import { useCallback, useState } from 'react';
import type { ClipboardPinboard } from '@swhi/system-contracts';
import type { SystemCore } from '@swhi/system-core';
import { messageOf, notify, useConfirm } from '@swhi/system-ui';
import type { WorkspaceController } from '../services/workspace-controller';
import type { ClipboardDisplayCard } from './clipboard-presentation';
import type { ClipboardService } from './clipboard-service';
import { deliverClipboardSelection } from './clipboard-target-registry';

export function useClipboardShelfActions(params: {
  core: SystemCore;
  workspace: WorkspaceController;
  clipboard: ClipboardService;
  activePinboard: ClipboardPinboard | null;
  pinboards: readonly ClipboardPinboard[];
  setActiveBoardId: (id: 'history' | string) => void;
  setSelectedIndex: (idx: number) => void;
  setPreviewItem: (card: ClipboardDisplayCard | null) => void;
  closeShelf: () => void;
}) {
  const {
    core,
    workspace,
    clipboard,
    activePinboard,
    pinboards,
    setActiveBoardId,
    setSelectedIndex,
    setPreviewItem,
    closeShelf,
  } = params;
  const confirm = useConfirm();
  const [syncingOs, setSyncingOs] = useState(false);

  const handleActivatePaste = useCallback(
    async (card: ClipboardDisplayCard) => {
      setPreviewItem(null);
      const outcome = await deliverClipboardSelection({
        text: card.contentText,
        contentKind: card.classified.kind,
        core,
        runtime: workspace.runtime,
      });
      if (outcome === 'copied-only') {
        notify.success('已复制到剪贴板，可按 ⌘V / Ctrl+V 粘贴');
      } else {
        notify.success('已粘贴至当前焦点');
      }
    },
    [core, workspace.runtime, setPreviewItem]
  );

  const handleCopyOnly = useCallback(
    async (card: ClipboardDisplayCard) => {
      try {
        await workspace.runtime.clipboard.writeText(card.contentText);
        notify.success('已复制到系统剪贴板');
      } catch {
        notify.error('写入系统剪贴板失败');
      }
    },
    [workspace.runtime.clipboard]
  );

  const handlePinToBoard = useCallback(
    async (card: ClipboardDisplayCard, targetPinboardId?: string) => {
      try {
        const res = await clipboard.pinItem({
          contentText: card.contentText,
          pinboardId:
            targetPinboardId ??
            (activePinboard ? activePinboard.id : pinboards[0]?.id),
          sourceAppId: card.sourceAppId,
          sourceLabel: card.sourceLabel,
        });
        notify.success(`已固定到「${res.pinboard.name}」`);
      } catch (err) {
        notify.error(messageOf(err, '固定片段失败'));
      }
    },
    [clipboard, activePinboard, pinboards]
  );

  const handleUnpin = useCallback(
    async (card: ClipboardDisplayCard) => {
      if (!card.pinId) return;
      try {
        await clipboard.unpinItem(card.pinId);
        notify.success('已从固定板移除');
      } catch (err) {
        notify.error(messageOf(err, '移除固定项失败'));
      }
    },
    [clipboard]
  );

  const handleSyncOsClipboard = useCallback(async () => {
    setSyncingOs(true);
    try {
      const res = await clipboard.syncFromSystemClipboard();
      if (!res.ok) {
        notify.error(res.message);
      } else {
        notify.success(res.added ? '已同步系统剪贴板最新内容' : '当前内容已在历史首位');
        setActiveBoardId('history');
        setSelectedIndex(0);
      }
    } finally {
      setSyncingOs(false);
    }
  }, [clipboard, setActiveBoardId, setSelectedIndex]);

  const handleRetentionChange = useCallback(
    async (days: number) => {
      try {
        await clipboard.updateRetentionDays(days);
        notify.success(
          days <= 0
            ? '已切换为仅本次会话记录'
            : `剪贴历史保存时间已设为 ${days === 30 ? '30 天（一个月）' : `${days} 天`}`
        );
      } catch (err) {
        notify.error(messageOf(err, '更新保存时间失败'));
      }
    },
    [clipboard]
  );

  const handleClearHistory = useCallback(async () => {
    const ok = await confirm({
      title: '清空剪贴板历史？',
      description: '将永久清空所有未固定的剪贴历史记录，已保存到固定板的内容不受影响。',
      confirmLabel: '清空历史',
      cancelLabel: '取消',
      tone: 'danger',
    });
    if (!ok) return;
    clipboard.clearHistory();
    notify.success('已清空剪贴板历史');
  }, [confirm, clipboard]);

  const handleDeleteActiveBoard = useCallback(async () => {
    if (!activePinboard) return;
    const ok = await confirm({
      title: `删除固定板「${activePinboard.name}」？`,
      description: '该固定板内的所有固定片段将一并永久移除，此操作无法撤销。',
      confirmLabel: '删除固定板',
      cancelLabel: '取消',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await clipboard.deletePinboard(activePinboard.id);
      setActiveBoardId('history');
      notify.success(`已删除固定板「${activePinboard.name}」`);
    } catch (err) {
      notify.error(messageOf(err, '删除固定板失败'));
    }
  }, [activePinboard, confirm, clipboard, setActiveBoardId]);

  const handlePreviewFileRef = useCallback(
    (resourceId: string, versionId?: string | null) => {
      setPreviewItem(null);
      closeShelf();
      workspace.filesIntentRouter.openReference('preview', {
        v: 1,
        resourceId,
        revision: versionId ? { mode: 'pinned', versionId } : { mode: 'latest' },
      });
    },
    [closeShelf, workspace.filesIntentRouter, setPreviewItem]
  );

  return {
    syncingOs,
    handleActivatePaste,
    handleCopyOnly,
    handlePinToBoard,
    handleUnpin,
    handleSyncOsClipboard,
    handleRetentionChange,
    handleClearHistory,
    handleDeleteActiveBoard,
    handlePreviewFileRef,
  };
}
