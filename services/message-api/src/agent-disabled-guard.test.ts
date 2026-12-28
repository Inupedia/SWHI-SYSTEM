import type { Pool, PoolClient } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { AiInternalClientError, type AiInternalClient } from '@swhi/service-kit';
import type { MessageItem } from '@swhi/system-contracts';
import type { MessageApiConfig } from './config/env.js';
import { MessageEventBus } from './events/bus.js';
import { maybeTriggerConversationAgent } from './routes/agent-runtime.js';

function makeConfig(): MessageApiConfig {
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

describe('message-api disabled agent guard', () => {
  it('blocks stale @agent mentions immediately when the agent was disabled in AI Center', async () => {
    const conversationId = '66666666-6666-4666-8666-666666666666';
    const userId = '11111111-1111-4111-8111-111111111111';
    let persistedBody = '';

    const txClient = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        if (sql.includes('INSERT INTO msg_messages')) {
          persistedBody = String(params?.[4] ?? '');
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
                card: params?.[5] ? JSON.parse(String(params[5])) : null,
                metadata: params?.[6] ? JSON.parse(String(params[6])) : null,
                reply_to_message_id: params?.[7],
                sender_kind: 'agent',
                status: 'failed',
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
          return {
            rows: [{ direct_pair_key: null, project_id: null, kind: 'group', title: '水工协同群' }],
          };
        }
        if (sql.includes('FROM msg_conversation_members')) {
          return { rows: [{ user_id: userId, visible_from_seq: 0 }] };
        }
        if (sql.includes('FROM msg_messages')) {
          return {
            rows: [
              {
                id: '77777777-7777-4777-8777-777777777779',
                seq: 3,
                sender_kind: 'user',
                status: 'complete',
                body: '@水利校审与提资助手 帮我检查报告',
                mentions: [],
                attachments: [],
              },
            ],
          };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const streamAgentMock = vi.fn(async () => {
      throw new AiInternalClientError({
        statusCode: 403,
        code: 'AI_AGENT_DISABLED',
        message: '智能体「水利校审与提资助手」当前已停用',
      });
    });
    const aiClient = {
      listAgents: vi.fn(async () => []),
      streamAgent: streamAgentMock,
    } as unknown as AiInternalClient;

    const triggerMessage: MessageItem = {
      id: '77777777-7777-4777-8777-777777777779',
      seq: 3,
      conversationId,
      senderUserId: userId,
      senderDisplayName: '李工',
      senderKind: 'user',
      body: '@水利校审与提资助手 帮我检查报告',
      segments: [
        {
          kind: 'resource',
          resource: {
            v: 1,
            type: 'agent',
            id: 'hydro-review-specialist',
            provider: 'ai.workspace',
            label: '水利校审与提资助手',
          },
        },
        { kind: 'text', text: ' 帮我检查报告' },
      ],
      mentions: [
        {
          v: 1,
          type: 'agent',
          id: 'hydro-review-specialist',
          provider: 'ai.workspace',
          label: '水利校审与提资助手',
        },
      ],
      attachments: [],
      linkedTaskId: null,
      createdAt: new Date().toISOString(),
    };

    await maybeTriggerConversationAgent({
      pool,
      config: makeConfig(),
      eventBus: new MessageEventBus(),
      conversationId,
      actorUserId: userId,
      triggerMessage,
      aiClient,
    });

    expect(streamAgentMock).toHaveBeenCalledTimes(1);
    expect(persistedBody).toContain('已在 AI 中心停用或未开启即时通讯权限');
  });
});
