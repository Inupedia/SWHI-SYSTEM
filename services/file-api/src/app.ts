import { randomUUID } from 'node:crypto';
import cookie from '@fastify/cookie';
import multipart from '@fastify/multipart';
import swagger from '@fastify/swagger';
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import {
  hasZodFastifySchemaValidationErrors,
  isResponseSerializationError,
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { FileApiConfig } from './config/env.js';
import { createHttpPlatformAuthClient, type PlatformAuthClient } from './auth/platform-client.js';
import { registerAuthRoutes } from './auth/routes.js';
import { sendError } from './auth/session.js';
import { registerFileRoutes } from './routes/files.js';
import { registerAttributeRoutes } from './routes/attributes.js';
import { registerResumableUploads } from './routes/resumable.js';
import { registerOfficePreview } from './routes/previews.js';
import { registerMoveRoutes } from './routes/moves.js';
import { registerFolderShortcuts } from './routes/shortcuts.js';
import { registerArchiveRoutes } from './routes/archives.js';
import { registerZipExtraction } from './routes/unzip.js';
import { registerDownloads } from './routes/downloads.js';
import { registerCopyRoutes } from './routes/copies.js';
import { registerShareRoutes } from './routes/shares.js';
import { registerProviderRoutes } from './routes/providers.js';
import { registerReferenceRoutes } from './routes/references.js';
import { registerRemoteLocationRoutes } from './routes/remote-locations.js';
import { registerEventRoutes, type EventRoutesOptions } from './routes/events.js';
import { registerAclRoutes } from './routes/acl.js';
import { registerEditLockRoutes } from './routes/locks.js';
import { registerDependencyRoutes } from './routes/dependencies.js';
import { registerInternalBridgeRoutes } from './routes/internal-bridge.js';
import { registerInternalStorageAdminRoutes } from './routes/internal-storage-admin.js';
import { registerInternalOutboxRoutes } from './routes/outbox.js';
import { registerProjectSpaceRoutes } from './routes/project-spaces.js';
import type { FileEventBus } from './events/node-events.js';
import { PostgresOutboxEventBus } from './events/outbox.js';
import {
  HealthDegradedResponseSchema,
  HealthLiveResponseSchema,
} from './schemas.js';
import { registerMountWorker } from './storage/mount-jobs.js';
import { registerSubmissionHoldCleanup } from './storage/retention.js';
import { registerAbandonedUploadCleanup } from './storage/uploads.js';
import { createStorageRegistry, type FileRouteAdapters } from './storage/registry.js';
import { enterStorageActorContext } from './storage/actor-context.js';
import { bootstrapRemoteLocationsFromDb } from './storage/remote/location-store.js';
import { RemoteStorageService } from './storage/remote/remote-service.js';
import type { RemoteStorageConnector } from './storage/remote/types.js';

export interface BuildFileAppOptions {
  pool: Pool;
  config: FileApiConfig;
  platformClient?: PlatformAuthClient;
  adapters?: FileRouteAdapters;
  remoteConnectors?: Map<string, RemoteStorageConnector>;
  eventBus?: FileEventBus;
  eventRoutesOptions?: EventRoutesOptions;
  logger?: boolean;
  enableBackgroundWorkers?: boolean;
}

function buildFieldErrors(
  validation: ReadonlyArray<{ instancePath?: string; message?: string }>,
  validationContext?: string
): Record<string, string[]> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of validation) {
    const normalizedPath = (issue.instancePath ?? '')
      .replace(/^\/+/, '')
      .replaceAll('/', '.');
    const key = normalizedPath || validationContext || '_root';
    const message = issue.message?.trim() || 'Invalid value';
    const bucket = fieldErrors[key];
    if (bucket) {
      bucket.push(message);
    } else {
      fieldErrors[key] = [message];
    }
  }
  return fieldErrors;
}

interface MutableOpenApiOperation {
  parameters?: Array<Record<string, unknown>>;
  requestBody?: Record<string, unknown>;
  responses?: Record<string, Record<string, unknown>>;
}

