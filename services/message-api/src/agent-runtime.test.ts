import type { Pool, PoolClient } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { AiInternalClientError, type AiInternalClient } from '@swhi/service-kit';
import type { MessageItem } from '@swhi/system-contracts';
import { MessageEventBus, type MessageStreamEnvelope } from './events/bus.js';
import {
  buildAgentDirectPairKey,
  deriveAgentUserId,
  extractAgentTrigger,
  resolveAgentDisplayName,
} from './routes/agent-catalog-resolver.js';
import { maybeTriggerConversationAgent } from './routes/agent-runtime.js';
import { stopActiveAgentStream } from './routes/agent-stream-registry.js';
import type { MessageApiConfig } from './config/env.js';

function makeTestMessageConfig(): MessageApiConfig {
  return {
    nodeEnv: 'test',
    host: '127.0.0.1',
    port: 3005,
    databaseUrl: 'postgresql://offline:offline@127.0.0.1:5432/test',
    platformApiInternalUrl: 'http://127.0.0.1:3001',
    serviceId: 'system.message',
    serviceSecret: 'a'.repeat(32),
    providerToken: 'b'.repeat(32),
    appId: 'system.message',
    audienceOrigin: 'http://127.0.0.1:5179',
    sessionCookieName: 'swhi_message_session',
    csrfSecret: 'c'.repeat(32),
    trustedOrigins: ['http://127.0.0.1:5179'],
    statusRevalidateMs: 60_000,
    fileApi: null,
    aiApi: {
      internalUrl: 'http://127.0.0.1:3006',
      internalToken: 'd'.repeat(32),
    },
  };
}

