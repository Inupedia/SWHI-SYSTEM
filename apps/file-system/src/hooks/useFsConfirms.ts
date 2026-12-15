import { useConfirm } from '@swhi/system-ui/patterns/confirm-context';
import { formatBytes } from '../lib/format';
import type { FsBrowserState } from '../state/useFsBrowser';

export function useFsConfirms(browser: FsBrowserState) {
  const confirm = useConfirm();

  const confirmTrash = async () => {
    if (browser.selectionCount === 0) return;
    const ok = await confirm({
      title: '移入企业回收站？',
      description: `将移入 ${browser.selectionCount} 项（可恢复）。不影响本地磁盘。`,
      confirmLabel: '移入回收站',
      tone: 'danger',
    });
    if (!ok) return;
    await browser.trashSelected();
    browser.setDeleteIntent(null);
  };

  const confirmRestore = async () => {
    if (browser.selectionCount === 0) return;
    const ok = await confirm({
      title: '恢复选中项？',
      description: `恢复 ${browser.selectionCount} 项到原位置。`,
      confirmLabel: '恢复',
    });
    if (!ok) return;
    await browser.restoreSelected();
  };

  const confirmPurge = async () => {
    if (browser.selectionCount === 0) return;
    const ok = await confirm({
      title: '永久删除？',
      description: `将永久删除 ${browser.selectionCount} 项，不可恢复。`,
      confirmLabel: '永久删除',
      tone: 'danger',
    });
    if (!ok) return;
    await browser.purgeSelected();
  };

  const confirmUpload = async (file: File): Promise<boolean> => {
    return confirm({
      title: '确认上传？',
      description: `将显式上传「${file.name}」（${formatBytes(file.size)}）。不会静默上传。`,
      confirmLabel: '上传',
    });
  };

  const alertUploadFailed = async (err: unknown) => {
    await confirm({
      title: '上传失败',
      description: err instanceof Error ? err.message : '上传失败',
      confirmLabel: '知道了',
    });
  };

  return {
    confirmTrash,
    confirmRestore,
    confirmPurge,
    confirmUpload,
    alertUploadFailed,
  };
}
