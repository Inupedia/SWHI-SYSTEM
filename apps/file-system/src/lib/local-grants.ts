import type { FsEntry } from '@swhi/file-system-contracts';

/** B/S local directory authorization (ADR-022 / architecture § local). C/S uses Companion grants later. */

export type LocalDirectoryMode = 'native' | 'embedded' | 'compatibility' | 'unsupported';

interface DirectoryAccessHandle extends FileSystemDirectoryHandle {
  queryPermission?(options: { mode: 'read' }): Promise<PermissionState>;
  requestPermission?(options: { mode: 'read' }): Promise<PermissionState>;
  entries(): AsyncIterableIterator<[string, FileSystemHandle]>;
}

declare global {
  interface Window {
    showDirectoryPicker?: (options?: {
      mode?: 'read' | 'readwrite';
      id?: string;
      startIn?: string;
    }) => Promise<FileSystemDirectoryHandle>;
  }
}

export type LocalMount =
  | {
      id: string;
      rootName: string;
      mode: 'native';
      handle: DirectoryAccessHandle;
    }
  | {
      id: string;
      rootName: string;
      mode: 'snapshot';
      /** Flat list with parentPath '' = root children */
      entries: Array<{
        id: string;
        name: string;
        kind: 'file' | 'folder';
        parentPath: string;
        sizeBytes: number;
        mimeType?: string;
        modifiedAt?: string;
        file?: File;
      }>;
    };

function newId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) =>
    b.toString(16).padStart(2, '0')
  ).join('');
}

/** Detect how local folders can be authorized in this browsing context. */
export function detectLocalDirectoryMode(): LocalDirectoryMode {
  if (typeof window === 'undefined') return 'unsupported';
  const hasPicker = typeof window.showDirectoryPicker === 'function';
  if (!window.isSecureContext) {
    return 'compatibility'; // webkitdirectory only
  }
  if (!hasPicker) return 'compatibility';
  if (window.top !== window) return 'embedded'; // FSA blocked/fragile in iframe
  return 'native';
}

export function localAuthorizeCopy(mode: LocalDirectoryMode): {
  title: string;
  detail: string;
  primaryLabel: string | null;
} {
  switch (mode) {
    case 'native':
      return {
        title: '添加本机文件夹',
        detail:
          '可多次添加桌面、文档或各盘根等目录，聚合在「本地电脑」下只读浏览（非整盘授权）。原件不会自动上传；写/删需桌面端（FS-N2）。',
        primaryLabel: '添加本地目录',
      };
    case 'embedded':
      return {
        title: '请在独立标签页授权',
        detail:
          '当前为嵌入窗口，浏览器限制持久本地授权。请在独立打开的文件系统应用中添加目录，或使用兼容模式（仅本会话）。',
        primaryLabel: '兼容模式选择目录',
      };
    case 'compatibility':
      return {
        title: '添加本机文件夹',
        detail:
          '当前环境不支持 File System Access API。可使用兼容模式多次选择目录（仅本会话有效，刷新后需重选；非整盘）。',
        primaryLabel: '选择本地目录（兼容模式）',
      };
    default:
      return {
        title: '无法访问本地文件夹',
        detail: '此浏览器/环境不支持选择本地目录。企业空间仍可正常使用；盘符级「此电脑」需桌面端（C/S）。',
        primaryLabel: null,
      };
  }
}

const LOCAL_IDB_NAME = 'swhi-fs-local';
const LOCAL_IDB_STORE = 'locations';

function openLocalMountDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(LOCAL_IDB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(LOCAL_IDB_STORE)) {
        db.createObjectStore(LOCAL_IDB_STORE, { keyPath: 'id' });
      }
    };
    request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed'));
    request.onsuccess = () => resolve(request.result);
  });
}

/** Persist native FSA handles only (snapshots stay session-only). */
export async function storeLocalMount(mount: LocalMount): Promise<void> {
  if (mount.mode !== 'native') return;
  const db = await openLocalMountDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(LOCAL_IDB_STORE, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB write aborted'));
      tx.objectStore(LOCAL_IDB_STORE).put(mount);
    });
  } finally {
    db.close();
  }
}

export async function removeStoredLocalMount(mountId: string): Promise<void> {
  const db = await openLocalMountDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(LOCAL_IDB_STORE, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB delete aborted'));
      tx.objectStore(LOCAL_IDB_STORE).delete(mountId);
    });
  } finally {
    db.close();
  }
}

export async function storedLocalMounts(): Promise<LocalMount[]> {
  const db = await openLocalMountDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction(LOCAL_IDB_STORE).objectStore(LOCAL_IDB_STORE).getAll();
      request.onsuccess = () => resolve((request.result as LocalMount[]) ?? []);
      request.onerror = () => reject(request.error ?? new Error('IndexedDB read failed'));
    });
  } finally {
    db.close();
  }
}

