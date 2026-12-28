import type { QueryableDb } from '@swhi/service-kit';
import {
  AiAgentRunResponseSchema,
  type AiToolCatalogResponse,
  type AppAiToolDescriptor,
} from '@swhi/system-contracts';
import { describe, expect, it, vi } from 'vitest';
import { validateAiAgentForCaller } from '../agents/store.js';
import { estimateModelRequestInputTokens } from '../orchestrator/agent-budget.js';
import { runLangGraphAgent } from '../orchestrator/agent-graph.js';
import { formatOutputsReferenceDigest } from '../orchestrator/agent-prompt.js';
import type { AiToolBrokerAdapter } from '../orchestrator/tool-broker-client.js';
import { selectRoutedToolsForTurn } from '../orchestrator/tool-router.js';

describe('LangGraph multi-step cross-app Agent orchestrator', () => {
  const ACTOR_ID = '11111111-1111-4111-8111-111111111111';
  const FILE_ID = '22222222-2222-4222-8222-222222222222';

  it('executes query tools in a loop and pauses mutation tools in plan phase awaiting human confirmation', async () => {
    const executedPhases: Array<{ toolId: string; phase: string; input: Record<string, unknown> }> = [];

    const mockBroker: AiToolBrokerAdapter = {
      async fetchCatalog(): Promise<AiToolCatalogResponse> {
        return {
          actor: {
            userId: ACTOR_ID,
            login: 'alice',
            displayName: '张工',
            roles: ['employee'],
          },
          tools: [
            {
              appId: 'files.workspace',
              appName: '文件中心',
              tool: {
                id: 'files.workspace.stats',
                title: '目录文件统计',
                description: '统计目录文件数量与体积',
                kind: 'query',
                executionTarget: 'backend',
                resultRenderer: 'stats',
                inputSchema: {
                  properties: {
                    locationId: { type: 'string', description: '空间 ID' },
                  },
                  required: [],
                },
              },
            },
            {
              appId: 'files.workspace',
              appName: '文件中心',
              tool: {
                id: 'files.workspace.organize',
                title: '智能整理目录',
                description: '按文件类别归档整理',
                kind: 'mutation',
                executionTarget: 'backend',
                resultRenderer: 'mutation-plan',
                inputSchema: {
                  properties: {
                    strategy: { type: 'string', description: '策略', enum: ['by_category'] },
                  },
                  required: ['strategy'],
                },
              },
            },
          ],
        };
      },
      async executeTool({ toolId, phase, input }) {
        executedPhases.push({ toolId, phase, input });
        if (toolId === 'files.workspace.stats') {
          return {
            ok: true,
            summary: '当前目录共 12 个文件（48.5 MB）',
            output: {
              renderer: 'stats',
              title: '目录统计',
              metrics: [{ label: '文件总数', value: '12' }],
            },
            clientActions: [],
          };
        }
        return {
          ok: true,
          summary: '将新建 2 个文件夹并归档 12 个文件',
          output: {
            renderer: 'mutation-plan',
            title: '按文件类型智能归类',
            summary: '将新建「图纸」「文档」目录并移动 12 个文件',
            appId: 'files.workspace',
            toolId: 'files.workspace.organize',
            confirmLabel: '确认整理',
            riskTone: 'warning',
            totalAffected: 12,
            changes: [{ action: '移动', sourceLabel: '总平面图.dwg', targetLabel: '图纸/总平面图.dwg' }],
            planToken: 'v1.mockPayload.mockSig',
            expiresAt: new Date(Date.now() + 600_000).toISOString(),
          },
          clientActions: [
            {
              type: 'files.preview',
              fileRef: { v: 1, resourceId: FILE_ID, revision: { mode: 'latest' } },
              title: '预览总平面图.dwg',
            },
          ],
        };
      },
    };

    let llmStep = 0;
    const mockFetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      llmStep += 1;
      const body = JSON.parse(String(init?.body ?? '{}')) as { tools?: unknown[] };
      if (llmStep === 1) {
        expect(Array.isArray(body.tools)).toBe(true);
        return new Response(
          JSON.stringify({
            id: 'cmpl-1',
            model: 'deepseek-chat',
            choices: [
              {
                finish_reason: 'tool_calls',
                message: {
                  content: '',
                  tool_calls: [
                    {
                      id: 'call_1',
                      function: {
                        name: 'files__workspace__stats',
                        arguments: JSON.stringify({ locationId: 'space.personal' }),
                      },
                    },
                  ],
                },
              },
            ],
            usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (llmStep === 2) {
        expect(Array.isArray(body.tools)).toBe(true);
        return new Response(
          JSON.stringify({
            id: 'cmpl-2',
            model: 'deepseek-chat',
            choices: [
              {
                finish_reason: 'tool_calls',
                message: {
                  content: '',
                  tool_calls: [
                    {
                      id: 'call_2',
                      function: {
                        name: 'files__workspace__organize',
                        arguments: JSON.stringify({ strategy: 'by_category' }),
                      },
                    },
                  ],
                },
              },
            ],
            usage: { prompt_tokens: 140, completion_tokens: 25, total_tokens: 165 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      // Step 3: After a mutation-plan is generated, tools MUST be disabled on the summary turn so no second mutation fires!
      expect(body.tools).toBeUndefined();
      return new Response(
        JSON.stringify({
          id: 'cmpl-3',
          model: 'deepseek-chat',
          choices: [
            {
              finish_reason: 'stop',
              message: {
                content: '当前目录共 12 个文件（48.5 MB），已为您生成按类型归类的预览方案，请点击「确认整理」完成归档。',
              },
            },
          ],
          usage: { prompt_tokens: 180, completion_tokens: 35, total_tokens: 215 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const res = await runLangGraphAgent({
      settings: {
        connectionId: 'primary',
        provider: 'deepseek',
        baseUrl: 'https://api.deepseek.com/v1',
        apiKey: 'sk-test',
        model: 'deepseek-chat',
        visualModel: 'deepseek-chat',
        reasoningModel: null,
        supportsVision: false,
        supportsReasoning: true,
        visualConnection: null,
        updatedAt: new Date().toISOString(),
      },
      role: 'chat',
      actorUserId: ACTOR_ID,
      actorLogin: 'alice',
      messages: [{ role: 'user', content: '先统计当前目录，再帮我按类型整理好' }],
      activeContext: {
        appId: 'files.workspace',
        context: {
          type: 'files.folder',
          id: 'space.personal',
          label: '个人空间',
          attributes: { locationId: 'space.personal' },
        },
      },
      allowedOrigins: [],
      toolBroker: mockBroker,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    expect(executedPhases).toEqual([
      { toolId: 'files.workspace.stats', phase: 'query', input: { locationId: 'space.personal' } },
      { toolId: 'files.workspace.organize', phase: 'plan', input: { strategy: 'by_category' } },
    ]);
    expect(res.steps.map((s) => s.status)).toEqual(['completed', 'awaiting_confirmation']);
    expect(res.outputs.map((o) => o.renderer)).toEqual(['stats', 'mutation-plan']);
    expect(res.clientActions).toHaveLength(1);
    expect(res.usage.modelCalls).toBe(3);
    expect(res.usage.totalTokens).toBe(500);
    expect(res.content).toContain('确认整理');
  });

  it('enforces zero-overrun hard token budget cutoff without firing an extra summary LLM call and filters tools by agent allowlist', async () => {
    const mockBroker: AiToolBrokerAdapter = {
      async fetchCatalog(): Promise<AiToolCatalogResponse> {
        return {
          actor: { userId: ACTOR_ID, login: 'alice', roles: ['employee'] },
          tools: [
            {
              appId: 'files.workspace',
              appName: '文件中心',
              tool: {
                id: 'files.workspace.read_document',
                title: '读取技术报告',
                description: '提取报告章节',
                kind: 'query',
                executionTarget: 'backend',
                resultRenderer: 'markdown',
                inputSchema: { properties: {}, required: [] },
              },
            },
            {
              appId: 'files.workspace',
              appName: '文件中心',
              tool: {
                id: 'files.workspace.organize',
                title: '批量整理目录',
                description: '归档整理',
                kind: 'mutation',
                executionTarget: 'backend',
                resultRenderer: 'mutation-plan',
                inputSchema: { properties: {}, required: [] },
              },
            },
          ],
        };
      },
      async executeTool({ toolId }) {
        return {
          ok: true,
          summary: `已提取 ${toolId} 校审章节`,
          output: { renderer: 'markdown', title: '报告正文', markdown: '### 消能防冲\n底流消能计算' },
          clientActions: [],
        };
      },
    };

    const mockFetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        max_tokens?: number;
        tools?: Array<{ function?: { name?: string } }>;
      };
      // Specialist allowlist must ONLY expose read_document, NEVER organize!
      expect(body.tools?.map((t) => t.function?.name)).toEqual([
        'files__workspace__read_document',
      ]);
      // Pre-call budget planner MUST cap upstream max_tokens so prompt + completion stays within maxTokensBudget=500!
      expect(typeof body.max_tokens).toBe('number');
      expect(body.max_tokens).toBeGreaterThanOrEqual(16);
      expect(body.max_tokens).toBeLessThan(250);
      return new Response(
        JSON.stringify({
          id: 'cmpl-budget-1',
          model: 'deepseek-chat',
          choices: [
            {
              finish_reason: 'tool_calls',
              message: {
                content: '',
                tool_calls: [
                  {
                    id: 'call_doc_1',
                    function: { name: 'files__workspace__read_document', arguments: '{}' },
                  },
                ],
              },
            },
          ],
          usage: { prompt_tokens: 340, completion_tokens: 55, total_tokens: 395 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const res = await runLangGraphAgent({
      settings: {
        connectionId: 'primary',
        provider: 'deepseek',
        baseUrl: 'https://api.deepseek.com/v1',
        apiKey: 'sk-test',
        model: 'deepseek-chat',
        visualModel: 'deepseek-chat',
        reasoningModel: null,
        supportsVision: false,
        supportsReasoning: true,
        visualConnection: null,
        updatedAt: new Date().toISOString(),
      },
      role: 'reasoning',
      actorUserId: ACTOR_ID,
      actorLogin: 'alice',
      toolPolicy: 'allowlist',
      allowedToolIds: ['files.workspace.read_document'],
      maxTokensBudget: 500,
      messages: [{ role: 'user', content: '读取报告并校审' }],
      allowedOrigins: [],
      toolBroker: mockBroker,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    // Zero-overrun invariant: Step 1 used 395/500 tokens; Step 2 requires ~430 input tokens > 105 remaining,
    // so pre-call planner blocks Step 2 BEFORE calling fetch -> totalTokens stays 395 <= 500!
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(res.usage.modelCalls).toBe(1);
    expect(res.usage.totalTokens).toBe(395);
    expect(res.usage.totalTokens).toBeLessThanOrEqual(500);
    expect(res.budgetTruncated).toBe(true);
    expect(res.budgetNotice).toContain('剩余 Token 预算不足');
    expect(res.outputs).toHaveLength(1);
  });

  it('blocks upstream call upfront when maxTokensBudget cannot fit prompt + output reservation, and marks single-turn length truncation', async () => {
    const emptyBroker: AiToolBrokerAdapter = {
      async fetchCatalog(): Promise<AiToolCatalogResponse> {
        return { actor: { userId: ACTOR_ID, login: 'alice', roles: ['employee'] }, tools: [] };
      },
      async executeTool() {
        throw new Error('should not execute tools');
      },
    };
    const settings = {
      connectionId: 'primary',
      provider: 'deepseek' as const,
      baseUrl: 'https://api.deepseek.com/v1',
      apiKey: 'sk-test',
      model: 'deepseek-chat',
      visualModel: 'deepseek-chat',
      reasoningModel: null,
      supportsVision: false,
      supportsReasoning: true,
      visualConnection: null,
      updatedAt: new Date().toISOString(),
    };

    // 1. Budget (60) smaller than system prompt + output reservation -> 0 upstream calls!
    const zeroCallFetch = vi.fn();
    const preBlocked = await runLangGraphAgent({
      settings,
      role: 'chat',
      actorUserId: ACTOR_ID,
      maxTokensBudget: 60,
      messages: [{ role: 'user', content: '写一份一万字的可研校审报告' }],
      allowedOrigins: [],
      toolBroker: emptyBroker,
      fetchImpl: zeroCallFetch as unknown as typeof fetch,
    });
    expect(zeroCallFetch).toHaveBeenCalledTimes(0);
    expect(preBlocked.usage.totalTokens).toBe(0);
    expect(preBlocked.budgetTruncated).toBe(true);
    expect(preBlocked.budgetNotice).toContain('预算不足');

    // 2. Single-turn direct completion truncated at max_tokens (finish_reason='length') -> sets budgetTruncated & budgetNotice!
    const lengthFetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as { max_tokens?: number };
      expect(typeof body.max_tokens).toBe('number');
      return new Response(
        JSON.stringify({
          id: 'cmpl-direct-cap',
          model: 'deepseek-chat',
          choices: [{ finish_reason: 'length', message: { content: '校审结论第一条...' } }],
          usage: { prompt_tokens: 110, completion_tokens: body.max_tokens, total_tokens: 300 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });
    const directCapped = await runLangGraphAgent({
      settings,
      role: 'chat',
      actorUserId: ACTOR_ID,
      maxTokensBudget: 300,
      messages: [{ role: 'user', content: '简述水工校审要点' }],
      allowedOrigins: [],
      toolBroker: emptyBroker,
      fetchImpl: lengthFetch as unknown as typeof fetch,
    });
    expect(directCapped.budgetTruncated).toBe(true);
    expect(directCapped.budgetNotice).toContain('硬预算上限');
  });

  it('enforces allowedAppIds per caller via validateAiAgentForCaller and formats true mutation plan status in LLM history digests', async () => {
    const fakeDb = {
      async query() {
        return {
          rows: [
            {
              id: '10000000-0000-4000-8000-000000000099',
              slug: 'im-only-bot',
              name: '仅限群聊播报助手',
              description: '仅允许 system.message 调用',
              category: 'project',
              role: 'chat',
              system_prompt: '你是群聊助手',
              allowed_app_ids: ['system.message'],
              tool_policy: 'none',
              allowed_tool_ids: [],
              deliverables: [],
              starters: [],
              enabled: true,
              built_in: false,
              updated_at: new Date(),
            },
          ],
        };
      },
    } as unknown as QueryableDb;

    const workbenchCheck = await validateAiAgentForCaller(fakeDb, 'im-only-bot', 'ai.workspace');
    expect(workbenchCheck).toMatchObject({
      ok: false,
      status: 403,
      code: 'AI_AGENT_FORBIDDEN',
    });
    const messageCheck = await validateAiAgentForCaller(fakeDb, 'im-only-bot', 'system.message');
    expect(messageCheck.ok).toBe(true);

    const planOutput = {
      renderer: 'mutation-plan' as const,
      title: '归档 8 个图纸文件',
      summary: '移动 8 项到图纸目录',
      appId: 'files.workspace',
      toolId: 'files.workspace.organize',
      confirmLabel: '确认归档',
      riskTone: 'warning' as const,
      totalAffected: 8,
      changes: [{ action: '移动', sourceLabel: 'a.dwg', targetLabel: '图纸/a.dwg' }],
      planToken: 'ref1.plan-abc.sig',
    };
    const succeededDigest = formatOutputsReferenceDigest([planOutput], {
      planStates: {
        'ref1.plan-abc.sig': {
          status: 'succeeded',
          summary: '已移动 8 项',
          updatedAt: '2026-12-28T00:00:00.000Z',
        },
      },
    });
    expect(succeededDigest).toContain('状态=执行成功');
    expect(succeededDigest).not.toContain('待用户确认');

    const failedDigest = formatOutputsReferenceDigest([planOutput], {
      planStates: {
        'ref1.plan-abc.sig': {
          status: 'failed',
          summary: '源文件版本已变更',
          updatedAt: '2026-12-28T00:00:00.000Z',
        },
      },
    });
    expect(failedDigest).toContain('状态=执行失败（源文件版本已变更）');
  });

  it('delivers full 5,000-char document evidence (including marker at char 4,000) to the 2nd LLM call and reconciles coverage honestly when capped', async () => {
    const MARKER = 'UNIQUE_MARKER_4000_坝基渗流逸出坡降校核值0.38';
    const prefix = '水利枢纽初步设计报告水工建筑物章节正文内容。'.repeat(182).slice(0, 4000);
    const suffix = `${MARKER}${'后续消能防冲与护坦稳定复核段落。'.repeat(70)}`.slice(0, 1000);
    const fiveThousandCharReport = `${prefix}${suffix}`;
    expect(fiveThousandCharReport.length).toBe(5000);
    expect(fiveThousandCharReport.indexOf(MARKER)).toBe(4000);

    const settings = {
      connectionId: 'primary',
      provider: 'deepseek' as const,
      baseUrl: 'https://api.deepseek.com/v1',
      apiKey: 'sk-test',
      model: 'deepseek-chat',
      visualModel: 'deepseek-chat',
      reasoningModel: null,
      supportsVision: false,
      supportsReasoning: true,
      visualConnection: null,
      updatedAt: new Date().toISOString(),
    };

    const docBroker: AiToolBrokerAdapter = {
      async fetchCatalog(): Promise<AiToolCatalogResponse> {
        return {
          actor: { userId: ACTOR_ID, login: 'alice', roles: ['designer'] },
          tools: [
            {
              appId: 'files.workspace',
              appName: '文件中心',
              tool: {
                id: 'files.workspace.read_document',
                title: '提取报告正文',
                description: '读取指定版本技术报告全文与章节',
                kind: 'query',
                executionTarget: 'backend',
                resultRenderer: 'markdown',
                inputSchema: { properties: {}, required: [] },
              },
            },
          ],
        };
      },
      async executeTool() {
        return {
          ok: true,
          summary: '已读取「初步设计报告.docx」（V3，5000/5000 字，全量完整读取）',
          output: {
            renderer: 'markdown',
            title: '文档内容摘录 · 初步设计报告.docx (V3)',
            markdown: `> 读取完整性：**全量完整读取**\n\n${fiveThousandCharReport}`,
          },
          evidence: [
            {
              evidenceId: `doc:${FILE_ID}:v3:0`,
              sourceType: 'file_document',
              sourceId: FILE_ID,
              title: '初步设计报告.docx (V3)',
              versionId: '33333333-3333-4333-8333-333333333333',
              versionLabel: 'V3',
              content: fiveThousandCharReport,
              coverage: {
                unit: 'chars',
                total: 5000,
                extracted: 5000,
                deliveredToModel: 5000,
                complete: true,
                charOffset: 0,
                nextCharOffset: null,
              },
            },
          ],
          data: {
            nodeId: FILE_ID,
            truncated: false,
            totalChars: 5000,
            returnedChars: 5000,
          },
          clientActions: [],
        };
      },
    };

    // Case A: Standard budget -> 2nd LLM call MUST receive the marker at char 4,000!
    let secondCallBodyText = '';
    let step = 0;
    const fullFetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      step += 1;
      const rawBody = String(init?.body ?? '{}');
      if (step === 1) {
        return new Response(
          JSON.stringify({
            id: 'cmpl-ev-1',
            model: 'deepseek-chat',
            choices: [
              {
                finish_reason: 'tool_calls',
                message: {
                  content: '',
                  tool_calls: [
                    {
                      id: 'call_read_5k',
                      function: { name: 'files__workspace__read_document', arguments: '{}' },
                    },
                  ],
                },
              },
            ],
            usage: { prompt_tokens: 200, completion_tokens: 20, total_tokens: 220 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      secondCallBodyText = rawBody;
      return new Response(
        JSON.stringify({
          id: 'cmpl-ev-2',
          model: 'deepseek-chat',
          choices: [{ finish_reason: 'stop', message: { content: '已核查全文，渗流逸出坡降为 0.38。' } }],
          usage: { prompt_tokens: 3500, completion_tokens: 30, total_tokens: 3530 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const fullRes = await runLangGraphAgent({
      settings,
      role: 'reasoning',
      actorUserId: ACTOR_ID,
      messages: [{ role: 'user', content: '校审当前初步设计报告全文' }],
      allowedOrigins: [],
      toolBroker: docBroker,
      fetchImpl: fullFetch as unknown as typeof fetch,
    });

    expect(secondCallBodyText).toContain(MARKER);
    expect(fullRes.evidence?.[0]?.coverage).toMatchObject({
      total: 5000,
      extracted: 5000,
      deliveredToModel: 5000,
      complete: true,
    });

    // Case B: Tight evidence budget (`maxEvidenceBytes: 2400` -> ~1200 chars) -> MUST NOT claim complete read!
    let cappedStep = 0;
    const cappedFetch = vi.fn(async () => {
      cappedStep += 1;
      if (cappedStep === 1) {
        return new Response(
          JSON.stringify({
            id: 'cmpl-cap-1',
            model: 'deepseek-chat',
            choices: [
              {
                finish_reason: 'tool_calls',
                message: {
                  content: '',
                  tool_calls: [
                    {
                      id: 'call_read_cap',
                      function: { name: 'files__workspace__read_document', arguments: '{}' },
                    },
                  ],
                },
              },
            ],
            usage: { prompt_tokens: 180, completion_tokens: 20, total_tokens: 200 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          id: 'cmpl-cap-2',
          model: 'deepseek-chat',
          choices: [{ finish_reason: 'stop', message: { content: '本次仅校审前段章节。' } }],
          usage: { prompt_tokens: 1100, completion_tokens: 25, total_tokens: 1125 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const cappedRes = await runLangGraphAgent({
      settings,
      role: 'reasoning',
      actorUserId: ACTOR_ID,
      runtimeBudget: { maxEvidenceBytes: 2400 },
      messages: [{ role: 'user', content: '校审当前初步设计报告' }],
      allowedOrigins: [],
      toolBroker: docBroker,
      fetchImpl: cappedFetch as unknown as typeof fetch,
    });

    expect(cappedRes.evidence?.[0]?.coverage.complete).toBe(false);
    expect(cappedRes.evidence?.[0]?.coverage.deliveredToModel).toBeLessThan(5000);
    const mdCard = cappedRes.outputs[0];
    expect(mdCard?.renderer).toBe('markdown');
    if (mdCard?.renderer === 'markdown') {
      expect(mdCard.markdown).not.toContain('全量完整读取');
      expect(mdCard.markdown).toContain('模型证据覆盖声明');
    }
  });

  it('routes narrow queries via Tool Router (<600 input tokens vs 14-tool catalog) and caps 3x6=18 tool bursts within AiAgentRunResponseSchema', async () => {
    const fourteenTools: AppAiToolDescriptor[] = Array.from({ length: 14 }, (_, i) => ({
      appId: i < 7 ? 'files.workspace' : 'production.management',
      appName: i < 7 ? '文件管理' : '生产项目管理',
      tool: {
        id:
          i === 0
            ? 'files.workspace.stats'
            : i < 7
              ? `files.workspace.tool_${i}`
              : `production.management.tool_${i}`,
        title: i === 0 ? '目录与空间存储统计' : `扩展业务工具 ${i}`,
        description:
          i === 0
            ? '统计当前目录或空间的文件数量、体积占用与类型分布'
            : '执行跨专业项目检索、提资核验与里程碑进度分析说明文本'.repeat(3),
        kind: 'query',
        executionTarget: 'backend',
        resultRenderer: 'stats',
        inputSchema: {
          properties: {
            query: { type: 'string', description: '检索参数说明' },
            scope: { type: 'string', description: '作用范围参数说明' },
          },
          required: [],
        },
      },
    }));

    const routed = selectRoutedToolsForTurn({
      authorizedTools: fourteenTools,
      userQuery: '统计当前目录',
      activeContext: {
        appId: 'files.workspace',
        context: { type: 'files.folder', id: FILE_ID, label: '初设图纸目录' },
      },
    });
    expect(routed.selectedTools.map((t) => t.tool.id)).toEqual(['files.workspace.stats']);

    // Multi-turn burst: 3 turns * 6 tool calls = 18 requested tool calls -> must cap cleanly and pass AiAgentRunResponseSchema!
    let executedCount = 0;
    const burstBroker: AiToolBrokerAdapter = {
      async fetchCatalog(): Promise<AiToolCatalogResponse> {
        return {
          actor: { userId: ACTOR_ID, login: 'alice', roles: ['designer'] },
          tools: fourteenTools,
        };
      },
      async executeTool({ toolId }) {
        executedCount += 1;
        return {
          ok: true,
          summary: `执行 ${toolId} #${executedCount}`,
          output: {
            renderer: 'stats',
            title: `统计 #${executedCount}`,
            metrics: [{ label: '数量', value: String(executedCount) }],
          },
          clientActions: [],
        };
      },
    };

    let burstTurn = 0;
    let firstTurnEstimatedTokens = 0;
    const burstFetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      burstTurn += 1;
      const parsedBody = JSON.parse(String(init?.body ?? '{}')) as {
        messages: Array<{ role: 'system' | 'user' | 'assistant' | 'tool'; content: string }>;
        tools?: Array<{ function: { name: string; description: string; parameters: Record<string, unknown> } }>;
      };
      if (burstTurn === 1) {
        firstTurnEstimatedTokens = estimateModelRequestInputTokens(
          parsedBody.messages,
          (parsedBody.tools ?? []).map((t) => ({
            name: t.function.name,
            description: t.function.description,
            parameters: t.function.parameters,
            requiresApproval: false,
          }))
        );
      }
      if (burstTurn <= 3 && Array.isArray(parsedBody.tools) && parsedBody.tools.length > 0) {
        return new Response(
          JSON.stringify({
            id: `cmpl-burst-${burstTurn}`,
            model: 'deepseek-chat',
            choices: [
              {
                finish_reason: 'tool_calls',
                message: {
                  content: '',
                  tool_calls: Array.from({ length: 6 }, (_, k) => ({
                    id: `call_${burstTurn}_${k + 1}`,
                    function: { name: 'files__workspace__stats', arguments: '{}' },
                  })),
                },
              },
            ],
            usage: { prompt_tokens: 250, completion_tokens: 40, total_tokens: 290 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          id: 'cmpl-burst-final',
          model: 'deepseek-chat',
          choices: [{ finish_reason: 'stop', message: { content: '已完成目录统计收敛汇总。' } }],
          usage: { prompt_tokens: 400, completion_tokens: 25, total_tokens: 425 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const burstRes = await runLangGraphAgent({
      settings: {
        connectionId: 'primary',
        provider: 'deepseek',
        baseUrl: 'https://api.deepseek.com/v1',
        apiKey: 'sk-test',
        model: 'deepseek-chat',
        visualModel: 'deepseek-chat',
        reasoningModel: null,
        supportsVision: false,
        supportsReasoning: true,
        visualConnection: null,
        updatedAt: new Date().toISOString(),
      },
      role: 'chat',
      actorUserId: ACTOR_ID,
      maxSteps: 6,
      maxModelCalls: 6,
      messages: [{ role: 'user', content: '统计当前目录' }],
      activeContext: {
        appId: 'files.workspace',
        context: { type: 'files.folder', id: FILE_ID, label: '初设图纸目录' },
      },
      allowedOrigins: [],
      toolBroker: burstBroker,
      fetchImpl: burstFetch as unknown as typeof fetch,
    });

    // Narrow routed prompt stays well under 650 tokens (vs ~2,700+ for all 14 tools)!
    expect(firstTurnEstimatedTokens).toBeLessThan(650);
    // 18 tool calls requested, capped at default maxToolCalls=12 (<= 16 schema ceiling) and retained outputs <= 12
    expect(executedCount).toBe(12);
    expect(burstRes.steps.length).toBeLessThanOrEqual(16);
    expect(burstRes.outputs.length).toBeLessThanOrEqual(12);
    expect(burstRes.budgetTruncated).toBe(true);
    expect(AiAgentRunResponseSchema.safeParse(burstRes).success).toBe(true);
  });
});
