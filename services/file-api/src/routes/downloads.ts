import { randomUUID } from 'node:crypto';
import { pipeline, Transform, type Readable } from 'node:stream';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { z } from 'zod';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { checkNodeAccess } from '../auth/scope.js';
import { createFileSessionGuard, sendError } from '../auth/session.js';
import type { FileApiConfig } from '../config/env.js';
import {
  ApiErrorEnvelopeSchema,
  CancelDownloadResponseSchema,
  CreateDownloadResponseSchema,
  DownloadIdParamsSchema,
  DownloadTargetBodySchema,
  DownloadTaskStatusResponseSchema,
} from '../schemas.js';
import { StorageError } from '../storage/adapter.js';
import type { RemoteStorageService } from '../storage/remote/remote-service.js';
import { assertBlobLiveForMutation } from '../storage/resolve-readable.js';

type Target = z.infer<typeof DownloadTargetBodySchema>;
type State = 'waiting' | 'downloading' | 'complete' | 'canceled' | 'failed';

interface Download {
  sessionId: string;
  target: Target;
  status: State;
  transferred: number;
  total: number | null;
  updated: number;
  failure?: number;
  stop?: () => void;
}

function route(target: Target, downloadId: string): string {
  const query = new URLSearchParams({ transfer: downloadId });
  if (target.kind === 'archive') {
    query.set('ids', target.ids.join(','));
    return `/api/v1/files/archive?${query}`;
  }
  query.set('download', '1');
  if (target.version) query.set('version', String(target.version));
  return `/api/v1/files/${target.id}/content?${query}`;
}

function matches(left: Target, right: Target): boolean {
  if (left.kind === 'file' && right.kind === 'file') return left.id === right.id && left.version === right.version;
  return left.kind === 'archive' && right.kind === 'archive' && left.ids.join(',') === right.ids.join(',');
}

export type TrackDownload = (
  id: string | undefined,
  sessionId: string,
  target: Target,
  request: FastifyRequest,
  reply: FastifyReply
) => false | { stream: (source: Readable, total: number | null, offset?: number) => Readable };

