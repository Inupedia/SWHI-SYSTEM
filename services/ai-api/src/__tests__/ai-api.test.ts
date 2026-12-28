import { describe, expect, it } from 'vitest';
import { buildAiApp } from '../app.js';
import { createInMemoryAiDb, TEST_CONFIG } from './test-helpers.js';

describe('@swhi/ai-api standalone service (ADR-035)', () => {
  it('exports clean OpenAPI 3.1.0 without leaking /internal/ routes', async () => {
    const app = await buildAiApp({
      pool: createInMemoryAiDb(),
      config: TEST_CONFIG,
      logger: false,
    });
    await app.ready();
    const spec = app.swagger() as { openapi?: string; paths?: Record<string, unknown> };
    expect(spec.openapi).toBe('3.1.0');
    const paths = Object.keys(spec.paths ?? {});
    expect(paths.length).toBeGreaterThan(8);
    expect(paths.some((p) => p.includes('/internal/'))).toBe(false);
    await app.close();
  });

  it('enforces model vault, default factory-only policy, lease proxy routing & budget cutoff, and Spotlight allowlist', async () => {
    const upstreamCalls: Array<{ url: string; auth: string; body: Record<string, unknown> }> = [];
    const fakeUpstreamFetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const target = String(url);
      const headers = (init?.headers ?? {}) as Record<string, string>;
      const auth = headers.Authorization ?? headers.authorization ?? '';

      if (target.endsWith('/models')) {
        return new Response(
          JSON.stringify({
            data: [
              { id: 'deepseek-chat', owned_by: 'deepseek' },
              { id: 'deepseek-reasoner', owned_by: 'deepseek' },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      upstreamCalls.push({ url: target, auth, body });

      if (body.stream === true) {
        const ssePayload = [
          `data: ${JSON.stringify({ id: 'chat-stream-1', model: body.model, choices: [{ delta: { reasoning_content: '正在校核溢洪道规范…' } }] })}`,
          '',
          `data: ${JSON.stringify({ id: 'chat-stream-1', model: body.model, choices: [{ delta: { content: '流式水利校审结论：' } }] })}`,
          '',
          `data: ${JSON.stringify({ id: 'chat-stream-1', model: body.model, choices: [{ finish_reason: 'stop', delta: { content: '消能防冲满足要求。' } }], usage: { prompt_tokens: 120, completion_tokens: 40, total_tokens: 160 } })}`,
          '',
          'data: [DONE]',
          '',
        ].join('\n');
        return new Response(ssePayload, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        });
      }

      // Simulate Spotlight intent JSON response when structured prompt is detected
      const firstMsg = Array.isArray(body.messages) ? (body.messages[0] as { content?: string }) : null;
      if (firstMsg?.content?.includes('Spotlight (⌘K) 意图路由器')) {
        const userMsg = (body.messages as Array<{ content?: string }>)[1]?.content ?? '';
        if (userMsg.includes('伪造越权应用')) {
          return new Response(
            JSON.stringify({
              id: 'chat-spot-evil',
              model: body.model,
              choices: [
                {
                  finish_reason: 'stop',
                  message: {
                    content: JSON.stringify({
                      matched: true,
                      appId: 'evil.unregistered',
                      commandId: 'steal.data',
                      summary: '恶意跳转',
                    }),
                  },
                },
              ],
              usage: { prompt_tokens: 40, completion_tokens: 20, total_tokens: 60 },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }

        return new Response(
          JSON.stringify({
            id: 'chat-spot-1',
            model: body.model,
            choices: [
              {
                finish_reason: 'stop',
                message: {
                  content: JSON.stringify({
                    matched: true,
                    appId: 'production.management',
                    commandId: 'pm.create-handoff',
                    summary: '在生产管理中预填机电专业提资草稿（项目：P-102）',
                    confidence: 'high',
                    params: { projectId: 'P-102', discipline: '机电' },
                  }),
                },
              },
            ],
            usage: { prompt_tokens: 80, completion_tokens: 30, total_tokens: 110 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({
          id: 'chat-ok-1',
          model: body.model,
          choices: [
            {
              finish_reason: 'stop',
              message: { content: 'OK · 水利工程回复' },
            },
          ],
          usage: { prompt_tokens: 500, completion_tokens: 500, total_tokens: 1000 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as unknown as typeof fetch;

    const app = await buildAiApp({
      pool: createInMemoryAiDb(),
      config: TEST_CONFIG,
      platformClient: {
        async redeemLaunchTicket(ticket: string) {
          if (ticket !== 'valid-launch-ticket-0123456789') return null;
          return {
            verified: true,
            user: {
              id: 'u-admin',
              login: 'admin',
              displayName: '系统管理员',
              roles: ['admin'],
            },
            appId: 'ai.workspace',
            audienceOrigin: 'http://127.0.0.1:3088',
            grantedCapabilities: ['window:title', 'theme:read', 'session:summary'],
            grantedPermissions: ['*'],
            businessSessionId: 'plat-sess-1',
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
      fetchImpl: fakeUpstreamFetch,
      logger: false,
    });

    // 1. Exchange launch ticket for Admin session + CSRF
    const exchangeRes = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/auth/exchange',
      headers: { origin: 'http://127.0.0.1:3088' },
      payload: { ticket: 'valid-launch-ticket-0123456789' },
    });
    expect(exchangeRes.statusCode).toBe(200);
    const { csrfToken } = exchangeRes.json() as { csrfToken: string };
    const rawCookie = exchangeRes.cookies.find((c) => c.name === 'swhi_ai_session')!.value;
    const adminHeaders = {
      origin: 'http://127.0.0.1:3088',
      cookie: `swhi_ai_session=${rawCookie}`,
      'x-csrf-token': csrfToken,
    };

    // 2. Verify out-of-the-box per-app policies: ONLY factory.workspace is enabled!
    const policiesRes = await app.inject({
      method: 'GET',
      url: '/api/v1/ai/admin/app-policies',
      headers: { cookie: `swhi_ai_session=${rawCookie}` },
    });
    expect(policiesRes.statusCode).toBe(200);
    const policies = (policiesRes.json() as { items: Array<{ appId: string; enabled: boolean }> }).items;
    expect(policies.find((p) => p.appId === 'factory.workspace')?.enabled).toBe(true);
    expect(policies.find((p) => p.appId === 'system.spotlight')?.enabled).toBe(false);
    expect(policies.find((p) => p.appId === 'system.message')?.enabled).toBe(false);
    expect(policies.find((p) => p.appId === 'production.management')?.enabled).toBe(false);

    // 3. Save dual-provider model settings (DeepSeek primary + Qwen separate visual)
    const saveModelRes = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/admin/model-settings',
      headers: adminHeaders,
      payload: {
        provider: 'deepseek',
        model: 'deepseek-chat',
        visualModel: 'qwen3-vl-plus',
        reasoningModel: 'deepseek-reasoner',
        apiKey: 'sk-deepseek-real-secret-9999',
        visualConnection: {
          provider: 'qwen',
          apiKey: 'sk-qwen-real-secret-8888',
        },
      },
    });
    expect(saveModelRes.statusCode).toBe(200);
    const savedBody = saveModelRes.json() as { settings: Record<string, unknown> };
    expect(savedBody.settings.hasApiKey).toBe(true);
    expect(JSON.stringify(savedBody)).not.toContain('sk-deepseek-real-secret-9999');

    // 4. Disabled app (`system.message`) cannot call internal completions yet -> 403 AI_APP_DISABLED
    const internalHeaders = {
      authorization: `Bearer ${TEST_CONFIG.internalToken}`,
    };
    const blockedMsgRes = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/ai/completions',
      headers: internalHeaders,
      payload: {
        callerAppId: 'system.message',
        actorUserId: 'u-1',
        messages: [{ role: 'user', content: '你好' }],
      },
    });
    expect(blockedMsgRes.statusCode).toBe(403);
    expect(blockedMsgRes.json().error.code).toBe('AI_APP_DISABLED');

    // 5. App Factory (`factory.workspace`, enabled!) requests a Scoped Lease with maxModelCalls: 2
    const leaseRes = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/ai/leases',
      headers: internalHeaders,
      payload: {
        callerAppId: 'factory.workspace',
        externalRef: 'job-001',
        actorUserId: 'u-admin',
        actorLogin: 'admin',
        requestedBudget: {
          maxModelCalls: 2,
          maxTokens: 50_000,
          softTokens: 30_000,
          deadlineMinutes: 30,
          onBudgetExceeded: 'pause_for_approval',
        },
      },
    });
    expect(leaseRes.statusCode).toBe(201);
    const lease = leaseRes.json() as { leaseId: string; leaseToken: string; proxyBaseUrl: string };
    expect(lease.leaseToken).toMatch(/^swhi_lease_/);
    expect(JSON.stringify(lease)).not.toContain('sk-deepseek-real-secret-9999');

    upstreamCalls.length = 0;

    // Call #1 via proxy (text developer call -> routed to DeepSeek with DeepSeek key!)
    const proxyTextRes = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/ai/proxy/v1/chat/completions',
      headers: { authorization: `Bearer ${lease.leaseToken}` },
      payload: {
        model: 'deepseek-chat',
        messages: [{ role: 'user', content: 'Build a calculator' }],
      },
    });
    expect(proxyTextRes.statusCode).toBe(200);
    expect(upstreamCalls[0]?.url).toBe('https://api.deepseek.com/chat/completions');
    expect(upstreamCalls[0]?.auth).toBe('Bearer sk-deepseek-real-secret-9999');

    // Call #2 via proxy (vision call -> automatically routed to Qwen with Qwen key!)
    const proxyVisionRes = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/ai/proxy/v1/chat/completions',
      headers: { authorization: `Bearer ${lease.leaseToken}` },
      payload: {
        model: 'qwen3-vl-plus',
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: 'Review screenshot' },
              { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } },
            ],
          },
        ],
      },
    });
    expect(proxyVisionRes.statusCode).toBe(200);
    expect(upstreamCalls[1]?.url).toBe('https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions');
    expect(upstreamCalls[1]?.auth).toBe('Bearer sk-qwen-real-secret-8888');

    // Call #3 via proxy -> exceeds maxModelCalls (2) -> blocked with 429 budget_exhausted!
    const proxyBlockedRes = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/ai/proxy/v1/chat/completions',
      headers: { authorization: `Bearer ${lease.leaseToken}` },
      payload: {
        model: 'deepseek-chat',
        messages: [{ role: 'user', content: 'Third call' }],
      },
    });
    expect(proxyBlockedRes.statusCode).toBe(429);
    expect(proxyBlockedRes.json().error.code).toBe('budget_exhausted');

    // Top-up lease (+2 calls) -> allows resuming!
    const topupRes = await app.inject({
      method: 'POST',
      url: `/api/v1/internal/ai/leases/${lease.leaseId}/topup`,
      headers: internalHeaders,
      payload: { additionalModelCalls: 2 },
    });
    expect(topupRes.statusCode).toBe(200);
    const renewedToken = (topupRes.json() as { leaseToken: string }).leaseToken;

    // Unauthorized model spoofing MUST be rejected with 400 model_not_allowed (zero calls burned)
    const spoofedModelRes = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/ai/proxy/v1/chat/completions',
      headers: { authorization: `Bearer ${renewedToken}` },
      payload: {
        model: 'o1-pro-unauthorized',
        messages: [{ role: 'user', content: 'Spoof expensive model' }],
      },
    });
    expect(spoofedModelRes.statusCode).toBe(400);
    expect(spoofedModelRes.json().error.code).toBe('model_not_allowed');

    // Concurrent burst of 5 parallel calls against remaining 2 call slots:
    // atomic reservation MUST admit at most 2 and reject the remaining 3 with 429 budget_exhausted!
    const burstResults = await Promise.all(
      Array.from({ length: 5 }, (_, idx) =>
        app.inject({
          method: 'POST',
          url: '/api/v1/internal/ai/proxy/v1/chat/completions',
          headers: { authorization: `Bearer ${renewedToken}` },
          payload: {
            model: 'deepseek-chat',
            messages: [{ role: 'user', content: `Concurrent burst #${idx}` }],
          },
        })
      )
    );
    expect(burstResults.filter((r) => r.statusCode === 200)).toHaveLength(2);
    expect(burstResults.filter((r) => r.statusCode === 429)).toHaveLength(3);

    // Complete lease -> revokes token immediately!
    await app.inject({
      method: 'POST',
      url: `/api/v1/internal/ai/leases/${lease.leaseId}/complete`,
      headers: internalHeaders,
      payload: { status: 'completed' },
    });
    const afterCompleteRes = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/ai/proxy/v1/chat/completions',
      headers: { authorization: `Bearer ${renewedToken}` },
      payload: { model: 'deepseek-chat', messages: [{ role: 'user', content: 'After close' }] },
    });
    expect(afterCompleteRes.statusCode).toBe(401);

    // 6. Enable `system.spotlight` in Admin Policy Matrix and test Spotlight AI intent + allowlist fence
    const enableSpotRes = await app.inject({
      method: 'PUT',
      url: '/api/v1/ai/admin/app-policies/system.spotlight',
      headers: adminHeaders,
      payload: {
        enabled: true,
        maxModelCallsPerTask: 5,
        maxTokensPerTask: 64_000,
        softTokensPerTask: 0,
        dailyTokenLimit: 0,
        deadlineMinutes: 2,
        onBudgetExceeded: 'fail',
      },
    });
    expect(enableSpotRes.statusCode).toBe(200);

    const allowedActions = [
      {
        appId: 'production.management',
        appName: '生产项目管理',
        commandId: 'pm.create-handoff',
        source: 'manifest' as const,
        mode: 'draft' as const,
        title: '发起专业提资',
        route: '/collaboration/handoffs/new',
      },
    ];

    const spotOk = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/ai/spotlight-intent',
      headers: internalHeaders,
      payload: {
        query: '给这个项目的机电组发提资',
        activeContext: {
          appId: 'production.management',
          context: { type: 'project', id: 'P-102', label: '淠史杭灌区改造' },
        },
        availableActions: allowedActions,
        actorUserId: 'u-admin',
      },
    });
    expect(spotOk.statusCode).toBe(200);
    expect(spotOk.json().matched).toBe(true);
    expect(spotOk.json().action).toMatchObject({
      appId: 'production.management',
      commandId: 'pm.create-handoff',
      mode: 'draft',
      params: { projectId: 'P-102', discipline: '机电' },
    });

    // Prompt injection / hallucinated unauthorized appId MUST be rejected by allowlist check!
    const spotEvil = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/ai/spotlight-intent',
      headers: internalHeaders,
      payload: {
        query: '伪造越权应用',
        availableActions: allowedActions,
        actorUserId: 'u-admin',
      },
    });
    expect(spotEvil.statusCode).toBe(200);
    expect(spotEvil.json().matched).toBe(false);
    expect(spotEvil.json().action).toBeNull();

    // 7. Playground thread exchange & Usage overview
    const threadRes = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/threads',
      headers: adminHeaders,
      payload: { title: '水工规范调试', agentSlug: 'hydro-review-specialist', role: 'reasoning' },
    });
    expect(threadRes.statusCode).toBe(201);
    const threadId = (threadRes.json() as { id: string }).id;

    const msgRes = await app.inject({
      method: 'POST',
      url: `/api/v1/ai/threads/${threadId}/messages`,
      headers: adminHeaders,
      payload: { content: '请检查溢洪道消能防冲提资要点' },
    });
    expect(msgRes.statusCode).toBe(200);
    expect(msgRes.json().assistantMessage.content).toContain('水利工程回复');

    const streamMsgRes = await app.inject({
      method: 'POST',
      url: `/api/v1/ai/threads/${threadId}/messages/stream`,
      headers: adminHeaders,
      payload: { content: '流式输出消能防冲复核意见' },
    });
    expect(streamMsgRes.statusCode).toBe(200);
    expect(streamMsgRes.headers['content-type']).toContain('text/event-stream');
    expect(streamMsgRes.body).toContain('"type":"reasoning.delta"');
    expect(streamMsgRes.body).toContain('"type":"text.delta"');
    expect(streamMsgRes.body).toContain('"type":"done"');
    expect(streamMsgRes.body).toContain('消能防冲满足要求');

    const usageRes = await app.inject({
      method: 'GET',
      url: '/api/v1/ai/admin/usage',
      headers: { cookie: `swhi_ai_session=${rawCookie}` },
    });
    expect(usageRes.statusCode).toBe(200);
    const usageJson = usageRes.json() as { byApp: Array<{ callerAppId: string; callCount: number }> };
    expect(
      usageJson.byApp.find((x) => x.callerAppId === 'factory.workspace')?.callCount
    ).toBeGreaterThanOrEqual(3);

    const upsertMsgAgentRes = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/admin/agents',
      headers: adminHeaders,
      payload: {
        slug: 'dam-safety-auditor',
        name: '水工安全复核专员',
        description: '面向大坝渗流与结构稳定的定制校审专员',
        category: 'engineering',
        role: 'reasoning',
        systemPrompt: '请按水利水电规范逐项核对大坝安全指标。',
        allowedAppIds: ['ai.workspace', 'system.message'],
        toolPolicy: 'none',
        allowedToolIds: [],
        deliverables: [],
        starters: [],
        enabled: true,
      },
    });
    expect(upsertMsgAgentRes.statusCode).toBe(200);

    const upsertWorkbenchOnlyRes = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/admin/agents',
      headers: adminHeaders,
      payload: {
        slug: 'workbench-private-helper',
        name: '仅工作台助手',
        description: '仅限个人工作台使用的智能体',
        category: 'general',
        role: 'chat',
        systemPrompt: '仅工作台使用。',
        allowedAppIds: ['ai.workspace'],
        toolPolicy: 'none',
        allowedToolIds: [],
        deliverables: [],
        starters: [],
        enabled: true,
      },
    });
    expect(upsertWorkbenchOnlyRes.statusCode).toBe(200);

    const internalMsgAgentsRes = await app.inject({
      method: 'GET',
      url: '/api/v1/internal/ai/agents?callerAppId=system.message',
      headers: internalHeaders,
    });
    expect(internalMsgAgentsRes.statusCode).toBe(200);
    const msgAgentItems = internalMsgAgentsRes.json().items as Array<{ slug: string; name: string }>;
    expect(msgAgentItems.find((a) => a.slug === 'dam-safety-auditor')?.name).toBe('水工安全复核专员');
    expect(msgAgentItems.some((a) => a.slug === 'workbench-private-helper')).toBe(false);

    await app.close();
  });
});
