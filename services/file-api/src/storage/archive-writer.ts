import { PassThrough, Readable } from 'node:stream';
import type { Pool } from 'pg';
import { ZipFile } from 'yazl';
import { ARCHIVE_ENTRY_LIMIT } from '@swhi/file-service-core';
import { checkNodeAccess } from '../auth/scope.js';
import type { AuthenticatedFileSession } from '../auth/session.js';
import { sanitizeNodeName } from './mime.js';
import type { FileRouteAdapters } from './registry.js';
import { assertBlobLiveForMutation, resolveReadableTarget } from './resolve-readable.js';

export const archiveEntryLimit = ARCHIVE_ENTRY_LIMIT;
type ArchiveUser = AuthenticatedFileSession['user'];

export class ArchiveError extends Error {
  constructor(readonly code: string, message: string, readonly statusCode: number) {
    super(message);
  }
}

interface ArchiveEntry {
  id: string;
  kind: 'file' | 'folder';
  segments: string[];
}

async function requireArchiveRoots(pool: Pool, user: ArchiveUser, ids: string[]) {
  for (const id of ids) {
    const access = await checkNodeAccess(pool, user, id, 'download');
    if (
      !access.allowed ||
      (access.node?.status !== 'active' && access.node?.status !== 'detached')
    ) {
      throw new ArchiveError(
        access.reason ?? 'FORBIDDEN',
        'An archive source is unavailable or restricted from bulk download',
        access.reason === 'NOT_FOUND' ? 404 : 403
      );
    }
    if (access.watermark) {
      throw new ArchiveError(
        'WATERMARK_ARCHIVE_BLOCKED',
        '带水印受控文件不支持打包导出原始字节，请单文件受控下载或预览',
        403
      );
    }
    if (access.node.location_adapter_kind === 'managed_posix') {
      await assertBlobLiveForMutation(pool, {
        ...(access.node.kind === 'file' ? { nodeId: id } : { subtreeRootId: id }),
      });
    }
  }
}

export async function checkArchiveRoots(pool: Pool, user: ArchiveUser, ids: string[]): Promise<boolean> {
  try {
    await requireArchiveRoots(pool, user, ids);
    return true;
  } catch (error) {
    if (error instanceof ArchiveError || (error && typeof error === 'object' && 'statusCode' in error)) {
      return false;
    }
    throw error;
  }
}

export async function listArchiveEntries(pool: Pool, user: ArchiveUser, ids: string[]): Promise<ArchiveEntry[]> {
  await requireArchiveRoots(pool, user, ids);
  const { rows } = await pool.query<ArchiveEntry>(
    `WITH RECURSIVE nodes AS (
       SELECT id, id AS root_id, kind, ARRAY[name] AS segments FROM fs_nodes
       WHERE id = ANY($1::uuid[]) AND status IN ('active', 'detached')
       UNION ALL
       SELECT n.id, p.root_id, n.kind, p.segments || n.name
       FROM fs_nodes n JOIN nodes p ON n.parent_id = p.id
       WHERE n.status = 'active' AND NOT n.id = ANY($1::uuid[])
     )
     SELECT id, kind, segments FROM nodes ORDER BY root_id, array_length(segments, 1), id
     LIMIT $2`,
    [ids, archiveEntryLimit + 1]
  );
  if (rows.length > archiveEntryLimit) throw new ArchiveError('ARCHIVE_TOO_LARGE', 'Select up to 10,000 files and folders', 413);
  if (rows.filter((entry) => entry.segments.length === 1).length !== ids.length) {
    throw new ArchiveError('RESOURCE_CHANGED', 'An archive source changed', 409);
  }
  if (rows.some((entry) => entry.segments.some((segment) => !sanitizeNodeName(segment)))) {
    throw new ArchiveError('INVALID_ARCHIVE_NAME', 'An item has a name that cannot be archived', 409);
  }
  return rows;
}

export function createArchiveStream(
  pool: Pool, user: ArchiveUser, adapters: FileRouteAdapters, entries: ArchiveEntry[], compress: boolean,
): Readable {
  const zip = new ZipFile();
  const output = new PassThrough();
  const zipStream = zip.outputStream as Readable;
  zipStream.pipe(output);
  zip.on('error', (error) => output.destroy(error));

  const rootNames = new Set<string>();
  let rootName = '';
  let activeSource: Readable | undefined;
  output.on('close', () => {
    activeSource?.destroy();
    zipStream.destroy();
  });

  for (const entry of entries) {
    const [originalRoot, ...segments] = entry.segments;
    if (!segments.length) {
      rootName = originalRoot!;
      let number = 2;
      while (rootNames.has(rootName.toLowerCase())) {
        rootName = `${originalRoot} (${number})`;
        number += 1;
      }
      rootNames.add(rootName.toLowerCase());
    }
    const archivePath = [rootName, ...segments].join('/');
    if (entry.kind === 'folder') {
      zip.addEmptyDirectory(archivePath);
      continue;
    }

    zip.addReadStreamLazy(archivePath, { compress }, (ready) => {
      void (async () => {
        const access = await checkNodeAccess(pool, user, entry.id, 'download');
        const node = access.node;
        if (
          output.destroyed ||
          !access.allowed ||
          access.watermark ||
          (node?.status !== 'active' && node?.status !== 'detached') ||
          !node.storage_key
        ) {
          throw new ArchiveError('RESOURCE_CHANGED', 'Archive source is no longer available for unwatermarked export', 409);
        }
        const readable = await resolveReadableTarget({
          db: pool,
          adapters,
          locationAdapterKind: node.location_adapter_kind,
          locationId: node.location_id,
          storageKey: node.storage_key,
          nodeId: node.id,
          versionId: node.current_version_id ?? null,
        });
        const opened = await readable.adapter.openReadStream(
          readable.storageKey,
          undefined,
          node.external_fingerprint
            ? { fingerprint: node.external_fingerprint, identity: node.external_identity }
            : undefined
        );
        if (output.destroyed) {
          opened.stream.destroy();
          throw new Error('Archive canceled');
        }
        activeSource = opened.stream;
        ready(null, opened.stream);
      })().catch((error: unknown) => ready(error instanceof Error ? error : new Error('Archive could not be read'), Readable.from([])));
    });
  }
  zip.end();
  return output;
}
