import type { AiInternalClient } from '@swhi/service-kit';
import type { AiTeamRunResponse, MessageItem } from '@swhi/system-contracts';
import type { Pool } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import type { MessageApiConfig } from './config/env.js';
import { MessageEventBus } from './events/bus.js';
import { extractMultiAgentGroupTrigger } from './routes/agent-catalog-resolver.js';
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

describe('message-api Phase 3 group multi-agent single collaborative task card & dynamic audience circuit-breaker', () => {
  const CONV_ID = '11111111-1111-4111-8111-111111111111';
  const USER_A = '22222222-2222-4222-8222-222222222222';
  const USER_B = '33333333-3333-4333-8333-333333333333';
  const USER_NEW = '44444444-4444-4444-8444-444444444444';

  it('detects 2+ @agent mentions for multi-agent team trigger while leaving 1 @agent alone', () => {
    expect(extractMultiAgentGroupTrigger('@agent:swhi-assistant 帮我查文件')).toBeNull();
    const multi = extractMultiAgentGroupTrigger(
      '@agent:hydro-review-specialist @agent:project-pmo-copilot 协同复核初设报告与进度节点'
    );
    expect(multi).toEqual({
      coordinatorSlug: 'hydro-review-specialist',
      participantSlugs: ['hydro-review-specialist', 'project-pmo-copilot'],
      prompt: '协同复核初设报告与进度节点',
    });
  });

  it('persists ONE single collab_task_board message and circuit-breaks if a new member joins mid-collaboration', async () => {
    const insertedAgentMessages: Array<Record<string, unknown>> = [];
    const updatedAgentMessages: Array<Record<string, unknown>> = [];
    let currentMembers = [
      { user_id: USER_A, visible_from_seq: 0 },
      { user_id: USER_B, visible_from_seq: 0 },
    ];

    const queryFn = vi.fn(async (rawSql: string, params: unknown[] = []) => {
      const sql = rawSql.replace(/\s+/g, ' ').trim();
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
        return { rows: [], rowCount: 0 };
      }
      if (sql.includes('FROM msg_conversations WHERE id = $1')) {
        return {
          rows: [{ direct_pair_key: null, project_id: 'proj-01', kind: 'project', title: '引水工程协同群' }],
        };
      }
      if (sql.includes('FROM msg_conversation_members WHERE conversation_id = $1 AND user_id = $2')) {
        return { rows: [{ visible_from_seq: 0 }] };
      }
      if (sql.includes("WHERE conversation_id = $1 AND COALESCE(member_kind, 'user') = 'user'")) {
        return { rows: currentMembers };
      }
      if (sql.includes('FROM msg_messages WHERE conversation_id = $1')) {
        return { rows: [] };
      }
      if (sql.startsWith('INSERT INTO msg_messages')) {
        const row = {
          id: String(params[0]),
          seq: 11,
          conversation_id: String(params[1]),
          sender_user_id: String(params[2]),
          sender_display_name: String(params[3]),
          body: String(params[4]),
          mentions: [],
          attachments: [],
          card: params[5] ? JSON.parse(String(params[5])) : null,
          metadata: params[6] ? JSON.parse(String(params[6])) : null,
          reply_to_message_id: params[7],
          sender_kind: 'agent',
          status: params[8],
          created_at: new Date(),
        };
        insertedAgentMessages.push(row);
        return { rows: [row], rowCount: 1 };
      }
      if (sql.startsWith('UPDATE msg_messages SET body = $3')) {
        const prev = insertedAgentMessages.find((m) => m.id === String(params[0]))!;
        const updated = {
          ...prev,
          body: String(params[2]),
          card: JSON.parse(String(params[3])),
          metadata: JSON.parse(String(params[4])),
          status: params[5],
        };
        updatedAgentMessages.push(updated);
        return { rows: [updated], rowCount: 1 };
      }
      if (sql.startsWith('INSERT INTO msg_outbox_events')) {
        return { rows: [{ id: 101 }], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    });

    const fakePool = {
      query: queryFn,
      connect: async () => ({ query: queryFn, release: () => {} }),
    } as unknown as Pool;

    const eventBus = new MessageEventBus(fakePool);
    const teamRunId = '99999999-9999-4999-8999-999999999999';

    const mockAiClient = {
      async listAgents() {
        return [];
      },
      async runAgentTeam(): Promise<AiTeamRunResponse> {
        // Simulate a new member joining the group chat while subagents are executing!
        currentMembers = [
          ...currentMembers,
          { user_id: USER_NEW, visible_from_seq: 12 },
        ];
        return {
          teamRunId,
          status: 'succeeded',
          model: 'deepseek-chat',
          board: {
            teamRunId,
            coordinatorAgentSlug: 'hydro-review-specialist',
            coordinatorAgentName: '水利校审与提资助手',
            goal: '协同校审并排期',
            status: 'succeeded',
            tasks: [
              {
                taskKey: 'T1',
                title: '水工校审',
                assignedAgentSlug: 'hydro-review-specialist',
                assignedAgentName: '水利校审与提资助手',
                dependsOnKeys: [],
                status: 'succeeded',
                summary: '渗流参数复核通过',
              },
            ],
            synthesisMarkdown: '原本不应向新入群成员泄露的敏感历史结论',
          },
          steps: [],
          outputs: [],
          usage: { modelCalls: 2, inputTokens: 200, outputTokens: 80, totalTokens: 280 },
        };
      },
    } as unknown as AiInternalClient;

    const triggerMessage: MessageItem = {
      id: '55555555-5555-4555-8555-555555555555',
      seq: 10,
      conversationId: CONV_ID,
      senderUserId: USER_A,
      senderDisplayName: '张工',
      senderKind: 'user',
      status: 'complete',
      body: '@agent:hydro-review-specialist @agent:project-pmo-copilot 协同校审并排期',
      mentions: [],
      attachments: [],
      createdAt: new Date().toISOString(),
    };

    await maybeTriggerConversationAgent({
      pool: fakePool,
      config: makeConfig(),
      eventBus,
      aiClient: mockAiClient,
      conversationId: CONV_ID,
      actorUserId: USER_A,
      actorLogin: 'alice',
      triggerMessage,
    });

    // Strictly ONE agent card message inserted, then updated in-place!
    expect(insertedAgentMessages).toHaveLength(1);
    expect((insertedAgentMessages[0]?.card as { kind: string }).kind).toBe('collab_task_board');
    expect(updatedAgentMessages).toHaveLength(1);

    // Circuit-breaker triggered: sensitive synthesisMarkdown stripped and status set to circuit_broken!
    const finalCard = updatedAgentMessages[0]?.card as {
      statusLabel: string;
      collabBoard: { status: string; synthesisMarkdown: string | null };
    };
    expect(finalCard.statusLabel).toBe('成员变更已熔断');
    expect(finalCard.collabBoard.status).toBe('circuit_broken');
    expect(finalCard.collabBoard.synthesisMarkdown).toBeNull();
    expect(String(updatedAgentMessages[0]?.body)).not.toContain('原本不应向新入群成员泄露');
  });
});
