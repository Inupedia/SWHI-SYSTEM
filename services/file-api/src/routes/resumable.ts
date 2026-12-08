import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { FileApiConfig } from '../config/env.js';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { requireFileSession, sendError, verifyTrustedOrigin, type AuthenticatedFileSession } from '../auth/session.js';
import type { ManagedPosixStorageAdapter } from '../storage/adapter.js';
import { StorageError } from '../storage/adapter.js';
import { sanitizeNodeName } from '../storage/mime.js';
import { withFileTransaction } from '../storage/tree.js';
import { cleanPendingUpload, stageUpload } from '../storage/uploads.js';
import { getUploadDestination, publishManagedUpload } from '../storage/publish-upload.js';

const chunkMax = 4 * 1024 * 1024;
const TargetSchema = z.object({
  locationId: z.string().min(1).max(80), parentId: z.uuid().nullable(), replaceId: z.uuid().optional(),
  name: z.string().min(1).max(200), mime: z.string().max(160), sizeBytes: z.number().int().positive(),
});
const FinishSchema = z.object({ conflict: z.enum(['fail', 'keepBoth']).default('fail') });
const idSchema = z.object({ id: z.uuid() });

interface UploadRecord {
  id: string;
  location_id: string;
  parent_id: string | null;
  replace_id: string | null;
  name: string;
  mime_type: string;
  size_bytes: string;
  uploaded_bytes: string;
  completed_node_id: string | null;
  publish_token: string | null;
  publish_until: Date | null;
}

