import type { FsPreviewSource } from './useFsPreview';

export const OFFICE_MAX_BYTES = 32 * 1024 * 1024;

export async function loadPreviewBytes(source: FsPreviewSource): Promise<ArrayBuffer> {
  if (source.localFile) {
    if (source.localFile.size > OFFICE_MAX_BYTES) {
      throw new Error('文件超出在线预览的 32 MiB 上限');
    }
    return source.localFile.arrayBuffer();
  }
  if (!source.url) throw new Error('无法读取文件');
  const size = source.entry.sizeBytes ?? 0;
  if (size > OFFICE_MAX_BYTES) {
    throw new Error('文件超出在线预览的 32 MiB 上限');
  }
  const res = await fetch(source.url, { credentials: 'include' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = await res.arrayBuffer();
  if (buf.byteLength > OFFICE_MAX_BYTES) {
    throw new Error('文件超出在线预览的 32 MiB 上限');
  }
  return buf;
}
