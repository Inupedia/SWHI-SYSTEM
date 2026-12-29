import { INTERNAL_BUSINESS_SESSION_HEADER } from '@swhi/service-kit';
import type { AiPlanExecutionStatus, AiToolCatalogResponse } from '@swhi/system-contracts';
import { describe, expect, it } from 'vitest';
import { upsertAiAgent } from '../agents/store.js';
import { buildAiApp } from '../app.js';
import type { AiToolBrokerAdapter } from '../orchestrator/tool-broker-client.js';
import { getAiAppPolicy, updateAiAppPolicy } from '../policies/store.js';
import { upsertAiSkill } from '../skills/store.js';
import { TeamBackgroundScheduler } from '../team/background-scheduler.js';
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
      if (
        joined.includes('当前专员子任务 (T1)') &&
        !joined.includes('后台异步完成水工校审')
      ) {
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

  it('enforces initiator-only plan confirmation, authoritative platform receipts (unverified/failed -> blocked & partially_succeeded), locked Agent/Skill snapshots across resume, and async lease recovery', async () => {
    const db = createInMemoryAiDb();
    const OTHER_MEMBER_ID = '22222222-2222-4222-8222-222222222222';
    const ALICE_BIZ_SESSION = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const BOB_BIZ_SESSION = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

    const basePolicy = await getAiAppPolicy(db, 'system.message');
    await updateAiAppPolicy(db, 'system.message', {
      ...basePolicy,
      enabled: true,
      maxModelCallsPerTask: 24,
    });
    await db.query(
      `INSERT INTO ai_app_policies (
         app_id, label, description, enabled, allowed_roles,
         max_model_calls_per_task, max_tokens_per_task, soft_tokens_per_task,
         daily_token_limit, deadline_minutes, on_budget_exceeded
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      ['production.management', '生产管理', '', true, '["chat"]', 20, 500000, 0, 0, 5, 'fail']
    );

    // Create published org Skill v1 & org Agent v1
    await upsertAiSkill(
      db,
      undefined,
      {
        slug: 'pmo-urge-sop',
        name: '进度催办规程',
        description: '项目逾期催办标准流程',
        declaredTools: ['production.management.project_overview'],
        instructionsMarkdown: '# 催办规程 V1_LOCKED_SKILL',
        references: [],
        enabled: true,
      },
      { userId: 'u-admin', login: 'admin', isAdmin: true, targetScope: 'org' }
    );

    await upsertAiAgent(
      db,
      {
        slug: 'custom-pmo-specialist',
        name: '进度催办专员',
        description: '生成催办变更方案',
        category: 'project',
        role: 'chat',
        systemPrompt: '你是催办专员 V1_LOCKED_AGENT',
        allowedAppIds: ['system.message', 'ai.workspace'],
        toolPolicy: 'all_authorized',
        allowedToolIds: [],
        skillSlugs: ['pmo-urge-sop'],
        allowedChildAgentSlugs: [],
        maxDelegationDepth: 0,
        deliverables: [],
        starters: [],
        enabled: true,
      },
      { actor: { userId: 'u-admin', login: 'admin', isAdmin: true, targetScope: 'org' } }
    );

    let simulatedPlanStatus: AiPlanExecutionStatus = 'unverified';
    const seenCatalogActors: Array<{ userId: string; bizSession?: string }> = [];

    const strictReceiptBroker: AiToolBrokerAdapter = {
      async fetchCatalog(actorUserId, _sig, opts) {
        seenCatalogActors.push({
          userId: actorUserId,
          bizSession: opts?.actorProof?.platformBusinessSessionId,
        });
        if (
          actorUserId !== ACTOR_ID ||
          opts?.actorProof?.platformBusinessSessionId !== ALICE_BIZ_SESSION
        ) {
          return {
            actor: { userId: actorUserId, login: 'unknown', roles: [] },
            tools: [],
            brokerError: {
              statusCode: 401,
              code: 'ACTOR_SESSION_INACTIVE',
              message: 'Actor proof mismatch',
            },
          };
        }
        return {
          actor: { userId: ACTOR_ID, login: 'alice', displayName: '张工', roles: ['pm'] },
          tools: [
            {
              appId: 'production.management',
              appName: '生产管理',
              tool: {
                id: 'production.management.send_urge',
                title: '发送进度催办单',
                description: '向逾期节点责任人投递催办通知',
                kind: 'mutation',
                executionTarget: 'backend',
                resultRenderer: 'mutation-plan',
                inputSchema: { properties: {}, required: [] },
              },
            },
          ],
        };
      },
      async executeTool({ actorUserId, actorProof }) {
        expect(actorUserId).toBe(ACTOR_ID);
        expect(actorProof?.platformBusinessSessionId).toBe(ALICE_BIZ_SESSION);
        return {
          ok: true,
          summary: '已生成进度催办待确认方案',
          clientActions: [],
          output: {
            renderer: 'mutation-plan',
            title: '发送催办通知',
            summary: '拟向机电专业发送初设提资逾期催办',
            appId: 'production.management',
            toolId: 'production.management.send_urge',
            planToken: 'ref1.plan-urge-001.sig',
            confirmLabel: '确认发送催办',
            riskTone: 'warning',
            totalAffected: 1,
            changes: [{ action: '催办', sourceLabel: '水工提资单', targetLabel: '机电专业' }],
          },
        };
      },
      async verifyPlanStatus({ actorUserId, planToken, actorProof }) {
        expect(actorUserId).toBe(ACTOR_ID);
        expect(planToken).toBe('ref1.plan-urge-001.sig');
        expect(actorProof?.platformBusinessSessionId).toBe(ALICE_BIZ_SESSION);
        return {
          ok: true,
          data: {
            planId: 'aaaaaaaa-1111-4111-8111-111111111111',
            appId: 'production.management',
            toolId: 'production.management.send_urge',
            title: '发送催办通知',
            status: simulatedPlanStatus,
            attemptCount: 1,
            lastSummary:
              simulatedPlanStatus === 'unverified'
                ? '下游通知网关响应超时'
                : simulatedPlanStatus === 'failed'
                  ? '目标责任人账号已停用，投递失败'
                  : '催办单已投递并生成回执 #URGE-88',
            expiresAt: new Date(Date.now() + 600_000).toISOString(),
            leaseExpiresAt: null,
            updatedAt: new Date().toISOString(),
            receipt: {
              ok: simulatedPlanStatus === 'succeeded',
              status: simulatedPlanStatus,
              summary:
                simulatedPlanStatus === 'unverified'
                  ? '下游通知网关响应超时'
                  : simulatedPlanStatus === 'failed'
                    ? '目标责任人账号已停用，投递失败'
                    : '催办单已投递并生成回执 #URGE-88',
              completedAt: new Date().toISOString(),
            },
          },
        };
      },
    };

    const seenSystemPrompts: string[] = [];
    let t1Step = 0;

    const fakeFetch: typeof fetch = async (_input, init) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        messages: Array<{ role: string; content: string; tool_calls?: unknown }>;
        response_format?: { type?: string };
      };
      if (body.response_format?.type === 'json_object') {
        return new Response(
          JSON.stringify({
            id: 'dag-plan',
            model: 'deepseek-chat',
            choices: [
              {
                finish_reason: 'stop',
                message: {
                  content: JSON.stringify({
                    tasks: [
                      {
                        taskKey: 'T1',
                        title: '起草并发送催办方案',
                        instruction: '生成催办通知方案',
                        assignedAgentSlug: 'custom-pmo-specialist',
                        dependsOnKeys: [],
                      },
                      {
                        taskKey: 'T2',
                        title: '催办后台账归档',
                        instruction: '在催办投递成功后更新台账',
                        assignedAgentSlug: 'custom-pmo-specialist',
                        dependsOnKeys: ['T1'],
                      },
                      {
                        taskKey: 'T3',
                        title: '水工独立章节初审',
                        instruction: '独立完成水工初审摘要',
                        assignedAgentSlug: 'hydro-review-specialist',
                        dependsOnKeys: [],
                      },
                    ],
                  }),
                },
              },
            ],
            usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      const sysContent = body.messages[0]?.content ?? '';
      const joined = body.messages.map((m) => m.content ?? '').join('\n');

      if (
        joined.includes('当前专员子任务 (T1)') &&
        !joined.includes('后台异步完成水工校审')
      ) {
        seenSystemPrompts.push(sysContent);
        const hasAnswer = joined.includes('补充说明');
        if (!hasAnswer) {
          return new Response(
            JSON.stringify({
              id: 't1-ask',
              model: 'deepseek-chat',
              choices: [
                {
                  finish_reason: 'stop',
                  message: { content: '[NEED_HUMAN_INPUT: 请确认催办截止日期？]' },
                },
              ],
              usage: { prompt_tokens: 80, completion_tokens: 20, total_tokens: 100 },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        t1Step += 1;
        if (t1Step === 1) {
          return new Response(
            JSON.stringify({
              id: 't1-tool',
              model: 'deepseek-chat',
              choices: [
                {
                  finish_reason: 'tool_calls',
                  message: {
                    role: 'assistant',
                    content: '',
                    tool_calls: [
                      {
                        id: 'tc-urge-1',
                        type: 'function',
                        function: {
                          name: 'production__management__send_urge',
                          arguments: '{}',
                        },
                      },
                    ],
                  },
                },
              ],
              usage: { prompt_tokens: 90, completion_tokens: 25, total_tokens: 115 },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(
          JSON.stringify({
            id: 't1-plan-done',
            model: 'deepseek-chat',
            choices: [
              {
                finish_reason: 'stop',
                message: { content: '已生成催办方案，等待项目经理确认执行。' },
              },
            ],
            usage: { prompt_tokens: 110, completion_tokens: 25, total_tokens: 135 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (joined.includes('当前专员子任务 (T3)')) {
        return new Response(
          JSON.stringify({
            id: 't3-ok',
            model: 'deepseek-chat',
            choices: [
              { finish_reason: 'stop', message: { content: '水工独立章节初审通过。' } },
            ],
            usage: { prompt_tokens: 70, completion_tokens: 20, total_tokens: 90 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({
          id: 'synth-or-t2',
          model: 'deepseek-chat',
          choices: [{ finish_reason: 'stop', message: { content: '协同综合结论已生成。' } }],
          usage: { prompt_tokens: 90, completion_tokens: 30, total_tokens: 120 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const config = { ...TEST_CONFIG, fallbackApiKey: 'sk-test-hardening-0123456789' };
    const app = await buildAiApp({
      pool: db,
      config,
      toolBroker: strictReceiptBroker,
      fetchImpl: fakeFetch,
      logger: false,
    });

    // 1. Alice starts team run -> T1 pauses in awaiting_human, T3 succeeds, T2 stays pending!
    const startRes = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/ai/team/run',
      headers: {
        Authorization: `Bearer ${config.internalToken}`,
        [INTERNAL_BUSINESS_SESSION_HEADER]: ALICE_BIZ_SESSION,
      },
      payload: {
        callerAppId: 'system.message',
        conversationId: 'conv-hardening-1',
        actorUserId: ACTOR_ID,
        actorLogin: 'alice',
        coordinatorAgentSlug: 'custom-pmo-specialist',
        participantAgentSlugs: ['custom-pmo-specialist', 'hydro-review-specialist'],
        goal: '催办逾期提资并完成水工初审',
        messages: [{ role: 'user', content: '催办逾期提资并完成水工初审' }],
        audienceScope: {
          mode: 'shared',
          conversationKind: 'project',
          memberUserIds: [ACTOR_ID, OTHER_MEMBER_ID],
        },
      },
    });
    expect(startRes.statusCode).toBe(200);
    const teamRunId = startRes.json().teamRunId as string;
    expect(startRes.json().status).toBe('awaiting_human');

    // 2. While paused, admin mutates BOTH Agent & Skill to v2!
    await upsertAiSkill(
      db,
      undefined,
      {
        slug: 'pmo-urge-sop',
        name: '进度催办规程',
        description: '项目逾期催办标准流程',
        declaredTools: ['production.management.project_overview'],
        instructionsMarkdown: '# 催办规程 V2_MUTATED_SKILL',
        references: [],
        enabled: true,
      },
      { userId: 'u-admin', login: 'admin', isAdmin: true, targetScope: 'org' }
    );
    await upsertAiAgent(
      db,
      {
        slug: 'custom-pmo-specialist',
        name: '进度催办专员',
        description: '生成催办变更方案',
        category: 'project',
        role: 'chat',
        systemPrompt: '你是催办专员 V2_MUTATED_AGENT',
        allowedAppIds: ['system.message', 'ai.workspace'],
        toolPolicy: 'all_authorized',
        allowedToolIds: [],
        skillSlugs: ['pmo-urge-sop'],
        allowedChildAgentSlugs: [],
        maxDelegationDepth: 0,
        deliverables: [],
        starters: [],
        enabled: true,
      },
      { actor: { userId: 'u-admin', login: 'admin', isAdmin: true, targetScope: 'org' } }
    );

    // 3. Another group member (Bob) answers the clarification question:
    //    - Must NOT mix Bob's session proof into Alice's tool execution!
    //    - Must STILL use locked V1_LOCKED_AGENT & V1_LOCKED_SKILL!
    const bobAnswerRes = await app.inject({
      method: 'POST',
      url: `/api/v1/internal/ai/team/${teamRunId}/resume`,
      headers: {
        Authorization: `Bearer ${config.internalToken}`,
        [INTERNAL_BUSINESS_SESSION_HEADER]: BOB_BIZ_SESSION,
      },
      payload: {
        callerAppId: 'system.message',
        actorUserId: OTHER_MEMBER_ID,
        actorLogin: 'bob',
        humanAnswer: '截止日期为本周五 18:00',
      },
    });
    expect(bobAnswerRes.statusCode).toBe(200);
    expect(bobAnswerRes.json().status).toBe('awaiting_confirmation');
    expect(bobAnswerRes.json().board.pendingPlanToken).toBe('ref1.plan-urge-001.sig');
    expect(bobAnswerRes.json().board.tasks[0].answeredByLogin).toBe('bob');
    // Locked v1 agent prompt used even after v2 edit!
    expect(seenSystemPrompts[seenSystemPrompts.length - 1]).toContain('V1_LOCKED_AGENT');
    expect(seenSystemPrompts[seenSystemPrompts.length - 1]).not.toContain('V2_MUTATED_AGENT');
    // Zero identity mixing: catalog was never fetched as Bob!
    expect(seenCatalogActors.every((a) => a.userId === ACTOR_ID)).toBe(true);

    // 4. Security: Bob tries to forge `committedPlanToken` to bypass approval -> 403!
    const bobForgeConfirm = await app.inject({
      method: 'POST',
      url: `/api/v1/internal/ai/team/${teamRunId}/resume`,
      headers: {
        Authorization: `Bearer ${config.internalToken}`,
        [INTERNAL_BUSINESS_SESSION_HEADER]: BOB_BIZ_SESSION,
      },
      payload: {
        callerAppId: 'system.message',
        actorUserId: OTHER_MEMBER_ID,
        actorLogin: 'bob',
        committedPlanToken: 'ref1.plan-urge-001.sig',
      },
    });
    expect(bobForgeConfirm.statusCode).toBe(403);
    expect(bobForgeConfirm.json().error.code).toBe('TEAM_PLAN_CONFIRM_INITIATOR_ONLY');

    // 5. Alice resumes when upstream business API timed out (`unverified`) -> MUST stay awaiting_confirmation with 待核实, T2 stays pending!
    simulatedPlanStatus = 'unverified';
    const unverifiedRes = await app.inject({
      method: 'POST',
      url: `/api/v1/internal/ai/team/${teamRunId}/resume`,
      headers: {
        Authorization: `Bearer ${config.internalToken}`,
        [INTERNAL_BUSINESS_SESSION_HEADER]: ALICE_BIZ_SESSION,
      },
      payload: {
        callerAppId: 'system.message',
        actorUserId: ACTOR_ID,
        actorLogin: 'alice',
        committedPlanToken: 'ref1.plan-urge-001.sig',
      },
    });
    expect(unverifiedRes.statusCode).toBe(200);
    expect(unverifiedRes.json().status).toBe('awaiting_confirmation');
    expect(unverifiedRes.json().board.tasks[0].status).toBe('awaiting_confirmation');
    expect(unverifiedRes.json().board.tasks[0].summary).toContain('待核实');
    expect(unverifiedRes.json().board.tasks[1].status).toBe('pending');

    // 5b. Security: Non-initiator Bob tries to post `humanAnswer` while run is in `awaiting_confirmation` (`unverified`) -> 409 TEAM_RUN_NOT_AWAITING_HUMAN, leaving unverified warning untouched!
    const bobMisplacedAnswer = await app.inject({
      method: 'POST',
      url: `/api/v1/internal/ai/team/${teamRunId}/resume`,
      headers: {
        Authorization: `Bearer ${config.internalToken}`,
        [INTERNAL_BUSINESS_SESSION_HEADER]: BOB_BIZ_SESSION,
      },
      payload: {
        callerAppId: 'system.message',
        actorUserId: OTHER_MEMBER_ID,
        actorLogin: 'bob',
        humanAnswer: '试图在待确认状态下注入无关回答',
      },
    });
    expect(bobMisplacedAnswer.statusCode).toBe(409);
    expect(bobMisplacedAnswer.json().error.code).toBe('TEAM_RUN_NOT_AWAITING_HUMAN');

    // 6. Platform plan execution actually failed (`failed`) -> T1 failed, T2 blocked, T3 succeeded => overall `partially_succeeded`!
    simulatedPlanStatus = 'failed';
    const failedPlanRes = await app.inject({
      method: 'POST',
      url: `/api/v1/internal/ai/team/${teamRunId}/resume`,
      headers: {
        Authorization: `Bearer ${config.internalToken}`,
        [INTERNAL_BUSINESS_SESSION_HEADER]: ALICE_BIZ_SESSION,
      },
      payload: {
        callerAppId: 'system.message',
        actorUserId: ACTOR_ID,
        actorLogin: 'alice',
        committedPlanToken: 'ref1.plan-urge-001.sig',
      },
    });
    expect(failedPlanRes.statusCode).toBe(200);
    expect(failedPlanRes.json().status).toBe('partially_succeeded');
    expect(
      failedPlanRes.json().board.tasks.map((t: { taskKey: string; status: string }) => [
        t.taskKey,
        t.status,
      ])
    ).toEqual([
      ['T1', 'failed'],
      ['T2', 'blocked'],
      ['T3', 'succeeded'],
    ]);

    // 6b. Security: Terminal run (`partially_succeeded`) rejects any further resume attempt with 409 TEAM_RUN_NOT_PAUSED!
    const terminalResumeRes = await app.inject({
      method: 'POST',
      url: `/api/v1/internal/ai/team/${teamRunId}/resume`,
      headers: {
        Authorization: `Bearer ${config.internalToken}`,
        [INTERNAL_BUSINESS_SESSION_HEADER]: ALICE_BIZ_SESSION,
      },
      payload: {
        callerAppId: 'system.message',
        actorUserId: ACTOR_ID,
        actorLogin: 'alice',
        humanAnswer: '已终态的任务不可再次恢复',
      },
    });
    expect(terminalResumeRes.statusCode).toBe(409);
    expect(terminalResumeRes.json().error.code).toBe('TEAM_RUN_NOT_PAUSED');

    // 7. Async mode + crash lease recovery: start asyncMode=true, simulate orphaned running state, recover via TeamBackgroundScheduler & GET snapshot!
    const asyncStartRes = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/ai/team/run',
      headers: {
        Authorization: `Bearer ${config.internalToken}`,
        [INTERNAL_BUSINESS_SESSION_HEADER]: ALICE_BIZ_SESSION,
      },
      payload: {
        callerAppId: 'system.message',
        conversationId: 'conv-async-recover',
        actorUserId: ACTOR_ID,
        actorLogin: 'alice',
        coordinatorAgentSlug: 'hydro-review-specialist',
        participantAgentSlugs: ['hydro-review-specialist'],
        goal: '后台异步完成水工校审',
        messages: [{ role: 'user', content: '后台异步完成水工校审' }],
        audienceScope: { mode: 'shared', conversationKind: 'project', memberUserIds: [ACTOR_ID] },
        asyncMode: true,
      },
    });
    expect(asyncStartRes.statusCode).toBe(200);
    const asyncRunId = asyncStartRes.json().teamRunId as string;

    const recoveryScheduler = new TeamBackgroundScheduler({
      db,
      config,
      toolBroker: strictReceiptBroker,
      fetchImpl: fakeFetch,
    });
    await recoveryScheduler.recoverOrphanedTeamRuns();
    await recoveryScheduler.waitForIdle();

    const polledRes = await app.inject({
      method: 'GET',
      url: `/api/v1/internal/ai/team/${asyncRunId}`,
      headers: { Authorization: `Bearer ${config.internalToken}` },
    });
    expect(polledRes.statusCode).toBe(200);
    expect(polledRes.json().status).toBe('succeeded');
    await recoveryScheduler.stop();

    await app.close();
  });
});
