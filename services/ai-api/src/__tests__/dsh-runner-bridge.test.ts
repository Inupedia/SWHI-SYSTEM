import type { AiAgentStreamEvent, AiToolCatalogResponse } from '@swhi/system-contracts';
import { describe, expect, it } from 'vitest';
import { buildAiApp } from '../app.js';
import type { AiToolBrokerAdapter } from '../orchestrator/tool-broker-client.js';
import { getAiAppPolicy, updateAiAppPolicy } from '../policies/store.js';
import { createInMemoryAiDb, TEST_CONFIG } from './test-helpers.js';

describe('ADR-040 Phase 2 DSH runner bridge, short-token proxy SSE & single-ledger accounting', () => {
  const ACTOR_ID = '11111111-1111-4111-8111-111111111111';
  const FILE_ID = '22222222-2222-4222-8222-222222222222';
  const RUNNER_TOKEN = 'runner-secret-token-0123456789abcdef';

  it('streams reasoning & text deltas via swhi_mdl_ proxy, reconciles 5,000-char MCP evidence via swhi_mcp_, rejects purpose mismatch, and records usage ONCE', async () => {
    const MARKER = 'UNIQUE_MARKER_4000_渗流坡降复核0.38';
    const report5k = `${'水工建筑物初设章节正文。'.repeat(350).slice(0, 4000)}${MARKER}${'尾部段落。'.repeat(200)}`.slice(
      0,
      5000
    );

    const db = createInMemoryAiDb();
    const basePolicy = await getAiAppPolicy(db, 'system.message');
    await updateAiAppPolicy(db, 'system.message', {
      enabled: true,
      allowedRoles: basePolicy.allowedRoles,
      maxModelCallsPerTask: basePolicy.maxModelCallsPerTask,
      maxTokensPerTask: basePolicy.maxTokensPerTask,
      softTokensPerTask: basePolicy.softTokensPerTask,
      dailyTokenLimit: basePolicy.dailyTokenLimit,
      deadlineMinutes: basePolicy.deadlineMinutes,
      onBudgetExceeded: basePolicy.onBudgetExceeded,
    });

    const broker: AiToolBrokerAdapter = {
      async fetchCatalog(): Promise<AiToolCatalogResponse> {
        return {
          actor: { userId: ACTOR_ID, login: 'alice', displayName: '张工', roles: ['designer'] },
          tools: [
            {
              appId: 'files.workspace',
              appName: '文件中心',
              tool: {
                id: 'files.workspace.read_document',
                title: '提取报告正文',
                description: '读取指定版本水工报告全文',
                kind: 'query',
                executionTarget: 'backend',
                resultRenderer: 'markdown',
                inputSchema: {
                  properties: { fileId: { type: 'string', description: '文件 ID' } },
                  required: [],
                },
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
            markdown: `> 读取完整性：**全量完整读取**\n\n${report5k}`,
          },
          evidence: [
            {
              evidenceId: `doc:${FILE_ID}:v3:0`,
              sourceType: 'file_document',
              sourceId: FILE_ID,
              title: '初步设计报告.docx (V3)',
              versionId: 'v3',
              versionLabel: 'V3',
              content: report5k,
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
          clientActions: [],
        };
      },
    };

    const config = {
      ...TEST_CONFIG,
      fallbackApiKey: 'sk-test-fallback-key-0123456789',
      internalPublicUrl: 'http://ai-api.internal:3006',
      agentRunnerUrl: 'http://agent-runner.internal:3011',
      agentRunnerToken: RUNNER_TOKEN,
    };

    let sawMarkerAtRunner = false;
    let purposeMismatchStatus = 0;
    const appBox: { current?: Awaited<ReturnType<typeof buildAiApp>> } = {};

    const customFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

      if (url.endsWith('/chat/completions') && !url.includes('ai-api.internal')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          messages?: Array<{ role: string; content: string }>;
        };
        const hasToolMsg = (body.messages ?? []).some((m) => m.role === 'tool');
        if (hasToolMsg) {
          sawMarkerAtRunner = JSON.stringify(body.messages).includes(MARKER);
        }
        const sse = [
          `data: ${JSON.stringify({
            id: 'cmpl-stream-1',
            choices: [{ index: 0, delta: { reasoning_content: '正在核对第4000字渗流参数...' }, finish_reason: null }],
          })}\n\n`,
          `data: ${JSON.stringify({
            id: 'cmpl-stream-1',
            choices: [{ index: 0, delta: { content: '经校审全文，渗流逸出坡降为 0.38。' }, finish_reason: 'stop' }],
            usage: { prompt_tokens: 920, completion_tokens: 45, total_tokens: 965 },
          })}\n\n`,
          'data: [DONE]\n\n',
        ].join('');
        return new Response(sse, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        });
      }

      if (url === 'http://agent-runner.internal:3011/internal/agent-runner/turns') {
        const turnReq = JSON.parse(String(init?.body ?? '{}')) as {
          runId: string;
          modelConnection: { modelToken: string; model: string };
          mcpConnection: { mcpToken: string };
        };

        const activeApp = appBox.current!;
        const mismatch = await activeApp.inject({
          method: 'POST',
          url: '/api/v1/internal/ai/proxy/v1/chat/completions',
          headers: { Authorization: `Bearer ${turnReq.mcpConnection.mcpToken}` },
          payload: { model: turnReq.modelConnection.model, messages: [{ role: 'user', content: 'hi' }] },
        });
        purposeMismatchStatus = mismatch.statusCode;

        const getMcp = await activeApp.inject({
          method: 'GET',
          url: '/api/v1/internal/ai/mcp',
        });
        expect(getMcp.statusCode).toBe(405);

        const mcpCall = await activeApp.inject({
          method: 'POST',
          url: '/api/v1/internal/ai/mcp',
          headers: { Authorization: `Bearer ${turnReq.mcpConnection.mcpToken}` },
          payload: {
            jsonrpc: '2.0',
            id: 'mcp-tc-1',
            method: 'tools/call',
            params: {
              name: 'files__workspace__read_document',
              arguments: { fileId: FILE_ID },
            },
          },
        });
        expect(mcpCall.statusCode).toBe(200);
        const toolResultText = mcpCall.json().result.content[0].text as string;

        const llmProxyRes = await activeApp.inject({
          method: 'POST',
          url: '/api/v1/internal/ai/proxy/v1/chat/completions',
          headers: { Authorization: `Bearer ${turnReq.modelConnection.modelToken}` },
          payload: {
            model: turnReq.modelConnection.model,
            stream: true,
            messages: [
              { role: 'user', content: '校审水工报告' },
              { role: 'tool', content: toolResultText },
            ],
          },
        });
        expect(llmProxyRes.statusCode).toBe(200);

        return new Response(
          JSON.stringify({
            runId: turnReq.runId,
            dshSessionId: 'dsh-sess-warm-001',
            finalResponse: '经校审全文，渗流逸出坡降为 0.38。',
            finishReason: 'completed',
            warmHit: false,
            resumedFromDisk: false,
            elapsedMs: 42,
            skillsUsed: ['hydro-technical-review'],
            subagentSessions: [],
            toolCallCount: 1,
            usage: { modelCalls: 1, inputTokens: 920, outputTokens: 45, totalTokens: 965 },
            manifestSha256: 'abc123',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url === 'http://agent-runner.internal:3011/health/ready') {
        return new Response(JSON.stringify({ status: 'ok' }), { status: 200 });
      }

      throw new Error(`Unexpected fetch URL in test: ${url}`);
    };

    const appRef = await buildAiApp({
      pool: db,
      config,
      toolBroker: broker,
      fetchImpl: customFetch,
      logger: false,
    });
    appBox.current = appRef;

    const streamRes = await appRef.inject({
      method: 'POST',
      url: '/api/v1/internal/ai/agent/stream',
      headers: {
        Authorization: `Bearer ${config.internalToken}`,
      },
      payload: {
        callerAppId: 'system.message',
        actorUserId: ACTOR_ID,
        actorLogin: 'alice',
        agentSlug: 'hydro-review-specialist',
        correlationId: 'conv-1v1-alice',
        role: 'reasoning',
        messages: [{ role: 'user', content: '请按校审规程复核初步设计报告' }],
      },
    });
    expect(streamRes.statusCode).toBe(200);

    const events: AiAgentStreamEvent[] = streamRes.body
      .split('\n\n')
      .map((chunk) => chunk.trim())
      .filter((line) => line.startsWith('data:'))
      .map((line) => JSON.parse(line.slice(5).trim()) as AiAgentStreamEvent);

    expect(purposeMismatchStatus).toBe(403);
    expect(sawMarkerAtRunner).toBe(true);
    expect(events.some((e) => e.type === 'reasoning.delta')).toBe(true);
    expect(events.some((e) => e.type === 'text.delta')).toBe(true);
    expect(events.some((e) => e.type === 'tool.start')).toBe(true);
    expect(events.some((e) => e.type === 'tool.result')).toBe(true);

    const doneEvent = events.find((e) => e.type === 'done');
    expect(doneEvent?.type).toBe('done');
    if (doneEvent?.type === 'done') {
      expect(doneEvent.response.steps.map((s) => s.toolId)).toEqual([
        'ai.workspace.load_skill',
        'files.workspace.read_document',
      ]);
      expect(doneEvent.response.evidence?.[0]?.coverage).toMatchObject({
        total: 5000,
        deliveredToModel: 5000,
        complete: true,
      });
      expect(doneEvent.response.usage.totalTokens).toBe(965);
    }

    const ledgerRes = await db.query<{ total_tokens: number }>(
      `SELECT total_tokens FROM ai_usage_ledger WHERE caller_app_id = $1`,
      ['system.message']
    );
    expect(ledgerRes.rows).toHaveLength(1);
    expect(Number(ledgerRes.rows[0]?.total_tokens)).toBe(965);

    await appRef.close();
  });
});
