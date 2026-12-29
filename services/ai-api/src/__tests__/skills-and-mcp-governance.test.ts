import { mkdtempSync, existsSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AiToolCatalogResponse } from '@swhi/system-contracts';
import { afterEach, describe, expect, it } from 'vitest';
import { buildAiApp } from '../app.js';
import type { AiToolBrokerAdapter } from '../orchestrator/tool-broker-client.js';
import { runLangGraphAgent } from '../orchestrator/agent-graph.js';
import { getAiSkillBySlug } from '../skills/store.js';
import { createInMemoryAiDb, TEST_CONFIG } from './test-helpers.js';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

function createMockToolBroker(): AiToolBrokerAdapter {
  const catalog: AiToolCatalogResponse = {
    actor: {
      userId: 'u-alice',
      login: 'alice',
      displayName: '张工',
      roles: ['designer'],
    },
    tools: [
      {
        appId: 'files.workspace',
        appName: '文件中心',
        tool: {
          id: 'files.workspace.read_document',
          title: '读取报告正文',
          description: '提取技术报告章节全文',
          kind: 'query',
          executionTarget: 'backend',
          resultRenderer: 'markdown',
          inputSchema: {
            properties: {
              fileId: { type: 'string', description: '文件 ID' },
            },
            required: ['fileId'],
          },
        },
      },
      {
        appId: 'files.workspace',
        appName: '文件中心',
        tool: {
          id: 'files.workspace.organize',
          title: '目录归档整理方案',
          description: '生成目录归档二阶段确认方案',
          kind: 'mutation',
          executionTarget: 'backend',
          resultRenderer: 'mutation-plan',
          inputSchema: {
            properties: {
              folderId: { type: 'string', description: '目录 ID' },
            },
            required: [],
          },
        },
      },
      {
        appId: 'production.management',
        appName: '生产管理',
        tool: {
          id: 'production.management.tasks_query',
          title: '查询项目任务',
          description: '查询项目任务与节点',
          kind: 'query',
          executionTarget: 'backend',
          resultRenderer: 'resource-list',
          inputSchema: { properties: {}, required: [] },
        },
      },
    ],
  };

  return {
    async fetchCatalog(actorUserId: string) {
      if (actorUserId === 'u-revoked') {
        return {
          actor: { userId: 'u-revoked', login: 'revoked', roles: [] },
          tools: [],
        };
      }
      return catalog;
    },
    async executeTool(params) {
      if (params.toolId === 'files.workspace.organize') {
        return {
          ok: true,
          summary: '已生成目录归档二阶段确认单',
          clientActions: [],
          output: {
            renderer: 'mutation-plan',
            title: '归档预览方案',
            summary: '待移动 4 份文件',
            appId: 'files.workspace',
            toolId: 'files.workspace.organize',
            planToken: 'plan_tok_test_01',
            confirmLabel: '确认归档',
            riskTone: 'warning',
            totalAffected: 1,
            changes: [
              {
                action: '移动',
                sourceLabel: '初设水工报告.docx',
                targetLabel: '/报告',
              },
            ],
          },
        };
      }
      return {
        ok: true,
        summary: `已读取文档 ${String(params.input.fileId ?? 'doc-1')}`,
        clientActions: [],
        output: {
          renderer: 'markdown',
          title: '文档摘录',
          markdown: '设计洪水位 185.4m，坝基允许渗流坡降 0.38。',
        },
      };
    },
  };
}

