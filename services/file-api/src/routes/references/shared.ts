import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { FileApiConfig } from '../../config/env.js';
import type { PlatformAuthClient } from '../../auth/platform-client.js';
import type { createFileSessionGuard } from '../../auth/session.js';
import type { FileEventBus } from '../../events/node-events.js';
import { PostgresOutboxEventBus, type OutboxRecordRow } from '../../events/outbox.js';
import type { FileRouteAdapters } from '../../storage/registry.js';
import type { VersionRetentionState } from '../../storage/retention.js';

export function createZodTypedApp(app: FastifyInstance) {
  return app.withTypeProvider<ZodTypeProvider>();
}

export type TypedFastifyInstance = ReturnType<typeof createZodTypedApp>;

export interface ReferenceRouteContext {
  typedApp: TypedFastifyInstance;
  pool: Pool;
  config: FileApiConfig;
  platformClient: PlatformAuthClient;
  adapters: FileRouteAdapters;
  eventBus?: FileEventBus;
  requireReadSession: ReturnType<typeof createFileSessionGuard>;
  requireMutationSession: ReturnType<typeof createFileSessionGuard>;
}

export interface VersionRow {
  id: string;
  version: number;
  storage_key: string;
  size_bytes: string;
  sha256: string | null;
  etag: string | null;
  mime_type: string;
  retention_state: VersionRetentionState;
  created_at: Date;
}

export interface ResourceLinkRow {
  id: string;
  node_id: string;
  version_id: string | null;
  target_type: string;
  target_id: string;
  project_id: string | null;
  purpose: 'reference' | 'submission';
  created_by_user_id: string;
  created_at: Date;
}

export function mapResourceLink(row: ResourceLinkRow) {
  return {
    id: row.id,
    nodeId: row.node_id,
    versionId: row.version_id,
    targetType: row.target_type,
    targetId: row.target_id,
    projectId: row.project_id,
    purpose: row.purpose,
    createdByUserId: row.created_by_user_id,
    createdAt: row.created_at.toISOString(),
  };
}

export function dispatchOutbox(
  eventBus: FileEventBus | undefined,
  rows: readonly (OutboxRecordRow | null | undefined)[]
): void {
  if (rows.length === 0 || !eventBus) return;
  if (eventBus instanceof PostgresOutboxEventBus) {
    eventBus.dispatchCommittedRows(rows);
  }
}
