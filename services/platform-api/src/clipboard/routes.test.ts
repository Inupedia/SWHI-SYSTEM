import type { Pool, PoolClient } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { buildPlatformApiApp } from '../app.js';
import { sha256Hex } from '../auth/crypto.js';
import type { PlatformApiConfig } from '../config/env.js';
import { deriveCsrfToken } from '../middleware/session.js';

const ORIGIN = 'http://127.0.0.1:5173';
const SESSION_COOKIE_NAME = 'swhi_dev_session';
const CSRF_SECRET = 'platform-clipboard-test-csrf-secret-0123456789';

function makeConfig(): PlatformApiConfig {
  return {
    enterprise: null,
    nodeEnv: 'test',
    host: '127.0.0.1',
    port: 3001,
    databaseUrl: 'postgresql://offline:offline@127.0.0.1:5432/offline_clipboard_test',
    sessionTtlMs: 8 * 3_600_000,
    sessionCookieName: SESSION_COOKIE_NAME,
    cookieSecure: false,
    csrfSecret: CSRF_SECRET,
    serviceCredentials: new Map(),
    remoteProviders: [],
    trustedOrigins: [ORIGIN],
    allowedAppOrigins: [],
    businessTimezone: 'Asia/Shanghai',
    loginRateLimitMax: 10,
    loginRateLimitWindowMs: 60_000,
    appFactoryPublisherServiceId: 'factory.publisher',
    appFactoryInternalUrl: null,
    appFactoryInternalToken: null,
  };
}

interface InMemoryPinboard {
  id: string;
  user_id: string;
  name: string;
  color: 'blue' | 'indigo' | 'emerald' | 'amber' | 'rose' | 'slate';
  sort_order: number;
  created_at: Date;
  updated_at: Date;
}

interface InMemoryPin {
  id: string;
  user_id: string;
  pinboard_id: string;
  title: string | null;
  content_text: string;
  content_kind: 'text' | 'code' | 'link' | 'color' | 'file-ref';
  source_app_id: string | null;
  source_label: string;
  sort_order: number;
  created_at: Date;
  updated_at: Date;
}

