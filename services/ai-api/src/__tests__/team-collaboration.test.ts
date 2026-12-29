import type { AiToolCatalogResponse } from '@swhi/system-contracts';
import { describe, expect, it } from 'vitest';
import { upsertAiAgent } from '../agents/store.js';
import { buildAiApp } from '../app.js';
import type { AiToolBrokerAdapter } from '../orchestrator/tool-broker-client.js';
import { getAiAppPolicy, updateAiAppPolicy } from '../policies/store.js';
import { createInMemoryAiDb, TEST_CONFIG } from './test-helpers.js';

describe('ADR-040 Phase 3 Multi-Agent DAG Collaboration & Group Chat Governance', () => {
  const ACTOR_ID = '11111111-1111-4111-8111-111111111111';

  const mockBroker: AiToolBrokerAdapter = {
    async fetchCatalog(): Promise<AiToolCatalogResponse> {
      return {
        actor: { userId: ACTOR_ID, login: 'alice', displayName: '张工', roles: ['designer'] },
        tools: [
          {
            appId: 'files.workspace',
            appName: '文件中心',
            tool: {
              id: 'files.workspace.read_document',
              title: '读取报告',
              description: '读取工程报告正文',
              kind: 'query',
              executionTarget: 'backend',
              resultRenderer: 'markdown',
              inputSchema: { properties: {}, required: [] },
            },
          },
          {
            appId: 'production.management',
            appName: '生产管理',
            tool: {
              id: 'production.management.project_overview',
              title: '项目总览',
              description: '查询项目进度里程碑',
              kind: 'query',
              executionTarget: 'backend',
              resultRenderer: 'stats',
              inputSchema: { properties: {}, required: [] },
            },
          },
        ],
      };
    },
    async executeTool({ toolId }) {
      return {
        ok: true,
        summary: `已执行 ${toolId}`,
        clientActions: [],
      };
    },
  };

  it('rejects personal/unpublished agents in shared group chats (403) and executes DAG with human clarification pause & resume', async () => {
    const db = createInMemoryAiDb();
    const basePolicy = await getAiAppPolicy(db, 'system.message');
    await updateAiAppPolicy(db, 'system.message', {
      enabled: true,
      allowedRoles: basePolicy.allowedRoles,
      maxModelCallsPerTask: 20,
      maxTokensPerTask: 500_000,
      softTokensPerTask: 0,
      dailyTokenLimit: 0,
      deadlineMinutes: 5,
      onBudgetExceeded: 'fail',
    });

    // Create a personal agent owned by Alice -> MUST be rejected in shared group chat!
    await upsertAiAgent(
      db,
      {
        slug: 'alice-private-bot',
        name: '张工私人草稿助手',
        description: '带有私人工作笔记习惯的个人智能体',
        category: 'general',
        role: 'chat',
        systemPrompt: '你是张工私人助手',
        allowedAppIds: ['system.message', 'ai.workspace'],
        toolPolicy: 'none',
        allowedToolIds: [],
        skillSlugs: [],
        allowedChildAgentSlugs: [],
        maxDelegationDepth: 0,
        deliverables: [],
        starters: [],
        enabled: true,
      },
      {
        actor: {
          userId: ACTOR_ID,
          login: 'alice',
          isAdmin: false,
          targetScope: 'personal',
        },
      }
    );

    const config = {
      ...TEST_CONFIG,
      fallbackApiKey: 'sk-test-team-key-0123456789',
    };

    const capturedSpecialistTools: Record<string, string[]> = {};

    const fakeFetch: typeof fetch = async (_input, init) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        messages: Array<{ role: string; content: string }>;
        tools?: Array<{ function: { name: string } }>;
        response_format?: { type?: string };
      };
      const joined = body.messages.map((m) => m.content).join('\n');

      // 1. Coordinator DAG decomposition call
      if (body.response_format?.type === 'json_object') {
        return new Response(
          JSON.stringify({
            id: 'cmpl-dag',
            model: 'deepseek-chat',
            choices: [
              {
                finish_reason: 'stop',
                message: {
                  content: JSON.stringify({
                    tasks: [
                      {
                        taskKey: 'T1',
                        title: '水工渗流校审',
                        instruction: '核对初设报告渗流边界条件',
                        assignedAgentSlug: 'hydro-review-specialist',
                        dependsOnKeys: [],
                      },
                      {
                        taskKey: 'T2',
                        title: '滞后里程碑编排',
                        instruction: '结合 T1 校审结论排定整改节点',
                        assignedAgentSlug: 'project-pmo-copilot',
                        dependsOnKeys: ['T1'],
                      },
                    ],
                  }),
                },
              },
            ],
            usage: { prompt_tokens: 120, completion_tokens: 60, total_tokens: 180 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      const toolNames = (body.tools ?? []).map((t) => t.function.name);

      // 2. Specialist T1 (hydro-review-specialist): asks for missing boundary parameter on first run, succeeds after humanAnswer!
      if (joined.includes('当前专员子任务 (T1)')) {
        capturedSpecialistTools.T1 = toolNames;
        const hasAnswer = joined.includes('[用户补充说明]');
        const content = hasAnswer
          ? '已按补充的正常蓄水位 185.0m 完成坝基渗流复核，坡降合规。'
          : '发现报告缺少蓄水位参数。[NEED_HUMAN_INPUT: 请确认本阶段复核采用的正常蓄水位高程（m）？]';
        return new Response(
          JSON.stringify({
            id: 'cmpl-t1',
            model: 'deepseek-chat',
            choices: [{ finish_reason: 'stop', message: { content } }],
            usage: { prompt_tokens: 140, completion_tokens: 35, total_tokens: 175 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      // 3. Specialist T2 (project-pmo-copilot): depends on T1 -> MUST receive T1 conclusion!
      capturedSpecialistTools.T2 = toolNames;
      const sawT1Conclusion = joined.includes('185.0m');
      return new Response(
        JSON.stringify({
          id: 'cmpl-t2',
          model: 'deepseek-chat',
          choices: [
            {
              finish_reason: 'stop',
              message: {
                content: `已结合水工复核结论(sawT1=${sawT1Conclusion})排定本周五完成提资闭环。`,
              },
            },
          ],
          usage: { prompt_tokens: 160, completion_tokens: 35, total_tokens: 195 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const app = await buildAiApp({
      pool: db,
      config,
      toolBroker: mockBroker,
      fetchImpl: fakeFetch,
      logger: false,
    });

    // A. Personal agent MUST be rejected in shared group chat!
    const forbiddenRes = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/ai/team/run',
      headers: { Authorization: `Bearer ${config.internalToken}` },
      payload: {
        callerAppId: 'system.message',
        conversationId: 'conv-group-1',
        actorUserId: ACTOR_ID,
        actorLogin: 'alice',
        coordinatorAgentSlug: 'hydro-review-specialist',
        participantAgentSlugs: ['hydro-review-specialist', 'alice-private-bot'],
        goal: '协同校审并排查进度',
        messages: [{ role: 'user', content: '协同校审并排查进度' }],
        audienceScope: { mode: 'shared', conversationKind: 'project', memberUserIds: [ACTOR_ID] },
      },
    });
    expect(forbiddenRes.statusCode).toBe(403);
    expect(forbiddenRes.json().error.code).toBe('AI_AGENT_GROUP_FORBIDDEN');

    // B. Published org agents run DAG -> T1 pauses in awaiting_human, T2 stays pending!
    const runRes = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/ai/team/run',
      headers: { Authorization: `Bearer ${config.internalToken}` },
      payload: {
        callerAppId: 'system.message',
        conversationId: 'conv-group-1',
        actorUserId: ACTOR_ID,
        actorLogin: 'alice',
        coordinatorAgentSlug: 'hydro-review-specialist',
        participantAgentSlugs: ['hydro-review-specialist', 'project-pmo-copilot'],
        goal: '协同核查初设渗流报告并排定整改节点',
        messages: [{ role: 'user', content: '协同核查初设渗流报告并排定整改节点' }],
        audienceScope: { mode: 'shared', conversationKind: 'project', memberUserIds: [ACTOR_ID] },
      },
    });
    expect(runRes.statusCode).toBe(200);
    const pausedBody = runRes.json();
    expect(pausedBody.status).toBe('awaiting_human');
    expect(pausedBody.board.pendingQuestion.taskKey).toBe('T1');
    expect(pausedBody.board.tasks.map((t: { status: string }) => t.status)).toEqual([
      'awaiting_human',
      'pending',
    ]);

    // C. Resume with humanAnswer -> T1 completes, unlocks T2 with T1's 185.0m result, and synthesizes!
    const resumeRes = await app.inject({
      method: 'POST',
      url: `/api/v1/internal/ai/team/${pausedBody.teamRunId}/resume`,
      headers: { Authorization: `Bearer ${config.internalToken}` },
      payload: {
        callerAppId: 'system.message',
        actorUserId: ACTOR_ID,
        actorLogin: 'alice',
        humanAnswer: '正常蓄水位采用 185.0m',
        audienceScope: { mode: 'shared', conversationKind: 'project', memberUserIds: [ACTOR_ID] },
      },
    });
    expect(resumeRes.statusCode).toBe(200);
    const doneBody = resumeRes.json();
    expect(doneBody.status).toBe('succeeded');
    expect(doneBody.board.tasks.map((t: { status: string }) => t.status)).toEqual([
      'succeeded',
      'succeeded',
    ]);
    expect(doneBody.board.synthesisMarkdown).toContain('sawT1=true');

    // Verify per-specialist narrowed tool authorization: PMO copilot did NOT receive files.workspace.read_document!
    expect(capturedSpecialistTools.T2 ?? []).not.toContain('files__workspace__read_document');

    await app.close();
  });
});
