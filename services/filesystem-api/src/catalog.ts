import type { FsEntry } from '@swhi/file-system-contracts';

export interface FsSpaceDescriptor {
  id: string;
  key: string;
  label: string;
  kind: 'personal' | 'project' | 'shared';
}

export interface TrashRecord {
  entry: FsEntry;
  locationKey: string;
  trashedAt: string;
}

/** Demo catalog until file-service-core PG adapters are shared with filesystem-api. */
const NOW = '2026-12-14T06:00:00.000Z';

export const DEMO_SPACES: FsSpaceDescriptor[] = [
  { id: 'space.personal', key: 'personal', label: '我的文件', kind: 'personal' },
  { id: 'space.project', key: 'project', label: '项目空间', kind: 'project' },
  { id: 'space.shared', key: 'shared', label: '与我共享', kind: 'shared' },
];

const PHOTO_A = '2024-03-12T08:20:00.000Z';
const PHOTO_B = '2024-04-26T10:42:00.000Z';

const PERSONAL_ROOT: FsEntry[] = [
  {
    id: 'folder-docs',
    name: '设计资料',
    kind: 'folder',
    parentId: null,
    modifiedAt: NOW,
    sourceKind: 'enterprise',
  },
  {
    id: 'folder-photos',
    name: '现场影像',
    kind: 'folder',
    parentId: null,
    modifiedAt: PHOTO_B,
    sourceKind: 'enterprise',
  },
  {
    id: 'demo-node',
    name: '示例说明.pdf',
    kind: 'file',
    parentId: null,
    sizeBytes: 2048,
    mimeType: 'application/pdf',
    modifiedAt: NOW,
    sourceKind: 'enterprise',
    resourceRef: {
      resourceId: 'demo-node',
      kind: 'file',
      appId: 'filesystem.workspace',
      locationId: 'personal',
      name: '示例说明.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 2048,
    },
  },
  {
    id: 'demo-dwg',
    name: '枢纽布置.dwg',
    kind: 'file',
    parentId: null,
    sizeBytes: 1_048_576,
    mimeType: 'application/acad',
    modifiedAt: NOW,
    sourceKind: 'enterprise',
    resourceRef: {
      resourceId: 'demo-dwg',
      kind: 'file',
      appId: 'filesystem.workspace',
      locationId: 'personal',
      name: '枢纽布置.dwg',
      mimeType: 'application/acad',
      sizeBytes: 1_048_576,
    },
  },
];

const PHOTO_CHILDREN: FsEntry[] = [
  {
    id: 'photo-1',
    name: 'IMG_20240312_0820.jpg',
    kind: 'file',
    parentId: 'folder-photos',
    sizeBytes: 2_400_000,
    mimeType: 'image/jpeg',
    modifiedAt: PHOTO_A,
    sourceKind: 'enterprise',
    resourceRef: {
      resourceId: 'photo-1',
      kind: 'file',
      appId: 'filesystem.workspace',
      locationId: 'personal',
      name: 'IMG_20240312_0820.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 2_400_000,
    },
  },
  {
    id: 'photo-2',
    name: 'IMG_20240426_1042.jpg',
    kind: 'file',
    parentId: 'folder-photos',
    sizeBytes: 1_800_000,
    mimeType: 'image/jpeg',
    modifiedAt: PHOTO_B,
    sourceKind: 'enterprise',
    resourceRef: {
      resourceId: 'photo-2',
      kind: 'file',
      appId: 'filesystem.workspace',
      locationId: 'personal',
      name: 'IMG_20240426_1042.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 1_800_000,
    },
  },
  {
    id: 'photo-3',
    name: '现场全景.png',
    kind: 'file',
    parentId: 'folder-photos',
    sizeBytes: 3_100_000,
    mimeType: 'image/png',
    modifiedAt: PHOTO_B,
    sourceKind: 'enterprise',
    resourceRef: {
      resourceId: 'photo-3',
      kind: 'file',
      appId: 'filesystem.workspace',
      locationId: 'personal',
      name: '现场全景.png',
      mimeType: 'image/png',
      sizeBytes: 3_100_000,
    },
  },
];

const DOCS_CHILDREN: FsEntry[] = [
  {
    id: 'demo-report',
    name: '可行性研究报告.pdf',
    kind: 'file',
    parentId: 'folder-docs',
    sizeBytes: 4096,
    mimeType: 'application/pdf',
    modifiedAt: NOW,
    sourceKind: 'enterprise',
    resourceRef: {
      resourceId: 'demo-report',
      kind: 'file',
      appId: 'filesystem.workspace',
      locationId: 'personal',
      name: '可行性研究报告.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 4096,
    },
  },
];