describe('message-api ADR-030/ADR-035 agent runtime bridge', () => {
  it('canonicalizes default slug to swhi-assistant and matches AI Center built-in slugs', () => {
    const userId = '11111111-1111-4111-8111-111111111111';
    expect(buildAgentDirectPairKey(userId, 'default')).toBe(
      buildAgentDirectPairKey(userId, 'swhi-assistant')
    );
    expect(deriveAgentUserId('default')).toBe(deriveAgentUserId('swhi-assistant'));
    expect(resolveAgentDisplayName('hydro-review-specialist')).toBe('水利校审与提资助手');
    expect(resolveAgentDisplayName('project-pmo-copilot')).toBe('项目进度协同助理');

    const pairKey = buildAgentDirectPairKey(userId, 'hydro-review-specialist');
    expect(extractAgentTrigger('请帮我核查大坝渗流安全系数', pairKey)).toEqual({
      agentSlug: 'hydro-review-specialist',
      prompt: '请帮我核查大坝渗流安全系数',
    });
    expect(extractAgentTrigger('普通群聊消息不触发智能体', null)).toBeNull();
    expect(extractAgentTrigger('@智能体 总结今日施工进展', null)).toEqual({
      agentSlug: 'swhi-assistant',
      prompt: '总结今日施工进展',
    });
    expect(extractAgentTrigger('@agent:project-pmo-copilot 整理里程碑风险', null)).toEqual({
      agentSlug: 'project-pmo-copilot',
      prompt: '整理里程碑风险',
    });

    // Structured @agent mention token (inline mid-sentence alongside @user mention)
    expect(
      extractAgentTrigger('@林知夏 这份报告请 @水工安全复核专员 核对渗流参数', null, {
        segments: [
          {
            kind: 'resource',
            resource: { v: 1, type: 'user', id: 'u-lin', provider: 'system.platform', label: '林知夏' },
          },
          { kind: 'text', text: ' 这份报告请 ' },
          {
            kind: 'resource',
            resource: {
              v: 1,
              type: 'agent',
              id: 'dam-safety-auditor',
              provider: 'ai.workspace',
              label: '水工安全复核专员',
            },
          },
          { kind: 'text', text: ' 核对渗流参数' },
        ],
      })
    ).toEqual({
      agentSlug: 'dam-safety-auditor',
      agentLabel: '水工安全复核专员',
      prompt: '@林知夏 这份报告请 核对渗流参数',
    });

    // Plain-text @<OrchestratedName> trigger matching live knownAgents
    expect(
      extractAgentTrigger('请 @水工安全复核专员 检查第3章稳定系数', null, {
        knownAgents: [{ slug: 'dam-safety-auditor', name: '水工安全复核专员' }],
      })
    ).toEqual({
      agentSlug: 'dam-safety-auditor',
      agentLabel: '水工安全复核专员',
      prompt: '请 检查第3章稳定系数',
    });
  });

  it('triggers custom orchestrated agent via structured @agent mention and replies with its real display name', async () => {
    const conversationId = '66666666-6666-4666-8666-666666666666';
    const userId = '11111111-1111-4111-8111-111111111111';
    const triggerMsg: MessageItem = {
      id: '77777777-7777-4777-8777-777777777771',
      seq: 3,
      conversationId,
      senderUserId: userId,
      senderDisplayName: '张工',
      senderKind: 'user',
      body: '@水工安全复核专员 请核对坝基扬压力折减系数',
      segments: [
        {
          kind: 'resource',
          resource: {
            v: 1,
            type: 'agent',
            id: 'dam-safety-auditor',
            provider: 'ai.workspace',
            label: '水工安全复核专员',
          },
        },
        { kind: 'text', text: ' 请核对坝基扬压力折减系数' },
      ],
      mentions: [
        {
          v: 1,
          type: 'agent',
          id: 'dam-safety-auditor',
          provider: 'ai.workspace',
          label: '水工安全复核专员',
        },
      ],
      attachments: [],
      linkedTaskId: null,
      createdAt: new Date().toISOString(),
    };

    const txClient = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        if (sql.includes('INSERT INTO msg_messages')) {
          return {
            rows: [
              {
                id: params?.[0],
                seq: 4,
                conversation_id: params?.[1],
                sender_user_id: params?.[2],
                sender_display_name: params?.[3],
                body: params?.[4],
                segments: null,
                mentions: [],
                attachments: [],
                card: null,
                metadata: params?.[6] ? JSON.parse(String(params[6])) : null,
                reply_to_message_id: params?.[7],
                sender_kind: 'agent',
                status: 'complete',
                linked_task_id: null,
                client_message_id: null,
                recalled_at: null,
                edited_at: null,
                forwarded_from: null,
                created_at: new Date(),
              },
            ],
          };
        }
        if (sql.includes('INSERT INTO msg_event_outbox')) return { rows: [{ seq: '50' }] };
        return { rows: [] };
      }),
      release: vi.fn(),
    } as unknown as PoolClient;

    const pool = {
      connect: vi.fn(async () => txClient),
      query: vi.fn(async (sql: string) => {
        if (sql.includes('SELECT direct_pair_key')) {
          return { rows: [{ direct_pair_key: null, project_id: null, kind: 'group', title: '大坝设计群' }] };
        }
        if (sql.includes('FROM msg_conversation_members')) {
          return { rows: [{ user_id: userId, visible_from_seq: 0 }] };
        }
        if (sql.includes('FROM msg_messages')) {
          return {
            rows: [
              {
                id: triggerMsg.id,
                seq: 3,
                sender_kind: 'user',
                body: triggerMsg.body,
                mentions: triggerMsg.mentions,
                attachments: [],
              },
            ],
          };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const eventBus = new MessageEventBus();
    const observed: MessageStreamEnvelope[] = [];
    eventBus.subscribe((env) => observed.push(env));

    let capturedAgentSlug: string | undefined;
    const aiClient = {
      listAgents: vi.fn(async () => [
        {
          id: '10000000-0000-4000-8000-000000000088',
          slug: 'dam-safety-auditor',
          name: '水工安全复核专员',
          description: '定制水工校审智能体',
          category: 'engineering' as const,
          role: 'reasoning' as const,
          allowedAppIds: ['system.message' as const],
          toolPolicy: 'none' as const,
          allowedToolIds: [],
          deliverables: [],
          starters: [],
          enabled: true,
          builtIn: false,
          updatedAt: '2026-12-28T00:00:00.000Z',
        },
      ]),
      streamAgent: vi.fn(async (input, opts) => {
        capturedAgentSlug = input.agentSlug;
        opts.onEvent({ type: 'text.delta', delta: '扬压力折减系数符合规范要求。' });
        const finalRes = {
          requestId: 'req-custom',
          model: 'deepseek-reasoner',
          content: '扬压力折减系数符合规范要求。',
          steps: [],
          outputs: [],
          clientActions: [],
          finishReason: 'stop',
          usage: { modelCalls: 1, inputTokens: 20, outputTokens: 12, totalTokens: 32 },
        };
        opts.onEvent({ type: 'done', response: finalRes });
        return finalRes;
      }),
    } as unknown as AiInternalClient;

    await maybeTriggerConversationAgent({
      pool,
      config: makeTestMessageConfig(),
      eventBus,
      aiClient,
      conversationId,
      actorUserId: userId,
      actorLogin: 'zhanggong',
      triggerMessage: triggerMsg,
    });

    expect(capturedAgentSlug).toBe('dam-safety-auditor');
    const createdEvt = observed.find((e) => e.event.type === 'message.created')?.event;
    expect(createdEvt?.type).toBe('message.created');
    if (createdEvt?.type === 'message.created') {
      expect(createdEvt.message.senderDisplayName).toBe('水工安全复核专员');
      expect(createdEvt.message.metadata).toMatchObject({ agentSlug: 'dam-safety-auditor' });
    }
  });

  it('streams agent.status + message.delta and enforces visible_from_seq on group history', async () => {
    const conversationId = '22222222-2222-4222-8222-222222222222';
    const lateUserId = '11111111-1111-4111-8111-111111111111';
    const triggerMsg: MessageItem = {
      id: '33333333-3333-4333-8333-333333333333',
      seq: 6,
      conversationId,
      senderUserId: lateUserId,
      senderDisplayName: '新入群张工',
      senderKind: 'user',
      body: '@智能体 总结上面的全部讨论',
      mentions: [],
      attachments: [],
      linkedTaskId: null,
      createdAt: new Date().toISOString(),
    };

    const allRoomMessages = [
      { id: 'm-secret-1', seq: 1, sender_kind: 'user', status: 'complete', body: '入群前机密造价底线：9800万' },
      { id: 'm-visible-5', seq: 5, sender_kind: 'user', status: 'complete', body: '欢迎张工加入支护讨论' },
      { id: triggerMsg.id, seq: 6, sender_kind: 'user', status: 'complete', body: triggerMsg.body },
    ];

    const txClient = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        if (sql.includes('INSERT INTO msg_messages')) {
          return {
            rows: [
              {
                id: params?.[0],
                seq: 7,
                conversation_id: params?.[1],
                sender_user_id: params?.[2],
                sender_display_name: params?.[3],
                body: params?.[4],
                segments: null,
                mentions: [],
                attachments: [],
                card: params?.[5] ? JSON.parse(String(params[5])) : null,
                metadata: params?.[6] ? JSON.parse(String(params[6])) : null,
                reply_to_message_id: params?.[7],
                sender_kind: 'agent',
                status: params?.[8] ?? 'complete',
                linked_task_id: null,
                client_message_id: null,
                recalled_at: null,
                edited_at: null,
                forwarded_from: null,
                created_at: new Date(),
              },
            ],
          };
        }
        if (sql.includes('INSERT INTO msg_event_outbox')) return { rows: [{ seq: '42' }] };
        return { rows: [] };
      }),
      release: vi.fn(),
    } as unknown as PoolClient;

    const pool = {
      connect: vi.fn(async () => txClient),
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        if (sql.includes('SELECT direct_pair_key')) {
          return { rows: [{ direct_pair_key: null, project_id: null }] };
        }
        if (sql.includes('FROM msg_conversation_members')) {
          // Late joiner can only see seq >= 5
          return { rows: [{ visible_from_seq: 5 }] };
        }
        if (sql.includes('FROM msg_messages') && sql.includes('seq >= $2')) {
          const minSeq = Number(params?.[1] ?? 0);
          return {
            rows: allRoomMessages
              .filter((m) => m.seq >= minSeq)
              .sort((a, b) => b.seq - a.seq),
          };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const eventBus = new MessageEventBus();
    const observed: MessageStreamEnvelope[] = [];
    eventBus.subscribe((env) => observed.push(env));

    let capturedMessages: Array<{ role: string; content: string }> = [];
    const aiClient = {
      stream: vi.fn(async (input, opts) => {
        capturedMessages = input.messages;
        opts.onEvent({ type: 'reasoning.delta', delta: '先校核地质剖面参数…' });
        opts.onEvent({ type: 'text.delta', delta: '建议优先核验' });
        opts.onEvent({ type: 'text.delta', delta: '围岩分级与喷锚厚度。' });
        const finalRes = {
          requestId: 'req-1',
          model: 'deepseek-chat',
          content: '建议优先核验围岩分级与喷锚厚度。',
          reasoningContent: '先校核地质剖面参数…',
          toolCalls: [],
          finishReason: 'stop',
          usage: { modelCalls: 1, inputTokens: 30, outputTokens: 16, totalTokens: 46 },
        };
        opts.onEvent({ type: 'done', response: finalRes });
        return finalRes;
      }),
    } as unknown as AiInternalClient;

    await maybeTriggerConversationAgent({
      pool,
      config: makeTestMessageConfig(),
      eventBus,
      aiClient,
      conversationId,
      actorUserId: lateUserId,
      actorLogin: 'zhanggong',
      triggerMessage: triggerMsg,
    });

    // Confidential seq=1 message before visible_from_seq=5 MUST NEVER reach the LLM!
    expect(JSON.stringify(capturedMessages)).not.toContain('9800万');
    expect(capturedMessages).toEqual([
      { role: 'user', content: '欢迎张工加入支护讨论' },
      { role: 'user', content: '总结上面的全部讨论' },
    ]);

    const types = observed.map((e) => e.event.type);
    expect(types).toEqual([
      'agent.status',
      'message.delta',
      'agent.status',
      'message.delta',
      'message.delta',
      'message.created',
      'agent.status',
    ]);

    const firstDelta = observed[1]?.event;
    expect(firstDelta?.type).toBe('message.delta');
    if (firstDelta?.type === 'message.delta') {
      expect(firstDelta.reasoningDelta).toBe('先校核地质剖面参数…');
      expect(firstDelta.senderDisplayName).toBe('SWHI 智能助手');
    }

    const createdEvt = observed.find((e) => e.event.type === 'message.created')?.event;
    if (createdEvt?.type === 'message.created') {
      expect(createdEvt.message.metadata).toMatchObject({
        agentSlug: 'swhi-assistant',
        model: 'deepseek-chat',
        reasoningContent: '先校核地质剖面参数…',
        totalTokens: 46,
      });
    }
  });

  it('aborts active agent stream via stopActiveAgentStream and persists partial text cleanly', async () => {
    const conversationId = '99999999-9999-4999-8999-999999999999';
    const userId = '11111111-1111-4111-8111-111111111111';
    const triggerMsg: MessageItem = {
      id: '33333333-3333-4333-8333-333333333333',
      seq: 1,
      conversationId,
      senderUserId: userId,
      senderDisplayName: '张工',
      senderKind: 'user',
      body: '@智能体 生成长篇技术大纲',
      mentions: [],
      attachments: [],
      linkedTaskId: null,
      createdAt: new Date().toISOString(),
    };

    const txClient = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        if (sql.includes('INSERT INTO msg_messages')) {
          return {
            rows: [
              {
                id: params?.[0],
                seq: 2,
                conversation_id: params?.[1],
                sender_user_id: params?.[2],
                sender_display_name: params?.[3],
                body: params?.[4],
                segments: null,
                mentions: [],
                attachments: [],
                card: null,
                metadata: params?.[6] ? JSON.parse(String(params[6])) : null,
                reply_to_message_id: params?.[7],
                sender_kind: 'agent',
                status: params?.[8] ?? 'complete',
                linked_task_id: null,
                client_message_id: null,
                recalled_at: null,
                edited_at: null,
                forwarded_from: null,
                created_at: new Date(),
              },
            ],
          };
        }
        if (sql.includes('INSERT INTO msg_event_outbox')) return { rows: [{ seq: '99' }] };
        return { rows: [] };
      }),
      release: vi.fn(),
    } as unknown as PoolClient;

    const pool = {
      connect: vi.fn(async () => txClient),
      query: vi.fn(async (sql: string) => {
        if (sql.includes('SELECT direct_pair_key')) {
          return { rows: [{ direct_pair_key: null, project_id: null }] };
        }
        if (sql.includes('FROM msg_conversation_members')) {
          return { rows: [{ visible_from_seq: 0 }] };
        }
        if (sql.includes('FROM msg_messages')) {
          return { rows: [{ id: triggerMsg.id, sender_kind: 'user', body: triggerMsg.body }] };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const eventBus = new MessageEventBus();
    const observed: MessageStreamEnvelope[] = [];
    eventBus.subscribe((env) => observed.push(env));

    const aiClient = {
      stream: vi.fn(async (_input, opts) => {
        opts.onEvent({ type: 'text.delta', delta: '第一章：工程概况（部分已输出）' });
        expect(stopActiveAgentStream(conversationId)).toBe(true);
        expect(opts.signal?.aborted).toBe(true);
        throw Object.assign(new Error('Aborted'), { name: 'AbortError' });
      }),
    } as unknown as AiInternalClient;

    await maybeTriggerConversationAgent({
      pool,
      config: makeTestMessageConfig(),
      eventBus,
      aiClient,
      conversationId,
      actorUserId: userId,
      actorLogin: 'zhanggong',
      triggerMessage: triggerMsg,
    });

    const createdEvt = observed.find((e) => e.event.type === 'message.created')?.event;
    expect(createdEvt?.type).toBe('message.created');
    if (createdEvt?.type === 'message.created') {
      expect(createdEvt.message.status).toBe('complete');
      expect(createdEvt.message.body).toBe('第一章：工程概况（部分已输出）');
      expect(createdEvt.message.metadata).toMatchObject({
        agentSlug: 'swhi-assistant',
        stoppedByUser: true,
      });
    }
  });

  it('persists approval_request card when disabled and marks status=failed on upstream runtime failure', async () => {
    const conversationId = '22222222-2222-4222-8222-222222222222';
    const userId = '11111111-1111-4111-8111-111111111111';
    const triggerMsg: MessageItem = {
      id: '33333333-3333-4333-8333-333333333333',
      seq: 1,
      conversationId,
      senderUserId: userId,
      senderDisplayName: '张工',
      senderKind: 'user',
      body: '@智能体 帮我检索规范',
      mentions: [],
      attachments: [],
      linkedTaskId: null,
      createdAt: new Date().toISOString(),
    };

    const persistedStatuses: string[] = [];
    const txClient = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        if (sql.includes('INSERT INTO msg_messages')) {
          const st = String(params?.[8] ?? 'complete');
          persistedStatuses.push(st);
          return {
            rows: [
              {
                id: params?.[0],
                seq: 2,
                conversation_id: params?.[1],
                sender_user_id: params?.[2],
                sender_display_name: params?.[3],
                body: params?.[4],
                segments: null,
                mentions: [],
                attachments: [],
                card: params?.[5] ? JSON.parse(String(params[5])) : null,
                metadata: null,
                reply_to_message_id: params?.[7],
                sender_kind: 'agent',
                status: st,
                linked_task_id: null,
                client_message_id: null,
                recalled_at: null,
                edited_at: null,
                forwarded_from: null,
                created_at: new Date(),
              },
            ],
          };
        }
        if (sql.includes('INSERT INTO msg_event_outbox')) return { rows: [{ seq: '10' }] };
        return { rows: [] };
      }),
      release: vi.fn(),
    } as unknown as PoolClient;

    const pool = {
      connect: vi.fn(async () => txClient),
      query: vi.fn(async (sql: string) => {
        if (sql.includes('SELECT direct_pair_key')) {
          return { rows: [{ direct_pair_key: null, project_id: null }] };
        }
        if (sql.includes('FROM msg_conversation_members')) {
          return { rows: [{ visible_from_seq: 0 }] };
        }
        if (sql.includes('FROM msg_messages')) {
          return { rows: [{ id: triggerMsg.id, sender_kind: 'user', body: triggerMsg.body }] };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const eventBus = new MessageEventBus();
    const observed: MessageStreamEnvelope[] = [];
    eventBus.subscribe((env) => observed.push(env));

    // Case A: Policy off -> honest approval_request open_app card
    const disabledAiClient = {
      stream: vi.fn(async () => {
        throw new AiInternalClientError({
          statusCode: 403,
          code: 'AI_APP_DISABLED',
          message: 'system.message is disabled',
        });
      }),
    } as unknown as AiInternalClient;

    await maybeTriggerConversationAgent({
      pool,
      config: makeTestMessageConfig(),
      eventBus,
      aiClient: disabledAiClient,
      conversationId,
      actorUserId: userId,
      actorLogin: 'zhanggong',
      triggerMessage: triggerMsg,
    });

    const created = observed.find((e) => e.event.type === 'message.created')?.event;
    expect(created?.type).toBe('message.created');
    if (created?.type === 'message.created') {
      expect(created.message.card?.kind).toBe('approval_request');
      expect(created.message.card?.actions?.[0]).toMatchObject({
        kind: 'open_app',
        appId: 'ai.workspace',
        route: '/admin/policies',
      });
    }

    // Case B: Upstream 502 error -> persisted with status = 'failed'
    const brokenAiClient = {
      stream: vi.fn(async () => {
        throw new AiInternalClientError({
          statusCode: 502,
          code: 'AI_UPSTREAM_UNAVAILABLE',
          message: 'Upstream provider timeout',
        });
      }),
    } as unknown as AiInternalClient;

    await maybeTriggerConversationAgent({
      pool,
      config: makeTestMessageConfig(),
      eventBus,
      aiClient: brokenAiClient,
      conversationId,
      actorUserId: userId,
      actorLogin: 'zhanggong',
      triggerMessage: triggerMsg,
    });
    expect(persistedStatuses).toEqual(['complete', 'failed']);
  });

  it('allows concurrent group-chat agent streams without aborting sibling replies prematurely', async () => {
    const conversationId = '77777777-7777-4777-8777-777777777777';
    const userA = '11111111-1111-4111-8111-111111111111';
    const userB = '22222222-2222-4222-8222-222222222222';
    const makeTrigger = (id: string, seq: number, sender: string, body: string): MessageItem => ({
      id,
      seq,
      conversationId,
      senderUserId: sender,
      senderDisplayName: '工程师',
      senderKind: 'user',
      body,
      mentions: [],
      attachments: [],
      linkedTaskId: null,
      createdAt: new Date().toISOString(),
    });

    const persistedBodies: string[] = [];
    const txClient = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        if (sql.includes('INSERT INTO msg_messages')) {
          persistedBodies.push(String(params?.[4] ?? ''));
          return {
            rows: [
              {
                id: params?.[0],
                seq: 10 + persistedBodies.length,
                conversation_id: params?.[1],
                sender_user_id: params?.[2],
                sender_display_name: params?.[3],
                body: params?.[4],
                segments: null,
                mentions: [],
                attachments: [],
                card: null,
                metadata: params?.[6] ? JSON.parse(String(params[6])) : null,
                reply_to_message_id: params?.[7],
                sender_kind: 'agent',
                status: 'complete',
                linked_task_id: null,
                client_message_id: null,
                recalled_at: null,
                edited_at: null,
                forwarded_from: null,
                created_at: new Date(),
              },
            ],
          };
        }
        if (sql.includes('INSERT INTO msg_event_outbox')) return { rows: [{ seq: '88' }] };
        return { rows: [] };
      }),
      release: vi.fn(),
    } as unknown as PoolClient;

    const pool = {
      connect: vi.fn(async () => txClient),
      query: vi.fn(async (sql: string) => {
        if (sql.includes('SELECT direct_pair_key')) {
          return { rows: [{ direct_pair_key: null, project_id: null }] };
        }
        if (sql.includes('FROM msg_conversation_members')) {
          return { rows: [{ visible_from_seq: 0 }] };
        }
        if (sql.includes('FROM msg_messages')) {
          return { rows: [] };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const eventBus = new MessageEventBus();
    const observed: MessageStreamEnvelope[] = [];
    eventBus.subscribe((env) => observed.push(env));

    let releaseFirst = () => {};
    const firstGate = new Promise<void>((r) => {
      releaseFirst = r;
    });
    let callIdx = 0;
    const aiClient = {
      stream: vi.fn(async (_input, opts) => {
        callIdx += 1;
        const myIdx = callIdx;
        if (myIdx === 1) {
          await firstGate;
        }
        expect(opts.signal?.aborted).toBe(false);
        const content = `并发智能体回复 #${myIdx}`;
        opts.onEvent({ type: 'text.delta', delta: content });
        const res = {
          requestId: `req-${myIdx}`,
          model: 'deepseek-chat',
          content,
          toolCalls: [],
          finishReason: 'stop',
          usage: { modelCalls: 1, inputTokens: 10, outputTokens: 10, totalTokens: 20 },
        };
        opts.onEvent({ type: 'done', response: res });
        return res;
      }),
    } as unknown as AiInternalClient;

    const p1 = maybeTriggerConversationAgent({
      pool,
      config: makeTestMessageConfig(),
      eventBus,
      aiClient,
      conversationId,
      actorUserId: userA,
      actorLogin: 'a',
      triggerMessage: makeTrigger('44444444-4444-4444-8444-444444444444', 1, userA, '@智能体 任务一'),
    });
    const p2 = maybeTriggerConversationAgent({
      pool,
      config: makeTestMessageConfig(),
      eventBus,
      aiClient,
      conversationId,
      actorUserId: userB,
      actorLogin: 'b',
      triggerMessage: makeTrigger('55555555-5555-4555-8555-555555555555', 2, userB, '@agent:project-pmo-copilot 任务二'),
    });

    await p2;
    // Stream #1 is still active, so agent.status idle MUST NOT have fired yet!
    const idleBeforeFirstDone = observed.filter(
      (e) => e.event.type === 'agent.status' && e.event.phase === 'idle'
    );
    expect(idleBeforeFirstDone).toHaveLength(0);

    releaseFirst();
    await p1;

    expect(persistedBodies.sort()).toEqual(['并发智能体回复 #1', '并发智能体回复 #2']);
    const idleAfterAllDone = observed.filter(
      (e) => e.event.type === 'agent.status' && e.event.phase === 'idle'
    );
    expect(idleAfterAllDone).toHaveLength(1);
  });
});
