import { generateKeyPairSync } from 'node:crypto';
import { Writable } from 'node:stream';
import type { Pool } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import {
  ApiErrorEnvelopeSchema,
  BusinessSessionUpstreamTokenResponseSchema,
} from '@swhi/system-contracts';
import { buildPlatformApiApp } from '../app.js';
import type { PlatformApiConfig } from '../config/env.js';
import { encryptUpstreamToken, sha256Hex } from './crypto.js';
import { loadEnterpriseConfig } from './enterprise-client.js';
import { loadServiceCredentials } from './service-credentials.js';

const ORIGIN = 'http://127.0.0.1:5173';
const PM_ORIGIN = 'http://127.0.0.1:3082';
const FILES_ORIGIN = 'http://127.0.0.1:3083';
const CSRF_SECRET = 'platform-upstream-bridge-test-csrf-secret-0123456789';
const PM_SECRET = 'a'.repeat(48);
const FILES_SECRET = 'b'.repeat(48);
const BUSINESS_SESSION_ID = '22222222-2222-4222-8222-222222222222';
const SESSION_ID = '33333333-3333-4333-8333-333333333333';
const USER_ID = '11111111-1111-4111-8111-111111111111';

const RSA_PUBLIC_KEY_B64 = generateKeyPairSync('rsa', { modulusLength: 2048 })
  .publicKey.export({ type: 'spki', format: 'der' })
  .toString('base64');

const ENTERPRISE_CONFIG = loadEnterpriseConfig(
  {
    AUTH_PROVIDER: 'enterprise',
    ENTERPRISE_BASE_URL: 'https://enterprise.example.internal',
    ENTERPRISE_APP_ID: 'swhi-pc',
    ENTERPRISE_TENANT_ID: '000000',
    ENTERPRISE_PUBLIC_KEY: RSA_PUBLIC_KEY_B64,
  },
  true
)!;

const VALID_PM_MANIFEST = {
  schemaVersion: 1,
  id: 'production.management',
  name: '生产项目管理',
  version: '1.0.0',
  entry: `${PM_ORIGIN}/`,
  allowedOrigins: [PM_ORIGIN],
  icon: 'icon:briefcase',
  trustMode: 'trusted_internal',
  capabilities: ['window:title', 'session:summary'],
  window: { defaultWidth: 1200, defaultHeight: 780 },
  widgets: [],
  sdkVersion: { min: 1, max: 1 },
};

function makeConfig(overrides: Partial<PlatformApiConfig> = {}): PlatformApiConfig {
  const serviceCredentials = loadServiceCredentials(
    JSON.stringify([
      {
        id: 'production.management',
        appId: 'production.management',
        audienceOrigin: PM_ORIGIN,
        secretHash: sha256Hex(PM_SECRET),
        allowEnterpriseUpstreamToken: true,
      },
      {
        id: 'files.workspace',
        appId: 'files.workspace',
        audienceOrigin: FILES_ORIGIN,
        secretHash: sha256Hex(FILES_SECRET),
      },
    ]),
    [PM_ORIGIN, FILES_ORIGIN]
  );

  return {
    enterprise: ENTERPRISE_CONFIG,
    nodeEnv: 'test',
    host: '127.0.0.1',
    port: 3001,
    databaseUrl: 'postgresql://test:test@127.0.0.1:5432/swhi_platform_test',
    sessionTtlMs: 8 * 3_600_000,
    sessionCookieName: 'swhi_dev_session',
    cookieSecure: false,
    csrfSecret: CSRF_SECRET,
    serviceCredentials,
    remoteProviders: [],
    trustedOrigins: [ORIGIN],
    allowedAppOrigins: [PM_ORIGIN, FILES_ORIGIN],
    businessTimezone: 'Asia/Shanghai',
    loginRateLimitMax: 10,
    loginRateLimitWindowMs: 60_000,
    appFactoryPublisherServiceId: 'factory.publisher',
    appFactoryInternalUrl: null,
    appFactoryInternalToken: null,
    ...overrides,
  };
}

