import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildFilesystemApp } from './app.js';
import { resetDemoCatalogForTests } from './catalog.js';

describe('filesystem-api facade', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = await buildFilesystemApp();
    await app.ready();
  });

  beforeEach(() => {
    resetDemoCatalogForTests();
  });

  afterAll(async () => {
    await app.close();
  });

  it('exposes health and web capabilities', async () => {
    const health = await app.inject({ method: 'GET', url: '/health' });
    expect(health.statusCode).toBe(200);
    expect(health.json()).toMatchObject({ ok: true, resourceAuthority: 'file-service-core' });

    const caps = await app.inject({ method: 'GET', url: '/api/v1/capabilities' });
    expect(caps.statusCode).toBe(200);
    expect(caps.json().runtime.localDisks).toBe(false);
  });

  it('lists demo spaces and personal root nodes with ResourceRef', async () => {
    const spaces = await app.inject({ method: 'GET', url: '/api/v1/spaces' });
    expect(spaces.statusCode).toBe(200);
    expect(spaces.json().length).toBeGreaterThanOrEqual(2);

    const nodes = await app.inject({
      method: 'GET',
      url: '/api/v1/nodes?locationKey=personal&generation=1',
    });
    expect(nodes.statusCode).toBe(200);
    const body = nodes.json() as {
      entries: Array<{ id: string; resourceRef?: { resourceId: string; name: string } }>;
      complete: boolean;
    };
    expect(body.complete).toBe(true);
    const pdf = body.entries.find((e) => e.id === 'demo-node');
    expect(pdf?.resourceRef?.resourceId).toBe('demo-node');
    expect(JSON.stringify(body)).not.toMatch(/[A-Za-z]:\\|\\\\|\/Users\/|\/home\//);
  });

  it('searches by name and serves journal SSE CaughtUp', async () => {
    const search = await app.inject({
      method: 'POST',
      url: '/api/v1/search',
      payload: { text: '示例' },
    });
    expect(search.statusCode).toBe(200);
    expect(search.json().some((e: { id: string }) => e.id === 'demo-node')).toBe(true);

    const sse = await app.inject({ method: 'GET', url: '/api/v1/journal/sse' });
    expect(sse.statusCode).toBe(200);
    expect(sse.body).toContain('CaughtUp');
  });

  it('trashes, lists, restores, and purges enterprise nodes', async () => {
    const trash = await app.inject({
      method: 'POST',
      url: '/api/v1/trash',
      payload: { ids: ['demo-node'] },
    });
    expect(trash.statusCode).toBe(200);
    expect(trash.json().trashed).toContain('demo-node');

    const listed = await app.inject({ method: 'GET', url: '/api/v1/nodes?view=trash' });
    expect(listed.statusCode).toBe(200);
    expect(listed.json().entries.some((e: { id: string }) => e.id === 'demo-node')).toBe(true);

    const restore = await app.inject({
      method: 'POST',
      url: '/api/v1/trash/restore',
      payload: { ids: ['demo-node'] },
    });
    expect(restore.statusCode).toBe(200);
    expect(restore.json().restored).toContain('demo-node');

    await app.inject({ method: 'POST', url: '/api/v1/trash', payload: { ids: ['demo-node'] } });
    const purge = await app.inject({
      method: 'POST',
      url: '/api/v1/trash/purge',
      payload: { ids: ['demo-node'] },
    });
    expect(purge.statusCode).toBe(200);
    expect(purge.json().purged).toContain('demo-node');
  });

  it('requires confirm for demo upload and creates a node', async () => {
    const denied = await app.inject({
      method: 'POST',
      url: '/api/v1/uploads',
      payload: { name: '现场记录.txt', sizeBytes: 12 },
    });
    expect(denied.statusCode).toBe(400);

    const ok = await app.inject({
      method: 'POST',
      url: '/api/v1/uploads',
      payload: {
        name: '现场记录.txt',
        sizeBytes: 12,
        mimeType: 'text/plain',
        locationKey: 'personal',
        confirmed: true,
      },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().task.status).toBe('completed');
    expect(ok.json().entry.name).toBe('现场记录.txt');
  });
});