/** `local:{mountId}:{relative}` → mountId */
export function mountIdFromLocalEntryId(entryId: string): string | null {
  const match = /^local:([^:]+):/.exec(entryId);
  return match?.[1] ?? null;
}

export function localMountRootEntryId(mountId: string): string {
  return `local:${mountId}:`;
}

/** Virtual 「本地电脑」 children — one folder per authorized mount. */
export function listVirtualLocalRoots(mounts: readonly LocalMount[]): FsEntry[] {
  return mounts.map((mount) => ({
    id: localMountRootEntryId(mount.id),
    name: mount.mode === 'snapshot' ? `${mount.rootName}（本次）` : mount.rootName,
    kind: 'folder' as const,
    parentId: null,
    sizeBytes: 0,
    mimeType: 'inode/directory',
    sourceKind: 'local_browser' as const,
  }));
}

/** Chromium: showDirectoryPicker (read-only). Must run from a user gesture. */
export async function pickLocalDirectoryNative(): Promise<LocalMount> {
  if (detectLocalDirectoryMode() !== 'native' || !window.showDirectoryPicker) {
    throw new Error('当前页面不支持持久本地目录授权');
  }
  const handle = (await window.showDirectoryPicker({
    mode: 'read',
    id: 'swhi-fs-local',
  })) as DirectoryAccessHandle;
  return { id: newId(), rootName: handle.name || '本地目录', mode: 'native', handle };
}

type SnapshotEntry = Extract<LocalMount, { mode: 'snapshot' }>['entries'][number];

/** Fallback: input[webkitdirectory] session snapshot (Safari / non-HTTPS / iframe). */
export function buildLocalMountFromFileList(fileList: FileList): LocalMount | null {
  const files = Array.from(fileList);
  if (!files.length) return null;
  const rootName = files[0]?.webkitRelativePath.split('/')[0] || '本地已选目录';
  const folders = new Map<string, SnapshotEntry>();
  const entries: SnapshotEntry[] = [];

  for (const file of files) {
    // webkitRelativePath: "RootName/sub/.../file.ext" — skip root segment
    const segments = file.webkitRelativePath.split('/').slice(1, -1);
    if ([...segments, file.name].some((s) => s.startsWith('.'))) continue;
    let parentPath = '';
    for (const segment of segments) {
      const id = parentPath ? `${parentPath}/${segment}` : segment;
      if (!folders.has(id)) {
        folders.set(id, {
          id,
          name: segment,
          kind: 'folder',
          parentPath,
          sizeBytes: 0,
          mimeType: 'inode/directory',
        });
      }
      parentPath = id;
    }
    const id = parentPath ? `${parentPath}/${file.name}` : file.name;
    entries.push({
      id,
      name: file.name,
      kind: 'file',
      parentPath,
      sizeBytes: file.size,
      mimeType: file.type || 'application/octet-stream',
      modifiedAt: new Date(file.lastModified).toISOString(),
      file,
    });
  }

  return {
    id: newId(),
    rootName,
    mode: 'snapshot',
    entries: [...folders.values(), ...entries],
  };
}

function toFsEntry(
  row: {
    id: string;
    name: string;
    kind: 'file' | 'folder';
    parentPath: string;
    sizeBytes: number;
    mimeType?: string;
    modifiedAt?: string;
  },
  rootId: string
): FsEntry {
  return {
    id: `local:${rootId}:${row.id || '__root__'}`,
    name: row.name,
    kind: row.kind,
    parentId: row.parentPath
      ? `local:${rootId}:${row.parentPath}`
      : `local:${rootId}:`,
    sizeBytes: row.sizeBytes,
    mimeType: row.mimeType,
    modifiedAt: row.modifiedAt,
    sourceKind: 'local_browser',
  };
}

export interface ListLocalOptions {
  /**
   * When true (default for browse), skip per-file `getFile()` so large folders
   * paint quickly. Metadata can be filled later via `enrichLocalFileMeta`.
   */
  light?: boolean;
  /** Max concurrent getFile when light=false or during enrich. */
  concurrency?: number;
}

async function ensureLocalFolder(
  mount: Extract<LocalMount, { mode: 'native' }>,
  relative: string
): Promise<DirectoryAccessHandle> {
  const status = await mount.handle.queryPermission?.({ mode: 'read' });
  if (status && status !== 'granted') {
    const next = await mount.handle.requestPermission?.({ mode: 'read' });
    if (next !== 'granted') throw new DOMException('需要重新授权此本地目录', 'NotAllowedError');
  }
  let folder: FileSystemDirectoryHandle = mount.handle;
  for (const segment of relative.split('/').filter(Boolean)) {
    folder = await folder.getDirectoryHandle(segment);
  }
  return folder as DirectoryAccessHandle;
}

