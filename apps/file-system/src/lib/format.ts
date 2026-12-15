import type { FsEntry } from '@swhi/file-system-contracts';

export function formatBytes(size?: number): string {
  if (size == null) return '—';
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  if (size < 1024 * 1024 * 1024) return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  return `${(size / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

export function formatModified(iso?: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  const time = date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
  if (sameDay) return `今天 ${time}`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate();
  if (isYesterday) return `昨天 ${time}`;
  return date.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function typeLabelFor(entry: FsEntry): string {
  if (entry.kind === 'folder') return '文件夹';
  if (entry.mimeType?.startsWith('image/')) return '图像';
  if (entry.mimeType === 'application/pdf') return 'PDF 文档';
  if (entry.mimeType?.includes('acad') || entry.name.toLowerCase().endsWith('.dwg')) {
    return 'CAD 图纸';
  }
  const ext = entry.name.includes('.') ? entry.name.split('.').pop()?.toUpperCase() : undefined;
  return ext ? `${ext} 文件` : '文件';
}

export function monthGroupLabel(iso?: string): string {
  if (!iso) return '未分组';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '未分组';
  return `${date.getFullYear()}年${date.getMonth() + 1}月`;
}

export function isImageEntry(entry: FsEntry): boolean {
  if (entry.kind !== 'file') return false;
  if (entry.mimeType?.startsWith('image/')) return true;
  return /\.(png|jpe?g|gif|webp|bmp|heic)$/i.test(entry.name);
}

export function filterEntries(entries: readonly FsEntry[], freeText: string, ext?: string[]): FsEntry[] {
  const q = freeText.trim().toLowerCase();
  return entries.filter((entry) => {
    if (ext?.length) {
      const nameExt = entry.name.includes('.') ? entry.name.split('.').pop()!.toLowerCase() : '';
      if (!ext.map((e) => e.toLowerCase()).includes(nameExt)) return false;
    }
    if (!q) return true;
    return entry.name.toLowerCase().includes(q);
  });
}