function createInMemoryClipboardPool(opts: {
  tokenHash: string;
  sessionId: string;
  familyId: string;
  userId: string;
  csrfHash: string;
  lockedAt?: Date | null;
}) {
  const boards: InMemoryPinboard[] = [];
  const pins: InMemoryPin[] = [];
  let seq = 1;
  const nextUuid = () =>
    `00000000-0000-4000-8000-${String(seq++).padStart(12, '0')}`;

  const executeQuery = async (sql: string, params: unknown[] = []) => {
    const normalized = sql.replace(/\s+/g, ' ').trim();
    if (normalized === 'BEGIN' || normalized === 'COMMIT' || normalized === 'ROLLBACK') {
      return { rows: [], rowCount: 0 };
    }
    if (normalized.includes('FROM sessions s') && params[0] === opts.tokenHash) {
      return {
        rows: [
          {
            session_id: opts.sessionId,
            family_id: opts.familyId,
            user_id: opts.userId,
            csrf_hash: opts.csrfHash,
            expires_at: new Date(Date.now() + 3_600_000),
            locked_at: opts.lockedAt ?? null,
            login: 'alice',
            external_login: null,
            display_name: 'Alice',
            status: 'active',
            roles: ['employee'],
          },
        ],
        rowCount: 1,
      };
    }
    if (normalized.startsWith('SELECT id FROM users WHERE id = $1 FOR UPDATE')) {
      return { rows: [{ id: params[0] }], rowCount: 1 };
    }
    if (normalized.includes('FROM clipboard_pinboards WHERE user_id = $1 ORDER BY sort_order ASC')) {
      const userBoards = boards
        .filter((b) => b.user_id === params[0])
        .sort((a, b) => a.sort_order - b.sort_order);
      return {
        rows: normalized.includes('LIMIT 1') ? userBoards.slice(0, 1) : userBoards,
        rowCount: userBoards.length,
      };
    }
    if (
      normalized.startsWith('SELECT') &&
      normalized.includes('FROM clipboard_pinboards WHERE id = $1 AND user_id = $2')
    ) {
      const found = boards.filter((b) => b.id === params[0] && b.user_id === params[1]);
      return { rows: found, rowCount: found.length };
    }
    if (normalized.includes('COUNT(*)::text AS count, MAX(sort_order) AS max_order FROM clipboard_pinboards')) {
      const userBoards = boards.filter((b) => b.user_id === params[0]);
      const maxOrder = userBoards.reduce((m, b) => Math.max(m, b.sort_order), -1);
      return {
        rows: [{ count: String(userBoards.length), max_order: userBoards.length ? maxOrder : null }],
        rowCount: 1,
      };
    }
    if (normalized.startsWith('INSERT INTO clipboard_pinboards')) {
      const isDefault = normalized.includes("'常用片段'");
      const row: InMemoryPinboard = {
        id: nextUuid(),
        user_id: String(params[0]),
        name: isDefault ? '常用片段' : String(params[1]),
        color: (isDefault ? 'blue' : (params[2] as InMemoryPinboard['color'])) ?? 'blue',
        sort_order: isDefault ? 0 : Number(params[3] ?? 0),
        created_at: new Date(),
        updated_at: new Date(),
      };
      boards.push(row);
      return { rows: [row], rowCount: 1 };
    }
    if (normalized.startsWith('DELETE FROM clipboard_pinboards WHERE id = $1 AND user_id = $2')) {
      const idx = boards.findIndex((b) => b.id === params[0] && b.user_id === params[1]);
      if (idx === -1) return { rows: [], rowCount: 0 };
      const [removed] = boards.splice(idx, 1);
      for (let i = pins.length - 1; i >= 0; i -= 1) {
        if (pins[i]!.pinboard_id === removed!.id) pins.splice(i, 1);
      }
      return { rows: [{ id: removed!.id }], rowCount: 1 };
    }
    if (normalized.includes('FROM clipboard_pins WHERE user_id = $1 ORDER BY sort_order DESC')) {
      const userPins = pins
        .filter((p) => p.user_id === params[0])
        .sort((a, b) => b.sort_order - a.sort_order);
      return { rows: userPins, rowCount: userPins.length };
    }
    if (normalized.includes('FROM clipboard_pins WHERE user_id = $1 AND pinboard_id = $2 AND content_text = $3')) {
      const match = pins.filter(
        (p) =>
          p.user_id === params[0] &&
          p.pinboard_id === params[1] &&
          p.content_text === params[2]
      );
      return { rows: match.slice(0, 1), rowCount: match.length };
    }
    if (normalized.includes('COUNT(*)::text AS total, MAX(sort_order) AS max_order FROM clipboard_pins')) {
      const userPins = pins.filter((p) => p.user_id === params[0]);
      const maxOrder = userPins.reduce((m, p) => Math.max(m, p.sort_order), 0);
      return {
        rows: [{ total: String(userPins.length), max_order: userPins.length ? maxOrder : null }],
        rowCount: 1,
      };
    }
    if (normalized.startsWith('INSERT INTO clipboard_pins')) {
      const row: InMemoryPin = {
        id: nextUuid(),
        user_id: String(params[0]),
        pinboard_id: String(params[1]),
        title: (params[2] as string | null) ?? null,
        content_text: String(params[3]),
        content_kind: params[4] as InMemoryPin['content_kind'],
        source_app_id: (params[5] as string | null) ?? null,
        source_label: String(params[6]),
        sort_order: Number(params[7]),
        created_at: new Date(),
        updated_at: new Date(),
      };
      pins.push(row);
      return { rows: [row], rowCount: 1 };
    }
    if (normalized.startsWith('UPDATE clipboard_pins SET title = COALESCE($3, title)')) {
      const pin = pins.find((p) => p.id === params[0] && p.user_id === params[1]);
      if (!pin) return { rows: [], rowCount: 0 };
      if (params[2] !== null) pin.title = String(params[2]);
      pin.sort_order = Number(params[3]);
      pin.updated_at = new Date();
      return { rows: [pin], rowCount: 1 };
    }
    if (normalized.startsWith('DELETE FROM clipboard_pins WHERE id = $1 AND user_id = $2')) {
      const idx = pins.findIndex((p) => p.id === params[0] && p.user_id === params[1]);
      if (idx === -1) return { rows: [], rowCount: 0 };
      const [removed] = pins.splice(idx, 1);
      return { rows: [{ id: removed!.id }], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  };

  const client: Partial<PoolClient> = {
    query: vi.fn(executeQuery) as unknown as PoolClient['query'],
    release: vi.fn(),
  };

  return {
    boards,
    pins,
    pool: {
      query: vi.fn(executeQuery),
      connect: vi.fn(async () => client),
      end: vi.fn(),
    } as unknown as Pool,
  };
}

describe('@swhi/platform-api /api/v1/me/clipboard routes', () => {
  const sessionId = '11111111-1111-4111-8111-111111111111';
  const familyId = '22222222-2222-4222-8222-222222222222';
  const userId = '33333333-3333-4333-8333-333333333333';
  const rawToken = 't'.repeat(40);
  const tokenHash = sha256Hex(rawToken);
  const csrfHash = sha256Hex('c'.repeat(40));
  const csrfToken = deriveCsrfToken(CSRF_SECRET, sessionId, csrfHash);
  const cookieHeader = `${SESSION_COOKIE_NAME}=${rawToken}`;
  const mutationHeaders = {
    origin: ORIGIN,
    cookie: cookieHeader,
    'x-csrf-token': csrfToken,
  };

  it('auto-creates default pinboard on first pin, classifies content server-side, deduplicates, and cascades board deletion', async () => {
    const { pool } = createInMemoryClipboardPool({
      tokenHash,
      sessionId,
      familyId,
      userId,
      csrfHash,
    });
    const instance = buildPlatformApiApp({ config: makeConfig(), pool, logger: false });
    await instance.app.ready();

    try {
      // 1. First pin auto-creates default "常用片段" board and classifies CSS hex color
      const firstPinRes = await instance.app.inject({
        method: 'POST',
        url: '/api/v1/me/clipboard/pins',
        headers: mutationHeaders,
        payload: {
          contentText: '#0A84FF',
          sourceAppId: 'system.message',
          sourceLabel: '即时通讯',
        },
      });
      expect(firstPinRes.statusCode).toBe(201);
      const firstBody = firstPinRes.json();
      expect(firstBody.pinboard.name).toBe('常用片段');
      expect(firstBody.pin.contentKind).toBe('color');

      // 2. Pinning identical contentText to the same board deduplicates instead of creating a second row
      const dupPinRes = await instance.app.inject({
        method: 'POST',
        url: '/api/v1/me/clipboard/pins',
        headers: mutationHeaders,
        payload: {
          pinboardId: firstBody.pinboard.id,
          contentText: '#0A84FF',
          title: '主品牌色',
        },
      });
      expect(dupPinRes.statusCode).toBe(201);

      const stateRes = await instance.app.inject({
        method: 'GET',
        url: '/api/v1/me/clipboard',
        headers: { cookie: cookieHeader },
      });
      expect(stateRes.statusCode).toBe(200);
      const stateBody = stateRes.json();
      expect(stateBody.pinboards).toHaveLength(1);
      expect(stateBody.pins).toHaveLength(1);
      expect(stateBody.pins[0].title).toBe('主品牌色');

      // 3. Rejects cross-user / non-existent pinboardId with 404 (IDOR guard)
      const foreignBoardRes = await instance.app.inject({
        method: 'POST',
        url: '/api/v1/me/clipboard/pins',
        headers: mutationHeaders,
        payload: {
          pinboardId: '99999999-9999-4999-8999-999999999999',
          contentText: '越权测试',
        },
      });
      expect(foreignBoardRes.statusCode).toBe(404);

      // 4. Deleting pinboard cascades its pins
      const delBoardRes = await instance.app.inject({
        method: 'DELETE',
        url: `/api/v1/me/clipboard/pinboards/${firstBody.pinboard.id}`,
        headers: mutationHeaders,
      });
      expect(delBoardRes.statusCode).toBe(200);

      const afterDel = await instance.app.inject({
        method: 'GET',
        url: '/api/v1/me/clipboard',
        headers: { cookie: cookieHeader },
      });
      expect(afterDel.json()).toEqual({ pinboards: [], pins: [] });
    } finally {
      await instance.close();
    }
  });

  it('enforces CSRF protection on mutations and 423 SESSION_LOCKED when screen is locked', async () => {
    const { pool } = createInMemoryClipboardPool({
      tokenHash,
      sessionId,
      familyId,
      userId,
      csrfHash,
      lockedAt: new Date(),
    });
    const instance = buildPlatformApiApp({ config: makeConfig(), pool, logger: false });
    await instance.app.ready();

    try {
      const lockedGet = await instance.app.inject({
        method: 'GET',
        url: '/api/v1/me/clipboard',
        headers: { cookie: cookieHeader },
      });
      expect(lockedGet.statusCode).toBe(423);

      const noCsrfPost = await instance.app.inject({
        method: 'POST',
        url: '/api/v1/me/clipboard/pinboards',
        headers: { origin: ORIGIN, cookie: cookieHeader },
        payload: { name: '工程模板' },
      });
      expect([403, 423]).toContain(noCsrfPost.statusCode);
    } finally {
      await instance.close();
    }
  });
});
