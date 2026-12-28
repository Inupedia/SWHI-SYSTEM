import { describe, expect, it, vi } from 'vitest';
import { appendPlaygroundExchange } from '../agents/thread-store.js';
import { buildAiApp } from '../app.js';
import { createInMemoryAiDb, TEST_CONFIG } from './test-helpers.js';

describe('Workbench Fastify routes: allowedAppIds guard, unified commit-plan status, and dynamic admin tool catalog', () => {
  const ADMIN_UUID = '11111111-1111-4111-8111-111111111111';
  const PLAN_TOKEN = 'ref1.55555555-5555-4555-8555-555555555555.signature1234';

  it('rejects IM-only agents in Workbench (P1-1), returns 422 on failed plan commit without locking retry (P0-3), and exposes live platform tool catalog (P1-6)', async () => {
    const db = createInMemoryAiDb();
    let commitCallCount = 0;

    const fakeFetch = vi.fn(async (url: string | URL | Request) => {
      const target = String(url);
      if (target.endsWith('/api/v1/internal/ai-tools/catalog')) {
        return new Response(
          JSON.stringify({
            actor: { userId: ADMIN_UUID, login: 'admin', roles: ['admin'] },
            tools: [
              {
                appId: 'files.workspace',
                appName: '文件中心',
                tool: {
                  id: 'files.workspace.read_document',
                  title: '读取校审报告',
                  description: '提取报告章节',
                  kind: 'query',
                  executionTarget: 'backend',
                  resultRenderer: 'markdown',
                  inputSchema: { properties: {}, required: [] },
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (target.endsWith('/api/v1/internal/ai-tools/commit')) {
        commitCallCount += 1;
        if (commitCallCount === 1) {
          return new Response(
            JSON.stringify({
              ok: false,
              executionStatus: 'failed',
              appId: 'files.workspace',
              toolId: 'files.workspace.organize',
              summary: '源文件已被同事重命名，请重新生成预览',
              clientActions: [],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(
          JSON.stringify({
            ok: true,
            executionStatus: 'succeeded',
            appId: 'files.workspace',
            toolId: 'files.workspace.organize',
            summary: '已完成 8 项文件归档',
            clientActions: [],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      throw new Error(`Unexpected fetch URL: ${target}`);
    }) as unknown as typeof fetch;

    const app = await buildAiApp({
      pool: db,
      config: TEST_CONFIG,
      platformClient: {
        async redeemLaunchTicket(ticket: string) {
          if (ticket !== 'wb-launch-ticket-123456') return null;
          return {
            verified: true,
            user: {
              id: ADMIN_UUID,
              login: 'admin',
              displayName: '系统管理员',
              roles: ['admin'],
            },
            appId: 'ai.workspace',
            audienceOrigin: 'http://127.0.0.1:3088',
            grantedCapabilities: ['window:title', 'theme:read', 'session:summary'],
            grantedPermissions: ['*'],
            businessSessionId: 'plat-wb-1',
            sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString(),
          };
        },
        async checkBusinessSessionStatus() {
          return {
            status: 'active' as const,
            expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
          };
        },
      },
      fetchImpl: fakeFetch,
      logger: false,
    });

    try {
      const exchangeRes = await app.inject({
        method: 'POST',
        url: '/api/v1/ai/auth/exchange',
        headers: { origin: 'http://127.0.0.1:3088' },
        payload: { ticket: 'wb-launch-ticket-123456' },
      });
      expect(exchangeRes.statusCode).toBe(200);
      const { csrfToken } = exchangeRes.json() as { csrfToken: string };
      const rawCookie = exchangeRes.cookies.find((c) => c.name === 'swhi_ai_session')!.value;
      const headers = {
        origin: 'http://127.0.0.1:3088',
        cookie: `swhi_ai_session=${rawCookie}`,
        'x-csrf-token': csrfToken,
      };

      // P1-6: Dynamic admin tool catalog endpoint
      const catalogRes = await app.inject({
        method: 'GET',
        url: '/api/v1/ai/admin/tools',
        headers: { cookie: `swhi_ai_session=${rawCookie}` },
      });
      expect(catalogRes.statusCode).toBe(200);
      expect(catalogRes.json().items[0].tool.id).toBe('files.workspace.read_document');

      // P1-1: Create an IM-only agent (allowedAppIds: ['system.message']) and verify Workbench blocks thread creation!
      const saveAgentRes = await app.inject({
        method: 'POST',
        url: '/api/v1/ai/admin/agents',
        headers,
        payload: {
          slug: 'im-only-bot',
          name: '群聊播报专员',
          description: '仅限即时通讯会话调用',
          category: 'project',
          role: 'chat',
          systemPrompt: '你是群聊专员',
          allowedAppIds: ['system.message'],
          toolPolicy: 'none',
          allowedToolIds: [],
          deliverables: [],
          starters: [],
          enabled: true,
        },
      });
      expect(saveAgentRes.statusCode).toBe(200);

      const forbiddenThreadRes = await app.inject({
        method: 'POST',
        url: '/api/v1/ai/threads',
        headers,
        payload: { agentSlug: 'im-only-bot', role: 'chat' },
      });
      expect(forbiddenThreadRes.statusCode).toBe(403);
      expect(forbiddenThreadRes.json().error.code).toBe('AI_AGENT_FORBIDDEN');

      // Create valid Workbench thread and seed an assistant message holding a mutation-plan
      const validThreadRes = await app.inject({
        method: 'POST',
        url: '/api/v1/ai/threads',
        headers,
        payload: { agentSlug: 'swhi-assistant', role: 'chat' },
      });
      expect(validThreadRes.statusCode).toBe(201);
      const threadId = validThreadRes.json().id as string;

      const { assistantMessage: assistantMsg } = await appendPlaygroundExchange(db, {
        threadId,
        userContent: '整理当前选中的 8 个文件',
        assistantContent: '已生成整理预览方案，请确认执行。',
        model: 'deepseek-chat',
        totalTokens: 180,
        steps: [],
        outputs: [
          {
            renderer: 'mutation-plan',
            title: '归档 8 个文件',
            summary: '移动 8 个文件到图纸目录',
            appId: 'files.workspace',
            toolId: 'files.workspace.organize',
            confirmLabel: '确认整理',
            riskTone: 'warning',
            totalAffected: 8,
            changes: [{ action: '移动', sourceLabel: 'a.dwg', targetLabel: '图纸/a.dwg' }],
            planToken: PLAN_TOKEN,
          },
        ],
        clientActions: [],
      });

      // P0-3 Attempt 1: Upstream business tool returns ok: false -> HTTP 422, committedPlanTokens stays [], planStates = failed!
      const failedCommitRes = await app.inject({
        method: 'POST',
        url: `/api/v1/ai/threads/${threadId}/messages/${assistantMsg.id}/commit-plan`,
        headers,
        payload: { planToken: PLAN_TOKEN },
      });
      expect(failedCommitRes.statusCode).toBe(422);
      expect(failedCommitRes.json().error.code).toBe('PLAN_EXECUTION_FAILED');

      const detailAfterFail = await app.inject({
        method: 'GET',
        url: `/api/v1/ai/threads/${threadId}/messages`,
        headers: { cookie: `swhi_ai_session=${rawCookie}` },
      });
      const persistedAfterFail = detailAfterFail
        .json()
        .items.find((m: { id: string }) => m.id === assistantMsg.id);
      expect(persistedAfterFail.committedPlanTokens).toEqual([]);
      expect(persistedAfterFail.planStates[PLAN_TOKEN].status).toBe('failed');

      // P0-3 Attempt 2: Retry same planToken -> succeeds (HTTP 200), committedPlanTokens = [PLAN_TOKEN], planStates = succeeded!
      const retryCommitRes = await app.inject({
        method: 'POST',
        url: `/api/v1/ai/threads/${threadId}/messages/${assistantMsg.id}/commit-plan`,
        headers,
        payload: { planToken: PLAN_TOKEN },
      });
      expect(retryCommitRes.statusCode).toBe(200);
      expect(retryCommitRes.json().commit.ok).toBe(true);
      expect(retryCommitRes.json().message.committedPlanTokens).toEqual([PLAN_TOKEN]);
      expect(retryCommitRes.json().message.planStates[PLAN_TOKEN].status).toBe('succeeded');

      // P0-3 Attempt 3: Duplicate commit after succeeded -> HTTP 409 PLAN_ALREADY_COMMITTED
      const duplicateCommitRes = await app.inject({
        method: 'POST',
        url: `/api/v1/ai/threads/${threadId}/messages/${assistantMsg.id}/commit-plan`,
        headers,
        payload: { planToken: PLAN_TOKEN },
      });
      expect(duplicateCommitRes.statusCode).toBe(409);
      expect(duplicateCommitRes.json().error.code).toBe('PLAN_ALREADY_COMMITTED');
    } finally {
      await app.close();
    }
  });
});
