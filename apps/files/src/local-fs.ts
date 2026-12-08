/**
 * F06 Browser Local Computer Access:
 * - Primary path: File System Access API (`window.showDirectoryPicker`) in Chromium secure contexts.
 * - Graceful fallback: `<input type="file" webkitdirectory multiple>` for non-HTTPS LAN / Safari / Firefox.
 * In BOTH modes, local originals stay strictly on the user's computer — ZERO server upload for browsing & Quick Look!
 */

export interface LocalEntry {
  id: string;
  name: string;
  kind: 'file' | 'folder';
  relativePath: string;
  parentPath: string;
  sizeBytes: number;
  mimeType: string;
  extension: string;
  updatedAt: string;
  file?: File;
  fileHandle?: FileSystemFileHandle;
}

export interface LocalMountState {
  rootName: string;
  mode: 'fs_access_api' | 'webkitdirectory_fallback';
  entries: LocalEntry[];
}

declare global {
  interface Window {
    showDirectoryPicker?: (options?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
  }
}

export function supportsNativeDirectoryPicker(): boolean {
  return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function' && window.isSecureContext;
}

function getExt(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx > 0 && idx < name.length - 1 ? name.slice(idx + 1).toLowerCase() : '';
}

export async function pickLocalDirectoryNative(): Promise<LocalMountState> {
  if (!window.showDirectoryPicker) {
    throw new Error('当前浏览器环境不支持 File System Access API');
  }
  const dirHandle = await window.showDirectoryPicker({ mode: 'read' });
  const entries: LocalEntry[] = [];

  const walk = async (handle: FileSystemDirectoryHandle, prefix: string, depth: number) => {
    if (depth > 4 || entries.length >= 1000) return;
    const iter = (handle as unknown as {
      entries(): AsyncIterableIterator<[string, FileSystemHandle]>;
    }).entries();
    for await (const [name, child] of iter) {
      if (entries.length >= 1000) break;
      if (name.startsWith('.')) continue;
      const rel = prefix ? `${prefix}/${name}` : name;
      if (child.kind === 'directory') {
        entries.push({
          id: `local:dir:${rel}`,
          name,
          kind: 'folder',
          relativePath: rel,
          parentPath: prefix,
          sizeBytes: 0,
          mimeType: 'inode/directory',
          extension: '',
          updatedAt: new Date().toISOString(),
        });
        await walk(child as FileSystemDirectoryHandle, rel, depth + 1);
      } else {
        const fh = child as FileSystemFileHandle;
        const file = await fh.getFile();
        entries.push({
          id: `local:file:${rel}`,
          name,
          kind: 'file',
          relativePath: rel,
          parentPath: prefix,
          sizeBytes: file.size,
          mimeType: file.type || 'application/octet-stream',
          extension: getExt(name),
          updatedAt: new Date(file.lastModified).toISOString(),
          file,
          fileHandle: fh,
        });
      }
    }
  };

  await walk(dirHandle, '', 0);
  return {
    rootName: dirHandle.name,
    mode: 'fs_access_api',
    entries,
  };
}

export function buildLocalMountFromFileList(fileList: FileList): LocalMountState | null {
  const files = Array.from(fileList);
  if (files.length === 0) return null;

  const firstRel = (files[0] as File & { webkitRelativePath?: string }).webkitRelativePath || files[0]!.name;
  const rootName = firstRel.includes('/') ? firstRel.split('/')[0]! : '本地已选目录';

  const seenFolders = new Set<string>();
  const entries: LocalEntry[] = [];

  for (const file of files.slice(0, 1000)) {
    const rawRel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    const parts = rawRel.split('/').filter(Boolean);
    const trimmedParts = parts.length > 1 && parts[0] === rootName ? parts.slice(1) : parts;
    if (trimmedParts.some((p) => p.startsWith('.'))) continue;

    // Synthesize intermediate folders
    let acc = '';
    for (let i = 0; i < trimmedParts.length - 1; i++) {
      const seg = trimmedParts[i]!;
      const parentPath = acc;
      acc = acc ? `${acc}/${seg}` : seg;
      if (!seenFolders.has(acc)) {
        seenFolders.add(acc);
        entries.push({
          id: `local:dir:${acc}`,
          name: seg,
          kind: 'folder',
          relativePath: acc,
          parentPath,
          sizeBytes: 0,
          mimeType: 'inode/directory',
          extension: '',
          updatedAt: new Date().toISOString(),
        });
      }
    }

    const name = trimmedParts[trimmedParts.length - 1] ?? file.name;
    const rel = trimmedParts.join('/');
    entries.push({
      id: `local:file:${rel}`,
      name,
      kind: 'file',
      relativePath: rel,
      parentPath: acc,
      sizeBytes: file.size,
      mimeType: file.type || 'application/octet-stream',
      extension: getExt(name),
      updatedAt: new Date(file.lastModified).toISOString(),
      file,
    });
  }

  return {
    rootName,
    mode: 'webkitdirectory_fallback',
    entries,
  };
}
