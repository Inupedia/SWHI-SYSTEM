import Fastify from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PlatformApiConfig } from '../config/env.js';
import { buildCspHeader } from '../middleware/security.js';
import type { ActiveSessionRecord } from '../middleware/session.js';
import { registerSystemFilesRoutes } from './system-files-routes.js';

const FILE_ID = '11111111-1111-4111-8111-111111111111';

const BASE_CONFIG = {
  nodeEnv: 'test',
  trustedOrigins: ['http://127.0.0.1:5173'],
  allowedAppOrigins: ['http://127.0.0.1:5179'],
  fileApiInternalUrl: 'http://file-api.internal:3003',
  fileApiProviderToken: 'provider-secret-token-for-test-1234',
} as unknown as PlatformApiConfig;

function makeSession(overrides: Partial<ActiveSessionRecord> = {}): ActiveSessionRecord {
  return {
    sessionId: 'sess-1',
    familyId: 'fam-1',
    userId: '33333333-3333-4333-8333-333333333333',
    csrfHash: 'hash',
    expiresAt: new Date(Date.now() + 3_600_000),
    lockedAt: null,
    user: {
      id: '33333333-3333-4333-8333-333333333333',
      login: 'alice',
      enterpriseLogin: 'alice_ent',
      displayName: 'Alice',
      status: 'active',
      roles: ['employee', 'reviewer'],
    },
    ...overrides,
  };
}

describe('platform-api system-files routes & Host CSP', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('allows PDF.js worker and blob previews in Host CSP without relaxing frame-ancestors', () => {
    const csp = buildCspHeader(BASE_CONFIG);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("script-src 'self' 'wasm-unsafe-eval'");
    expect(csp).toContain("worker-src 'self' blob:");
    expect(csp).toContain("media-src 'self' blob:");
    expect(csp).toContain("connect-src 'self' blob:");
  });

  it('forwards x-swhi-actor-roles on /content and /preview, and blocks locked sessions with 423', async () => {
    const capturedHeaders: Array<{ url: string; headers: Record<string, string> }> = [];
    const fetchMock = vi.fn(async (input: string | URL, init?: RequestInit) => {
      capturedHeaders.push({
        url: String(input),
        headers: (init?.headers ?? {}) as Record<string, string>,
      });
      return new Response('pdf-bytes', {
        status: 200,
        headers: { 'content-type': 'application/pdf' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    let activeSession: ActiveSessionRecord | null = makeSession();
    const app = Fastify({ logger: false });
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    app.decorateRequest('activeSession', null);
    app.addHook('onRequest', async (req) => {
      req.activeSession = activeSession;
    });
    registerSystemFilesRoutes(app, BASE_CONFIG);

    try {
      const contentRes = await app.inject({
        method: 'GET',
        url: `/api/v1/system-files/${FILE_ID}/content`,
      });
      expect(contentRes.statusCode).toBe(200);

      const previewRes = await app.inject({
        method: 'GET',
        url: `/api/v1/system-files/${FILE_ID}/preview/office`,
      });
      expect(previewRes.statusCode).toBe(200);

      expect(capturedHeaders).toHaveLength(2);
      expect(capturedHeaders[0]?.headers['x-swhi-actor-roles']).toBe(
        JSON.stringify(['employee', 'reviewer'])
      );
      expect(capturedHeaders[1]?.headers['x-swhi-actor-roles']).toBe(
        JSON.stringify(['employee', 'reviewer'])
      );

      // Locked session must be blocked fail-closed with 423
      activeSession = makeSession({ lockedAt: new Date() });
      const lockedRes = await app.inject({
        method: 'GET',
        url: `/api/v1/system-files/${FILE_ID}/content`,
      });
      expect(lockedRes.statusCode).toBe(423);
    } finally {
      await app.close();
    }
  });
});