/** Resolve a File blob for preview from a `local:{mountId}:{rel}` entry id. */
export async function getLocalFileFromEntryId(
  mount: LocalMount,
  entryId: string
): Promise<File | null> {
  const relative = localRelativeFromEntryId(entryId, mount.id);
  if (!relative) return null;
  if (mount.mode === 'snapshot') {
    const row = mount.entries.find((e) => e.id === relative && e.kind === 'file');
    return row?.file ?? null;
  }
  const folder = await ensureLocalFolder(mount, relative.split('/').slice(0, -1).join('/'));
  const name = relative.split('/').pop();
  if (!name) return null;
  const handle = await folder.getFileHandle(name);
  return handle.getFile();
}

/** List one folder level under a mount. `relative` '' = root. */
export async function listLocalMountEntries(
  mount: LocalMount,
  relative: string,
  options: ListLocalOptions = {}
): Promise<FsEntry[]> {
  const light = options.light !== false;

  if (mount.mode === 'snapshot') {
    return mount.entries
      .filter((e) => e.parentPath === relative)
      .map((e) => toFsEntry(e, mount.id));
  }

  const folder = await ensureLocalFolder(mount, relative);
  const pending: Array<{ id: string; name: string; handle: FileSystemFileHandle }> = [];
  const out: FsEntry[] = [];

  for await (const [name, child] of folder.entries()) {
    if (name.startsWith('.')) continue;
    const id = relative ? `${relative}/${name}` : name;
    if (child.kind === 'directory') {
      out.push(
        toFsEntry(
          {
            id,
            name,
            kind: 'folder',
            parentPath: relative,
            sizeBytes: 0,
            mimeType: 'inode/directory',
          },
          mount.id
        )
      );
    } else if (light) {
      const ext = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1) : '';
      out.push(
        toFsEntry(
          {
            id,
            name,
            kind: 'file',
            parentPath: relative,
            sizeBytes: 0,
            mimeType: ext ? `application/x-ext-${ext}` : 'application/octet-stream',
          },
          mount.id
        )
      );
      pending.push({ id, name, handle: child as FileSystemFileHandle });
    } else {
      const file = await (child as FileSystemFileHandle).getFile();
      out.push(
        toFsEntry(
          {
            id,
            name,
            kind: 'file',
            parentPath: relative,
            sizeBytes: file.size,
            mimeType: file.type || 'application/octet-stream',
            modifiedAt: new Date(file.lastModified).toISOString(),
          },
          mount.id
        )
      );
    }
  }

  if (light && pending.length > 0) {
    /* Fire-and-forget enrich is done by caller via enrichLocalEntriesMeta. */
    void pending;
  }

  return out;
}

/** Fill size/mtime/mime for light-listed native entries (bounded concurrency). */
export async function enrichLocalEntriesMeta(
  mount: LocalMount,
  entries: FsEntry[],
  concurrency = 8
): Promise<FsEntry[]> {
  if (mount.mode !== 'native') return entries;
  const files = entries.filter((e) => e.kind === 'file');
  const byId = new Map(entries.map((e) => [e.id, e]));
  let i = 0;
  const workers = Array.from({ length: Math.min(concurrency, files.length) }, async () => {
    while (i < files.length) {
      const idx = i++;
      const entry = files[idx]!;
      const relative = localRelativeFromEntryId(entry.id, mount.id);
      try {
        const file = await getLocalFileFromEntryId(mount, entry.id);
        if (!file) continue;
        byId.set(entry.id, {
          ...entry,
          sizeBytes: file.size,
          mimeType: file.type || entry.mimeType,
          modifiedAt: new Date(file.lastModified).toISOString(),
        });
      } catch {
        /* leave light row */
      }
      void relative;
    }
  });
  await Promise.all(workers);
  return entries.map((e) => byId.get(e.id) ?? e);
}

/** Strip `local:{mountId}:` prefix → relative path inside mount. */
export function localRelativeFromEntryId(entryId: string, mountId: string): string {
  const prefix = `local:${mountId}:`;
  if (!entryId.startsWith(prefix)) return '';
  return entryId.slice(prefix.length);
}

export function isLocalMountRootEntryId(entryId: string, mounts: readonly LocalMount[]): boolean {
  const mountId = mountIdFromLocalEntryId(entryId);
  if (!mountId) return false;
  const relative = localRelativeFromEntryId(entryId, mountId);
  return relative === '' && mounts.some((m) => m.id === mountId);
}