export function registerResumableUploads(
  app: FastifyInstance, pool: Pool, config: FileApiConfig, platformClient: PlatformAuthClient, adapter: ManagedPosixStorageAdapter
): void {
  const chunkSessions = new WeakMap<FastifyRequest, AuthenticatedFileSession>();
  app.addContentTypeParser('application/octet-stream', { parseAs: 'buffer', bodyLimit: chunkMax },
    (_request, buffer, done) => done(null, buffer));

  app.post('/api/v1/uploads', async (request, reply) => {
    if (!verifyTrustedOrigin(request, reply, config)) return;
    const session = await requireFileSession(request, reply, pool, config, platformClient);
    if (!session) return;
    const input = TargetSchema.safeParse(request.body);
    const name = input.success && sanitizeNodeName(input.data.name);
    if (!input.success || !name) return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid upload details', request.id);
    if (input.data.sizeBytes > config.maxUploadBytes) return sendError(reply, 413, 'PAYLOAD_TOO_LARGE', 'File is too large', request.id);
    const id = randomUUID();
    return withFileTransaction(pool, async (db) => {
      if (!(await getUploadDestination(db, session, input.data))) {
        return sendError(reply, 403, 'FORBIDDEN', 'Invalid upload destination', request.id);
      }
      await db.query(
        `INSERT INTO fs_resumable_uploads (id,user_id,location_id,parent_id,replace_id,name,mime_type,size_bytes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [id, session.user.id, input.data.locationId, input.data.parentId, input.data.replaceId ?? null,
          name, input.data.mime, input.data.sizeBytes]
      );
      reply.code(201);
      return { id, offset: 0 };
    });
  });

  app.get('/api/v1/uploads/:id', async (request, reply) => {
    const session = await requireFileSession(request, reply, pool, config, platformClient);
    if (!session) return;
    const path = idSchema.safeParse(request.params);
    if (!path.success) return sendError(reply, 400, 'INVALID_ID', 'Invalid upload ID', request.id);
    const { rows: [record] } = await pool.query<UploadRecord>(
      'SELECT * FROM fs_resumable_uploads WHERE id = $1 AND user_id = $2 AND expires_at > now()',
      [path.data.id, session.user.id]
    );
    if (!record) return sendError(reply, 404, 'UPLOAD_EXPIRED', 'Upload session is unavailable', request.id);
    return { id: record.id, offset: Number(record.uploaded_bytes), nodeId: record.completed_node_id };
  });

  app.patch('/api/v1/uploads/:id', {
    bodyLimit: chunkMax,
    onRequest: async (request, reply) => {
      if (!verifyTrustedOrigin(request, reply, config)) return;
      const session = await requireFileSession(request, reply, pool, config, platformClient);
      if (session) chunkSessions.set(request, session);
    },
  }, async (request, reply) => {
    const session = chunkSessions.get(request);
    if (!session) return;
    const path = idSchema.safeParse(request.params);
    const query = z.object({ offset: z.coerce.number().int().nonnegative() }).safeParse(request.query);
    const bytes = request.body;
    if (!path.success || !query.success || !Buffer.isBuffer(bytes) || !bytes.length) {
      return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid upload chunk', request.id);
    }
    const id = path.data.id;
    const { offset } = query.data;
    return withFileTransaction(pool, async (db) => {
      const { rows: [record] } = await db.query<UploadRecord>(
        'SELECT * FROM fs_resumable_uploads WHERE id = $1 AND user_id = $2 AND expires_at > now() FOR UPDATE',
        [id, session.user.id]
      );
      if (!record) return sendError(reply, 404, 'UPLOAD_EXPIRED', 'Upload session is unavailable', request.id);
      if (record.completed_node_id || Number(record.uploaded_bytes) !== offset ||
          offset + bytes.length > Number(record.size_bytes)) {
        return sendError(reply, 409, 'OFFSET_MISMATCH', 'Refresh the upload offset', request.id);
      }
      await adapter.putUploadChunk(id, offset, bytes);
      const next = offset + bytes.length;
      await db.query("UPDATE fs_resumable_uploads SET uploaded_bytes = $2, expires_at = now() + interval '24 hours' WHERE id = $1",
        [id, next]);
      return { offset: next };
    });
  });

  app.post('/api/v1/uploads/:id/complete', async (request, reply) => {
    if (!verifyTrustedOrigin(request, reply, config)) return;
    const session = await requireFileSession(request, reply, pool, config, platformClient);
    if (!session) return;
    const path = idSchema.safeParse(request.params);
    const input = FinishSchema.safeParse(request.body ?? {});
    if (!path.success || !input.success) return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid upload completion', request.id);
    const id = path.data.id;
    const objectId = randomUUID();
    const claim = await withFileTransaction(pool, async (db) => {
      const { rows: [record] } = await db.query<UploadRecord>(
        'SELECT * FROM fs_resumable_uploads WHERE id = $1 AND user_id = $2 AND expires_at > now() FOR UPDATE',
        [id, session.user.id]
      );
      if (!record || record.completed_node_id) return record;
      if (record.uploaded_bytes !== record.size_bytes || (record.publish_until && record.publish_until > new Date())) return false;
      await db.query(
        "UPDATE fs_resumable_uploads SET publish_token = $2, publish_until = now() + interval '5 minutes' WHERE id = $1",
        [id, objectId]
      );
      await db.query('INSERT INTO fs_pending_uploads (id) VALUES ($1)', [objectId]);
      return record;
    });
    if (!claim) return sendError(reply, claim === false ? 409 : 404,
      claim === false ? 'UPLOAD_PENDING' : 'UPLOAD_EXPIRED', 'Upload cannot be finalized yet', request.id);
    if (claim.completed_node_id) return { nodeId: claim.completed_node_id };

    try {
      const size = Number(claim.size_bytes);
      const object = await stageUpload(pool, adapter, adapter.readResumableUpload(id), size, objectId);
      if (object.sizeBytes !== size) return sendError(reply, 409, 'SIZE_MISMATCH', 'Upload data is incomplete', request.id);
      if (!(await requireFileSession(request, reply, pool, config, platformClient))) return;

      const nodeId = await withFileTransaction(pool, async (db) => {
        const held = await db.query(
          'SELECT 1 FROM fs_resumable_uploads WHERE id = $1 AND publish_token = $2 FOR UPDATE', [id, objectId]
        );
        if (!held.rowCount) return null;
        const pending = await db.query('SELECT 1 FROM fs_pending_uploads WHERE id = $1 FOR UPDATE', [objectId]);
        if (!pending.rowCount) return null;
        const nodeId = await publishManagedUpload(db, session, objectId, {
          locationId: claim.location_id, parentId: claim.parent_id, replaceId: claim.replace_id,
          conflict: input.data.conflict, name: claim.name, mime: claim.mime_type,
        }, object, request.id);
        if (!nodeId) return null;
        await db.query('UPDATE fs_resumable_uploads SET completed_node_id = $2 WHERE id = $1', [id, nodeId]);
        await db.query('DELETE FROM fs_pending_uploads WHERE id = $1', [objectId]);
        return nodeId;
      });

      if (!nodeId) return sendError(reply, 403, 'FORBIDDEN', 'Cannot publish to the destination', request.id);
      await adapter.removeResumableUpload(id).catch((error: unknown) => request.log.warn({ err: error, uploadId: id }, 'Could not clear uploaded chunks'));
      return { nodeId };
    } catch (error) {
      if (error instanceof StorageError) return sendError(reply, error.statusCode, error.code, error.message, request.id);
      throw error;
    } finally {
      await pool.query('UPDATE fs_resumable_uploads SET publish_token = NULL, publish_until = NULL WHERE id = $1 AND publish_token = $2',
        [id, objectId]).catch((error: unknown) => request.log.warn({ err: error }, 'Could not release upload lease'));
      await cleanPendingUpload(pool, adapter, objectId)
        .catch((error: unknown) => request.log.warn({ err: error }, 'Resumable upload cleanup will retry'));
    }
  });
}
