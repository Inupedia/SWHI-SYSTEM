import { describe, expect, it } from 'vitest';
import { buildAiApp } from '../app.js';
import { getAiAppPolicy, updateAiAppPolicy } from '../policies/store.js';
import { createInMemoryAiDb, TEST_CONFIG } from './test-helpers.js';

describe('ADR-040 Phase 4 Short-Lived Renewable Lease Access Credentials', () => {
  it('separates 240-min job lease from short access token, blocks expired short token, renews with live policy re-auth, and writes single ledger row', async () => {
    const db = createInMemoryAiDb();
    const config = {
      ...TEST_CONFIG,
      fallbackApiKey: 'sk-test-lease-key-0123456789',
    };

    const fakeFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          id: 'cmpl-factory-1',
          model: 'deepseek-chat',
          choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: 'ok' } }],
          usage: { prompt_tokens: 80, completion_tokens: 20, total_tokens: 100 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );

    const app = await buildAiApp({
      pool: db,
      config,
      fetchImpl: fakeFetch,
      logger: false,
    });

    // 1. Mint lease with 1-second short token TTL (overall job lease stays 240 min!)
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/ai/leases',
      headers: { Authorization: `Bearer ${config.internalToken}` },
      payload: {
        callerAppId: 'factory.workspace',
        externalRef: 'factory:job:test-1',
        actorUserId: '11111111-1111-4111-8111-111111111111',
        actorLogin: 'alice',
        shortCredentialTtlSeconds: 1,
      },
    });
    expect(createRes.statusCode).toBe(201);
    const lease = createRes.json();
    expect(Date.parse(lease.expiresAt) - Date.now()).toBeGreaterThan(200 * 60_000);
    expect(Date.parse(lease.accessTokenExpiresAt) - Date.now()).toBeLessThanOrEqual(2_000);

    // 2. Wait for short access token to expire -> proxy MUST reject with 401 lease_token_expired
    await new Promise((r) => setTimeout(r, 1100));
    const expiredCall = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/ai/proxy/v1/chat/completions',
      headers: { Authorization: `Bearer ${lease.leaseToken}` },
      payload: { model: 'deepseek-chat', messages: [{ role: 'user', content: 'build' }] },
    });
    expect(expiredCall.statusCode).toBe(401);
    expect(expiredCall.json().error.code).toBe('lease_token_expired');

    // 3. Renew short access token -> rotates token and extends accessTokenExpiresAt
    const renewRes = await app.inject({
      method: 'POST',
      url: `/api/v1/internal/ai/leases/${lease.leaseId}/renew`,
      headers: { Authorization: `Bearer ${config.internalToken}` },
      payload: { shortCredentialTtlSeconds: 600 },
    });
    expect(renewRes.statusCode).toBe(200);
    const renewed = renewRes.json();
    expect(renewed.leaseToken).not.toBe(lease.leaseToken);

    // Old token remains invalid; rotated token succeeds!
    const okCall = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/ai/proxy/v1/chat/completions',
      headers: { Authorization: `Bearer ${renewed.leaseToken}` },
      payload: { model: 'deepseek-chat', messages: [{ role: 'user', content: 'build' }] },
    });
    expect(okCall.statusCode).toBe(200);

    // 4. Complete lease -> single-point ledger accounting (1 row from proxy, 0 duplicate rows from complete!)
    const completeRes = await app.inject({
      method: 'POST',
      url: `/api/v1/internal/ai/leases/${lease.leaseId}/complete`,
      headers: { Authorization: `Bearer ${config.internalToken}` },
      payload: {
        status: 'completed',
        reportedUsage: { modelCalls: 1, inputTokens: 80, outputTokens: 20, totalTokens: 100 },
      },
    });
    expect(completeRes.statusCode).toBe(200);

    const ledgerRows = await db.query<{ total_tokens: number }>(
      `SELECT total_tokens FROM ai_usage_ledger WHERE caller_app_id = $1`,
      ['factory.workspace']
    );
    expect(ledgerRows.rows).toHaveLength(1);
    expect(Number(ledgerRows.rows[0]?.total_tokens)).toBe(100);

    // 5. If factory.workspace policy is disabled, renewal is denied with 403!
    const activeLeaseRes = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/ai/leases',
      headers: { Authorization: `Bearer ${config.internalToken}` },
      payload: {
        callerAppId: 'factory.workspace',
        externalRef: 'factory:job:test-2',
        actorUserId: '11111111-1111-4111-8111-111111111111',
      },
    });
    const lease2 = activeLeaseRes.json();
    const curPol = await getAiAppPolicy(db, 'factory.workspace');
    await updateAiAppPolicy(db, 'factory.workspace', {
      ...curPol,
      enabled: false,
    });
    const deniedRenew = await app.inject({
      method: 'POST',
      url: `/api/v1/internal/ai/leases/${lease2.leaseId}/renew`,
      headers: { Authorization: `Bearer ${config.internalToken}` },
      payload: { shortCredentialTtlSeconds: 600 },
    });
    expect(deniedRenew.statusCode).toBe(403);

    await app.close();
  });
});
