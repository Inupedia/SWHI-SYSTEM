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

interface LocalMountBase {
  id: string;
  rootName: string;
}

interface DirectoryAccessHandle extends FileSystemDirectoryHandle {
  queryPermission?(options: { mode: 'read' }): Promise<PermissionState>;
  requestPermission?(options: { mode: 'read' }): Promise<PermissionState>;
  entries(): AsyncIterableIterator<[string, FileSystemHandle]>;
}

export type LocalMountState =
  | (LocalMountBase & { mode: 'native'; handle: DirectoryAccessHandle })
  | (LocalMountBase & { mode: 'snapshot'; entries: LocalEntry[] });

declare global {
  interface Window {
    showDirectoryPicker?: (options?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
  }
}

export function localDirectoryMode(): 'native' | 'embedded' | 'compatibility' {
  if (!window.isSecureContext || typeof window.showDirectoryPicker !== 'function') return 'compatibility';
  return window.top === window ? 'native' : 'embedded';
}

function id(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function directoryEntry(name: string, parentPath: string): LocalEntry {
  const relativePath = parentPath ? `${parentPath}/${name}` : name;
  return { id: relativePath, name, kind: 'folder', relativePath, parentPath, sizeBytes: 0,
    mimeType: 'inode/directory', extension: '', updatedAt: '' };
}

function fileEntry(file: File, parentPath: string): LocalEntry {
  const relativePath = parentPath ? `${parentPath}/${file.name}` : file.name;
  const dot = file.name.lastIndexOf('.');
  return {
    id: relativePath,
    kind: 'file',
    name: file.name,
    relativePath,
    parentPath,
    sizeBytes: file.size,
    mimeType: file.type || 'application/octet-stream',
    extension: dot > 0 ? file.name.slice(dot + 1).toLowerCase() : '',
    updatedAt: new Date(file.lastModified).toISOString(),
    file,
  };
}

export async function pickLocalDirectoryNative(): Promise<LocalMountState> {
  if (localDirectoryMode() !== 'native' || !window.showDirectoryPicker) {
    throw new Error('请在安全的 Files 独立标签页中授权本地目录');
  }
  const handle = await window.showDirectoryPicker({ mode: 'read' }) as DirectoryAccessHandle;
  return { id: id(), mode: 'native', rootName: handle.name, handle };
}

export async function queryLocalDirectoryPermission(mount: LocalMountState): Promise<'granted' | 'prompt' | 'denied'> {
  if (mount.mode === 'snapshot') return 'granted';
  if (!mount.handle.queryPermission) return 'prompt';
  try {
    return await mount.handle.queryPermission({ mode: 'read' });
  } catch {
    return 'prompt';
  }
}

export async function requestLocalDirectoryPermission(mount: LocalMountState): Promise<boolean> {
  if (mount.mode === 'snapshot') return true;
  if (!mount.handle.requestPermission) return false;
  return await mount.handle.requestPermission({ mode: 'read' }) === 'granted';
}

export async function readLocalDirectory(mount: LocalMountState, relative: string, signal: AbortSignal): Promise<LocalEntry[]> {
  if (mount.mode === 'snapshot') return mount.entries.filter((entry) => entry.parentPath === relative);
  const permitted = await mount.handle.queryPermission?.({ mode: 'read' });
  if (permitted && permitted !== 'granted') throw new DOMException('需要重新授权此本地目录', 'NotAllowedError');
  let folder: FileSystemDirectoryHandle = mount.handle;
  for (const segment of relative.split('/').filter(Boolean)) {
    signal.throwIfAborted();
    folder = await folder.getDirectoryHandle(segment);
  }

  const entries: LocalEntry[] = [];
  for await (const [name, child] of (folder as DirectoryAccessHandle).entries()) {
    signal.throwIfAborted();
    if (name.startsWith('.')) continue;
    if (child.kind === 'directory') {
      entries.push(directoryEntry(name, relative));
    } else {
      const handle = child as FileSystemFileHandle;
      entries.push({ ...fileEntry(await handle.getFile(), relative), fileHandle: handle });
    }
  }
  return entries;
}

export function buildLocalMountFromFileList(fileList: FileList): LocalMountState | null {
  const files = Array.from(fileList);
  if (!files.length) return null;

  const rootName = files[0]?.webkitRelativePath.split('/')[0] || '本地已选目录';
  const folders = new Map<string, LocalEntry>();
  const entries: LocalEntry[] = [];
  for (const file of files) {
    const segments = file.webkitRelativePath.split('/').slice(1, -1);
    if ([...segments, file.name].some((segment) => segment.startsWith('.'))) continue;
    let parentPath = '';
    for (const segment of segments) {
      const folder = directoryEntry(segment, parentPath);
      folders.set(folder.id, folder);
      parentPath = folder.id;
    }
    entries.push(fileEntry(file, parentPath));
  }

  return { id: id(), rootName, mode: 'snapshot', entries: [...folders.values(), ...entries] };
}

function openLocalMountDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('swhi-files-local', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('locations', { keyPath: 'id' });
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

export async function storedLocalMounts(): Promise<LocalMountState[]> {
  const db = await openLocalMountDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction('locations').objectStore('locations').getAll();
      request.onsuccess = () => resolve(request.result as LocalMountState[]);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export async function storeLocalMount(mount: LocalMountState, remove = false): Promise<void> {
  if (mount.mode !== 'native') return;
  const db = await openLocalMountDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction('locations', 'readwrite');
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
      const store = transaction.objectStore('locations');
      if (remove) store.delete(mount.id);
      else store.put(mount);
    });
  } finally {
    db.close();
  }
}
