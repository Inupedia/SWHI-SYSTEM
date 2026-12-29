import {
  INTERNAL_BUSINESS_SESSION_HEADER,
  type AiActorProofHeaders,
} from '@swhi/service-kit';
import type { AiToolCatalogResponse } from '@swhi/system-contracts';
import { describe, expect, it } from 'vitest';
import { upsertAiAgent } from '../agents/store.js';
import { listAiAgentVersions } from '../agents/lifecycle.js';
import { buildAiApp } from '../app.js';
import { TurnConcurrencyLimiter } from '../orchestrator/concurrency-limiter.js';
import { createPlatformAiToolBrokerClient } from '../orchestrator/tool-broker-client.js';
import { getAiAppPolicy, updateAiAppPolicy } from '../policies/store.js';
import { upsertAiSkill } from '../skills/store.js';
import { createInMemoryAiDb, TEST_CONFIG } from './test-helpers.js';

describe('ADR-040 Hardening Reproductions: strict actorProof, atomic MCP budget & locked Skill snapshots', () => {
  const ACTOR_ID = '11111111-1111-4111-8111-111111111111';
  const BIZ_SESSION_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const RUNNER_TOKEN = 'runner-secret-token-0123456789abcdef';
  const BROKER_TOKEN = 'broker-secret-token-0123456789abcdef0123456789';

  const sampleCatalog: AiToolCatalogResponse = {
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

  it('binds actorProof server-side across DSH MCP tools/list & tools/call under strict broker auth, and surfaces 401/423 session errors explicitly', async () => {
    const db = createInMemoryAiDb();
    const basePolicy = await getAiAppPolicy(db, 'system.message');
    await updateAiAppPolicy(db, 'system.message', { ...basePolicy, enabled: true });

    let sessionLocked = false;
    const appBox: { current?: Awaited<ReturnType<typeof buildAiApp>> } = {};
    let mcpListedTools: Array<{ name: string }> = [];
    let mcpExecuteOk = false;
    let lockedListRpcError: { code: number; message: string } | undefined;

    const strictFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const headers = new Headers(init?.headers);

      // Simulated strict platform-api AI tool broker (requireInternalActorProof = true, strict AI_BROKER_TOKEN)
      if (url.startsWith('http://127.0.0.1:3001/api/v1/internal/ai-tools/')) {
        if (headers.get('authorization') !== `Bearer ${BROKER_TOKEN}`) {
          return new Response(
            JSON.stringify({ error: { code: 'UNAUTHORIZED_SERVICE', message: 'Invalid broker token' } }),
            { status: 401, headers: { 'Content-Type': 'application/json' } }
          );
        }
        const bizSession = headers.get(INTERNAL_BUSINESS_SESSION_HEADER);
        if (!bizSession) {
          return new Response(
            JSON.stringify({
              error: {
                code: 'MISSING_ACTOR_ASSERTION',
                message: 'Internal AI tool broker requires verified actor proof',
              },
            }),
            { status: 401, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (bizSession !== BIZ_SESSION_ID) {
          return new Response(
            JSON.stringify({
              error: { code: 'ACTOR_SESSION_INACTIVE', message: 'Session no longer active' },
            }),
            { status: 401, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (sessionLocked) {
          return new Response(
            JSON.stringify({
              error: { code: 'SESSION_LOCKED', message: 'Platform session is locked' },
            }),
            { status: 423, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (url.endsWith('/catalog')) {
          return new Response(JSON.stringify(sampleCatalog), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (url.endsWith('/execute')) {
          return new Response(
            JSON.stringify({
              ok: true,
              summary: '成功读取水工报告',
              clientActions: [],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
      }

      if (url === 'http://agent-runner.internal:3011/internal/agent-runner/turns') {
        const turnReq = JSON.parse(String(init?.body ?? '{}')) as {
          runId: string;
          mcpConnection: { mcpToken: string };
        };
        // Security check: raw actorProof MUST NEVER be leaked into runner payload!
        expect(JSON.stringify(turnReq)).not.toContain(BIZ_SESSION_ID);

        const activeApp = appBox.current!;
        const listRes = await activeApp.inject({
          method: 'POST',
          url: '/api/v1/internal/ai/mcp',
          headers: { Authorization: `Bearer ${turnReq.mcpConnection.mcpToken}` },
          payload: { jsonrpc: '2.0', id: 'list-1', method: 'tools/list' },
        });
        expect(listRes.statusCode).toBe(200);
        mcpListedTools = (listRes.json().result?.tools ?? []) as Array<{ name: string }>;

        const callRes = await activeApp.inject({
          method: 'POST',
          url: '/api/v1/internal/ai/mcp',
          headers: { Authorization: `Bearer ${turnReq.mcpConnection.mcpToken}` },
          payload: {
            jsonrpc: '2.0',
            id: 'call-1',
            method: 'tools/call',
            params: { name: 'files__workspace__read_document', arguments: { fileId: 'doc-1' } },
          },
        });
        expect(callRes.statusCode).toBe(200);
        const parsedPayload = callRes.json().result?.content?.[0]?.text
          ? (JSON.parse(callRes.json().result.content[0].text) as { ok?: boolean })
          : {};
        mcpExecuteOk = Boolean(parsedPayload.ok);

        // Now simulate user locking screen mid-turn -> tools/list MUST return explicit JSON-RPC error, NOT empty list!
        sessionLocked = true;
        const lockedListRes = await activeApp.inject({
          method: 'POST',
          url: '/api/v1/internal/ai/mcp',
          headers: { Authorization: `Bearer ${turnReq.mcpConnection.mcpToken}` },
          payload: { jsonrpc: '2.0', id: 'list-locked', method: 'tools/list' },
        });
        lockedListRpcError = lockedListRes.json().error;

        return new Response(
          JSON.stringify({
            runId: turnReq.runId,
            dshSessionId: 'dsh-sess-strict-1',
            finalResponse: '已完成校审。',
            finishReason: 'completed',
            warmHit: false,
            resumedFromDisk: false,
            elapsedMs: 30,
            skillsUsed: [],
            subagentSessions: [],
            toolCallCount: 1,
            usage: { modelCalls: 1, inputTokens: 100, outputTokens: 20, totalTokens: 120 },
            manifestSha256: 'sha-1',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      throw new Error(`Unexpected fetch URL: ${url}`);
    };

    const config = {
      ...TEST_CONFIG,
      brokerToken: BROKER_TOKEN,
      fallbackApiKey: 'sk-test-0123456789',
      internalPublicUrl: 'http://ai-api.internal:3006',
      agentRunnerUrl: 'http://agent-runner.internal:3011',
      agentRunnerToken: RUNNER_TOKEN,
    };
    const broker = createPlatformAiToolBrokerClient({
      platformApiInternalUrl: config.platformApiInternalUrl,
      internalToken: config.brokerToken,
      fetchImpl: strictFetch,
    });

    const app = await buildAiApp({
      pool: db,
      config,
      toolBroker: broker,
      fetchImpl: strictFetch,
      logger: false,
    });
    appBox.current = app;

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/ai/agent/run',
      headers: {
        Authorization: `Bearer ${config.internalToken}`,
        [INTERNAL_BUSINESS_SESSION_HEADER]: BIZ_SESSION_ID,
      },
      payload: {
        callerAppId: 'system.message',
        actorUserId: ACTOR_ID,
        actorLogin: 'alice',
        agentSlug: 'hydro-review-specialist',
        role: 'chat',
        messages: [{ role: 'user', content: '请读取水工初设报告' }],
      },
    });
    expect(res.statusCode).toBe(200);
    expect(mcpListedTools.map((t) => t.name)).toContain('files__workspace__read_document');
    expect(mcpExecuteOk).toBe(true);
    expect(lockedListRpcError?.message).toContain('SESSION_LOCKED');

    await app.close();
  });

  it('enforces maxToolCalls atomically under concurrent parallel MCP tools/call requests and reads locked v1 Skill reference after mid-run v2 upgrade', async () => {
    const db = createInMemoryAiDb();
    await db.query(
      `INSERT INTO ai_app_policies (
         app_id, label, description, enabled, allowed_roles,
         max_model_calls_per_task, max_tokens_per_task, soft_tokens_per_task,
         daily_token_limit, deadline_minutes, on_budget_exceeded
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      ['files.workspace', '文件中心', '', true, '["chat"]', 20, 500000, 0, 0, 5, 'fail']
    );

    // 1. Create org Skill v1 and org Agent mounting it
    await upsertAiSkill(
      db,
      undefined,
      {
        slug: 'custom-review-sop',
        name: '专项校审规程',
        description: '可演进校审规程',
        declaredTools: ['files.workspace.read_document'],
        instructionsMarkdown: '# 校审规程 v1',
        references: [{ path: 'checklist.md', content: 'V1_LOCKED_CHECKLIST_CONTENT' }],
        enabled: true,
      },
      { userId: 'u-admin', login: 'admin', isAdmin: true, targetScope: 'org' }
    );

    await upsertAiAgent(
      db,
      {
        slug: 'custom-reviewer',
        name: '专项校审助手',
        description: '挂载 custom-review-sop',
        category: 'engineering',
        role: 'chat',
        systemPrompt: '按规程校审',
        allowedAppIds: ['ai.workspace'],
        toolPolicy: 'allowlist',
        allowedToolIds: ['files.workspace.read_document'],
        skillSlugs: ['custom-review-sop'],
        allowedChildAgentSlugs: [],
        maxDelegationDepth: 0,
        deliverables: [],
        starters: [],
        enabled: true,
      },
      { actor: { userId: 'u-admin', login: 'admin', isAdmin: true, targetScope: 'org' } }
    );

    const receivedProofs: Array<AiActorProofHeaders | undefined> = [];
    const app = await buildAiApp({
      pool: db,
      config: TEST_CONFIG,
      toolBroker: {
        async fetchCatalog(_uid, _sig, opts) {
          receivedProofs.push(opts?.actorProof);
          return sampleCatalog;
        },
        async executeTool(params) {
          receivedProofs.push(params.actorProof);
          await new Promise((r) => setTimeout(r, 25));
          return { ok: true, summary: 'ok', clientActions: [] };
        },
      },
      logger: false,
    });

    // 2. Mint MCP run while Skill is at v1, with maxToolCalls = 2
    const createRunRes = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/ai/mcp/runs',
      headers: {
        authorization: `Bearer ${TEST_CONFIG.internalToken}`,
        [INTERNAL_BUSINESS_SESSION_HEADER]: BIZ_SESSION_ID,
      },
      payload: {
        actorUserId: ACTOR_ID,
        callerAppId: 'ai.workspace',
        agentSlug: 'custom-reviewer',
        hardCaps: {
          maxDelegationDepth: 1,
          maxParallelSubagents: 2,
          maxToolCalls: 2,
          maxMutationPlans: 1,
          maxEvidenceBytes: 16384,
        },
      },
    });
    expect(createRunRes.statusCode).toBe(201);
    const mcpToken = createRunRes.json().credentials.mcpToken as string;
    expect(createRunRes.json().lockedVersions.skillVersions['custom-review-sop']).toBe(1);

    // 3. Admin upgrades custom-review-sop to v2 mid-run!
    const v2 = await upsertAiSkill(
      db,
      undefined,
      {
        slug: 'custom-review-sop',
        name: '专项校审规程',
        description: '可演进校审规程',
        declaredTools: ['files.workspace.read_document'],
        instructionsMarkdown: '# 校审规程 v2',
        references: [{ path: 'checklist.md', content: 'V2_MUTATED_CHECKLIST_CONTENT' }],
        enabled: true,
      },
      { userId: 'u-admin', login: 'admin', isAdmin: true, targetScope: 'org' }
    );
    expect(v2.currentVersion).toBe(2);

    // 4. MCP read_skill_reference MUST still return V1_LOCKED_CHECKLIST_CONTENT! (consumes 1st toolCall)
    const refRes = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/ai/mcp',
      headers: { authorization: `Bearer ${mcpToken}` },
      payload: {
        jsonrpc: '2.0',
        id: 'ref-1',
        method: 'tools/call',
        params: {
          name: 'read_skill_reference',
          arguments: { slug: 'custom-review-sop', path: 'checklist.md' },
        },
      },
    });
    expect(refRes.statusCode).toBe(200);
    expect(refRes.json().result.content[0].text).toBe('V1_LOCKED_CHECKLIST_CONTENT');

    // 5. Only 1 toolCall remains in maxToolCalls=2 budget! Fire TWO concurrent tools/call -> exactly ONE must succeed and ONE must fail with MAX_TOOL_CALLS_EXCEEDED!
    const [p1, p2] = await Promise.all([
      app.inject({
        method: 'POST',
        url: '/api/v1/internal/ai/mcp',
        headers: { authorization: `Bearer ${mcpToken}` },
        payload: {
          jsonrpc: '2.0',
          id: 'race-1',
          method: 'tools/call',
          params: { name: 'files__workspace__read_document', arguments: { fileId: 'd1' } },
        },
      }),
      app.inject({
        method: 'POST',
        url: '/api/v1/internal/ai/mcp',
        headers: { authorization: `Bearer ${mcpToken}` },
        payload: {
          jsonrpc: '2.0',
          id: 'race-2',
          method: 'tools/call',
          params: { name: 'files__workspace__read_document', arguments: { fileId: 'd2' } },
        },
      }),
    ]);

    const outcomes = [p1.json(), p2.json()];
    const succeededCount = outcomes.filter((o) => o.result && !o.error).length;
    const cappedCount = outcomes.filter((o) =>
      String(o.error?.message ?? '').includes('MAX_TOOL_CALLS_EXCEEDED')
    ).length;
    expect(succeededCount).toBe(1);
    expect(cappedCount).toBe(1);

    // 6. Live governance revocation: admin disables `custom-review-sop` mid-run -> read_skill_reference MUST immediately reject with SKILL_REFERENCE_NOT_AUTHORIZED!
    await upsertAiSkill(
      db,
      undefined,
      {
        slug: 'custom-review-sop',
        name: '专项校审规程',
        description: '可演进校审规程',
        declaredTools: ['files.workspace.read_document'],
        instructionsMarkdown: '# 校审规程 v3 停用',
        references: [{ path: 'checklist.md', content: 'V3_DISABLED_CHECKLIST' }],
        enabled: false,
      },
      { userId: 'u-admin', login: 'admin', isAdmin: true, targetScope: 'org' }
    );
    const disabledRefRes = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/ai/mcp',
      headers: { authorization: `Bearer ${mcpToken}` },
      payload: {
        jsonrpc: '2.0',
        id: 'ref-disabled',
        method: 'tools/call',
        params: {
          name: 'read_skill_reference',
          arguments: { slug: 'custom-review-sop', path: 'checklist.md' },
        },
      },
    });
    expect(disabledRefRes.statusCode).toBe(200);
    expect(String(disabledRefRes.json().error?.message ?? '')).toContain(
      'SKILL_REFERENCE_NOT_AUTHORIZED'
    );

    await app.close();
  });

  it('bounds concurrent turn execution with FIFO queuing, abort cancellation & queue timeout', async () => {
    const limiter = new TurnConcurrencyLimiter({
      maxConcurrentTurns: 2,
      maxQueuedTurns: 4,
      queueTimeoutMs: 60,
    });

    const r1 = await limiter.acquire();
    const r2 = await limiter.acquire();
    expect(limiter.stats()).toEqual({ activeTurns: 2, queuedTurns: 0, maxConcurrentTurns: 2 });

    let thirdAcquired = false;
    const thirdPromise = limiter.acquire().then((rel) => {
      thirdAcquired = true;
      return rel;
    });
    expect(limiter.stats().queuedTurns).toBe(1);

    // Aborting a queued turn immediately cleans it from queue without leaking activeTurns
    const ac = new AbortController();
    const abortedPromise = limiter.acquire(ac.signal);
    expect(limiter.stats().queuedTurns).toBe(2);
    ac.abort();
    await expect(abortedPromise).rejects.toMatchObject({ code: 'CLIENT_ABORTED' });
    expect(limiter.stats().queuedTurns).toBe(1);

    // Releasing r1 wakes thirdPromise in FIFO order
    r1();
    const r3 = await thirdPromise;
    expect(thirdAcquired).toBe(true);
    expect(limiter.stats()).toEqual({ activeTurns: 2, queuedTurns: 0, maxConcurrentTurns: 2 });

    // When both slots stay busy past queueTimeoutMs, next waiter fails with RUNNER_QUEUE_TIMEOUT
    await expect(limiter.acquire()).rejects.toMatchObject({ code: 'RUNNER_QUEUE_TIMEOUT' });

    r2();
    r3();
    expect(limiter.stats().activeTurns).toBe(0);
  });

  it('executes ephemeral unsaved agent draft trial (draft:<sha256>) with full diagnostics and zero version snapshot spam', async () => {
    const db = createInMemoryAiDb();
    await db.query(
      `INSERT INTO ai_app_policies (
         app_id, label, description, enabled, allowed_roles,
         max_model_calls_per_task, max_tokens_per_task, soft_tokens_per_task,
         daily_token_limit, deadline_minutes, on_budget_exceeded
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      ['files.workspace', '文件中心', '', true, '["chat"]', 20, 500000, 0, 0, 5, 'fail']
    );

    // Save v1 personal agent for Alice
    await upsertAiAgent(
      db,
      {
        slug: 'alice-draft-bot',
        name: '张工校审草稿助手',
        description: '初始 v1',
        category: 'engineering',
        role: 'chat',
        systemPrompt: '你是初始 v1 提示词',
        allowedAppIds: ['ai.workspace'],
        toolPolicy: 'allowlist',
        allowedToolIds: ['files.workspace.read_document'],
        skillSlugs: ['workspace-archive-planner'],
        allowedChildAgentSlugs: [],
        maxDelegationDepth: 0,
        deliverables: [],
        starters: [],
        enabled: true,
      },
      { actor: { userId: ACTOR_ID, login: 'alice', isAdmin: false, targetScope: 'personal' } }
    );
    expect(await listAiAgentVersions(db, 'alice-draft-bot')).toHaveLength(1);

    let llmStep = 0;
    const fakeFetch: typeof fetch = async () => {
      llmStep += 1;
      if (llmStep === 1) {
        return new Response(
          JSON.stringify({
            id: 'trial-1',
            model: 'deepseek-chat',
            choices: [
              {
                finish_reason: 'tool_calls',
                message: {
                  role: 'assistant',
                  content: '',
                  tool_calls: [
                    {
                      id: 'tc-sk',
                      type: 'function',
                      function: {
                        name: 'swhi__load_skill',
                        arguments: JSON.stringify({ slug: 'workspace-archive-planner' }),
                      },
                    },
                    {
                      id: 'tc-doc',
                      type: 'function',
                      function: {
                        name: 'files__workspace__read_document',
                        arguments: JSON.stringify({ fileId: 'doc-trial-1' }),
                      },
                    },
                  ],
                },
              },
            ],
            usage: { prompt_tokens: 80, completion_tokens: 25, total_tokens: 105 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          id: 'trial-2',
          model: 'deepseek-chat',
          choices: [
            { finish_reason: 'stop', message: { role: 'assistant', content: '草稿试运行核查完毕。' } },
          ],
          usage: { prompt_tokens: 120, completion_tokens: 30, total_tokens: 150 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    let brokerSessionLocked = false;
    const app = await buildAiApp({
      pool: db,
      config: { ...TEST_CONFIG, fallbackApiKey: 'sk-trial-0123456789' },
      fetchImpl: fakeFetch,
      logger: false,
      toolBroker: {
        async fetchCatalog() {
          if (brokerSessionLocked) {
            return {
              actor: sampleCatalog.actor,
              tools: [],
              brokerError: {
                statusCode: 423,
                code: 'SESSION_LOCKED',
                message: 'Platform session is locked',
              },
            };
          }
          return {
            ...sampleCatalog,
            tools: [
              ...sampleCatalog.tools,
              {
                appId: 'files.workspace',
                appName: '文件中心',
                tool: {
                  id: 'files.workspace.organize',
                  title: '归档整理',
                  description: '移动归档文件',
                  kind: 'mutation',
                  executionTarget: 'backend',
                  resultRenderer: 'mutation-plan',
                  inputSchema: { properties: {}, required: [] },
                },
              },
            ],
          };
        },
        async executeTool() {
          return { ok: true, summary: '已读取试运行文档', clientActions: [] };
        },
      },
      platformClient: {
        async redeemLaunchTicket() {
          return {
            verified: true,
            user: { id: ACTOR_ID, login: 'alice', displayName: '张工', roles: ['designer'] },
            appId: 'ai.workspace',
            audienceOrigin: TEST_CONFIG.audienceOrigin,
            grantedCapabilities: ['session:summary'],
            grantedPermissions: ['files:read'],
            businessSessionId: BIZ_SESSION_ID,
            sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString(),
          };
        },
        async checkBusinessSessionStatus() {
          return { status: 'active' as const, expiresAt: new Date(Date.now() + 3_600_000).toISOString() };
        },
      },
    });

    const ex = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/auth/exchange',
      headers: { origin: TEST_CONFIG.audienceOrigin },
      payload: { ticket: 'ticket-alice-trial-001' },
    });
    const rawCookie = (Array.isArray(ex.headers['set-cookie']) ? ex.headers['set-cookie'][0] : ex.headers['set-cookie'])!.split(';')[0]!;
    const authHeaders = {
      origin: TEST_CONFIG.audienceOrigin,
      cookie: rawCookie,
      'x-csrf-token': ex.json().csrfToken as string,
    };

    const trialRes = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/agents/trial-run',
      headers: authHeaders,
      payload: {
        prompt: '请测试未保存草稿规程',
        draft: {
          slug: 'alice-draft-bot',
          name: '张工校审草稿助手',
          description: '未保存修改草稿',
          category: 'engineering',
          role: 'chat',
          scope: 'personal',
          publishStatus: 'draft',
          systemPrompt: '你是修改后的未保存草稿提示词 UNSAVED_DRAFT_PROMPT',
          allowedAppIds: ['ai.workspace'],
          toolPolicy: 'allowlist',
          allowedToolIds: ['files.workspace.read_document'],
          skillSlugs: ['workspace-archive-planner'],
        },
      },
    });
    expect(trialRes.statusCode).toBe(200);
    const body = trialRes.json();
    expect(body.diagnostics.isUnsavedDraft).toBe(true);
    expect(body.diagnostics.versionTag).toMatch(/^draft:[0-9a-f]{12}$/);
    expect(body.diagnostics.savedVersion).toBe(1);
    expect(body.diagnostics.activatedSkillSlugs).toEqual(['workspace-archive-planner']);
    expect(body.diagnostics.calledToolIds).toEqual(['files.workspace.read_document']);
    // workspace-archive-planner declares files.workspace.organize, which is outside allowlist -> explicitly reported!
    expect(body.diagnostics.blockedSkillTools.map((b: { toolId: string }) => b.toolId)).toContain(
      'files.workspace.organize'
    );

    // Zero version history pollution: ai_agent_versions STILL has only v1!
    expect(await listAiAgentVersions(db, 'alice-draft-bot')).toHaveLength(1);

    // Verify 423 SESSION_LOCKED propagates HTTP 423 (not coerced to 401) on public tool catalog endpoint!
    brokerSessionLocked = true;
    const lockedToolsRes = await app.inject({
      method: 'GET',
      url: '/api/v1/ai/tools',
      headers: { cookie: rawCookie },
    });
    expect(lockedToolsRes.statusCode).toBe(423);
    expect(lockedToolsRes.json().error.code).toBe('SESSION_LOCKED');

    await app.close();
  });
});