const PROJECT_ROOT: FsEntry[] = [
  {
    id: 'folder-stage-a',
    name: '初步设计',
    kind: 'folder',
    parentId: null,
    modifiedAt: NOW,
    sourceKind: 'enterprise',
  },
];

/** Mutable demo store (process-local). */
const BY_LOCATION: Record<string, FsEntry[]> = {
  personal: [...PERSONAL_ROOT, ...DOCS_CHILDREN, ...PHOTO_CHILDREN],
  project: [...PROJECT_ROOT],
  shared: [],
};

const TRASH: TrashRecord[] = [];

export interface DemoUploadRecord {
  id: string;
  name: string;
  sizeBytes: number;
  locationKey: string;
  parentId: string | null;
  nodeId: string;
  createdAt: string;
}

const UPLOADS: DemoUploadRecord[] = [];

export function listSpaces(): FsSpaceDescriptor[] {
  return DEMO_SPACES;
}

export function listDirEntries(
  locationKey: string,
  parentId: string | null
): { entries: FsEntry[]; complete: boolean } {
  const all = BY_LOCATION[locationKey] ?? [];
  const entries = all.filter((entry) => entry.parentId === parentId);
  return { entries, complete: true };
}

export function searchEntries(needle: string): FsEntry[] {
  const q = needle.trim().toLowerCase();
  if (!q) return [];
  const hits: FsEntry[] = [];
  for (const entries of Object.values(BY_LOCATION)) {
    for (const entry of entries) {
      if (entry.name.toLowerCase().includes(q)) hits.push(entry);
    }
  }
  for (const record of TRASH) {
    if (record.entry.name.toLowerCase().includes(q)) hits.push(record.entry);
  }
  return hits.slice(0, 100);
}

export function findEntryById(id: string): FsEntry | undefined {
  for (const entries of Object.values(BY_LOCATION)) {
    const hit = entries.find((e) => e.id === id);
    if (hit) return hit;
  }
  return TRASH.find((t) => t.entry.id === id)?.entry;
}

export function listTrashEntries(): FsEntry[] {
  return TRASH.map((t) => ({
    ...t.entry,
    modifiedAt: t.trashedAt,
  }));
}

export function trashEntries(ids: readonly string[]): { trashed: string[]; missing: string[] } {
  const trashed: string[] = [];
  const missing: string[] = [];
  for (const id of ids) {
    let found = false;
    for (const [locationKey, entries] of Object.entries(BY_LOCATION)) {
      const index = entries.findIndex((e) => e.id === id);
      if (index < 0) continue;
      const [entry] = entries.splice(index, 1);
      if (!entry) continue;
      TRASH.push({ entry, locationKey, trashedAt: new Date().toISOString() });
      trashed.push(id);
      found = true;
      break;
    }
    if (!found) missing.push(id);
  }
  return { trashed, missing };
}

export function restoreEntries(ids: readonly string[]): { restored: string[]; missing: string[] } {
  const restored: string[] = [];
  const missing: string[] = [];
  for (const id of ids) {
    const index = TRASH.findIndex((t) => t.entry.id === id);
    if (index < 0) {
      missing.push(id);
      continue;
    }
    const [record] = TRASH.splice(index, 1);
    if (!record) {
      missing.push(id);
      continue;
    }
    const bucket = BY_LOCATION[record.locationKey] ?? (BY_LOCATION[record.locationKey] = []);
    bucket.push(record.entry);
    restored.push(id);
  }
  return { restored, missing };
}

export function purgeEntries(ids: readonly string[]): { purged: string[]; missing: string[] } {
  const purged: string[] = [];
  const missing: string[] = [];
  for (const id of ids) {
    const index = TRASH.findIndex((t) => t.entry.id === id);
    if (index < 0) {
      missing.push(id);
      continue;
    }
    TRASH.splice(index, 1);
    purged.push(id);
  }
  return { purged, missing };
}

