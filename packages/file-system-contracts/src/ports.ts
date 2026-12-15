import { z } from 'zod';
import type { DirDelta, FsEntry } from './entries.js';
import type { JournalEvent } from './journal.js';
import type { OpTask } from './operations.js';
import type { SearchQueryAst } from './search.js';
import type { ShelfItem } from './shelf.js';

export const FsRuntimeCapabilitiesSchema = z.object({
  runtimeKind: z.enum(['web', 'desktop']),
  enterpriseSpaces: z.boolean(),
  localDisks: z.boolean(),
  browserLocalPicker: z.boolean(),
  realtimeFsWatch: z.boolean(),
  localMftIndex: z.boolean(),
  nativeRecycleBin: z.boolean(),
  openWithNativeApp: z.boolean(),
  nativeDragOut: z.boolean(),
});
export type FsRuntimeCapabilities = z.infer<typeof FsRuntimeCapabilitiesSchema>;

export const WEB_FS_CAPABILITIES: FsRuntimeCapabilities = {
  runtimeKind: 'web',
  enterpriseSpaces: true,
  localDisks: false,
  browserLocalPicker: true,
  realtimeFsWatch: true,
  localMftIndex: false,
  nativeRecycleBin: false,
  openWithNativeApp: false,
  nativeDragOut: false,
};

export interface FsProviderPort {
  listSpaces(): Promise<unknown[]>;
  listDir(locationKey: string, parentId: string | null, generation: number): Promise<{
    entries: FsEntry[];
    complete: boolean;
    cached?: boolean;
  }>;
}

export interface SearchIndexPort {
  search(query: SearchQueryAst): Promise<FsEntry[]>;
}

export interface WatcherPort {
  subscribe(
    cursor: number | null,
    onEvent: (event: JournalEvent) => void
  ): Promise<() => void>;
  applyDelta?(delta: DirDelta): void;
}

export interface FileOperationsPort {
  enqueue(task: Omit<OpTask, 'id' | 'status' | 'progress'> & { id?: string }): Promise<OpTask>;
  cancel(taskId: string): Promise<void>;
}

export interface PreviewPort {
  openEnterprise(resourceId: string): Promise<{ url: string }>;
  openLocalBlob?(blobUrl: string): Promise<void>;
}

export interface ShellActionPort {
  copyPaths?(paths: string[]): Promise<void>;
  openWithNativeApp?(path: string): Promise<void>;
  revealInOs?(path: string): Promise<void>;
}

export interface LocalGrantPort {
  pickDirectory(): Promise<{ grantId: string } | null>;
  listGranted(): Promise<Array<{ grantId: string; label: string }>>;
  revoke(grantId: string): Promise<void>;
}

export interface FsRuntimePorts {
  getCapabilities(): Promise<FsRuntimeCapabilities>;
  provider: FsProviderPort;
  search: SearchIndexPort;
  watcher: WatcherPort;
  operations: FileOperationsPort;
  preview: PreviewPort;
  shell: ShellActionPort;
  localGrants?: LocalGrantPort;
  shelf?: {
    list(): Promise<ShelfItem[]>;
    add(items: ShelfItem[]): Promise<void>;
    remove(bindingIds: string[]): Promise<void>;
  };
}
