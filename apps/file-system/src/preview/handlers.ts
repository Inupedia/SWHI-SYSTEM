import type { FsEntry } from '@swhi/file-system-contracts';

export type FsPreviewKind =
  | 'image'
  | 'pdf'
  | 'markdown'
  | 'text'
  | 'audio'
  | 'video'
  | 'cad'
  | 'docx'
  | 'pptx'
  | 'sheet'
  | 'office-legacy'
  | 'folder'
  | 'none';

export function isDxfEntry(entry: FsEntry): boolean {
  const mime = entry.mimeType ?? '';
  return mime === 'image/vnd.dxf' || /\.dxf$/i.test(entry.name);
}

export function isDwgEntry(entry: FsEntry): boolean {
  const mime = entry.mimeType ?? '';
  return (
    mime === 'application/acad' ||
    mime === 'application/x-acad' ||
    mime === 'image/vnd.dwg' ||
    /\.dwg$/i.test(entry.name)
  );
}

export function resolveFsPreviewHandler(entry: FsEntry | null | undefined): FsPreviewKind {
  if (!entry) return 'none';
  if (entry.kind === 'folder') return 'folder';
  const mime = entry.mimeType ?? '';
  const name = entry.name;

  if (mime.startsWith('image/') || /\.(png|jpe?g|gif|webp|svg|bmp|ico)$/i.test(name)) return 'image';
  if (mime === 'application/pdf' || /\.pdf$/i.test(name)) return 'pdf';
  if (mime === 'text/markdown' || /\.md$/i.test(name)) return 'markdown';

  if (
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    /\.docx$/i.test(name)
  ) {
    return 'docx';
  }
  if (
    mime === 'application/vnd.openxmlformats-officedocument.presentationml.presentation' ||
    /\.pptx$/i.test(name)
  ) {
    return 'pptx';
  }
  if (
    mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
    mime === 'application/vnd.ms-excel' ||
    mime === 'text/csv' ||
    /\.(xlsx|xls|csv)$/i.test(name)
  ) {
    return 'sheet';
  }
  if (
    mime === 'application/msword' ||
    mime === 'application/vnd.ms-powerpoint' ||
    mime === 'application/vnd.oasis.opendocument.text' ||
    mime === 'application/vnd.oasis.opendocument.presentation' ||
    /\.(doc|ppt|odt|odp)$/i.test(name)
  ) {
    return 'office-legacy';
  }

  if (
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    /\.(txt|json|ts|tsx|js|jsx|css|html|xml|log|yml|yaml)$/i.test(name)
  ) {
    return 'text';
  }
  if (mime.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|flac|aac)$/i.test(name)) return 'audio';
  if (mime.startsWith('video/') || /\.(mp4|webm|mov|mkv)$/i.test(name)) return 'video';
  if (isDxfEntry(entry) || isDwgEntry(entry)) return 'cad';
  return 'none';
}

/** Adjacent Quick Look: DXF + OOXML/sheet yes; DWG / legacy Office stubs no. */
export function isPreviewableEntry(entry: FsEntry): boolean {
  const kind = resolveFsPreviewHandler(entry);
  if (kind === 'none' || kind === 'folder' || kind === 'office-legacy') return false;
  if (kind === 'cad') return isDxfEntry(entry);
  return true;
}
