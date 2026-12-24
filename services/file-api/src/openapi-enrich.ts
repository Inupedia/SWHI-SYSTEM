export interface MutableOpenApiOperation {
  parameters?: Array<Record<string, unknown>>;
  requestBody?: Record<string, unknown>;
  responses?: Record<string, Record<string, unknown>>;
}

export interface MutableOpenApiDocument {
  paths?: Record<string, Record<string, MutableOpenApiOperation | undefined> | undefined>;
}

/**
 * Enrich the non-JSON / binary / streaming / multipart / range endpoints in the
 * generated OpenAPI 3.1.0 document without attaching Fastify JSON body validators
 * or JSON response serializers that would break Readable streams, Buffer chunks,
 * or @fastify/multipart parsing at runtime.
 */
export function enrichNonJsonOpenApiOperations(doc: MutableOpenApiDocument): void {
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
      description:
        'Raw binary part stream (1 MiB to 16 MiB per part, streamed directly without RAM buffering).',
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
