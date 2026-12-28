import Fastify from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import type { AiInternalClient } from './ai-client.js';
import { registerAppAiBridgeRoutes } from './ai-bridge-kit.js';

describe('@swhi/service-kit Model Consumer BFF (registerAppAiBridgeRoutes)', () => {
  const ACTOR_ID = '11111111-1111-4111-8111-111111111111';

  it('mounts /api/v1/ai-bridge/{agents,completions,stream} with CSRF enforcement and actor forwarding', async () => {
    const app = Fastify({ logger: false });
    const mockAiClient = {
      listAgents: vi.fn(async () => [
        {
          id: '10000000-0000-4000-8000-000000000001',
          slug: 'archive-reviewer',
          name: '案卷归档校审助手',
          description: '核查归档完整性',
          category: 'engineering' as const,
          role: 'chat' as const,
          allowedAppIds: ['archive.management'],
          toolPolicy: 'all_authorized' as const,
          allowedToolIds: [],
          deliverables: [],
          starters: [],
          enabled: true,
          builtIn: false,
          updatedAt: '2026-12-28T00:00:00.000Z',
        },
      ]),
      complete: vi.fn(async (input) => ({
        requestId: 'req-bridge-1',
        model: 'deepseek-chat',
        content: `已为 ${input.actorLogin} 提炼案卷摘要`,
        toolCalls: [],
        finishReason: 'stop',
        usage: { modelCalls: 1, inputTokens: 28, outputTokens: 12, totalTokens: 40 },
      })),
      stream: vi.fn(async (_input, opts) => {
        opts.onEvent({ type: 'text.delta', delta: '流式归档摘要片段' });
        const finalRes = {
          requestId: 'req-bridge-stream-1',
          model: 'deepseek-chat',
          content: '流式归档摘要片段',
          toolCalls: [],
          finishReason: 'stop',
          usage: { modelCalls: 1, inputTokens: 20, outputTokens: 10, totalTokens: 30 },
        };
        opts.onEvent({ type: 'done', response: finalRes });
        return finalRes;
      }),
    } as unknown as AiInternalClient;

    registerAppAiBridgeRoutes(app, {
      callerAppId: 'archive.management',
      aiClient: mockAiClient,
      authenticateRequest: async (request, reply, { requireCsrf }) => {
        if (request.headers['x-session-user'] !== 'alice') {
          await reply.code(401).send({
            error: { code: 'UNAUTHENTICATED', message: '未登录', requestId: request.id },
          });
          return null;
        }
        if (requireCsrf && request.headers['x-csrf-token'] !== 'csrf-ok') {
          await reply.code(403).send({
            error: { code: 'CSRF_INVALID', message: '缺少有效 CSRF 凭据', requestId: request.id },
          });
          return null;
        }
        return { userId: ACTOR_ID, login: 'alice' };
      },
    });

    const agentsRes = await app.inject({
      method: 'GET',
      url: '/api/v1/ai-bridge/agents',
      headers: { 'x-session-user': 'alice' },
    });
    expect(agentsRes.statusCode).toBe(200);
    expect(agentsRes.json().items[0].slug).toBe('archive-reviewer');

    // Write route without CSRF must fail with 403
    const noCsrfRes = await app.inject({
      method: 'POST',
      url: '/api/v1/ai-bridge/completions',
      headers: { 'x-session-user': 'alice' },
      payload: {
        role: 'chat',
        messages: [{ role: 'user', content: '生成归档摘要' }],
      },
    });
    expect(noCsrfRes.statusCode).toBe(403);

    const completeRes = await app.inject({
      method: 'POST',
      url: '/api/v1/ai-bridge/completions',
      headers: { 'x-session-user': 'alice', 'x-csrf-token': 'csrf-ok' },
      payload: {
        role: 'chat',
        messages: [{ role: 'user', content: '生成归档摘要' }],
      },
    });
    expect(completeRes.statusCode).toBe(200);
    expect(completeRes.json()).toMatchObject({
      content: '已为 alice 提炼案卷摘要',
    });

    const streamRes = await app.inject({
      method: 'POST',
      url: '/api/v1/ai-bridge/stream',
      headers: { 'x-session-user': 'alice', 'x-csrf-token': 'csrf-ok' },
      payload: {
        role: 'chat',
        messages: [{ role: 'user', content: '流式生成归档摘要' }],
      },
    });
    expect(streamRes.statusCode).toBe(200);
    expect(streamRes.body).toContain('流式归档摘要片段');

    await app.close();
  });
});
