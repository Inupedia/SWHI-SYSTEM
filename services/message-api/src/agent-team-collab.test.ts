import type { AiInternalClient } from '@swhi/service-kit';
import type { AiTeamRunResponse, MessageItem } from '@swhi/system-contracts';
import type { Pool } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import type { MessageApiConfig } from './config/env.js';
import { MessageEventBus } from './events/bus.js';
import { extractMultiAgentGroupTrigger } from './routes/agent-catalog-resolver.js';
import {
  executeMessageAgentCallback,
  maybeTriggerConversationAgent,
} from './routes/agent-runtime.js';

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

    // Circuit-breaker triggered: sensitive synthesisMarkdown AND task summaries stripped and status set to circuit_broken!
    const finalCard = updatedAgentMessages[0]?.card as {
      statusLabel: string;
      collabBoard: {
        status: string;
        synthesisMarkdown: string | null;
        tasks: Array<{ summary: string | null }>;
      };
    };
    expect(finalCard.statusLabel).toBe('成员变更已熔断');
    expect(finalCard.collabBoard.status).toBe('circuit_broken');
    expect(finalCard.collabBoard.synthesisMarkdown).toBeNull();
    expect(finalCard.collabBoard.tasks[0]?.summary).toBeNull();
    expect(String(updatedAgentMessages[0]?.body)).not.toContain('原本不应向新入群成员泄露');
  });

  it('rejects non-initiator confirmation, holds card in 待核实 on 504 timeout without premature success, and resumes team DAG server-to-server on verified commit', async () => {
    const MSG_ID = '66666666-6666-4666-8666-666666666666';
    const TEAM_RUN_ID = '77777777-7777-4777-8777-777777777777';
    const PLAN_TOKEN = 'ref1.88888888-8888-4888-8888-888888888888.sig12345';

    let storedRow: Record<string, unknown> = {
      id: MSG_ID,
      seq: 15,
      conversation_id: CONV_ID,
      sender_user_id: '00000000-0000-4000-8000-000000000001',
      sender_display_name: '项目进度专员',
      sender_kind: 'agent',
      status: 'complete',
      body: '待确认变更方案',
      mentions: [],
      attachments: [],
      recalled_at: null,
      created_at: new Date(),
      card: {
        kind: 'collab_task_board',
        title: '催办逾期提资',
        subtitle: '进度 0/2',
        statusLabel: '待确认方案',
        statusTone: 'warning',
        collabBoard: {
          teamRunId: TEAM_RUN_ID,
          coordinatorAgentSlug: 'project-pmo-copilot',
          coordinatorAgentName: '项目进度专员',
          goal: '催办逾期提资',
          status: 'awaiting_confirmation',
          pendingPlanToken: PLAN_TOKEN,
          tasks: [
            {
              taskKey: 'T1',
              title: '发送催办通知',
              assignedAgentSlug: 'project-pmo-copilot',
              assignedAgentName: '项目进度专员',
              dependsOnKeys: [],
              status: 'awaiting_confirmation',
              planToken: PLAN_TOKEN,
              summary: '待确认催办',
            },
            {
              taskKey: 'T2',
              title: '更新催办台账',
              assignedAgentSlug: 'project-pmo-copilot',
              assignedAgentName: '项目进度专员',
              dependsOnKeys: ['T1'],
              status: 'pending',
              summary: null,
            },
          ],
        },
      },
      metadata: {
        agentSlug: 'project-pmo-copilot',
        teamRunId: TEAM_RUN_ID,
        triggerActorUserId: USER_A,
        teamAudienceSnapshot: { snapshotMemberIds: [USER_A, USER_B], effectiveMinSeq: 0 },
      },
    };

    const queryFn = vi.fn(async (rawSql: string, params: unknown[] = []) => {
      const sql = rawSql.replace(/\s+/g, ' ').trim();
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
        return { rows: [], rowCount: 0 };
      }
      if (sql.includes('FROM msg_conversation_members WHERE conversation_id = $1 AND user_id = $2')) {
        return { rows: [{ '?column?': 1 }], rowCount: 1 };
      }
      if (sql.includes("WHERE conversation_id = $1 AND COALESCE(member_kind, 'user') = 'user'")) {
        return {
          rows: [
            { user_id: USER_A, visible_from_seq: 0 },
            { user_id: USER_B, visible_from_seq: 0 },
          ],
        };
      }
      if (sql.includes('FROM msg_conversations WHERE id = $1')) {
        return { rows: [{ project_id: 'proj-01', kind: 'project' }] };
      }
      if (sql.includes('FROM msg_messages WHERE id = $1 AND conversation_id = $2')) {
        return { rows: [storedRow], rowCount: 1 };
      }
      if (sql.startsWith('UPDATE msg_messages SET card = $3::jsonb')) {
        storedRow = {
          ...storedRow,
          card: params[2] ? JSON.parse(String(params[2])) : null,
          metadata: JSON.parse(String(params[3])),
        };
        return { rows: [storedRow], rowCount: 1 };
      }
      if (sql.startsWith('UPDATE msg_messages SET body = $3')) {
        storedRow = {
          ...storedRow,
          body: String(params[2]),
          card: JSON.parse(String(params[3])),
          metadata: JSON.parse(String(params[4])),
          status: params[5],
        };
        return { rows: [storedRow], rowCount: 1 };
      }
      if (sql.startsWith('INSERT INTO msg_outbox_events')) {
        return { rows: [{ id: 202 }], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    });

    const fakePool = {
      query: queryFn,
      connect: async () => ({ query: queryFn, release: () => {} }),
    } as unknown as Pool;
    const eventBus = new MessageEventBus(fakePool);

    const resumeCalls: Array<{ status?: string }> = [];
    const mockAiClient = {
      async resumeAgentTeam(_id: string, input: { planExecutionOutcome?: { status: string } }): Promise<AiTeamRunResponse> {
        resumeCalls.push({ status: input.planExecutionOutcome?.status });
        if (input.planExecutionOutcome?.status === 'unverified') {
          return {
            teamRunId: TEAM_RUN_ID,
            status: 'awaiting_confirmation',
            model: 'deepseek-chat',
            board: {
              ...((storedRow.card as { collabBoard: AiTeamRunResponse['board'] }).collabBoard),
              status: 'awaiting_confirmation',
              errorMessage: '业务网关超时，结果待核实',
            },
            steps: [],
            outputs: [],
            usage: { modelCalls: 1, inputTokens: 100, outputTokens: 20, totalTokens: 120 },
          };
        }
        return {
          teamRunId: TEAM_RUN_ID,
          status: 'succeeded',
          model: 'deepseek-chat',
          board: {
            ...((storedRow.card as { collabBoard: AiTeamRunResponse['board'] }).collabBoard),
            status: 'succeeded',
            pendingPlanToken: null,
            synthesisMarkdown: '催办已发送并完成台账归档。',
            tasks: [
              {
                taskKey: 'T1',
                title: '发送催办通知',
                assignedAgentSlug: 'project-pmo-copilot',
                assignedAgentName: '项目进度专员',
                dependsOnKeys: [],
                status: 'succeeded',
                summary: '回执 #URGE-88',
              },
              {
                taskKey: 'T2',
                title: '更新催办台账',
                assignedAgentSlug: 'project-pmo-copilot',
                assignedAgentName: '项目进度专员',
                dependsOnKeys: ['T1'],
                status: 'succeeded',
                summary: '台账已更新',
              },
            ],
          },
          steps: [],
          outputs: [],
          usage: { modelCalls: 2, inputTokens: 200, outputTokens: 60, totalTokens: 260 },
        };
      },
    } as unknown as AiInternalClient;

    // 1. Non-initiator USER_B cannot confirm USER_A's plan!
    const bobRes = await executeMessageAgentCallback({
      pool: fakePool,
      config: makeConfig(),
      eventBus,
      aiClient: mockAiClient,
      conversationId: CONV_ID,
      messageId: MSG_ID,
      actorUserId: USER_B,
      planToken: PLAN_TOKEN,
    });
    expect(bobRes.ok).toBe(false);
    if (!bobRes.ok) expect(bobRes.statusCode).toBe(403);
    expect(resumeCalls).toHaveLength(0);

    // 2. Initiator USER_A clicks confirm, and platform-api returns HTTP 200 `{ ok: false, executionStatus: 'unverified' }` -> card MUST stay awaiting_confirmation (结果待核实) without downgrading to failed!
    const timeoutRes = await executeMessageAgentCallback({
      pool: fakePool,
      config: makeConfig(),
      eventBus,
      aiClient: mockAiClient,
      conversationId: CONV_ID,
      messageId: MSG_ID,
      actorUserId: USER_A,
      planToken: PLAN_TOKEN,
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            ok: false,
            planId: '88888888-8888-4888-8888-888888888888',
            executionStatus: 'unverified',
            appId: 'production.management',
            toolId: 'production.management.send_urge',
            summary: '催办服务超时，结果待核实',
            clientActions: [],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        ),
    });
    expect(timeoutRes.ok).toBe(false);
    if (!timeoutRes.ok) {
      expect(timeoutRes.statusCode).toBe(504);
      expect(timeoutRes.code).toBe('PLAN_EXECUTION_UNVERIFIED');
    }
    expect(resumeCalls).toEqual([{ status: 'unverified' }]);
    expect((storedRow.card as { collabBoard: { status: string } }).collabBoard.status).toBe(
      'awaiting_confirmation'
    );

    // 3. Initiator USER_A succeeds after verification -> resumes team DAG server-to-server to `succeeded`!
    const okRes = await executeMessageAgentCallback({
      pool: fakePool,
      config: makeConfig(),
      eventBus,
      aiClient: mockAiClient,
      conversationId: CONV_ID,
      messageId: MSG_ID,
      actorUserId: USER_A,
      planToken: PLAN_TOKEN,
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            ok: true,
            planId: '88888888-8888-4888-8888-888888888888',
            executionStatus: 'succeeded',
            appId: 'production.management',
            toolId: 'production.management.send_urge',
            summary: '催办单已投递 #URGE-88',
            clientActions: [],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        ),
    });
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.item.card?.collabBoard?.status).toBe('succeeded');
      expect(okRes.item.card?.statusLabel).toBe('协同已完成');
    }
  });
});
