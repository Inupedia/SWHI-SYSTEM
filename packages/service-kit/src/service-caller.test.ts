import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import {
  signInternalActorAssertion,
  verifyBearerServiceCaller,
  verifyInternalActorAssertion,
} from './service-caller.js';

describe('service-caller authentication & actor assertion', () => {
  it('binds caller identity to per-caller credentials and ignores fallback when callers exist', async () => {
    const app = Fastify();
    const callers = [
      { callerId: 'system.message' as const, token: 'msg_token_1234567890abcdef', scopes: ['grants:message'] },
      { callerId: 'production.management' as const, token: 'pm_token_1234567890abcdef', scopes: ['spaces:project'] },
    ];
    app.post('/internal/test', async (request, reply) => {
      const verified = verifyBearerServiceCaller(request, reply, {
        callers,
        fallback: { callerId: 'platform', token: 'legacy_wildcard_token_123456' },
        allowFallback: true,
        allowedCallers: ['system.message'],
        requiredScope: 'grants:message',
      });
      if (!verified) return reply;
      return { callerId: verified.callerId };
    });

    // Rejects browser Origin
    const withOrigin = await app.inject({
      method: 'POST',
      url: '/internal/test',
      headers: {
        Origin: 'http://evil.example',
        Authorization: 'Bearer msg_token_1234567890abcdef',
      },
    });
    expect(withOrigin.statusCode).toBe(403);

    // Rejects legacy wildcard fallback when per-caller tokens are configured
    const legacyAttempt = await app.inject({
      method: 'POST',
      url: '/internal/test',
      headers: { Authorization: 'Bearer legacy_wildcard_token_123456' },
    });
    expect(legacyAttempt.statusCode).toBe(401);

    // Rejects valid token from disallowed caller
    const wrongCaller = await app.inject({
      method: 'POST',
      url: '/internal/test',
      headers: { Authorization: 'Bearer pm_token_1234567890abcdef' },
    });
    expect(wrongCaller.statusCode).toBe(403);

    // Accepts bound caller with matching scope
    const okRes = await app.inject({
      method: 'POST',
      url: '/internal/test',
      headers: { Authorization: 'Bearer msg_token_1234567890abcdef' },
    });
    expect(okRes.statusCode).toBe(200);
    expect(okRes.json()).toEqual({ callerId: 'system.message' });
    await app.close();
  });

  it('signs and verifies short-lived actor assertions bound to actorUserId and expiry', () => {
    const secret = 's'.repeat(48);
    const alice = '11111111-1111-4111-8111-111111111111';
    const bob = '22222222-2222-4222-8222-222222222222';
    const token = signInternalActorAssertion(secret, {
      actorUserId: alice,
      sessionId: 'sess-123',
      ttlMs: 10_000,
      nowMs: 1_000,
    });

    const valid = verifyInternalActorAssertion(secret, token, alice, 5_000);
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.payload.sessionId).toBe('sess-123');
    }

    const wrongActor = verifyInternalActorAssertion(secret, token, bob, 5_000);
    expect(wrongActor).toMatchObject({ ok: false, code: 'ACTOR_ASSERTION_MISMATCH' });

    const expired = verifyInternalActorAssertion(secret, token, alice, 15_000);
    expect(expired).toMatchObject({ ok: false, code: 'ACTOR_ASSERTION_EXPIRED' });

    const forged = verifyInternalActorAssertion('x'.repeat(48), token, alice, 5_000);
    expect(forged).toMatchObject({ ok: false, code: 'INVALID_ACTOR_ASSERTION' });
  });
});
