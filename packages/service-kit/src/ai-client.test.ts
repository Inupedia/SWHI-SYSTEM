import { describe, expect, it, vi } from 'vitest';
import { AiInternalClientError, createAiInternalClient } from './index.js';

describe('@swhi/service-kit createAiInternalClient', () => {
  it('authenticates internal lease & status requests and maps structured errors', async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const target = String(url);
      const headers = init?.headers as Record<string, string>;
      expect(headers.Authorization).toBe('Bearer secret-internal-token');
      expect(headers['x-swhi-caller-app']).toBe('factory.workspace');

      if (target.includes('/api/v1/internal/ai/status')) {
        return new Response(
          JSON.stringify({
            callerAppId: 'factory.workspace',
            configured: true,
            appEnabled: true,
            supportsVision: true,
            supportsReasoning: true,
            provider: 'deepseek',
            providerLabel: 'DeepSeek',
            defaultModel: 'deepseek-chat',
            policy: {
              maxModelCalls: 150,
              maxTokens: 4_000_000,
              softTokens: 2_500_000,
              deadlineMinutes: 30,
              onBudgetExceeded: 'pause_for_approval',
            },
            dailyTokensUsed: 1000,
            dailyTokenLimit: 0,
          }),
          { status: 200 }
        );
      }

      if (target.includes('/api/v1/internal/ai/agents')) {
        expect(target).toContain('callerAppId=factory.workspace');
        return new Response(
          JSON.stringify({
            items: [
              {
                id: '10000000-0000-4000-8000-000000000099',
                slug: 'dam-safety-auditor',
                name: '水工安全复核专员',
                description: '自定义水工结构安全校审智能体',
                category: 'engineering',
                role: 'reasoning',
                allowedAppIds: ['factory.workspace', 'system.message'],
                toolPolicy: 'allowlist',
                allowedToolIds: [],
                deliverables: [],
                starters: [],
                enabled: true,
                builtIn: false,
                updatedAt: '2026-12-28T00:00:00.000Z',
              },
            ],
          }),
          { status: 200 }
        );
      }

      if (target.endsWith('/api/v1/internal/ai/leases')) {
        return new Response(
          JSON.stringify({
            leaseId: '11111111-1111-4111-8111-111111111111',
            callerAppId: 'factory.workspace',
            externalRef: 'job-42',
            leaseToken: 'lease_secret_token_0123456789abcdef0123456789',
            proxyBaseUrl: 'http://ai-api:3006/api/v1/internal/ai/proxy/v1',
            connectionId: 'ai-lease:deepseek:api.deepseek.com',
            provider: 'deepseek',
            model: 'deepseek-chat',
            visualModel: 'qwen3-vl-plus',
            reasoningModel: 'deepseek-reasoner',
            supportsVision: true,
            budget: {
              maxModelCalls: 150,
              maxTokens: 4_000_000,
              softTokens: 2_500_000,
              deadlineMinutes: 30,
              onBudgetExceeded: 'pause_for_approval',
            },
            usage: { modelCalls: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0 },
            expiresAt: '2026-12-25T12:00:00.000Z',
          }),
          { status: 201 }
        );
      }

      return new Response(
        JSON.stringify({
          error: { code: 'AI_BUDGET_EXHAUSTED', message: '单任务 Token 预算已耗尽', retryable: false },
        }),
        { status: 429 }
      );
    });

    const aiClient = createAiInternalClient({
      aiApiInternalUrl: 'http://ai-api:3006/',
      internalToken: 'secret-internal-token',
      callerAppId: 'factory.workspace',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const status = await aiClient.getStatus();
    expect(status.appEnabled).toBe(true);
    expect(status.defaultModel).toBe('deepseek-chat');

    const agents = await aiClient.listAgents!();
    expect(agents).toHaveLength(1);
    expect(agents[0]?.name).toBe('水工安全复核专员');

    const lease = await aiClient.createLease({
      externalRef: 'job-42',
      actorUserId: 'u-1',
      actorLogin: 'admin',
    });
    expect(lease.proxyBaseUrl).toBe('http://ai-api:3006/api/v1/internal/ai/proxy/v1');

    await expect(
      aiClient.complete({
        actorUserId: 'u-1',
        messages: [{ role: 'user', content: 'test' }],
      })
    ).rejects.toEqual(expect.any(AiInternalClientError));
  });
});