export function createUploadedFile(input: {
  name: string;
  sizeBytes?: number;
  mimeType?: string;
  locationKey?: string;
  parentId?: string | null;
}): { upload: DemoUploadRecord; entry: FsEntry } {
  const locationKey = input.locationKey?.trim() || 'personal';
  const parentId = input.parentId ?? null;
  const id = `upload-${crypto.randomUUID()}`;
  const name = input.name.trim() || '未命名文件';
  const sizeBytes = Math.max(0, Math.floor(input.sizeBytes ?? 0));
  const mimeType = input.mimeType || 'application/octet-stream';
  const entry: FsEntry = {
    id,
    name,
    kind: 'file',
    parentId,
    sizeBytes,
    mimeType,
    modifiedAt: new Date().toISOString(),
    sourceKind: 'enterprise',
    resourceRef: {
      resourceId: id,
      kind: 'file',
      appId: 'filesystem.workspace',
      locationId: locationKey,
      name,
      mimeType,
      sizeBytes,
    },
  };
  const bucket = BY_LOCATION[locationKey] ?? (BY_LOCATION[locationKey] = []);
  bucket.push(entry);
  const upload: DemoUploadRecord = {
    id: `task-${id}`,
    name,
    sizeBytes,
    locationKey,
    parentId,
    nodeId: id,
    createdAt: entry.modifiedAt!,
  };
  UPLOADS.unshift(upload);
  return { upload, entry };
}

export function listUploads(): DemoUploadRecord[] {
  return [...UPLOADS];
}

export function renameEntry(
  id: string,
  name: string
): { entry: FsEntry } | { error: 'NOT_FOUND' | 'VALIDATION_ERROR' } {
  const nextName = name.trim();
  if (!nextName) return { error: 'VALIDATION_ERROR' };
  for (const entries of Object.values(BY_LOCATION)) {
    const hit = entries.find((e) => e.id === id);
    if (!hit) continue;
    hit.name = nextName;
    hit.modifiedAt = new Date().toISOString();
    if (hit.resourceRef) hit.resourceRef = { ...hit.resourceRef, name: nextName };
    return { entry: hit };
  }
  const trashHit = TRASH.find((t) => t.entry.id === id);
  if (trashHit) {
    trashHit.entry.name = nextName;
    if (trashHit.entry.resourceRef) {
      trashHit.entry.resourceRef = { ...trashHit.entry.resourceRef, name: nextName };
    }
    return { entry: trashHit.entry };
  }
  return { error: 'NOT_FOUND' };
}

/** Demo clipboard paste into a folder (copy or cut/move within enterprise catalog). */
export function pasteEntries(input: {
  ids: readonly string[];
  locationKey: string;
  parentId: string | null;
  mode: 'copy' | 'cut';
}): { created: FsEntry[]; missing: string[] } {
  const created: FsEntry[] = [];
  const missing: string[] = [];
  const locationKey = input.locationKey.trim() || 'personal';
  const bucket = BY_LOCATION[locationKey] ?? (BY_LOCATION[locationKey] = []);

  for (const id of input.ids) {
    let source: FsEntry | undefined;
    let sourceBucket: FsEntry[] | undefined;
    for (const entries of Object.values(BY_LOCATION)) {
      const hit = entries.find((e) => e.id === id);
      if (hit) {
        source = hit;
        sourceBucket = entries;
        break;
      }
    }
    if (!source || !sourceBucket) {
      missing.push(id);
      continue;
    }
    if (input.mode === 'cut') {
      const index = sourceBucket.findIndex((e) => e.id === id);
      if (index >= 0) sourceBucket.splice(index, 1);
      const moved: FsEntry = {
        ...source,
        parentId: input.parentId,
        modifiedAt: new Date().toISOString(),
      };
      bucket.push(moved);
      created.push(moved);
      continue;
    }
    const copyId = `copy-${crypto.randomUUID()}`;
    const copy: FsEntry = {
      ...source,
      id: copyId,
      parentId: input.parentId,
      modifiedAt: new Date().toISOString(),
      resourceRef: source.resourceRef
        ? { ...source.resourceRef, resourceId: copyId, name: source.name }
        : undefined,
    };
    bucket.push(copy);
    created.push(copy);
  }
  return { created, missing };
}

/** Test helper — reset mutable demo state. */
export function resetDemoCatalogForTests(): void {
  BY_LOCATION.personal = [...PERSONAL_ROOT, ...DOCS_CHILDREN, ...PHOTO_CHILDREN];
  BY_LOCATION.project = [...PROJECT_ROOT];
  BY_LOCATION.shared = [];
  TRASH.length = 0;
  UPLOADS.length = 0;
}
