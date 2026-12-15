import Fastify, { type FastifyInstance } from 'fastify';
import {
  ARCHIVE_ENTRY_LIMIT,
  CONTENT_SEARCH_POLICY,
  createJournalCursor,
  nextJournalEvent,
  scoreFrecency,
} from '@swhi/file-service-core';
import { WEB_FS_CAPABILITIES } from '@swhi/file-system-contracts';
import {
  createUploadedFile,
  findEntryById,
  listDirEntries,
  listSpaces,
  listTrashEntries,
  listUploads,
  pasteEntries,
  purgeEntries,
  renameEntry,
  restoreEntries,
  searchEntries,
  trashEntries,
} from './catalog.js';
import { demoContentForEntry } from './demo-content.js';

export async function buildFilesystemApp(): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });

  app.get('/health', async () => ({
    ok: true,
    service: 'filesystem-api',
    resourceAuthority: 'file-service-core',
  }));

  app.get('/api/v1/capabilities', async () => ({
    runtime: WEB_FS_CAPABILITIES,
    archiveEntryLimit: ARCHIVE_ENTRY_LIMIT,
    contentSearch: CONTENT_SEARCH_POLICY,
    journal: createJournalCursor(0),
    frecencyExample: scoreFrecency({ visitCount: 1, lastVisitedAt: Date.now() }),
  }));

  app.get('/api/v1/spaces', async () => listSpaces());

  app.get<{
    Querystring: { locationKey?: string; parentId?: string; generation?: string; view?: string };
  }>('/api/v1/nodes', async (request) => {
    const view = request.query.view?.trim();
    if (view === 'trash') {
      return {
        locationKey: 'trash',
        generation: 0,
        entries: listTrashEntries(),
        complete: true,
        cached: false,
      };
    }
    const locationKey = request.query.locationKey?.trim() || 'personal';
    const parentRaw = request.query.parentId?.trim();
    const parentId = !parentRaw || parentRaw === 'null' || parentRaw === 'root' ? null : parentRaw;
    const generation = Number(request.query.generation ?? 0);
    const listed = listDirEntries(locationKey, parentId);
    return {
      locationKey,
      generation: Number.isFinite(generation) ? generation : 0,
      entries: listed.entries,
      complete: listed.complete,
      cached: false,
    };
  });

  app.get<{ Params: { id: string } }>('/api/v1/nodes/:id', async (request, reply) => {
    const entry = findEntryById(request.params.id);
    if (!entry) {
      return reply.code(404).send({ error: 'NOT_FOUND' });
    }
    return entry;
  });

  /** Demo Range-friendly content for Quick Look / Inspector (ADR-022 Web preview). */
  app.get<{ Params: { id: string } }>('/api/v1/nodes/:id/content', async (request, reply) => {
    const entry = findEntryById(request.params.id);
    if (!entry) {
      return reply.code(404).send({ error: 'NOT_FOUND' });
    }
    if (entry.kind === 'folder') {
      return reply.code(400).send({ error: 'IS_DIRECTORY' });
    }
    const { body, contentType } = demoContentForEntry(entry);
    const total = body.length;
    const range = request.headers.range;
    reply.header('Accept-Ranges', 'bytes');
    reply.header('Content-Type', contentType);
    reply.header('Cache-Control', 'private, max-age=60');

    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (match) {
        const start = match[1] ? Number(match[1]) : 0;
        const end = match[2] ? Number(match[2]) : total - 1;
        if (start >= 0 && end < total && start <= end) {
          reply.code(206);
          reply.header('Content-Range', `bytes ${start}-${end}/${total}`);
          reply.header('Content-Length', String(end - start + 1));
          return body.subarray(start, end + 1);
        }
      }
    }

    reply.header('Content-Length', String(total));
    return body;
  });

  app.post<{
    Body: { freeText?: string; text?: string; query?: string; exactName?: string };
  }>('/api/v1/search', async (request) => {
    const body = request.body ?? {};
    const needle =
      (typeof body.freeText === 'string' && body.freeText) ||
      (typeof body.exactName === 'string' && body.exactName) ||
      (typeof body.text === 'string' && body.text) ||
      (typeof body.query === 'string' && body.query) ||
      '';
    return searchEntries(needle);
  });

  app.post<{ Body: { ids?: string[] } }>('/api/v1/trash', async (request, reply) => {
    const ids = Array.isArray(request.body?.ids) ? request.body!.ids!.filter(Boolean) : [];
    if (ids.length === 0) return reply.code(400).send({ error: 'VALIDATION_ERROR' });
    return trashEntries(ids);
  });

  app.post<{ Body: { ids?: string[] } }>('/api/v1/trash/restore', async (request, reply) => {
    const ids = Array.isArray(request.body?.ids) ? request.body!.ids!.filter(Boolean) : [];
    if (ids.length === 0) return reply.code(400).send({ error: 'VALIDATION_ERROR' });
    return restoreEntries(ids);
  });

  app.post<{ Body: { ids?: string[] } }>('/api/v1/trash/purge', async (request, reply) => {
    const ids = Array.isArray(request.body?.ids) ? request.body!.ids!.filter(Boolean) : [];
    if (ids.length === 0) return reply.code(400).send({ error: 'VALIDATION_ERROR' });
    return purgeEntries(ids);
  });

  app.post<{
    Body: {
      name?: string;
      sizeBytes?: number;
      mimeType?: string;
      locationKey?: string;
      parentId?: string | null;
      confirmed?: boolean;
    };
  }>('/api/v1/uploads', async (request, reply) => {
    const body = request.body ?? {};
    if (!body.confirmed) {
      return reply.code(400).send({ error: 'CONFIRM_REQUIRED', message: 'Upload requires explicit confirmation' });
    }
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name) return reply.code(400).send({ error: 'VALIDATION_ERROR' });
    const result = createUploadedFile({
      name,
      sizeBytes: body.sizeBytes,
      mimeType: body.mimeType,
      locationKey: body.locationKey,
      parentId: body.parentId ?? null,
    });
    return {
      task: {
        id: result.upload.id,
        kind: 'upload',
        weight: 'Sized',
        status: 'completed',
        progress: 1,
      },
      entry: result.entry,
      upload: result.upload,
    };
  });

  app.get('/api/v1/uploads', async () => listUploads());

  app.post<{ Body: { id?: string; name?: string } }>('/api/v1/nodes/rename', async (request, reply) => {
    const id = typeof request.body?.id === 'string' ? request.body.id.trim() : '';
    const name = typeof request.body?.name === 'string' ? request.body.name : '';
    if (!id) return reply.code(400).send({ error: 'VALIDATION_ERROR' });
    const result = renameEntry(id, name);
    if ('error' in result) {
      return reply.code(result.error === 'NOT_FOUND' ? 404 : 400).send({ error: result.error });
    }
    return result;
  });

  app.post<{
    Body: {
      ids?: string[];
      locationKey?: string;
      parentId?: string | null;
      mode?: 'copy' | 'cut';
    };
  }>('/api/v1/clipboard/paste', async (request, reply) => {
    const ids = Array.isArray(request.body?.ids) ? request.body!.ids!.filter(Boolean) : [];
    if (ids.length === 0) return reply.code(400).send({ error: 'VALIDATION_ERROR' });
    const mode = request.body?.mode === 'cut' ? 'cut' : 'copy';
    return pasteEntries({
      ids,
      locationKey: request.body?.locationKey ?? 'personal',
      parentId: request.body?.parentId ?? null,
      mode,
    });
  });

  /** Journal SSE four-state smoke: CaughtUp then keep-alive comment; Lost/Disconnected reserved. */
  app.get('/api/v1/journal/sse', async (_request, reply) => {
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
    });
    const state = createJournalCursor(0);
    const event = { kind: 'CaughtUp' as const, journalSeq: 1 };
    const advanced = nextJournalEvent(state, event);
    res.write(
      `event: journal\ndata: ${JSON.stringify({ ...event, clientAction: advanced.clientAction })}\n\n`
    );
    res.write(`: keepalive\n\n`);
    res.end();
  });

  return app;
}