interface MutableOpenApiDocument {
  paths?: Record<string, Record<string, MutableOpenApiOperation | undefined> | undefined>;
}

/**
 * Enrich the 5 non-JSON / binary / streaming / multipart / range endpoints in the
 * generated OpenAPI 3.1.0 document without attaching Fastify JSON body validators
 * or JSON response serializers that would break Readable streams, Buffer chunks,
 * or @fastify/multipart parsing at runtime.
 */
function enrichNonJsonOpenApiOperations(doc: MutableOpenApiDocument): void {
  const paths = doc.paths;
  if (!paths) return;

  // 1. POST /api/v1/files/upload (multipart/form-data streaming upload -> 201 JSON)
  const uploadOp = paths['/api/v1/files/upload']?.post;
  if (uploadOp) {
    uploadOp.requestBody = {
      required: true,
      description: 'Multipart form-data payload containing a single binary file field.',
      content: {
        'multipart/form-data': {
          schema: {
            type: 'object',
            required: ['file'],
            properties: {
              file: {
                type: 'string',
                format: 'binary',
                contentMediaType: 'application/octet-stream',
                description: 'Binary file stream to upload',
              },
            },
          },
        },
      },
    };
  }

  // 2. GET /api/v1/files/{id}/content & GET /api/v1/files/{id}/versions/{versionId}/content (binary stream with RFC 9110 Range / 206 / 304)
  for (const contentPath of [
    '/api/v1/files/{id}/content',
    '/api/v1/files/{id}/versions/{versionId}/content',
  ]) {
    const contentOp = paths[contentPath]?.get;
    if (!contentOp) continue;
    const existingParams = Array.isArray(contentOp.parameters) ? contentOp.parameters : [];
    contentOp.parameters = [
      ...existingParams,
      {
        name: 'Range',
        in: 'header',
        required: false,
        description: 'Optional RFC 9110 byte range header (e.g. bytes=0-1023)',
        schema: { type: 'string' },
      },
      {
        name: 'If-Range',
        in: 'header',
        required: false,
        description: 'Optional strong ETag precondition for Range requests',
        schema: { type: 'string' },
      },
    ];
    const commonHeaders = {
      'Accept-Ranges': {
        description: 'Supported range unit',
        schema: { type: 'string', enum: ['bytes'] },
      },
      'Content-Disposition': {
        description: 'Inline or attachment filename disposition',
        schema: { type: 'string' },
      },
      'Content-Length': {
        description: 'Byte length of the streamed body',
        schema: { type: 'string' },
      },
      'Content-Security-Policy': {
        description: 'Sandbox policy applied to downloaded or inline content',
        schema: { type: 'string' },
      },
      ETag: {
        description: 'Entity tag for cache and If-Range validation',
        schema: { type: 'string' },
      },
    };
    contentOp.responses = {
      ...(contentOp.responses ?? {}),
      '200': {
        description: 'Full binary file content stream (or safe inline media type)',
        headers: commonHeaders,
        content: {
          'application/octet-stream': {
            schema: {
              type: 'string',
              format: 'binary',
            },
          },
        },
      },
      '206': {
        description: 'Partial binary file content stream satisfying the requested Range',
        headers: {
          ...commonHeaders,
          'Content-Range': {
            description: 'Byte range returned in the form bytes start-end/total',
            schema: { type: 'string' },
          },
        },
        content: {
          'application/octet-stream': {
            schema: {
              type: 'string',
              format: 'binary',
            },
          },
        },
      },
      '304': {
        description: 'Not Modified',
        headers: {
          ETag: {
            description: 'Entity tag matching the client cache validator',
            schema: { type: 'string' },
          },
        },
      },
    };
  }

  // 3. GET /api/v1/files/archive (streaming ZIP download)
  const archiveDownloadOp = paths['/api/v1/files/archive']?.get;
  if (archiveDownloadOp) {
    archiveDownloadOp.responses = {
      ...(archiveDownloadOp.responses ?? {}),
      '200': {
        description: 'Streaming ZIP archive containing the selected files and folders',
        headers: {
          'Content-Disposition': {
            description: 'Attachment filename for the generated ZIP archive',
            schema: { type: 'string' },
          },
        },
        content: {
          'application/zip': {
            schema: {
              type: 'string',
              format: 'binary',
            },
          },
        },
      },
    };
  }

  // 4. GET /api/v1/files/{id}/preview/{representation} & GET /api/v1/files/{id}/versions/{versionId}/preview/{representation}
  for (const previewPath of [
    '/api/v1/files/{id}/preview/{representation}',
    '/api/v1/files/{id}/versions/{versionId}/preview/{representation}',
  ]) {
    const previewOp = paths[previewPath]?.get;
    if (!previewOp) continue;
    previewOp.responses = {
      ...(previewOp.responses ?? {}),
      '200': {
        description:
          'Converted preview stream: office -> application/pdf, drawing -> application/dxf, worksheet -> application/json',
        headers: {
          'Content-Security-Policy': {
            description: 'Sandbox policy applied to preview streams',
            schema: { type: 'string' },
          },
          'Content-Length': {
            description: 'Optional byte length forwarded from the preview sidecar',
            schema: { type: 'string' },
          },
        },
        content: {
          'application/pdf': {
            schema: {
              type: 'string',
              format: 'binary',
            },
          },
          'application/dxf': {
            schema: {
              type: 'string',
              format: 'binary',
            },
          },
          'application/json': {
            schema: {
              type: 'object',
              additionalProperties: true,
            },
          },
        },
      },
    };
  }

  // 5. PATCH /api/v1/uploads/{id} (raw application/octet-stream chunk -> 200 JSON { offset })
  const chunkUploadOp = paths['/api/v1/uploads/{id}']?.patch;
  if (chunkUploadOp) {
    chunkUploadOp.requestBody = {
      required: true,
      description: 'Raw binary chunk bytes (up to 4 MiB per request).',
      content: {
        'application/octet-stream': {
          schema: {
            type: 'string',
            format: 'binary',
          },
        },
      },
    };
  }

  // 6. PUT /api/v1/uploads/{id}/parts/{partIndex} (raw application/octet-stream streaming multipart part)
  const partUploadOp = paths['/api/v1/uploads/{id}/parts/{partIndex}']?.put;
  if (partUploadOp) {
    partUploadOp.requestBody = {
      required: true,
      description: 'Raw binary part stream (1 MiB to 16 MiB per part, streamed directly without RAM buffering).',
      content: {
        'application/octet-stream': {
          schema: {
            type: 'string',
            format: 'binary',
          },
        },
      },
    };
  }

  // 7. GET /api/v1/events (SSE lightweight directory invalidation stream)
  const eventsOp = paths['/api/v1/events']?.get;
  if (eventsOp) {
    eventsOp.responses = {
      ...(eventsOp.responses ?? {}),
      '200': {
        description:
          'Server-Sent Events stream delivering permission-isolated node.changed invalidation notices and keep-alive heartbeats',
        headers: {
          'Cache-Control': {
            description: 'Disables proxy/browser caching for the live event stream',
            schema: { type: 'string' },
          },
        },
        content: {
          'text/event-stream': {
            schema: {
              type: 'string',
            },
          },
        },
      },
    };
  }
}