export function registerDownloads(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  platformClient: PlatformAuthClient,
  remoteStorage?: RemoteStorageService
): TrackDownload {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const requireReadSession = createFileSessionGuard(pool, config, platformClient);
  const requireMutationSession = createFileSessionGuard(pool, config, platformClient, {
    requireTrustedOrigin: true,
  });

  const tasks = new Map<string, Download>();
  const idleLimit = 6 * 60 * 1000;
  const resultLimit = 20 * 60 * 1000;

  function prune() {
    const now = Date.now();
    for (const [id, task] of tasks) {
      if (task.status === 'downloading' && task.updated + idleLimit < now) task.stop?.();
      if (task.status === 'waiting' && task.updated + 20_000 < now) {
        task.status = 'failed';
        task.updated = now;
      }
      if (task.status !== 'downloading' && task.updated + resultLimit < now) tasks.delete(id);
    }
  }

  typedApp.post(
    '/api/v1/downloads',
    {
      schema: {
        tags: ['Downloads'],
        summary: 'Create a tracked download task for a file or archive',
        operationId: 'createDownloadTask',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: DownloadTargetBodySchema,
        response: {
          201: CreateDownloadResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          410: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          429: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireMutationSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;
      const target = request.body;
      if (target.kind === 'archive') target.ids = [...new Set(target.ids)];
      for (const id of target.kind === 'file' ? [target.id] : target.ids) {
        const access = await checkNodeAccess(
          pool,
          session.user,
          id,
          target.kind === 'file' && target.version ? 'write' : 'download'
        );
        if (
          !access.allowed ||
          (access.node?.status !== 'active' && access.node?.status !== 'detached')
        ) {
          if (target.kind === 'file' && !target.version && access.reason === 'NOT_FOUND' && remoteStorage) {
            const remote = await remoteStorage.findNodeById(id, session);
            if (remote && remote.record.kind === 'file') continue;
          }
          return sendError(
            reply,
            access.reason === 'FORBIDDEN' ? 403 : 404,
            access.reason ?? 'NOT_FOUND',
            'Download permission denied or source is unavailable',
            request.id
          );
        }
        if (access.node.location_adapter_kind === 'managed_posix') {
          try {
            await assertBlobLiveForMutation(
              pool,
              target.kind === 'file'
                ? { nodeId: id, ...(target.version !== undefined ? { versionNumber: target.version } : {}) }
                : access.node.kind === 'file'
                  ? { nodeId: id }
                  : { subtreeRootId: id }
            );
          } catch (err) {
            if (err instanceof StorageError) {
              return sendError(reply, err.statusCode, err.code, err.message, request.id);
            }
            throw err;
          }
        }
      }
      prune();
      const active = [...tasks.values()].filter(
        (task) => task.sessionId === session.id && (task.status === 'waiting' || task.status === 'downloading')
      ).length;
      if (tasks.size >= 1000 || active >= 4) {
        return sendError(reply, 429, 'TOO_MANY_DOWNLOADS', 'Too many downloads are in progress', request.id);
      }
      const id = randomUUID();
      tasks.set(id, {
        sessionId: session.id,
        target,
        status: 'waiting',
        transferred: 0,
        total: null,
        updated: Date.now(),
      });
      return reply.code(201).send({ id, url: route(target, id) });
    }
  );

  const findTask = (id: string, sessionId: string, request: FastifyRequest, reply: FastifyReply) => {
    prune();
    const task = tasks.get(id);
    if (task?.sessionId === sessionId) return task;
    sendError(reply, 404, 'DOWNLOAD_EXPIRED', 'Download task is unavailable', request.id);
    return undefined;
  };

  typedApp.get(
    '/api/v1/downloads/:id',
    {
      schema: {
        tags: ['Downloads'],
        summary: 'Get transfer progress and status for a tracked download task',
        operationId: 'getDownloadTask',
        security: [{ sessionCookie: [] }],
        params: DownloadIdParamsSchema,
        response: {
          200: DownloadTaskStatusResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireReadSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;
      const task = findTask(request.params.id, session.id, request, reply);
      if (!task) return;
      return reply.code(200).send({
        status: task.status,
        transferred: task.transferred,
        total: task.total,
        ...(task.failure !== undefined ? { failure: task.failure } : {}),
      });
    }
  );

  typedApp.delete(
    '/api/v1/downloads/:id',
    {
      schema: {
        tags: ['Downloads'],
        summary: 'Cancel an active or waiting download task',
        operationId: 'cancelDownloadTask',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: DownloadIdParamsSchema,
        response: {
          200: CancelDownloadResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          410: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireMutationSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;
      const task = findTask(request.params.id, session.id, request, reply);
      if (!task) return;
      if (task.status !== 'complete') {
        task.status = 'canceled';
        task.updated = Date.now();
        task.stop?.();
      }
      return reply.code(200).send({ status: task.status });
    }
  );

  const timer = setInterval(prune, 30_000).unref();
  app.addHook('onClose', async () => {
    clearInterval(timer);
    for (const task of tasks.values()) task.stop?.();
  });

  return (id, sessionId, target, request, reply) => {
    if (!id) return { stream: (source) => source };
    const task = tasks.get(id);
    if (!task || task.sessionId !== sessionId || !matches(task.target, target)) {
      sendError(reply, 404, 'DOWNLOAD_EXPIRED', 'Download task is unavailable', request.id);
      return false;
    }
    if (request.method === 'HEAD') return { stream: (source) => source };
    if (task.status !== 'waiting' && !(task.status === 'failed' && target.kind === 'file' && request.headers.range)) {
      sendError(reply, 409, 'DOWNLOAD_ALREADY_STARTED', 'Download task is already in use', request.id);
      return false;
    }

    task.status = 'downloading';
    task.updated = Date.now();
    task.failure = undefined;
    task.stop = () => reply.raw.destroy();
    let finished = false;
    const finish = (completed: boolean) => {
      if (finished) return;
      finished = true;
      task.stop = undefined;
      task.updated = Date.now();
      if (task.status !== 'downloading') return;
      const allBytes = task.total === null || task.transferred >= task.total;
      task.status = completed && allBytes && reply.statusCode < 400 ? 'complete' : 'failed';
      task.failure = reply.statusCode >= 400 ? reply.statusCode : undefined;
    };
    reply.raw.once('finish', () => finish(true));
    reply.raw.once('close', () => finish(false));

    return {
      stream(source, total, offset = 0) {
        if (reply.raw.destroyed) {
          source.destroy();
          return source;
        }
        task.total = total;
        task.transferred = offset;
        const meter = new Transform({
          transform(chunk: Buffer, _encoding, done) {
            task.transferred += chunk.byteLength;
            task.updated = Date.now();
            done(null, chunk);
          },
        });
        task.stop = () => meter.destroy(new Error('Download stopped'));
        reply.raw.once('close', () => meter.destroy());
        pipeline(source, meter, () => {});
        return meter;
      },
    };
  };
}
