import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import {
  defineBackendAiTool,
  registerAppAiToolRoutes,
  signAiMutationPlanToken,
  verifyAiMutationPlanToken,
} from './ai-tools-kit.js';

describe('@swhi/service-kit cross-app AI Tool SDK & Plan Token security', () => {
  const ACTOR_ID = '11111111-1111-4111-8111-111111111111';
  const OTHER_ID = '22222222-2222-4222-8222-222222222222';

  it('signs and verifies two-phase mutation plan tokens bound strictly to actorUserId and TTL', () => {
    const secret = 'test-hmac-secret-32-chars-minimum';
    const { planToken, expiresAt } = signAiMutationPlanToken(secret, {
      actorUserId: ACTOR_ID,
      appId: 'files.workspace',
      toolId: 'files.workspace.organize',
      title: '按文件类型归类整理',
      commitPayload: { folderId: 'abc', moves: 4 },
      ttlMs: 60_000,
    });

    expect(new Date(expiresAt).getTime()).toBeGreaterThan(Date.now());
    const valid = verifyAiMutationPlanToken(secret, planToken, ACTOR_ID);
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.payload.toolId).toBe('files.workspace.organize');
      expect(valid.payload.commitPayload).toEqual({ folderId: 'abc', moves: 4 });
    }

    const wrongActor = verifyAiMutationPlanToken(secret, planToken, OTHER_ID);
    expect(wrongActor).toMatchObject({ ok: false, code: 'PLAN_ACTOR_MISMATCH' });

    const expired = verifyAiMutationPlanToken(secret, planToken, ACTOR_ID, Date.now() + 120_000);
    expect(expired).toMatchObject({ ok: false, code: 'PLAN_TOKEN_EXPIRED' });

    const tampered = verifyAiMutationPlanToken(secret, `${planToken}x`, ACTOR_ID);
    expect(tampered).toMatchObject({ ok: false, code: 'INVALID_PLAN_TOKEN' });
  });

  it('mounts /api/v1/internal/ai-tools/execute with Bearer auth, parameter validation, and mutation phase enforcement', async () => {
    const app = Fastify({ logger: false });
    registerAppAiToolRoutes(app, {
      providerToken: 'prov-secret-token',
      tools: [
        defineBackendAiTool(
          {
            id: 'demo.app.search',
            title: '检索记录',
            description: '按关键词检索',
            kind: 'query',
            executionTarget: 'backend',
            resultRenderer: 'resource-list',
            inputSchema: {
              properties: {
                keyword: { type: 'string', description: '关键词', minLength: 1, maxLength: 80 },
                limit: { type: 'integer', description: '条数', minimum: 1, maximum: 50, default: 10 },
              },
              required: ['keyword'],
            },
          },
          async ({ actor, input }) => ({
            ok: true,
            summary: `为 ${actor.login} 找到 ${String(input.keyword)}（上限 ${String(input.limit)}）`,
            clientActions: [],
          })
        ),
        defineBackendAiTool(
          {
            id: 'demo.app.archive',
            title: '归档记录',
            description: '批量归档记录',
            kind: 'mutation',
            executionTarget: 'backend',
            resultRenderer: 'mutation-plan',
            inputSchema: {
              properties: {
                category: { type: 'string', description: '分类', enum: ['pdf', 'cad'] },
              },
              required: ['category'],
            },
          },
          async ({ phase, input }) => ({
            ok: true,
            summary: `${phase}:${String(input.category)}`,
            clientActions: [],
          })
        ),
      ],
    });

    const unauth = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/ai-tools/execute',
      payload: {},
    });
    expect(unauth.statusCode).toBe(401);

    const okQuery = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/ai-tools/execute',
      headers: { authorization: 'Bearer prov-secret-token' },
      payload: {
        toolId: 'demo.app.search',
        phase: 'query',
        actor: { userId: ACTOR_ID, login: 'alice', roles: ['employee'] },
        input: { keyword: '初设报告' },
      },
    });
    expect(okQuery.statusCode).toBe(200);
    expect(okQuery.json()).toMatchObject({
      ok: true,
      summary: '为 alice 找到 初设报告（上限 10）',
    });

    // Mutation tool MUST reject direct `query` phase bypass!
    const illegalDirectMutate = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/ai-tools/execute',
      headers: { authorization: 'Bearer prov-secret-token' },
      payload: {
        toolId: 'demo.app.archive',
        phase: 'query',
        actor: { userId: ACTOR_ID, login: 'alice', roles: ['employee'] },
        input: { category: 'pdf' },
      },
    });
    expect(illegalDirectMutate.statusCode).toBe(400);
    expect(illegalDirectMutate.json().error.code).toBe('MUTATION_REQUIRES_PLAN_PHASE');

    const okPlan = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/ai-tools/execute',
      headers: { authorization: 'Bearer prov-secret-token' },
      payload: {
        toolId: 'demo.app.archive',
        phase: 'plan',
        actor: { userId: ACTOR_ID, login: 'alice', roles: ['employee'] },
        input: { category: 'pdf' },
      },
    });
    expect(okPlan.statusCode).toBe(200);
    expect(okPlan.json()).toMatchObject({ ok: true, summary: 'plan:pdf' });

    await app.close();
  });
});