function isTrustedSingleHopProxy(address: string, hop: number): boolean {
  if (hop !== 0) return false;
  const normalized = address.toLowerCase();
  if (
    normalized === '::1' ||
    normalized.startsWith('127.') ||
    normalized.startsWith('::ffff:127.') ||
    normalized.startsWith('10.') ||
    normalized.startsWith('::ffff:10.') ||
    normalized.startsWith('192.168.') ||
    normalized.startsWith('::ffff:192.168.')
  ) {
    return true;
  }
  const v4 = normalized.startsWith('::ffff:') ? normalized.slice(7) : normalized;
  const match = /^172\.(\d{1,3})\./.exec(v4);
  if (match) {
    const secondOctet = Number(match[1]);
    return secondOctet >= 16 && secondOctet <= 31;
  }
  return false;
}

export async function buildApp(options: BuildFileAppOptions): Promise<FastifyInstance> {
  const { pool, config } = options;
  const platformClient = options.platformClient ?? createHttpPlatformAuthClient(config);
  const adapters =
    options.adapters ??
    createStorageRegistry(
      config,
      options.enableBackgroundWorkers === false ? undefined : { pool, platformClient }
    );
  const eventBus = options.eventBus ?? new PostgresOutboxEventBus(pool);
  const remoteStorage = new RemoteStorageService(pool, config, options.remoteConnectors);
  await adapters.managed.ensureReady();
  if (!options.adapters && (options.enableBackgroundWorkers ?? true)) {
    await bootstrapRemoteLocationsFromDb(pool, config.remoteLocations, remoteStorage);
  }

  const app = Fastify({
    logger: options.logger ?? config.nodeEnv !== 'test',
    genReqId: () => randomUUID(),
    bodyLimit: 2 * 1024 * 1024,
    trustProxy: isTrustedSingleHopProxy,
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.decorateRequest('fileSession', null);
  app.addHook('preHandler', async (request) => {
    if (request.fileSession) {
      enterStorageActorContext({
        platformBusinessSessionId: request.fileSession.platformBusinessSessionId,
        userId: request.fileSession.user.id,
        userLogin: request.fileSession.user.login,
      });
    }
  });

  await app.register(cookie);
  await app.register(multipart, {
    limits: {
      files: 1,
      fileSize: config.maxUploadBytes,
    },
  });

  await app.register(swagger, {
    openapi: {
      openapi: '3.1.0',
      info: {
        title: 'SWHI File API',
        version: '1.0.0',
        description:
          'Enterprise Files Workspace backend API for session authentication, storage locations, remote NAS connectors, file tree browsing, streaming uploads/downloads, resumable transfers, previews, archives, versions, tags, shares, and folder shortcuts.',
      },
      tags: [
        { name: 'Health', description: 'Service liveness and readiness probes' },
        {
          name: 'Auth',
          description: 'Launch ticket redemption, Files business session introspection, and logout',
        },
        {
          name: 'Locations',
          description: 'Enterprise storage spaces, external mount rescans, and remote NAS connections',
        },
        {
          name: 'Nodes',
          description: 'File and folder browsing, metadata, creation, updates, copy, relocation, trash, and restore',
        },
        {
          name: 'Files',
          description: 'Streaming file upload, Range content download/preview, and converted sidecar previews',
        },
        {
          name: 'Versions',
          description: 'Managed file revision history, immutable version content/preview streaming, and version restoration',
        },
        {
          name: 'References',
          description: 'Cross-app FileRef minting, live per-user reference resolution, and business resource links',
        },
        {
          name: 'Tags',
          description: 'Node color-coded tag management',
        },
        {
          name: 'Shares',
          description: 'User-scoped read share directory, grants, and revocation',
        },
        {
          name: 'Shortcuts',
          description: 'Personal pinned folder shortcuts',
        },
        {
          name: 'Downloads',
          description: 'Tracked download task creation, progress inspection, and cancellation',
        },
        {
          name: 'Archives',
          description: 'Streaming ZIP download, server-side ZIP creation, and ZIP extraction',
        },
        {
          name: 'Uploads',
          description: 'Resumable sequential and parallel multipart streaming upload sessions',
        },
        {
          name: 'Events',
          description: 'Permission-isolated Server-Sent Events (SSE) directory invalidation stream',
        },
        {
          name: 'ACL',
          description: 'Directory-level access control rules and permission inheritance',
        },
        {
          name: 'Locks',
          description: 'CAD/WPS exclusive collaborative edit locks (checkout, renew, checkin, release)',
        },
        {
          name: 'Dependencies',
          description: 'Engineering version-level dependency tracking and upstream change-impact analysis',
        },
      ],
      components: {
        securitySchemes: {
          sessionCookie: {
            type: 'apiKey',
            in: 'cookie',
            name: config.sessionCookieName,
            description:
              'HttpOnly Files business session cookie established via POST /api/v1/auth/redeem-ticket',
          },
          csrfToken: {
            type: 'apiKey',
            in: 'header',
            name: 'X-CSRF-Token',
            description:
              'Session-bound CSRF token returned by /api/v1/auth/redeem-ticket and /api/v1/auth/me; required on state-changing requests',
          },
        },
      },
    },
    transform: jsonSchemaTransform,
    transformObject: (documentObject) => {
      if ('openapiObject' in documentObject) {
        enrichNonJsonOpenApiOperations(documentObject.openapiObject as MutableOpenApiDocument);
        return documentObject.openapiObject;
      }
      return documentObject.swaggerObject;
    },
  });

  app.addHook('onSend', async (request, reply, payload) => {
    if (request.url.startsWith('/api/v1/')) reply.header('Cache-Control', 'private, no-store');
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    return payload;
  });

  app.setNotFoundHandler((request, reply) => {
    sendError(reply, 404, 'NOT_FOUND', 'Route not found', request.id);
  });

  app.setErrorHandler((error, request, reply) => {
    if (
      error instanceof Error &&
      'constraint' in error &&
      error.constraint === 'fs_nodes_active_sibling_name'
    ) {
      return sendError(
        reply,
        409,
        'DUPLICATE_NAME',
        'An item with this name already exists',
        request.id
      );
    }

    if (
      error instanceof Error &&
      'code' in error &&
      error.code === '23503'
    ) {
      return sendError(
        reply,
        409,
        'CONFLICT',
        'Resource is referenced by an active link or retained version',
        request.id
      );
    }

    const fastifyErr = error as FastifyError & {
      validationContext?: string;
    };

    if (
      hasZodFastifySchemaValidationErrors(error) ||
      (Array.isArray(fastifyErr.validation) && fastifyErr.validation.length > 0)
    ) {
      const validationList = hasZodFastifySchemaValidationErrors(error)
        ? error.validation
        : (fastifyErr.validation ?? []);
      const fieldErrors = buildFieldErrors(validationList, fastifyErr.validationContext);
      const firstMessage = validationList[0]?.message?.trim();
      return sendError(
        reply,
        400,
        'VALIDATION_ERROR',
        firstMessage ? firstMessage.slice(0, 400) : 'Request validation failed',
        request.id,
        fieldErrors
      );
    }

    const statusCode =
      typeof fastifyErr.statusCode === 'number' ? fastifyErr.statusCode : 500;

    if (
      statusCode === 413 ||
      fastifyErr.code === 'FST_ERR_CTP_BODY_TOO_LARGE' ||
      fastifyErr.code === 'FST_REQ_FILE_TOO_LARGE' ||
      fastifyErr.code === 'FST_FILES_LIMIT' ||
      fastifyErr.code === 'FST_PARTS_LIMIT' ||
      fastifyErr.code === 'FST_FIELDS_LIMIT'
    ) {
      return sendError(reply, 413, 'PAYLOAD_TOO_LARGE', 'Request payload too large', request.id);
    }

    if (
      fastifyErr.code === 'FST_ERR_CTP_INVALID_JSON_BODY' ||
      fastifyErr.code === 'FST_ERR_CTP_EMPTY_JSON_BODY' ||
      (error instanceof SyntaxError && statusCode === 400)
    ) {
      return sendError(reply, 400, 'INVALID_JSON', 'Malformed JSON request body', request.id);
    }

    if (
      (error !== null && typeof error === 'object' && isResponseSerializationError(error)) ||
      statusCode >= 500
    ) {
      request.log.error({ err: error, reqId: request.id }, 'Unhandled file-api server error');
      return sendError(reply, 500, 'INTERNAL_ERROR', 'Internal server error', request.id);
    }

    if (statusCode === 415) {
      return sendError(reply, 415, 'UNSUPPORTED_MEDIA_TYPE', 'Unsupported media type', request.id);
    }

    if (statusCode === 404) {
      return sendError(reply, 404, 'NOT_FOUND', 'Route not found', request.id);
    }

    const safeMessage =
      error instanceof Error && error.message.trim()
        ? error.message.trim().slice(0, 400)
        : 'Bad request';
    return sendError(reply, statusCode, 'BAD_REQUEST', safeMessage, request.id);
  });

  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get(
    '/health/live',
    {
      schema: {
        tags: ['Health'],
        summary: 'Liveness probe',
        operationId: 'getHealthLive',
        security: [],
        response: {
          200: HealthLiveResponseSchema,
        },
      },
    },
    async () => ({
      status: 'ok' as const,
      service: '@swhi/file-api' as const,
      timestamp: new Date().toISOString(),
    })
  );

  typedApp.get(
    '/health/ready',
    {
      schema: {
        tags: ['Health'],
        summary: 'Readiness probe verifying PostgreSQL connectivity',
        operationId: 'getHealthReady',
        security: [],
        response: {
          200: HealthLiveResponseSchema,
          503: HealthDegradedResponseSchema,
        },
      },
    },
    async (_req, reply) => {
      try {
        await pool.query('SELECT 1');
        return reply.code(200).send({
          status: 'ok',
          service: '@swhi/file-api',
          timestamp: new Date().toISOString(),
        });
      } catch {
        return reply.code(503).send({
          status: 'degraded',
          error: 'database_unavailable',
        });
      }
    }
  );

  registerAuthRoutes(app, pool, config, platformClient, (sessionId) => remoteStorage.clearSession(sessionId));
  const trackDownload = registerDownloads(app, pool, config, platformClient, remoteStorage);
  registerFileRoutes(app, pool, config, platformClient, adapters, trackDownload, remoteStorage, eventBus);
  registerRemoteLocationRoutes(app, pool, config, platformClient, remoteStorage);
  registerProviderRoutes(app, pool, config);
  registerShareRoutes(app, pool, config, platformClient);
  registerCopyRoutes(app, pool, config, platformClient, eventBus);
  registerMoveRoutes(app, pool, config, platformClient, eventBus);
  registerAttributeRoutes(app, pool, config, platformClient, eventBus);
  registerArchiveRoutes(app, pool, config, platformClient, adapters, trackDownload, eventBus);
  registerZipExtraction(app, pool, config, platformClient, adapters, eventBus);
  registerFolderShortcuts(app, pool, config, platformClient);
  registerOfficePreview(app, pool, config, platformClient, adapters, remoteStorage);
  registerReferenceRoutes(app, pool, config, platformClient, adapters, eventBus);
  registerAclRoutes(app, pool, config, platformClient, eventBus);
  registerEditLockRoutes(app, pool, config, platformClient, eventBus);
  registerDependencyRoutes(app, pool, config, platformClient);
  registerProjectSpaceRoutes(app, pool, config, platformClient);
  registerInternalStorageAdminRoutes(app, pool, config, adapters, remoteStorage);
  registerInternalBridgeRoutes(app, pool, config, adapters, eventBus);
  registerInternalOutboxRoutes(app, pool, config);
  registerResumableUploads(app, pool, config, platformClient, adapters.managed, eventBus);
  registerEventRoutes(app, pool, config, platformClient, eventBus, options.eventRoutesOptions);

  if (options.enableBackgroundWorkers ?? true) {
    registerAbandonedUploadCleanup(app, pool, adapters.managed);
    registerMountWorker(app, pool, adapters);
    registerSubmissionHoldCleanup(app, pool);
    if (eventBus instanceof PostgresOutboxEventBus) {
      eventBus.startRelay(app);
    }
  }

  return app;
}
