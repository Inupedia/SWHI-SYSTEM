import { Readable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool, PoolClient } from 'pg';
import type { FileApiConfig } from '../../config/env.js';
import type { PlatformAuthClient } from '../../auth/platform-client.js';
import { personalOwnerMatchSql } from '../../auth/scope.js';
import type { createFileSessionGuard } from '../../auth/session.js';
import type { FileEventBus } from '../../events/node-events.js';
import { StorageError, type ManagedStorageAdapter } from '../../storage/adapter.js';
import { resolveDestinationStorageBackend } from '../../storage/destination-backend.js';
import type { FileRouteAdapters } from '../../storage/registry.js';

export const SEQUENTIAL_CHUNK_MAX = 4 * 1024 * 1024;
export const DEFAULT_MULTIPART_PART_SIZE = 8 * 1024 * 1024;
export const DEFAULT_MAX_CONCURRENCY = 4;

export function createZodTypedApp(app: FastifyInstance) {
  return app.withTypeProvider<ZodTypeProvider>();
}

export type TypedFastifyInstance = ReturnType<typeof createZodTypedApp>;

export interface ResumableRouteContext {
  typedApp: TypedFastifyInstance;
  pool: Pool;
  config: FileApiConfig;
  platformClient: PlatformAuthClient;
  adapter: ManagedStorageAdapter;
  adapters: FileRouteAdapters;
  eventBus?: FileEventBus;
  requireReadSession: ReturnType<typeof createFileSessionGuard>;
  requireMutationSession: ReturnType<typeof createFileSessionGuard>;
}

export interface UploadRecord {
  id: string;
  user_id: string;
  location_id: string;
  parent_id: string | null;
  replace_id: string | null;
  name: string;
  mime_type: string;
  size_bytes: string;
  uploaded_bytes: string;
  expires_at: Date;
  completed_node_id: string | null;
  publish_token: string | null;
  publish_until: Date | null;
  mode: 'sequential' | 'multipart';
  part_size: number | null;
  max_concurrency: number | null;
  conflict_policy: 'ask' | 'keepBoth' | 'skip' | 'replace';
  expected_etag: string | null;
  storage_upload_id: string | null;
  storage_key: string | null;
  storage_backend_id?: string | null;
}

export async function resolveUploadSessionBackend(
  ctx: Pick<ResumableRouteContext, 'pool' | 'adapter' | 'adapters'>,
  record: Pick<UploadRecord, 'location_id' | 'parent_id' | 'storage_key' | 'storage_backend_id'>
) {
  return resolveDestinationStorageBackend(ctx.pool, ctx.adapters, {
    locationId: record.location_id,
    parentId: record.parent_id,
    explicitBackendId: record.storage_backend_id ?? null,
    storageKeyHint: record.storage_key,
  });
}

export interface UploadPartRow {
  part_index: number;
  size_bytes: string;
  sha256: string;
  etag: string | null;
  temp_key: string | null;
}

export async function readBoundedBuffer(stream: Readable, maxBytes: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of stream) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.byteLength;
    if (total > maxBytes) {
      stream.destroy();
      throw new StorageError('PAYLOAD_TOO_LARGE', 'Upload chunk exceeds maximum chunk size', 413);
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks, total);
}

export function drainStreamQuietly(body: unknown): void {
  if (body instanceof Readable && !body.destroyed) {
    body.resume();
  }
}

export async function findExistingActiveSibling(
  db: PoolClient,
  locationId: string,
  parentId: string | null,
  name: string,
  category: string,
  userId: string,
  userLogin: string
): Promise<{ id: string; kind: 'file' | 'folder' } | null> {
  const { rows: [row] } = await db.query<{ id: string; kind: 'file' | 'folder' }>(
    `SELECT n.id, n.kind
     FROM fs_nodes n
     WHERE n.location_id = $1
       AND n.parent_id IS NOT DISTINCT FROM $2::uuid
       AND n.name = $3
       AND n.status = 'active'
       AND ($4 <> 'personal' OR ${personalOwnerMatchSql('n', '$5', '$6')})
     LIMIT 1`,
    [locationId, parentId, name, category, userId, userLogin]
  );
  return row ?? null;
}