describe('ADR-040 Phase 1: Native SKILL.md, Two-Tier Governance, Permission Preview & Internal MCP Bridge', () => {
  it('loads file-backed built-in Skills & Agents, enforces two-tier personal/org isolation, immutable version rollback, SKILL.md import/export, promotion, permission preview, and internal MCP bridge', async () => {
    const defDir = mkdtempSync(path.join(os.tmpdir(), 'swhi-ai-defs-'));
    tempDirs.push(defDir);
    const db = createInMemoryAiDb();

    // Seed enabled policies for files.workspace & ai.workspace
    await db.query(
      `INSERT INTO ai_app_policies (
         app_id, label, description, enabled, allowed_roles,
         max_model_calls_per_task, max_tokens_per_task, soft_tokens_per_task,
         daily_token_limit, deadline_minutes, on_budget_exceeded
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      ['files.workspace', '文件中心', '', true, '["chat","reasoning"]', 20, 500000, 0, 0, 5, 'fail']
    );
    await db.query(
      `INSERT INTO ai_app_policies (
         app_id, label, description, enabled, allowed_roles,
         max_model_calls_per_task, max_tokens_per_task, soft_tokens_per_task,
         daily_token_limit, deadline_minutes, on_budget_exceeded
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      ['production.management', '生产管理', '', false, '["chat"]', 20, 500000, 0, 0, 5, 'fail']
    );

    const app = await buildAiApp({
      pool: db,
      config: { ...TEST_CONFIG, definitionsStorageDir: defDir },
      toolBroker: createMockToolBroker(),
      logger: false,
      platformClient: {
        async redeemLaunchTicket(ticket: string) {
          if (ticket === 'ticket-admin-0123456789') {
            return {
              verified: true,
              user: { id: 'u-admin', login: 'admin', displayName: '管理员', roles: ['admin'] },
              appId: 'ai.workspace',
              audienceOrigin: TEST_CONFIG.audienceOrigin,
              grantedCapabilities: ['session:summary'],
              grantedPermissions: ['*'],
              businessSessionId: 'bs-admin',
              sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString(),
            };
          }
          if (ticket === 'ticket-alice-0123456789') {
            return {
              verified: true,
              user: { id: 'u-alice', login: 'alice', displayName: '张工', roles: ['designer'] },
              appId: 'ai.workspace',
              audienceOrigin: TEST_CONFIG.audienceOrigin,
              grantedCapabilities: ['session:summary'],
              grantedPermissions: ['files:read'],
              businessSessionId: 'bs-alice',
              sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString(),
            };
          }
          if (ticket === 'ticket-bob-012345678900') {
            return {
              verified: true,
              user: { id: 'u-bob', login: 'bob', displayName: '李工', roles: ['designer'] },
              appId: 'ai.workspace',
              audienceOrigin: TEST_CONFIG.audienceOrigin,
              grantedCapabilities: ['session:summary'],
              grantedPermissions: ['files:read'],
              businessSessionId: 'bs-bob',
              sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString(),
            };
          }
          return null;
        },
        async checkBusinessSessionStatus() {
          return { status: 'active' as const, expiresAt: new Date(Date.now() + 3_600_000).toISOString() };
        },
      },
    });
    await app.ready();

    // Ensure no /internal/ route leaked into OpenAPI
    const spec = app.swagger() as { paths?: Record<string, unknown> };
    expect(Object.keys(spec.paths ?? {}).some((p) => p.includes('/internal/'))).toBe(false);

    const loginAs = async (ticket: string) => {
      const ex = await app.inject({
        method: 'POST',
        url: '/api/v1/ai/auth/exchange',
        headers: { origin: TEST_CONFIG.audienceOrigin },
        payload: { ticket },
      });
      expect(ex.statusCode).toBe(200);
      const cookie = ex.headers['set-cookie'];
      const rawCookie = (Array.isArray(cookie) ? cookie[0] : cookie)!.split(';')[0]!;
      return {
        origin: TEST_CONFIG.audienceOrigin,
        cookie: rawCookie,
        'x-csrf-token': ex.json().csrfToken as string,
      };
    };

    const adminHeaders = await loginAs('ticket-admin-0123456789');
    const aliceHeaders = await loginAs('ticket-alice-0123456789');
    const bobHeaders = await loginAs('ticket-bob-012345678900');

    // 1. Built-in Skills & Agents load from disk and reject content mutation
    const skillsRes = await app.inject({
      method: 'GET',
      url: '/api/v1/ai/skills',
      headers: { cookie: aliceHeaders.cookie },
    });
    expect(skillsRes.statusCode).toBe(200);
    const builtinSlugs = (skillsRes.json().items as Array<{ slug: string }>).map((s) => s.slug);
    expect(builtinSlugs).toContain('hydro-technical-review');
    expect(builtinSlugs).toContain('workspace-archive-planner');

    const hydroDetail = await app.inject({
      method: 'GET',
      url: '/api/v1/ai/skills/hydro-technical-review',
      headers: { cookie: aliceHeaders.cookie },
    });
    expect(hydroDetail.statusCode).toBe(200);
    expect(hydroDetail.json().references[0].path).toBe('sl319-review-checklist.md');

    const mutateBuiltinRes = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/admin/skills',
      headers: adminHeaders,
      payload: {
        slug: 'hydro-technical-review',
        name: '篡改内置',
        description: '不允许直接覆盖内置文件',
        declaredTools: [],
        instructionsMarkdown: '# Hacked',
        references: [],
        enabled: true,
      },
    });
    expect(mutateBuiltinRes.statusCode).toBe(400);

    // 2. Alice imports a personal SKILL.md -> updates to v2 -> rolls back to v1 (v3) -> exports SKILL.md
    const importRes = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/my/skills/import',
      headers: aliceHeaders,
      payload: {
        skillMarkdown: [
          '---',
          'name: "alice-seepage-sop"',
          'title: "张工渗流专项复核"',
          'description: "个人渗流坡降复核规程"',
          'allowed-tools: "files.workspace.read_document files.workspace.organize"',
          '---',
          '',
          '# 张工渗流复核 v1',
          '步骤 V1_ANCHOR：核对逸出坡降 <= 0.38。',
        ].join('\n'),
        references: [{ path: 'private-note.md', content: '张工个人试验参数表' }],
      },
    });
    expect(importRes.statusCode).toBe(200);
    expect(importRes.json().scope).toBe('personal');
    expect(importRes.json().currentVersion).toBe(1);
    expect(existsSync(path.join(defDir, 'skills/personal/alice-seepage-sop/v1/SKILL.md'))).toBe(true);

    // Bob cannot read Alice's personal Skill
    const bobReadAliceSkill = await app.inject({
      method: 'GET',
      url: '/api/v1/ai/skills/alice-seepage-sop',
      headers: { cookie: bobHeaders.cookie },
    });
    expect(bobReadAliceSkill.statusCode).toBe(404);

    // Alice updates to v2, then rolls back to v1 -> produces immutable v3 restoring V1_ANCHOR
    const v2Res = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/my/skills',
      headers: aliceHeaders,
      payload: {
        slug: 'alice-seepage-sop',
        name: '张工渗流专项复核',
        description: '个人渗流坡降复核规程',
        declaredTools: ['files.workspace.read_document', 'files.workspace.organize'],
        instructionsMarkdown: '# 张工渗流复核 v2\n步骤 V2_MUTATED',
        references: [{ path: 'private-note.md', content: '张工个人试验参数表' }],
        enabled: true,
      },
    });
    expect(v2Res.json().currentVersion).toBe(2);

    const rollbackRes = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/my/skills/alice-seepage-sop/rollback',
      headers: aliceHeaders,
      payload: { targetVersion: 1 },
    });
    expect(rollbackRes.statusCode).toBe(200);
    expect(rollbackRes.json().currentVersion).toBe(3);
    expect(rollbackRes.json().instructionsMarkdown).toContain('V1_ANCHOR');

    const exportRes = await app.inject({
      method: 'GET',
      url: '/api/v1/ai/skills/alice-seepage-sop/export',
      headers: { cookie: aliceHeaders.cookie },
    });
    expect(exportRes.statusCode).toBe(200);
    expect(exportRes.json().skillMarkdown).toContain('allowed-tools:');

    // 3. Org agent CANNOT mount Alice's unpromoted personal Skill (prevents private leakage!)
    const badOrgAgent = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/admin/agents',
      headers: adminHeaders,
      payload: {
        slug: 'org-seepage-bot',
        name: '组织渗流助手',
        description: '试图挂载个人 Skill',
        category: 'engineering',
        role: 'chat',
        systemPrompt: '系统提示词',
        allowedAppIds: ['ai.workspace', 'system.message'],
        toolPolicy: 'allowlist',
        allowedToolIds: ['files.workspace.read_document'],
        skillSlugs: ['alice-seepage-sop'],
        enabled: true,
      },
    });
    expect(badOrgAgent.statusCode).toBe(400);

    // Alice CAN create a personal agent mounting her personal skill, but shared group chat CANNOT see it!
    const alicePersonalAgent = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/my/agents',
      headers: aliceHeaders,
      payload: {
        slug: 'alice-private-reviewer',
        name: '张工私人校审员',
        description: '仅本人可见',
        category: 'engineering',
        role: 'chat',
        systemPrompt: '你是张工私人校审员',
        allowedAppIds: ['ai.workspace', 'system.message'],
        toolPolicy: 'allowlist',
        allowedToolIds: ['files.workspace.read_document'],
        skillSlugs: ['alice-seepage-sop'],
        enabled: true,
      },
    });
    expect(alicePersonalAgent.statusCode).toBe(200);
    expect(alicePersonalAgent.json().scope).toBe('personal');

    const groupAgentsRes = await app.inject({
      method: 'GET',
      url: '/api/v1/internal/ai/agents?callerAppId=system.message&audienceMode=shared',
      headers: { authorization: `Bearer ${TEST_CONFIG.internalToken}` },
    });
    expect(groupAgentsRes.statusCode).toBe(200);
    const groupSlugs = (groupAgentsRes.json().items as Array<{ slug: string }>).map((a) => a.slug);
    expect(groupSlugs).not.toContain('alice-private-reviewer');
    expect(groupSlugs).toContain('hydro-review-specialist');

    // 4. Effective Permission Preview explicitly flags blocked Skill tools & disabled app policies
    const previewRes = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/agents/preview-permissions',
      headers: aliceHeaders,
      payload: {
        scope: 'personal',
        publishStatus: 'draft',
        allowedAppIds: ['ai.workspace', 'files.workspace', 'production.management'],
        toolPolicy: 'allowlist',
        allowedToolIds: ['files.workspace.read_document', 'production.management.tasks_query'],
        skillSlugs: ['alice-seepage-sop'],
        audienceMode: 'private',
      },
    });
    expect(previewRes.statusCode).toBe(200);
    const preview = previewRes.json();
    expect(preview.authorizationCeilingToolIds).toEqual(['files.workspace.read_document']);
    expect(preview.disabledRequestedAppIds).toContain('production.management');
    expect(preview.skillActivatedToolIds).toEqual(['files.workspace.read_document']);
    expect(preview.blockedSkillTools).toHaveLength(1);
    expect(preview.blockedSkillTools[0].toolId).toBe('files.workspace.organize');
    expect(preview.groupChatEligible).toBe(false);

    // 5. Alice requests promotion -> Admin approves -> Skill becomes org + published!
    await app.inject({
      method: 'POST',
      url: '/api/v1/ai/my/skills',
      headers: aliceHeaders,
      payload: {
        slug: 'alice-seepage-sop',
        name: '张工渗流专项复核',
        description: '申请升级组织级',
        declaredTools: ['files.workspace.read_document', 'files.workspace.organize'],
        instructionsMarkdown: '# 张工渗流复核\n步骤 V1_ANCHOR',
        references: [{ path: 'checklist.md', content: '公开规范要点' }],
        publishStatus: 'pending_review',
        enabled: true,
      },
    });
    const promoteRes = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/admin/skills/alice-seepage-sop/promotion',
      headers: adminHeaders,
      payload: { decision: 'approve', note: '总工办审核通过' },
    });
    expect(promoteRes.statusCode).toBe(200);
    expect(promoteRes.json().scope).toBe('org');
    expect(promoteRes.json().publishStatus).toBe('published');

    // 6. Lease-bound Internal MCP Bridge: version locking, purpose separation, child scope ceiling & re-auth renewal
    const parentRunRes = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/ai/mcp/runs',
      headers: { authorization: `Bearer ${TEST_CONFIG.internalToken}` },
      payload: {
        actorUserId: 'u-alice',
        actorLogin: 'alice',
        callerAppId: 'ai.workspace',
        agentSlug: 'swhi-assistant',
        shortCredentialTtlSeconds: 60,
      },
    });
    expect(parentRunRes.statusCode).toBe(201);
    const parentMcpData = parentRunRes.json();
    expect(parentMcpData.lockedVersions.runtimeVersion).toBe('0.4.0-rc.1');

    // Cross-purpose token check: modelToken MUST be rejected by /internal/ai/mcp with 403!
    const badPurposeRes = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/ai/mcp',
      headers: { authorization: `Bearer ${parentMcpData.credentials.modelToken}` },
      payload: { jsonrpc: '2.0', id: 1, method: 'tools/list' },
    });
    expect(badPurposeRes.statusCode).toBe(403);
    expect(badPurposeRes.json().error).toBe('TOKEN_PURPOSE_MISMATCH');

    // Child subagent run (`hydro-review-specialist`, read-only allowlist) inherits parent rootRunId
    const childRunRes = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/ai/mcp/runs',
      headers: { authorization: `Bearer ${TEST_CONFIG.internalToken}` },
      payload: {
        actorUserId: 'u-alice',
        callerAppId: 'ai.workspace',
        agentSlug: 'hydro-review-specialist',
        parentRunId: parentMcpData.runId,
      },
    });
    expect(childRunRes.statusCode).toBe(201);
    const childData = childRunRes.json();
    expect(childData.rootRunId).toBe(parentMcpData.rootRunId);
    expect(childData.allowedToolIds).toEqual(['files.workspace.read_document']);

    // Child calls `read_skill_reference` & `files.workspace.read_document` via MCP, while `organize` is blocked!
    const refCallRes = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/ai/mcp',
      headers: { authorization: `Bearer ${childData.credentials.mcpToken}` },
      payload: {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'read_skill_reference',
          arguments: { slug: 'hydro-technical-review', path: 'sl319-review-checklist.md' },
        },
      },
    });
    expect(refCallRes.statusCode).toBe(200);
    expect(refCallRes.json().result.content[0].text).toContain('特征水位与洪水标准一致性');

    const unauthCallRes = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/ai/mcp',
      headers: { authorization: `Bearer ${childData.credentials.mcpToken}` },
      payload: {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'files__workspace__organize', arguments: {} },
      },
    });
    expect(unauthCallRes.json().error.message).toContain('TOOL_NOT_AUTHORIZED');

    // Renewal re-verifies live permissions (revoked user loses tool grants)
    const revokedRunRes = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/ai/mcp/runs',
      headers: { authorization: `Bearer ${TEST_CONFIG.internalToken}` },
      payload: {
        actorUserId: 'u-revoked',
        callerAppId: 'ai.workspace',
        agentSlug: 'swhi-assistant',
      },
    });
    const renewRes = await app.inject({
      method: 'POST',
      url: `/api/v1/internal/ai/mcp/runs/${revokedRunRes.json().runId}/renew`,
      headers: { authorization: `Bearer ${TEST_CONFIG.internalToken}` },
      payload: { shortCredentialTtlSeconds: 120 },
    });
    expect(renewRes.statusCode).toBe(200);
    expect(renewRes.json().allowedToolIds).toEqual([]);

    await app.close();
  });

  it('supports on-demand swhi__load_skill and swhi__read_skill_reference in live orchestrator without leaking full SKILL.md upfront or widening tool ceiling', async () => {
    const db = createInMemoryAiDb();
    const hydroSkill = await getAiSkillBySlug(db, 'hydro-technical-review');
    const archiveSkill = await getAiSkillBySlug(db, 'workspace-archive-planner');
    expect(hydroSkill).not.toBeNull();
    expect(archiveSkill).not.toBeNull();

    const capturedLlmBodies: Array<Record<string, unknown>> = [];
    let callStep = 0;
    const fakeFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      capturedLlmBodies.push(body);
      callStep += 1;

      if (callStep === 1) {
        return new Response(
          JSON.stringify({
            id: 'c-1',
            model: 'deepseek-chat',
            choices: [
              {
                finish_reason: 'tool_calls',
                message: {
                  role: 'assistant',
                  content: '',
                  tool_calls: [
                    {
                      id: 'tc-skill-1',
                      type: 'function',
                      function: {
                        name: 'swhi__load_skill',
                        arguments: JSON.stringify({ slug: 'workspace-archive-planner' }),
                      },
                    },
                    {
                      id: 'tc-skill-2',
                      type: 'function',
                      function: {
                        name: 'swhi__read_skill_reference',
                        arguments: JSON.stringify({
                          slug: 'hydro-technical-review',
                          path: 'sl319-review-checklist.md',
                        }),
                      },
                    },
                  ],
                },
              },
            ],
            usage: { prompt_tokens: 100, completion_tokens: 30, total_tokens: 130 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({
          id: 'c-2',
          model: 'deepseek-chat',
          choices: [
            {
              finish_reason: 'stop',
              message: {
                role: 'assistant',
                content: '已按需加载规程并读取参考清单完成校审。',
              },
            },
          ],
          usage: { prompt_tokens: 200, completion_tokens: 40, total_tokens: 240 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as unknown as typeof fetch;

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
      actorUserId: 'u-alice',
      actorLogin: 'alice',
      baseSystemPrompt: '你是只读校审专员',
      toolPolicy: 'allowlist',
      // Ceiling ONLY allows read_document; workspace-archive-planner declares organize, which MUST stay blocked!
      allowedToolIds: ['files.workspace.read_document'],
      mountedSkills: [hydroSkill!, archiveSkill!],
      messages: [{ role: 'user', content: '请校审水工报告' }],
      allowedOrigins: [],
      toolBroker: createMockToolBroker(),
      fetchImpl: fakeFetch,
    });

    expect(res.content).toContain('已按需加载规程');
    expect(res.steps.map((s) => s.toolId)).toEqual([
      'ai.workspace.load_skill',
      'ai.workspace.read_skill_reference',
    ]);

    // 1st LLM call system prompt only had compact catalog, NOT the full SKILL.md heading/body
    const firstSysPrompt = String(
      (capturedLlmBodies[0]!.messages as Array<{ content: string }>)[0]!.content
    );
    expect(firstSysPrompt).toContain('hydro-technical-review');
    expect(firstSysPrompt).not.toContain('先盘点再规划');

    // 2nd LLM call received full SKILL.md instructions & reference content, and STILL did NOT unlock `organize`!
    const secondTools = (
      (capturedLlmBodies[1]!.tools ?? []) as Array<{ function: { name: string } }>
    ).map((t) => t.function.name);
    expect(secondTools).not.toContain('files__workspace__organize');
  });
});
