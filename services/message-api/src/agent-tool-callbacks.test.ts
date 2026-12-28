import type { Pool, PoolClient } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import type { AiInternalClient } from '@swhi/service-kit';
import type { AiAgentRunResponse, MessageItem } from '@swhi/system-contracts';
import type { MessageApiConfig } from './config/env.js';
import { MessageEventBus, type MessageStreamEnvelope } from './events/bus.js';
import {
  buildConversationAgentExecutionContext,
  hasSharedConversationAudienceChanged,
} from './routes/agent-context-builder.js';
import { buildAgentDirectPairKey } from './routes/agent-catalog-resolver.js';
import {
  executeMessageAgentCallback,
  maybeTriggerConversationAgent,
} from './routes/agent-runtime.js';

function makeTestConfig(): MessageApiConfig {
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

describe('message-api multi-step tool orchestration & two-phase agent_callback', () => {
  it('streams multi-step tool status via streamAgent, marks autoExecuteClientActions only in 1v1 direct chat, and builds approval_request card for mutation plans', async () => {
    const userId = '11111111-1111-4111-8111-111111111111';
    const conversationId = '22222222-2222-4222-8222-222222222222';
    const fileId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const planToken = 'signed-hmac-plan-token-0001-organize-files';

    const triggerMsg: MessageItem = {
      id: '33333333-3333-4333-8333-333333333333',
      seq: 3,
      conversationId,
      senderUserId: userId,
      senderDisplayName: '李工',
      senderKind: 'user',
      body: '帮我打开大坝设计总说明预览，并把散落文件按扩展名归档',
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
        if (sql.includes('INSERT INTO msg_event_outbox')) return { rows: [{ seq: '50' }] };
        return { rows: [] };
      }),
      release: vi.fn(),
    } as unknown as PoolClient;

    const pool = {
      connect: vi.fn(async () => txClient),
      query: vi.fn(async (sql: string) => {
        if (sql.includes('SELECT direct_pair_key')) {
          return {
            rows: [
              {
                direct_pair_key: buildAgentDirectPairKey(userId, 'swhi-assistant'),
                project_id: null,
              },
            ],
          };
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

    const agentResponse: AiAgentRunResponse = {
      requestId: 'req-agent-1',
      model: 'deepseek-chat',
      content: '已为您定位《大坝设计总说明.pdf》并生成整理预览方案，请确认后执行归档。',
      steps: [
        {
          callId: 'c-1',
          toolId: 'files.workspace.preview_or_open',
          title: '定位并打开文件预览',
          appId: 'files.workspace',
          appName: '文件管理',
          kind: 'ui_action',
          status: 'completed',
        },
        {
          callId: 'c-2',
          toolId: 'files.workspace.organize',
          title: '智能整理目录文件',
          appId: 'files.workspace',
          appName: '文件管理',
          kind: 'mutation',
          status: 'awaiting_confirmation',
        },
      ],
      outputs: [
        {
          renderer: 'mutation-plan',
          title: '按文件类型智能归档预览',
          summary: '将 3 个散落文档归入对应分类文件夹（尚未落盘）',
          appId: 'files.workspace',
          toolId: 'files.workspace.organize',
          confirmLabel: '确认归档',
          riskTone: 'warning',
          totalAffected: 3,
          changes: [
            {
              action: '移动',
              sourceLabel: '大坝设计总说明.pdf',
              targetLabel: 'PDF 文档/大坝设计总说明.pdf',
            },
          ],
          planToken,
        },
      ],
      clientActions: [
        {
          type: 'files.preview',
          fileRef: { v: 1, resourceId: fileId, revision: { mode: 'latest' } },
          title: '预览 大坝设计总说明.pdf',
        },
      ],
      usage: { modelCalls: 2, inputTokens: 120, outputTokens: 80, totalTokens: 200 },
    };

    const aiClient = {
      streamAgent: vi.fn(async (_input, opts) => {
        opts.onEvent({ type: 'tool.start', step: agentResponse.steps[0]! });
        opts.onEvent({ type: 'tool.result', step: agentResponse.steps[0]! });
        opts.onEvent({ type: 'text.delta', delta: agentResponse.content });
        opts.onEvent({ type: 'done', response: agentResponse });
        return agentResponse;
      }),
    } as unknown as AiInternalClient;

    await maybeTriggerConversationAgent({
      pool,
      config: makeTestConfig(),
      eventBus,
      aiClient,
      conversationId,
      actorUserId: userId,
      actorLogin: 'ligong',
      triggerMessage: triggerMsg,
    });

    const createdEvt = observed.find((e) => e.event.type === 'message.created')?.event;
    expect(createdEvt?.type).toBe('message.created');
    if (createdEvt?.type === 'message.created') {
      expect(createdEvt.message.card).toMatchObject({
        kind: 'approval_request',
        title: '按文件类型智能归档预览',
        statusLabel: '待确认执行',
      });
      expect(createdEvt.message.card?.actions?.[0]).toMatchObject({
        kind: 'agent_callback',
        label: '确认归档',
        callbackPayload: { planToken, appId: 'files.workspace', toolId: 'files.workspace.organize' },
      });
      expect(createdEvt.message.metadata).toMatchObject({
        triggerActorUserId: userId,
        autoExecuteClientActions: true,
        committedPlanTokens: [],
      });
    }
  });

  it('commits signed planToken via platform broker, blocks non-initiator & duplicate commits, and broadcasts message.updated', async () => {
    const ownerUserId = '11111111-1111-4111-8111-111111111111';
    const otherUserId = '99999999-9999-4999-8999-999999999999';
    const conversationId = '22222222-2222-4222-8222-222222222222';
    const messageId = '44444444-4444-4444-8444-444444444444';
    const planToken = 'signed-hmac-plan-token-0002-convert-pdf';
    const convertedFileId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

    let storedRow = {
      id: messageId,
      seq: 8,
      conversation_id: conversationId,
      sender_user_id: '55555555-5555-4555-8555-555555555555',
      sender_display_name: 'SWHI 智能助手',
      body: '已生成 Word 转 PDF 方案，请确认执行。',
      segments: null,
      mentions: [],
      attachments: [],
      card: {
        kind: 'approval_request',
        title: '批量文档格式转换预览',
        statusLabel: '待确认执行',
        statusTone: 'warning',
        actions: [
          {
            id: 'confirm-plan',
            label: '确认转换',
            kind: 'agent_callback',
            primary: true,
            callbackPayload: { planToken },
          },
        ],
      },
      metadata: {
        agentSlug: 'swhi-assistant',
        triggerActorUserId: ownerUserId,
        committedPlanTokens: [] as string[],
        toolOutputs: [
          {
            renderer: 'mutation-plan',
            title: '批量文档格式转换预览',
            summary: '将 1 份 DOCX 转换为 PDF',
            appId: 'files.workspace',
            toolId: 'files.workspace.convert',
            confirmLabel: '确认转换',
            riskTone: 'warning',
            totalAffected: 1,
            changes: [{ action: '转换', sourceLabel: '报告.docx', targetLabel: '报告.pdf' }],
            planToken,
          },
        ],
      },
      reply_to_message_id: null,
      sender_kind: 'agent',
      status: 'complete',
      linked_task_id: null,
      client_message_id: null,
      recalled_at: null,
      edited_at: null,
      forwarded_from: null,
      created_at: new Date(),
    };

    const txClient = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        if (sql.includes('FOR UPDATE')) {
          return { rows: [storedRow] };
        }
        if (sql.includes('UPDATE msg_messages SET card')) {
          storedRow = {
            ...storedRow,
            card: params?.[2] ? JSON.parse(String(params[2])) : null,
            metadata: params?.[3] ? JSON.parse(String(params[3])) : storedRow.metadata,
          };
          return { rows: [storedRow] };
        }
        if (sql.includes('INSERT INTO msg_event_outbox')) return { rows: [{ seq: '77' }] };
        return { rows: [] };
      }),
      release: vi.fn(),
    } as unknown as PoolClient;

    const pool = {
      connect: vi.fn(async () => txClient),
      query: vi.fn(async (sql: string) => {
        if (sql.includes('FROM msg_conversation_members')) return { rows: [{ '?column?': 1 }] };
        if (sql.includes('FROM msg_messages WHERE id')) return { rows: [storedRow] };
        if (sql.includes('SELECT project_id FROM msg_conversations')) {
          return { rows: [{ project_id: null }] };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const eventBus = new MessageEventBus();
    const observed: MessageStreamEnvelope[] = [];
    eventBus.subscribe((env) => observed.push(env));

    // Other member cannot hijack ownerUserId's mutation plan
    const hijackAttempt = await executeMessageAgentCallback({
      pool,
      config: makeTestConfig(),
      eventBus,
      conversationId,
      messageId,
      actorUserId: otherUserId,
      planToken,
    });
    expect(hijackAttempt).toMatchObject({ ok: false, statusCode: 403, code: 'FORBIDDEN' });

    // Upstream business failure (HTTP 200 with ok: false) MUST return 422 without locking card to success!
    const failedFetchImpl = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          ok: false,
          appId: 'files.workspace',
          toolId: 'files.workspace.convert',
          summary: '转换沙箱暂未就绪',
          clientActions: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as unknown as typeof fetch;

    const failedCommit = await executeMessageAgentCallback({
      pool,
      config: makeTestConfig(),
      eventBus,
      conversationId,
      messageId,
      actorUserId: ownerUserId,
      planToken,
      fetchImpl: failedFetchImpl,
    });
    expect(failedCommit).toMatchObject({
      ok: false,
      statusCode: 422,
      code: 'PLAN_EXECUTION_FAILED',
      message: '转换沙箱暂未就绪',
    });
    expect(storedRow.card.statusLabel).toBe('执行失败 · 可重试');
    expect(storedRow.metadata.committedPlanTokens).toEqual([]);
    expect(
      (storedRow.metadata as { planStates?: Record<string, { status: string }> }).planStates?.[
        planToken
      ]?.status
    ).toBe('failed');

    const fetchImpl = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          ok: true,
          appId: 'files.workspace',
          toolId: 'files.workspace.convert',
          summary: '已完成转换，生成 1 份 PDF 文件',
          output: {
            renderer: 'file-list',
            title: '转换输出文件',
            totalCount: 1,
            items: [
              {
                nodeId: convertedFileId,
                name: '报告.pdf',
                kind: 'file',
                sizeBytes: 20480,
                locationId: 'personal',
                fileRef: { v: 1, resourceId: convertedFileId, revision: { mode: 'latest' } },
              },
            ],
          },
          clientActions: [
            {
              type: 'files.open_directory',
              locationId: 'personal',
              folderId: null,
              title: '查看输出目录',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as unknown as typeof fetch;

    const committed = await executeMessageAgentCallback({
      pool,
      config: makeTestConfig(),
      eventBus,
      conversationId,
      messageId,
      actorUserId: ownerUserId,
      planToken,
      fetchImpl,
    });

    expect(committed.ok).toBe(true);
    if (committed.ok) {
      expect(committed.item.card?.statusLabel).toBe('已执行');
      expect(committed.item.card?.statusTone).toBe('success');
      expect(committed.item.metadata?.committedPlanTokens).toEqual([planToken]);
      expect((committed.item.metadata?.toolOutputs as unknown[]).length).toBe(2);
    }

    expect(observed.some((e) => e.event.type === 'message.updated')).toBe(true);

    // Duplicate replay must return 409 without re-calling broker
    const replay = await executeMessageAgentCallback({
      pool,
      config: makeTestConfig(),
      eventBus,
      conversationId,
      messageId,
      actorUserId: ownerUserId,
      planToken,
      fetchImpl,
    });
    expect(replay).toMatchObject({ ok: false, statusCode: 409, code: 'PLAN_ALREADY_COMMITTED' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('forwards shared project audienceScope and previous tool object index digests for multi-turn follow-ups', async () => {
    const userId = '11111111-1111-4111-8111-111111111111';
    const teammateId = '22222222-1111-4111-8111-111111111111';
    const conversationId = '33333333-2222-4222-8222-222222222222';
    const secondFileId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

    const triggerMsg: MessageItem = {
      id: '44444444-3333-4333-8333-333333333333',
      seq: 12,
      conversationId,
      senderUserId: userId,
      senderDisplayName: '王工',
      senderKind: 'user',
      body: '@agent:hydro-review-specialist 校审上面第二个文件',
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
                seq: 13,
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
            rows: [
              {
                direct_pair_key: null,
                project_id: 'proj-hydro-2026',
                kind: 'project',
                title: '东江枢纽初设项目群',
              },
            ],
          };
        }
        if (sql.includes('SELECT visible_from_seq')) {
          return { rows: [{ visible_from_seq: 1 }] };
        }
        if (sql.includes('SELECT user_id::text')) {
          return { rows: [{ user_id: userId }, { user_id: teammateId }] };
        }
        if (sql.includes('FROM msg_messages')) {
          return {
            rows: [
              {
                id: triggerMsg.id,
                sender_kind: 'user',
                sender_display_name: '王工',
                body: triggerMsg.body,
                attachments: [],
                mentions: [],
                metadata: null,
                reply_to_message_id: null,
              },
              {
                id: 'prev-agent-11',
                sender_kind: 'agent',
                sender_display_name: '水利校审与提资助手',
                body: '找到两份上周更新报告。',
                attachments: [],
                mentions: [],
                metadata: {
                  toolOutputs: [
                    {
                      renderer: 'file-list',
                      title: '项目报告检索结果',
                      totalCount: 2,
                      items: [
                        {
                          nodeId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                          name: '水文复核报告.docx',
                          kind: 'file',
                          sizeBytes: 12800,
                          locationId: 'project:proj-hydro-2026',
                          fileRef: {
                            v: 1,
                            resourceId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                            revision: { mode: 'latest' },
                          },
                        },
                        {
                          nodeId: secondFileId,
                          name: '大坝渗流计算书.docx',
                          kind: 'file',
                          sizeBytes: 24576,
                          locationId: 'project:proj-hydro-2026',
                          fileRef: {
                            v: 1,
                            resourceId: secondFileId,
                            revision: { mode: 'latest' },
                          },
                        },
                      ],
                    },
                  ],
                },
                reply_to_message_id: null,
              },
            ],
          };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    let capturedInput: Record<string, unknown> | null = null;
    const aiClient = {
      streamAgent: vi.fn(async (input, opts) => {
        capturedInput = input as unknown as Record<string, unknown>;
        const response: AiAgentRunResponse = {
          requestId: 'req-project-2',
          model: 'deepseek-reasoner',
          content: '已完成《大坝渗流计算书.docx》章节校审。',
          steps: [],
          outputs: [],
          clientActions: [],
          usage: { modelCalls: 2, inputTokens: 120, outputTokens: 80, totalTokens: 200 },
        };
        opts.onEvent({ type: 'done', response });
        return response;
      }),
    } as unknown as AiInternalClient;

    await maybeTriggerConversationAgent({
      pool,
      config: makeTestConfig(),
      eventBus: new MessageEventBus(),
      aiClient,
      conversationId,
      actorUserId: userId,
      actorLogin: 'wanggong',
      triggerMessage: triggerMsg,
    });

    expect(capturedInput).not.toBeNull();
    expect(capturedInput?.audienceScope).toEqual({
      mode: 'shared',
      conversationKind: 'project',
      projectId: 'proj-hydro-2026',
      memberUserIds: [userId, teammateId],
    });
    expect(capturedInput?.activeContext).toEqual({
      appId: 'production.management',
      context: {
        type: 'production.project',
        id: 'proj-hydro-2026',
        label: '东江枢纽初设项目群',
      },
    });
    expect(JSON.stringify(capturedInput?.messages)).toContain(`#2 [file] nodeId=${secondFileId}`);
  });

  it('enforces group MAX(visible_from_seq)..triggerMessage.seq history window, preserves pinned attachment versionId, and drops tool data if membership changes mid-flight', async () => {
    const zhangId = '11111111-1111-4111-8111-111111111111';
    const liId = '22222222-2222-4222-8222-222222222222';
    const lateJoinerId = '33333333-3333-4333-8333-333333333333';
    const conversationId = '44444444-4444-4444-8444-444444444444';
    const reportFileId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const pinnedV3Id = 'vvvvvvvv-3333-4333-8333-333333333333'.replace(/^v+/, 'abcdef12');

    const triggerMsg: MessageItem = {
      id: '55555555-5555-4555-8555-555555555512',
      seq: 12,
      conversationId,
      senderUserId: zhangId,
      senderDisplayName: '张工',
      senderKind: 'user',
      body: '@agent:hydro-review-specialist 总结近期讨论并校审附件报告',
      mentions: [],
      attachments: [],
      linkedTaskId: null,
      createdAt: new Date().toISOString(),
    };

    let currentMembers = [
      { user_id: zhangId, visible_from_seq: 1 },
      { user_id: liId, visible_from_seq: 10 },
    ];
    const allMessages = [
      {
        id: 'msg-seq-8',
        seq: 8,
        sender_kind: 'user',
        sender_display_name: '张工',
        body: '老成员内部底价绝密信息',
        attachments: [],
        mentions: [],
        metadata: null,
        reply_to_message_id: null,
      },
      {
        id: 'msg-seq-11',
        seq: 11,
        sender_kind: 'user',
        sender_display_name: '李工',
        body: '请看我上传的 V3 校审稿',
        attachments: [
          {
            v: 1,
            resourceId: reportFileId,
            revision: { mode: 'pinned', versionId: pinnedV3Id },
          },
        ],
        mentions: [],
        metadata: null,
        reply_to_message_id: 'msg-seq-8',
      },
      {
        id: triggerMsg.id,
        seq: 12,
        sender_kind: 'user',
        sender_display_name: '张工',
        body: triggerMsg.body,
        attachments: [],
        mentions: [],
        metadata: null,
        reply_to_message_id: null,
      },
      {
        id: 'msg-seq-13',
        seq: 13,
        sender_kind: 'user',
        sender_display_name: '李工',
        body: '第13条并发后发消息不应混入第12条请求',
        attachments: [],
        mentions: [],
        metadata: null,
        reply_to_message_id: null,
      },
    ];

    const pool = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        if (sql.includes('SELECT direct_pair_key')) {
          return {
            rows: [{ direct_pair_key: null, project_id: null, kind: 'group', title: '水工讨论组' }],
          };
        }
        if (sql.includes('FROM msg_conversation_members') && sql.includes('visible_from_seq')) {
          return { rows: currentMembers };
        }
        if (sql.includes('FROM msg_messages') && sql.includes('seq >=')) {
          const minSeq = Number(params?.[1] ?? 0);
          const maxSeq = Number(params?.[2] ?? 999999);
          expect(minSeq).toBe(10);
          expect(maxSeq).toBe(12);
          return {
            rows: allMessages
              .filter((m) => m.seq >= minSeq && m.seq <= maxSeq)
              .sort((a, b) => b.seq - a.seq),
          };
        }
        if (sql.includes('WHERE conversation_id = $1 AND id = ANY')) {
          const ids = (params?.[1] as string[]) ?? [];
          const minSeq = Number(params?.[2] ?? 0);
          const maxSeq = Number(params?.[3] ?? 999999);
          return {
            rows: allMessages.filter(
              (m) => ids.includes(m.id) && m.seq >= minSeq && m.seq <= maxSeq
            ),
          };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const plan = await buildConversationAgentExecutionContext({
      pool,
      conversationId,
      conversationKind: 'group',
      conversationTitle: '水工讨论组',
      projectId: null,
      isDirectAgentChat: false,
      visibleFromSeq: 1,
      triggerMessage: triggerMsg,
      extractedPrompt: '总结近期讨论并校审附件报告',
    });
    const serializedPrompt = JSON.stringify(plan.chatMessages);
    expect(serializedPrompt).not.toContain('老成员内部底价绝密信息');
    expect(serializedPrompt).not.toContain('第13条并发后发消息');
    expect(serializedPrompt).toContain(`versionId=${pinnedV3Id}`);
    expect(plan.activeContext?.context.attributes).toMatchObject({
      pinnedVersionId: pinnedV3Id,
      pinnedVersionMap: `${reportFileId}:${pinnedV3Id}`,
    });

    // Mid-flight membership change check: before new member joins -> false; after new member joins -> true
    expect(
      await hasSharedConversationAudienceChanged({
        pool,
        conversationId,
        snapshotMemberIds: plan.snapshotMemberIds,
        effectiveMinSeq: plan.effectiveMinSeq,
      })
    ).toBe(false);
    currentMembers = [...currentMembers, { user_id: lateJoinerId, visible_from_seq: 13 }];
    expect(
      await hasSharedConversationAudienceChanged({
        pool,
        conversationId,
        snapshotMemberIds: plan.snapshotMemberIds,
        effectiveMinSeq: plan.effectiveMinSeq,
      })
    ).toBe(true);
  });
});