interface MockBindingState {
  active: boolean;
  lockedAt: Date | null;
  expiresAt: Date;
  authRealm: string;
  upstreamTokenEnc: string | null;
  manifest: unknown;
  clearedCiphertext: boolean;
}

function makeBridgePool(state: MockBindingState) {
  const query = vi.fn(async (sql: string, params?: unknown[]) => {
    if (sql.includes('FROM business_session_bindings b')) {
      const [bindingId, appId, audienceOrigin] = params ?? [];
      if (
        !state.active ||
        bindingId !== BUSINESS_SESSION_ID ||
        appId !== 'production.management' ||
        audienceOrigin !== PM_ORIGIN
      ) {
        return { rows: [] };
      }
      return {
        rows: [
          {
            session_id: SESSION_ID,
            user_id: USER_ID,
            locked_at: state.lockedAt,
            expires_at: state.expiresAt,
            upstream_token_enc: state.upstreamTokenEnc,
            auth_realm: state.authRealm,
            manifest: state.manifest,
          },
        ],
      };
    }
    if (sql.includes('UPDATE sessions SET upstream_token_enc = NULL')) {
      if (params?.[0] === SESSION_ID) {
        state.upstreamTokenEnc = null;
        state.clearedCiphertext = true;
      }
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes('INSERT INTO audit_events')) {
      return { rows: [], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  });

  return { query } as unknown as Pool;
}

describe('ADR-023: platform-api internal enterprise upstream-token bridge', () => {
  it('defaults allowEnterpriseUpstreamToken to false in loadServiceCredentials and rejects unauthorized services with 403', async () => {
    const creds = loadServiceCredentials(
      JSON.stringify([
        {
          id: 'files.workspace',
          appId: 'files.workspace',
          audienceOrigin: FILES_ORIGIN,
          secretHash: sha256Hex(FILES_SECRET),
        },
        {
          id: 'production.management',
          appId: 'production.management',
          audienceOrigin: PM_ORIGIN,
          secretHash: sha256Hex(PM_SECRET),
          allowEnterpriseUpstreamToken: true,
        },
      ]),
      [PM_ORIGIN, FILES_ORIGIN]
    );
    expect(creds.get('files.workspace')?.allowEnterpriseUpstreamToken).toBe(false);
    expect(creds.get('production.management')?.allowEnterpriseUpstreamToken).toBe(true);

    const state: MockBindingState = {
      active: true,
      lockedAt: null,
      expiresAt: new Date(Date.now() + 3_600_000),
      authRealm: ENTERPRISE_CONFIG.realm,
      upstreamTokenEnc: encryptUpstreamToken(CSRF_SECRET, 'enterprise-bearer-token-secret'),
      manifest: VALID_PM_MANIFEST,
      clearedCiphertext: false,
    };
    const instance = buildPlatformApiApp({
      config: makeConfig({ serviceCredentials: creds }),
      pool: makeBridgePool(state),
      logger: false,
    });

    try {
      const denied = await instance.app.inject({
        method: 'POST',
        url: '/api/v1/internal/business-sessions/upstream-token',
        headers: {
          'x-swhi-service-id': 'files.workspace',
          'x-swhi-service-secret': FILES_SECRET,
        },
        payload: { businessSessionId: BUSINESS_SESSION_ID },
      });
      expect(denied.statusCode).toBe(403);
      expect(ApiErrorEnvelopeSchema.parse(denied.json()).error.code).toBe(
        'UPSTREAM_TOKEN_NOT_ALLOWED'
      );
      expect(denied.headers['cache-control']).toBe('no-store');
    } finally {
      await instance.close();
    }
  });

  it('rejects missing/invalid service secret, browser Origin header, and empty credential config', async () => {
    const state: MockBindingState = {
      active: true,
      lockedAt: null,
      expiresAt: new Date(Date.now() + 3_600_000),
      authRealm: ENTERPRISE_CONFIG.realm,
      upstreamTokenEnc: encryptUpstreamToken(CSRF_SECRET, 'enterprise-bearer-token-secret'),
      manifest: VALID_PM_MANIFEST,
      clearedCiphertext: false,
    };
    const instance = buildPlatformApiApp({
      config: makeConfig(),
      pool: makeBridgePool(state),
      logger: false,
    });

    try {
      const missingSecret = await instance.app.inject({
        method: 'POST',
        url: '/api/v1/internal/business-sessions/upstream-token',
        headers: { 'x-swhi-service-id': 'production.management' },
        payload: { businessSessionId: BUSINESS_SESSION_ID },
      });
      expect(missingSecret.statusCode).toBe(401);
      expect(ApiErrorEnvelopeSchema.parse(missingSecret.json()).error.code).toBe(
        'UNAUTHORIZED_SERVICE'
      );

      const wrongSecret = await instance.app.inject({
        method: 'POST',
        url: '/api/v1/internal/business-sessions/upstream-token',
        headers: {
          'x-swhi-service-id': 'production.management',
          'x-swhi-service-secret': 'z'.repeat(48),
        },
        payload: { businessSessionId: BUSINESS_SESSION_ID },
      });
      expect(wrongSecret.statusCode).toBe(401);

      const browserOriginAttempt = await instance.app.inject({
        method: 'POST',
        url: '/api/v1/internal/business-sessions/upstream-token',
        headers: {
          origin: PM_ORIGIN,
          'x-swhi-service-id': 'production.management',
          'x-swhi-service-secret': PM_SECRET,
        },
        payload: { businessSessionId: BUSINESS_SESSION_ID },
      });
      expect(browserOriginAttempt.statusCode).toBe(401);
    } finally {
      await instance.close();
    }

    const noCreds = buildPlatformApiApp({
      config: makeConfig({ serviceCredentials: new Map() }),
      pool: makeBridgePool(state),
      logger: false,
    });
    try {
      const disabled = await noCreds.app.inject({
        method: 'POST',
        url: '/api/v1/internal/business-sessions/upstream-token',
        headers: {
          'x-swhi-service-id': 'production.management',
          'x-swhi-service-secret': PM_SECRET,
        },
        payload: { businessSessionId: BUSINESS_SESSION_ID },
      });
      expect(disabled.statusCode).toBe(503);
      expect(ApiErrorEnvelopeSchema.parse(disabled.json()).error.code).toBe(
        'INTERNAL_AUTH_DISABLED'
      );
    } finally {
      await noCreds.close();
    }
  });

  it('returns 409 ENTERPRISE_AUTH_NOT_ENABLED in local Argon2id mode', async () => {
    const state: MockBindingState = {
      active: true,
      lockedAt: null,
      expiresAt: new Date(Date.now() + 3_600_000),
      authRealm: 'local',
      upstreamTokenEnc: null,
      manifest: VALID_PM_MANIFEST,
      clearedCiphertext: false,
    };
    const instance = buildPlatformApiApp({
      config: makeConfig({ enterprise: null }),
      pool: makeBridgePool(state),
      logger: false,
    });

    try {
      const res = await instance.app.inject({
        method: 'POST',
        url: '/api/v1/internal/business-sessions/upstream-token',
        headers: {
          'x-swhi-service-id': 'production.management',
          'x-swhi-service-secret': PM_SECRET,
        },
        payload: { businessSessionId: BUSINESS_SESSION_ID },
      });
      expect(res.statusCode).toBe(409);
      expect(ApiErrorEnvelopeSchema.parse(res.json()).error.code).toBe(
        'ENTERPRISE_AUTH_NOT_ENABLED'
      );
    } finally {
      await instance.close();
    }
  });

  it('rejects locked sessions, inactive/revoked/disabled/ungranted sessions, and cross-realm mismatches', async () => {
    const state: MockBindingState = {
      active: true,
      lockedAt: new Date(),
      expiresAt: new Date(Date.now() + 3_600_000),
      authRealm: ENTERPRISE_CONFIG.realm,
      upstreamTokenEnc: encryptUpstreamToken(CSRF_SECRET, 'enterprise-bearer-token-secret'),
      manifest: VALID_PM_MANIFEST,
      clearedCiphertext: false,
    };
    const instance = buildPlatformApiApp({
      config: makeConfig(),
      pool: makeBridgePool(state),
      logger: false,
    });

    const callBridge = () =>
      instance.app.inject({
        method: 'POST',
        url: '/api/v1/internal/business-sessions/upstream-token',
        headers: {
          'x-swhi-service-id': 'production.management',
          'x-swhi-service-secret': PM_SECRET,
        },
        payload: { businessSessionId: BUSINESS_SESSION_ID },
      });

    try {
      // Locked session -> 423 SESSION_LOCKED
      const locked = await callBridge();
      expect(locked.statusCode).toBe(423);
      expect(ApiErrorEnvelopeSchema.parse(locked.json()).error.code).toBe('SESSION_LOCKED');

      // Cross-realm mismatch -> 403 ENTERPRISE_REALM_MISMATCH
      state.lockedAt = null;
      state.authRealm = 'enterprise:other-tenant-realm-digest';
      const wrongRealm = await callBridge();
      expect(wrongRealm.statusCode).toBe(403);
      expect(ApiErrorEnvelopeSchema.parse(wrongRealm.json()).error.code).toBe(
        'ENTERPRISE_REALM_MISMATCH'
      );

      // Inactive (logged out / expired / disabled user / revoked grant) -> 401 SESSION_INACTIVE
      state.authRealm = ENTERPRISE_CONFIG.realm;
      state.active = false;
      const inactive = await callBridge();
      expect(inactive.statusCode).toBe(401);
      expect(ApiErrorEnvelopeSchema.parse(inactive.json()).error.code).toBe('SESSION_INACTIVE');

      // Manifest origin mismatch -> 401 SESSION_INACTIVE
      state.active = true;
      state.manifest = { ...VALID_PM_MANIFEST, entry: 'https://evil.example.internal/' };
      const wrongOrigin = await callBridge();
      expect(wrongOrigin.statusCode).toBe(401);
      expect(ApiErrorEnvelopeSchema.parse(wrongOrigin.json()).error.code).toBe('SESSION_INACTIVE');
    } finally {
      await instance.close();
    }
  });

  it('returns decrypted minimal token payload with Cache-Control: no-store and self-heals empty/corrupted ciphertexts', async () => {
    const rawUpstreamToken = 'eyJhbGciOiJIUzUxMiJ9.enterprise-upstream-secret-token-value.sig';
    const expiresAt = new Date(Date.now() + 3_600_000);
    const encrypted = encryptUpstreamToken(CSRF_SECRET, rawUpstreamToken);

    const state: MockBindingState = {
      active: true,
      lockedAt: null,
      expiresAt,
      authRealm: ENTERPRISE_CONFIG.realm,
      upstreamTokenEnc: encrypted,
      manifest: VALID_PM_MANIFEST,
      clearedCiphertext: false,
    };
    const pool = makeBridgePool(state);
    const instance = buildPlatformApiApp({
      config: makeConfig(),
      pool,
      logger: false,
    });

    const callBridge = () =>
      instance.app.inject({
        method: 'POST',
        url: '/api/v1/internal/business-sessions/upstream-token',
        headers: {
          'x-swhi-service-id': 'production.management',
          'x-swhi-service-secret': PM_SECRET,
        },
        payload: { businessSessionId: BUSINESS_SESSION_ID },
      });

    try {
      // Happy path: minimal fields only + Cache-Control: no-store
      const ok = await callBridge();
      expect(ok.statusCode).toBe(200);
      expect(ok.headers['cache-control']).toBe('no-store');
      const body = BusinessSessionUpstreamTokenResponseSchema.parse(ok.json());
      expect(Object.keys(ok.json()).sort()).toEqual([
        'accessToken',
        'enterpriseRealm',
        'expiresAt',
      ]);
      expect(body).toEqual({
        accessToken: rawUpstreamToken,
        expiresAt: expiresAt.toISOString(),
        enterpriseRealm: ENTERPRISE_CONFIG.realm,
      });

      // Empty ciphertext -> 401 UPSTREAM_SESSION_EXPIRED
      state.upstreamTokenEnc = null;
      const emptyRes = await callBridge();
      expect(emptyRes.statusCode).toBe(401);
      expect(ApiErrorEnvelopeSchema.parse(emptyRes.json()).error.code).toBe(
        'UPSTREAM_SESSION_EXPIRED'
      );

      // Corrupted / tampered ciphertext -> clears DB column + returns 401 UPSTREAM_SESSION_EXPIRED
      state.upstreamTokenEnc = 'v1.corrupted-iv.corrupted-tag.corrupted-body';
      state.clearedCiphertext = false;
      const corruptedRes = await callBridge();
      expect(corruptedRes.statusCode).toBe(401);
      expect(ApiErrorEnvelopeSchema.parse(corruptedRes.json()).error.code).toBe(
        'UPSTREAM_SESSION_EXPIRED'
      );
      expect(state.clearedCiphertext).toBe(true);
      expect(state.upstreamTokenEnc).toBeNull();

      // Wrong encryption key -> clears DB column + returns 401 UPSTREAM_SESSION_EXPIRED
      state.upstreamTokenEnc = encryptUpstreamToken(
        'different-secret-key-that-does-not-match-0123456789',
        rawUpstreamToken
      );
      state.clearedCiphertext = false;
      const wrongKeyRes = await callBridge();
      expect(wrongKeyRes.statusCode).toBe(401);
      expect(ApiErrorEnvelopeSchema.parse(wrongKeyRes.json()).error.code).toBe(
        'UPSTREAM_SESSION_EXPIRED'
      );
      expect(state.clearedCiphertext).toBe(true);
      expect(state.upstreamTokenEnc).toBeNull();
    } finally {
      await instance.close();
    }
  });

  it('never leaks accessToken, upstream_token_enc, Authorization, or service secret into Fastify logs and hides route from OpenAPI', async () => {
    const rawUpstreamToken = 'ULTRA_SECRET_ENTERPRISE_ACCESS_TOKEN_987654321';
    const encrypted = encryptUpstreamToken(CSRF_SECRET, rawUpstreamToken);
    const logs: string[] = [];
    const logStream = new Writable({
      write(chunk, _encoding, callback) {
        logs.push(chunk.toString('utf8'));
        callback();
      },
    });

    const state: MockBindingState = {
      active: true,
      lockedAt: null,
      expiresAt: new Date(Date.now() + 3_600_000),
      authRealm: ENTERPRISE_CONFIG.realm,
      upstreamTokenEnc: encrypted,
      manifest: VALID_PM_MANIFEST,
      clearedCiphertext: false,
    };

    const instance = buildPlatformApiApp({
      config: makeConfig(),
      pool: makeBridgePool(state),
      logger: { level: 'debug', stream: logStream },
    });

    try {
      await instance.app.ready();

      // Verify OpenAPI isolation
      const doc = instance.app.swagger() as { paths?: Record<string, unknown> };
      const exposedPaths = Object.keys(doc.paths ?? {});
      expect(exposedPaths.some((p) => p.includes('upstream-token'))).toBe(false);
      expect(exposedPaths.some((p) => p.includes('/internal/'))).toBe(false);

      // Call with valid token and a dummy Authorization header to ensure redaction
      const res = await instance.app.inject({
        method: 'POST',
        url: '/api/v1/internal/business-sessions/upstream-token',
        headers: {
          'x-swhi-service-id': 'production.management',
          'x-swhi-service-secret': PM_SECRET,
          authorization: 'Bearer SHOULD_NEVER_APPEAR_IN_LOGS',
        },
        payload: { businessSessionId: BUSINESS_SESSION_ID },
      });
      expect(res.statusCode).toBe(200);

      // Explicitly log an object with sensitive fields to confirm logger redaction
      instance.app.log.info(
        {
          accessToken: rawUpstreamToken,
          upstream_token_enc: encrypted,
          authorization: 'Bearer REDACT_ME_NOW',
        },
        'redaction-check'
      );

      const combinedLogs = logs.join('\n');
      expect(combinedLogs).not.toContain(rawUpstreamToken);
      expect(combinedLogs).not.toContain(encrypted);
      expect(combinedLogs).not.toContain(PM_SECRET);
      expect(combinedLogs).not.toContain('SHOULD_NEVER_APPEAR_IN_LOGS');
      expect(combinedLogs).not.toContain('REDACT_ME_NOW');
    } finally {
      await instance.close();
    }
  });
});
