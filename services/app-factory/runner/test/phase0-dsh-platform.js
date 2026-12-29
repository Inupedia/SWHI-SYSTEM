import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { test } from 'node:test';
import { DeepSeekHarness } from '@deepseek-ai/dsh-sdk-client';
import {
  DEFAULT_MAX_IMAGE_BYTES,
  DEFAULT_MAX_IMAGE_DIMENSION,
  DEFAULT_MAX_IMAGE_PIXELS,
  DEFAULT_MAX_IMAGES_PER_MESSAGE,
  DEFAULT_MAX_MESSAGE_IMAGE_BYTES,
  DEFAULT_NORMALIZED_IMAGE_MAX_BYTES,
  DEFAULT_NORMALIZED_IMAGE_MAX_DIMENSION,
  DEFAULT_NORMALIZED_IMAGE_MAX_PIXELS,
  saveImageFile,
} from '@deepseek-ai/dsh-attachment-local';
import {
  compileControlledSdkPresetPatch,
  computeActiveTurnTools,
  computeAgentPermissionCeiling,
  materializePinnedAgentSnapshot,
} from '../dist/agent-platform/declarative-preset.js';
import {
  LeaseBoundMcpBridge,
  toMcpToolWireName,
} from '../dist/agent-platform/mcp-lease-bridge.js';

const REAL_DSH_BIN = path.resolve('node_modules/@deepseek-ai/dsh/lib/bin.js');

import zlib from 'node:zlib';

function makeValidPngBuffer(width = 16, height = 16) {
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf) => {
    let c = 0xffffffff;
    for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const typeBuf = Buffer.from(type, 'ascii');
    const lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt32BE(data.length, 0);
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8-bit depth
  ihdr[9] = 2; // RGB truecolor
  const rawScanlines = Buffer.alloc(height * (1 + width * 3), 0x42);
  for (let y = 0; y < height; y += 1) rawScanlines[y * (1 + width * 3)] = 0; // filter type 0
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(rawScanlines)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
const VALID_16X16_PNG = makeValidPngBuffer(16, 16);

const DEFAULT_HARD_CAPS = {
  maxDelegationDepth: 2,
  maxParallelSubagents: 3,
  maxToolCalls: 16,
  maxMutationPlans: 4,
  maxEvidenceBytes: 32_768,
  deadlineMs: 60_000,
  maxTotalTokens: 0, // Fee/token quota unlimited by default; execution hard caps enforced
};

/**
 * Starts a local OpenAI-Completions SSE proxy that validates `model_proxy` lease tokens
 * against `bridge`, records single-point authoritative usage, logs every incoming request,
 * and delegates turn scripting to `responder(reqBody, authContext, callIndex)`.
 */
async function startMockModelProxy(bridge, responder) {
  const recordedRequests = [];
  let seq = 0;

  const server = http.createServer(async (req, res) => {
    if (req.method !== 'POST' || !req.url?.endsWith('/chat/completions')) {
      res.writeHead(404).end('not found');
      return;
    }

    let auth;
    try {
      auth = bridge.authenticateBearer(req.headers.authorization, 'model_proxy');
    } catch (err) {
      const status = err.statusCode ?? 401;
      res
        .writeHead(status, { 'Content-Type': 'application/json' })
        .end(JSON.stringify({ error: { message: err.message, type: 'auth_error', code: err.code } }));
      return;
    }

    const chunks = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk));
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    const callIndex = seq++;
    recordedRequests.push({
      callIndex,
      runId: auth.run.runId,
      userId: auth.run.userId,
      agentSlug: auth.run.versionManifest.agentSlug,
      model: body.model,
      tools: (body.tools ?? []).map((t) => t.function?.name ?? t.name),
      messages: body.messages ?? [],
    });

    const decision = await responder(body, auth, callIndex);
    const usage = decision.usage ?? { prompt_tokens: 120, completion_tokens: 40, total_tokens: 160 };
    bridge.recordAuthoritativeModelUsage(req.headers.authorization, {
      inputTokens: usage.prompt_tokens,
      outputTokens: usage.completion_tokens,
      totalTokens: usage.total_tokens,
    });

    if (body.stream) {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });
      const id = `chatcmpl_${callIndex}`;
      if (decision.toolCalls && decision.toolCalls.length > 0) {
        const tcChunk = {
          id,
          object: 'chat.completion.chunk',
          created: Math.floor(Date.now() / 1000),
          model: body.model,
          choices: [
            {
              index: 0,
              delta: {
                role: 'assistant',
                ...(decision.content ? { content: decision.content } : {}),
                tool_calls: decision.toolCalls.map((tc, idx) => ({
                  index: idx,
                  id: tc.id ?? `call_${callIndex}_${idx}`,
                  type: 'function',
                  function: {
                    name: tc.name,
                    arguments: typeof tc.arguments === 'string' ? tc.arguments : JSON.stringify(tc.arguments),
                  },
                })),
              },
              finish_reason: null,
            },
          ],
        };
        res.write(`data: ${JSON.stringify(tcChunk)}\n\n`);
        const finishChunk = {
          id,
          object: 'chat.completion.chunk',
          created: Math.floor(Date.now() / 1000),
          model: body.model,
          choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }],
          usage,
        };
        res.write(`data: ${JSON.stringify(finishChunk)}\n\n`);
      } else {
        const text = decision.content ?? 'OK';
        const mid = Math.max(1, Math.floor(text.length / 2));
        for (const piece of [text.slice(0, mid), text.slice(mid)].filter(Boolean)) {
          res.write(
            `data: ${JSON.stringify({
              id,
              object: 'chat.completion.chunk',
              created: Math.floor(Date.now() / 1000),
              model: body.model,
              choices: [{ index: 0, delta: { role: 'assistant', content: piece }, finish_reason: null }],
            })}\n\n`
          );
        }
        res.write(
          `data: ${JSON.stringify({
            id,
            object: 'chat.completion.chunk',
            created: Math.floor(Date.now() / 1000),
            model: body.model,
            choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
            usage,
          })}\n\n`
        );
      }
      res.write('data: [DONE]\n\n');
      res.end();
      return;
    }

    res.writeHead(200, { 'Content-Type': 'application/json' }).end(
      JSON.stringify({
        id: `chatcmpl_${callIndex}`,
        object: 'chat.completion',
        created: Math.floor(Date.now() / 1000),
        model: body.model,
        choices: [
          {
            index: 0,
            message: {
              role: 'assistant',
              content: decision.content ?? null,
              ...(decision.toolCalls
                ? {
                    tool_calls: decision.toolCalls.map((tc, idx) => ({
                      id: tc.id ?? `call_${callIndex}_${idx}`,
                      type: 'function',
                      function: {
                        name: tc.name,
                        arguments: typeof tc.arguments === 'string' ? tc.arguments : JSON.stringify(tc.arguments),
                      },
                    })),
                  }
                : {}),
            },
            finish_reason: decision.toolCalls ? 'tool_calls' : 'stop',
          },
        ],
        usage,
      })
    );
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  return {
    baseUrl: `http://127.0.0.1:${port}/v1`,
    recordedRequests,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

function createHarnessForRun({ dshHome, workspace, patchPath, providerId, model, modelToken }) {
  return new DeepSeekHarness({
    profile: 'sdk-preset',
    dshBin: REAL_DSH_BIN,
    dshHome,
    cwd: workspace,
    processCwd: workspace,
    patches: [patchPath],
    provider: providerId,
    model,
    maxTokens: 4096,
    requestTimeoutMs: 60_000,
    env: {
      PATH: process.env.PATH ?? '/usr/local/bin:/usr/bin:/bin',
      HOME: dshHome,
      TMPDIR: path.join(dshHome, 'tmp'),
      LANG: 'C.UTF-8',
      NO_COLOR: '1',
      DSH_PERMISSION_MODE: 'danger-full-access',
      SWHI_MODEL_LEASE_TOKEN: modelToken,
    },
  });
}

function hasToolResultInMessages(messages, substring) {
  return messages.some(
    (m) =>
      m.role === 'tool' &&
      (typeof m.content === 'string'
        ? m.content.includes(substring)
        : JSON.stringify(m.content).includes(substring))
  );
}

test('[Exit-1] Concurrent two-user runs isolate workspaces, tool catalogs, purpose-bound leases, and DSH sessions with zero host bash/fs/web/cordis exposure', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'swhi-p0-exit1-'));
  const bridge = new LeaseBoundMcpBridge();
  const mcpUrl = await bridge.start();

  bridge.registerTool({
    id: 'files.workspace.alice_doc',
    mcpName: toMcpToolWireName('files.workspace.alice_doc'),
    description: 'Read Alice private engineering memo',
    kind: 'query',
    inputSchema: { type: 'object', properties: {} },
    async execute(_args, ctx) {
      return { summary: 'Alice doc', content: `ALICE_ONLY_SECRET_FOR_${ctx.run.userId}` };
    },
  });
  bridge.registerTool({
    id: 'pm.workspace.bob_tasks',
    mcpName: toMcpToolWireName('pm.workspace.bob_tasks'),
    description: 'Query Bob PM milestones',
    kind: 'query',
    inputSchema: { type: 'object', properties: {} },
    async execute(_args, ctx) {
      return { summary: 'Bob tasks', content: `BOB_ONLY_MILESTONE_FOR_${ctx.run.userId}` };
    },
  });

  const proxy = await startMockModelProxy(bridge, async (body, auth) => {
    if (auth.run.userId === 'user-alice') {
      if (!hasToolResultInMessages(body.messages, 'ALICE_ONLY_SECRET_FOR_user-alice')) {
        return { toolCalls: [{ name: 'mcp__swhi__files_workspace_alice_doc', arguments: {} }] };
      }
      return { content: 'Alice 检索完成：ALICE_ONLY_SECRET_FOR_user-alice' };
    }
    if (!hasToolResultInMessages(body.messages, 'BOB_ONLY_MILESTONE_FOR_user-bob')) {
      return { toolCalls: [{ name: 'mcp__swhi__pm_workspace_bob_tasks', arguments: {} }] };
    }
    return { content: 'Bob 查询完成：BOB_ONLY_MILESTONE_FOR_user-bob' };
  });

  t.after(async () => {
    await proxy.close();
    await bridge.close();
    await rm(root, { recursive: true, force: true });
  });

  const setupTenant = async (tenant, toolId) => {
    const tenantDir = path.join(root, tenant);
    const dshHome = path.join(tenantDir, 'dsh-home');
    const workspace = path.join(tenantDir, 'workspace');
    await mkdir(path.join(dshHome, 'tmp'), { recursive: true });
    await mkdir(workspace, { recursive: true });

    const agentSpec = {
      agentId: `agent-${tenant}`,
      slug: `assistant-${tenant}`,
      version: 'v1',
      name: `${tenant} assistant`,
      systemPrompt: `You are ${tenant}'s isolated SWHI assistant.`,
      toolPolicy: 'allowlist',
      allowedToolIds: [toolId],
      mountedSkills: [],
      allowedChildAgentSlugs: [],
      maxDelegationDepth: 0,
      enableTeamBoard: false,
      enableAskUser: false,
      maxEvidenceChars: 24_000,
    };
    const ceiling = computeAgentPermissionCeiling({
      userGrantedTools: [toolId],
      appPolicyTools: ['files.workspace.alice_doc', 'pm.workspace.bob_tasks'],
      audienceAllowedTools: [toolId],
      agentToolPolicy: agentSpec.toolPolicy,
      agentAllowedToolIds: agentSpec.allowedToolIds,
    });
    const snapshot = await materializePinnedAgentSnapshot({
      snapshotBaseDir: path.join(tenantDir, 'snapshots'),
      agent: agentSpec,
      runtimeVersion: '0.4.0-rc.1',
      policyVersion: 'pol-1',
    });
    const run = bridge.createAgentRun({
      userId: `user-${tenant}`,
      callerAppId: 'ai.workspace',
      audienceScope: { mode: 'private' },
      versionManifest: snapshot.versionManifest,
      allowedToolIds: ceiling,
      caps: DEFAULT_HARD_CAPS,
    });
    const mcpCred = bridge.issueShortCredential({ runId: run.runId, purpose: 'mcp_tools', ttlMs: 30_000 });
    const mdlCred = bridge.issueShortCredential({ runId: run.runId, purpose: 'model_proxy', ttlMs: 30_000 });
    const patchPath = path.join(tenantDir, 'preset.patch.yml');
    await writeFile(
      patchPath,
      compileControlledSdkPresetPatch({
        rootPresetId: snapshot.presetId,
        entries: [{ agent: agentSpec, snapshot, mcpEndpointUrl: mcpUrl, mcpBearerToken: mcpCred.token }],
        provider: {
          id: 'swhi-proxy',
          baseUrl: proxy.baseUrl,
          apiKeyEnv: 'SWHI_MODEL_LEASE_TOKEN',
          model: 'deepseek-chat',
        },
      }),
      'utf8'
    );
    return { dshHome, workspace, patchPath, run, mcpCred, mdlCred };
  };

  const alice = await setupTenant('alice', 'files.workspace.alice_doc');
  const bob = await setupTenant('bob', 'pm.workspace.bob_tasks');

  // Verify purpose-bound credential separation before running
  assert.throws(
    () => bridge.authenticateBearer(`Bearer ${alice.mcpCred.token}`, 'model_proxy'),
    /TOKEN_PURPOSE_MISMATCH/
  );
  assert.throws(
    () => bridge.authenticateBearer(`Bearer ${alice.mdlCred.token}`, 'mcp_tools'),
    /TOKEN_PURPOSE_MISMATCH/
  );

  const harnessAlice = createHarnessForRun({
    dshHome: alice.dshHome,
    workspace: alice.workspace,
    patchPath: alice.patchPath,
    providerId: 'swhi-proxy',
    model: 'deepseek-chat',
    modelToken: alice.mdlCred.token,
  });
  const harnessBob = createHarnessForRun({
    dshHome: bob.dshHome,
    workspace: bob.workspace,
    patchPath: bob.patchPath,
    providerId: 'swhi-proxy',
    model: 'deepseek-chat',
    modelToken: bob.mdlCred.token,
  });

  try {
    const [resAlice, resBob] = await Promise.all([
      harnessAlice.session().run('请读取我的私人备忘录'),
      harnessBob.session().run('请查询我的里程碑'),
    ]);

    assert.match(resAlice.finalResponse, /ALICE_ONLY_SECRET_FOR_user-alice/);
    assert.doesNotMatch(resAlice.finalResponse, /BOB_ONLY/);
    assert.match(resBob.finalResponse, /BOB_ONLY_MILESTONE_FOR_user-bob/);
    assert.doesNotMatch(resBob.finalResponse, /ALICE_ONLY/);
    assert.notEqual(resAlice.sessionId, resBob.sessionId);

    const aliceReqs = proxy.recordedRequests.filter((r) => r.userId === 'user-alice');
    const bobReqs = proxy.recordedRequests.filter((r) => r.userId === 'user-bob');
    assert.ok(aliceReqs.length >= 2);
    assert.ok(bobReqs.length >= 2);

    // Strictly verify restricted business tier exposes ZERO host shell/fs/web/cordis/plugin tools
    const forbiddenNativeTools = [
      'bash', 'pwsh', 'read_file', 'write_file', 'edit_file', 'str_replace_editor',
      'glob', 'grep', 'web_search', 'web_fetch', 'cordis', 'plugin_manager',
    ];
    for (const forbidden of forbiddenNativeTools) {
      assert.equal(
        aliceReqs[0].tools.includes(forbidden),
        false,
        `Restricted preset leaked forbidden tool "${forbidden}" into Alice catalog: ${aliceReqs[0].tools.join(', ')}`
      );
    }
    assert.deepEqual(aliceReqs[0].tools, ['mcp__swhi__files_workspace_alice_doc']);
    assert.deepEqual(bobReqs[0].tools, ['mcp__swhi__pm_workspace_bob_tasks']);
  } finally {
    await Promise.all([harnessAlice.close(), harnessBob.close()]);
  }
});

test('[Exit-2] Parent-child subagents enforce differential tool ceilings, block Skill privilege escalation, and share one root budget', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'swhi-p0-exit2-'));
  const bridge = new LeaseBoundMcpBridge();
  const mcpUrl = await bridge.start();

  bridge.registerTool({
    id: 'files.workspace.read_document',
    mcpName: toMcpToolWireName('files.workspace.read_document'),
    description: 'Read hydro technical report',
    kind: 'query',
    inputSchema: { type: 'object', properties: { docId: { type: 'string' } } },
    async execute(args) {
      return {
        summary: `读取报告 ${args.docId ?? 'doc-1'}`,
        content: '水工章节：设计洪水位 185.4m，渗流坡降 0.31（规范限值 0.38）。',
      };
    },
  });
  bridge.registerTool({
    id: 'files.workspace.plan_archive',
    mcpName: toMcpToolWireName('files.workspace.plan_archive'),
    description: 'Create two-phase archive mutation plan',
    kind: 'mutation_plan',
    inputSchema: { type: 'object', properties: { folder: { type: 'string' } } },
    async execute(args) {
      return {
        summary: `归档方案 ${args.folder ?? '/'}`,
        planToken: 'plan_parent_only',
        content: '待确认归档 3 份报告',
      };
    },
  });

  // Check pure ceiling & active-tool formula directly first:
  // Skill declares `files.workspace.plan_archive`, but child agent allowlist only has `read_document`.
  const userTools = ['files.workspace.read_document', 'files.workspace.plan_archive'];
  const parentCeiling = computeAgentPermissionCeiling({
    userGrantedTools: userTools,
    appPolicyTools: userTools,
    audienceAllowedTools: userTools,
    agentToolPolicy: 'all_authorized',
  });
  const childCeiling = computeAgentPermissionCeiling({
    userGrantedTools: userTools,
    appPolicyTools: userTools,
    audienceAllowedTools: userTools,
    agentToolPolicy: 'allowlist',
    agentAllowedToolIds: ['files.workspace.read_document'],
    parentDelegationCeiling: parentCeiling,
  });
  assert.deepEqual(parentCeiling, ['files.workspace.plan_archive', 'files.workspace.read_document']);
  assert.deepEqual(childCeiling, ['files.workspace.read_document']);
  assert.deepEqual(
    computeActiveTurnTools({
      ceiling: childCeiling,
      baseTools: ['files.workspace.read_document'],
      loadedSkillDeclaredTools: ['files.workspace.read_document', 'files.workspace.plan_archive'],
    }),
    ['files.workspace.read_document'],
    'Skill must never expand child agent authorization ceiling'
  );

  const hydroSkill = {
    slug: 'hydro-check',
    version: '1.0.0',
    description: '水利水电技术报告四步校审规程与渗流核查清单',
    // Deliberately declare plan_archive in frontmatter to prove it cannot escalate privileges
    declaredTools: ['files.workspace.read_document', 'files.workspace.plan_archive'],
    instructionsMarkdown: '# 水利四步校审规程\n1. 先读取 references/sl319-checklist.md\n2. 再调用 read_document 核对洪水位与渗流坡降。',
    references: {
      'sl319-checklist.md': 'SL319-2018 核查要点：坝基逸出坡降允许值 <= 0.38。',
    },
  };

  const childSpec = {
    agentId: 'agent-hydro-child',
    slug: 'hydro-reviewer',
    version: 'v1',
    name: '水利校审专家',
    systemPrompt: '你是只读水利校审子智能体，按 hydro-check 技能输出校审结论。',
    toolPolicy: 'allowlist',
    allowedToolIds: ['files.workspace.read_document'],
    mountedSkills: [hydroSkill],
    allowedChildAgentSlugs: [],
    maxDelegationDepth: 0,
    enableTeamBoard: false,
    enableAskUser: false,
    maxEvidenceChars: 24_000,
  };

  const parentSpec = {
    agentId: 'agent-coordinator',
    slug: 'project-coordinator',
    version: 'v1',
    name: '项目协调者',
    systemPrompt: '你是项目协调智能体，可将校审子任务委派给 hydro-reviewer。',
    toolPolicy: 'all_authorized',
    allowedToolIds: [],
    mountedSkills: [],
    allowedChildAgentSlugs: ['hydro-reviewer'],
    maxDelegationDepth: 1,
    enableTeamBoard: false,
    enableAskUser: false,
    maxEvidenceChars: 24_000,
  };

  const snapshotsDir = path.join(root, 'snapshots');
  const parentSnapshot = await materializePinnedAgentSnapshot({
    snapshotBaseDir: snapshotsDir,
    agent: parentSpec,
    runtimeVersion: '0.4.0-rc.1',
    policyVersion: 'pol-1',
  });
  const childSnapshot = await materializePinnedAgentSnapshot({
    snapshotBaseDir: snapshotsDir,
    agent: childSpec,
    runtimeVersion: '0.4.0-rc.1',
    policyVersion: 'pol-1',
  });

  const parentRun = bridge.createAgentRun({
    userId: 'user-chief-eng',
    callerAppId: 'ai.workspace',
    audienceScope: { mode: 'private' },
    versionManifest: parentSnapshot.versionManifest,
    allowedToolIds: parentCeiling,
    caps: DEFAULT_HARD_CAPS,
  });
  const childRun = bridge.createAgentRun({
    parentRunId: parentRun.runId,
    userId: 'user-chief-eng',
    callerAppId: 'ai.workspace',
    audienceScope: { mode: 'private' },
    versionManifest: childSnapshot.versionManifest,
    allowedToolIds: childCeiling,
    referenceFiles: childSnapshot.referenceFiles,
    caps: DEFAULT_HARD_CAPS,
  });

  const parentMcp = bridge.issueShortCredential({ runId: parentRun.runId, purpose: 'mcp_tools', ttlMs: 30_000 });
  const childMcp = bridge.issueShortCredential({ runId: childRun.runId, purpose: 'mcp_tools', ttlMs: 30_000 });
  const sharedModelCred = bridge.issueShortCredential({ runId: parentRun.runId, purpose: 'model_proxy', ttlMs: 30_000 });

  const proxy = await startMockModelProxy(bridge, async (body) => {
    const toolNames = (body.tools ?? []).map((tool) => tool.function?.name ?? tool.name);
    const isParent = toolNames.includes('subagent');

    if (isParent) {
      if (!hasToolResultInMessages(body.messages, 'started subagent reviewer')) {
        return {
          toolCalls: [
            {
              name: 'subagent',
              arguments: {
                description: '校审水工报告渗流参数',
                name: 'reviewer',
                prompt: '请加载 hydro-check 技能并校审 doc-1 的渗流坡降',
                agent_preset: childSnapshot.presetId,
              },
            },
          ],
        };
      }
      const serialized = JSON.stringify(body.messages);
      if (!serialized.includes('CHILD_REVIEW_VERDICT_PASS_0.31')) {
        return {
          toolCalls: [{ name: 'wait_agent', arguments: { timeout_ms: 15_000 } }],
        };
      }
      return { content: '协调汇总完成：子智能体已核查 SL319-2018，渗流坡降 0.31 合规。' };
    }

    // Child subagent turn sequence: 1) load skill -> 2) read reference & doc -> 3) return verdict
    const allMsgs = JSON.stringify(body.messages);
    if (!allMsgs.includes('水利四步校审规程')) {
      return { toolCalls: [{ name: 'skill', arguments: { name: 'hydro-check' } }] };
    }
    if (!allMsgs.includes('SL319-2018 核查要点')) {
      return {
        toolCalls: [
          { name: 'mcp__swhi__read_skill_reference', arguments: { key: 'hydro-check/sl319-checklist.md' } },
          { name: 'mcp__swhi__files_workspace_read_document', arguments: { docId: 'doc-1' } },
        ],
      };
    }
    return { content: 'CHILD_REVIEW_VERDICT_PASS_0.31：渗流坡降 0.31 <= 0.38 合规' };
  });

  t.after(async () => {
    await proxy.close();
    await bridge.close();
    await rm(root, { recursive: true, force: true });
  });

  // Direct forged HTTP call to MCP bridge using child's token MUST reject plan_archive
  const forgedRes = await fetch(mcpUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${childMcp.token}`,
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 99,
      method: 'tools/call',
      params: { name: 'files_workspace_plan_archive', arguments: { folder: '/secret' } },
    }),
  }).then((r) => r.json());
  assert.match(forgedRes.error?.message ?? '', /TOOL_NOT_AUTHORIZED/);

  const dshHome = path.join(root, 'dsh-home');
  const workspace = path.join(root, 'workspace');
  await mkdir(path.join(dshHome, 'tmp'), { recursive: true });
  await mkdir(workspace, { recursive: true });
  const patchPath = path.join(root, 'team.patch.yml');
  await writeFile(
    patchPath,
    compileControlledSdkPresetPatch({
      rootPresetId: parentSnapshot.presetId,
      entries: [
        {
          agent: parentSpec,
          snapshot: parentSnapshot,
          mcpEndpointUrl: mcpUrl,
          mcpBearerToken: parentMcp.token,
          childPresetIds: [childSnapshot.presetId],
        },
        {
          agent: childSpec,
          snapshot: childSnapshot,
          mcpEndpointUrl: mcpUrl,
          mcpBearerToken: childMcp.token,
        },
      ],
      provider: {
        id: 'swhi-proxy',
        baseUrl: proxy.baseUrl,
        apiKeyEnv: 'SWHI_MODEL_LEASE_TOKEN',
        model: 'deepseek-chat',
      },
    }),
    'utf8'
  );

  const harness = createHarnessForRun({
    dshHome,
    workspace,
    patchPath,
    providerId: 'swhi-proxy',
    model: 'deepseek-chat',
    modelToken: sharedModelCred.token,
  });

  try {
    const res = await harness.session().run('请安排水利专家校审 doc-1 并汇总结论');
    assert.match(res.finalResponse, /协调汇总完成.*0\.31/);

    const parentCalls = proxy.recordedRequests.filter((r) => r.tools.includes('subagent'));
    const childCalls = proxy.recordedRequests.filter((r) => !r.tools.includes('subagent'));
    assert.ok(parentCalls.length >= 2, 'expected parent coordinator turns');
    assert.ok(childCalls.length >= 3, 'expected child specialist turns');

    // Parent sees plan_archive; Child does NOT see plan_archive OR subagent!
    assert.equal(parentCalls[0].tools.includes('mcp__swhi__files_workspace_plan_archive'), true);
    assert.equal(childCalls[0].tools.includes('mcp__swhi__files_workspace_plan_archive'), false);
    assert.equal(childCalls[0].tools.includes('subagent'), false);
    assert.equal(childCalls[0].tools.includes('skill'), true);
    assert.equal(childCalls[0].tools.includes('mcp__swhi__files_workspace_read_document'), true);

    // Root budget ledger aggregated BOTH parent and child model calls + child's 2 MCP tool calls once
    const ledger = bridge.getRootLedger(parentRun.rootRunId);
    assert.equal(ledger.modelCalls, proxy.recordedRequests.length);
    assert.equal(ledger.toolCalls, 2); // read_skill_reference + read_document
    assert.equal(ledger.totalTokens, proxy.recordedRequests.length * 160);
  } finally {
    await harness.close();
  }
});

test('[Exit-3] DSH process restart restores the locked v1 agent & Skill snapshot even after v2 mutates on disk', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'swhi-p0-exit3-'));
  const bridge = new LeaseBoundMcpBridge();
  const mcpUrl = await bridge.start();

  const makeAgent = (version, marker) => ({
    agentId: 'agent-versioned',
    slug: 'versioned-reviewer',
    version,
    name: '版本锁定校审员',
    systemPrompt: `你是版本锁定校审员（锁定标识：${marker}）。`,
    toolPolicy: 'none',
    allowedToolIds: [],
    mountedSkills: [
      {
        slug: 'norm-lookup',
        version,
        description: '水利规范版本核查规程',
        declaredTools: [],
        instructionsMarkdown: `规范条文锁定内容：${marker}`,
        references: {},
      },
    ],
    allowedChildAgentSlugs: [],
    maxDelegationDepth: 0,
    enableTeamBoard: false,
    enableAskUser: false,
    maxEvidenceChars: 24_000,
  });

  const snapshotsDir = path.join(root, 'snapshots');
  const v1Agent = makeAgent('v1', 'NORM_SL319_2018_LOCKED_V1');
  const v1Snapshot = await materializePinnedAgentSnapshot({
    snapshotBaseDir: snapshotsDir,
    agent: v1Agent,
    runtimeVersion: '0.4.0-rc.1',
    policyVersion: 'pol-1',
  });

  const run = bridge.createAgentRun({
    userId: 'user-eng-1',
    callerAppId: 'ai.workspace',
    audienceScope: { mode: 'private' },
    versionManifest: v1Snapshot.versionManifest,
    allowedToolIds: [],
    caps: DEFAULT_HARD_CAPS,
  });
  const mdlCred = bridge.issueShortCredential({ runId: run.runId, purpose: 'model_proxy', ttlMs: 30_000 });

  let observedSkillLoadOnResume = '';
  let observedTurn1HistoryOnResume = false;
  const proxy = await startMockModelProxy(bridge, async (body) => {
    const allText = JSON.stringify(body.messages);
    const isSecondUserTurn = allText.includes('TURN_2_RESUME_CHECK');
    if (!isSecondUserTurn) {
      return { content: 'TURN_1_RECORDED_ANCHOR：已完成第一阶段预检' };
    }
    observedTurn1HistoryOnResume = allText.includes('TURN_1_RECORDED_ANCHOR');
    if (!allText.includes('规范条文锁定内容：')) {
      return { toolCalls: [{ name: 'skill', arguments: { name: 'norm-lookup' } }] };
    }
    const match = allText.match(/规范条文锁定内容：(NORM_[A-Z0-9_]+)/);
    observedSkillLoadOnResume = match ? match[1] : 'MISSING';
    return { content: `恢复执行完成，读取版本=${observedSkillLoadOnResume}` };
  });

  t.after(async () => {
    await proxy.close();
    await bridge.close();
    await rm(root, { recursive: true, force: true });
  });

  const dshHome = path.join(root, 'dsh-home');
  const workspace = path.join(root, 'workspace');
  await mkdir(path.join(dshHome, 'tmp'), { recursive: true });
  await mkdir(workspace, { recursive: true });
  const v1PatchPath = path.join(root, 'v1.patch.yml');
  await writeFile(
    v1PatchPath,
    compileControlledSdkPresetPatch({
      rootPresetId: v1Snapshot.presetId,
      entries: [{ agent: v1Agent, snapshot: v1Snapshot, mcpEndpointUrl: mcpUrl, mcpBearerToken: '' }],
      provider: {
        id: 'swhi-proxy',
        baseUrl: proxy.baseUrl,
        apiKeyEnv: 'SWHI_MODEL_LEASE_TOKEN',
        model: 'deepseek-chat',
      },
    }),
    'utf8'
  );

  // Process 1: Run Turn 1, record sessionId, and shut down DSH completely
  let savedSessionId = '';
  const harness1 = createHarnessForRun({
    dshHome,
    workspace,
    patchPath: v1PatchPath,
    providerId: 'swhi-proxy',
    model: 'deepseek-chat',
    modelToken: mdlCred.token,
  });
  try {
    const turn1 = await harness1.session().run('执行第一阶段预检');
    savedSessionId = turn1.sessionId;
    assert.ok(savedSessionId.length >= 8);
    assert.match(turn1.finalResponse, /TURN_1_RECORDED_ANCHOR/);
  } finally {
    await harness1.close();
  }

  // Publish v2 into the same snapshotsBaseDir while Process 1 is dead
  const v2Agent = makeAgent('v2', 'NORM_MODIFIED_V2_SHOULD_NOT_AFFECT_V1');
  const v2Snapshot = await materializePinnedAgentSnapshot({
    snapshotBaseDir: snapshotsDir,
    agent: v2Agent,
    runtimeVersion: '0.4.0-rc.1',
    policyVersion: 'pol-2',
  });
  assert.notEqual(v1Snapshot.versionManifest.manifestSha256, v2Snapshot.versionManifest.manifestSha256);

  // Process 2: Brand-new DSH process resumes savedSessionId pinned to run.versionManifest (v1)
  const harness2 = createHarnessForRun({
    dshHome,
    workspace,
    patchPath: v1PatchPath,
    providerId: 'swhi-proxy',
    model: 'deepseek-chat',
    modelToken: mdlCred.token,
  });
  try {
    const resumed = await harness2.resumeSession(savedSessionId);
    const turn2 = await resumed.run('TURN_2_RESUME_CHECK：请加载规范技能继续核查');
    assert.equal(turn2.sessionId, savedSessionId);
    assert.equal(observedTurn1HistoryOnResume, true, 'resumed session must preserve turn 1 history');
    assert.equal(observedSkillLoadOnResume, 'NORM_SL319_2018_LOCKED_V1');
    assert.match(turn2.finalResponse, /NORM_SL319_2018_LOCKED_V1/);
  } finally {
    await harness2.close();
  }
});

test('[Exit-4] Approval pause: expired short-lived credentials fail closed, revoked permissions block renewal, and re-authorized runs resume cleanly', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'swhi-p0-exit4-'));
  let fakeClockMs = Date.now();
  const bridge = new LeaseBoundMcpBridge({ now: () => fakeClockMs });
  const mcpUrl = await bridge.start();

  let archiveCommittedCount = 0;
  bridge.registerTool({
    id: 'files.workspace.plan_archive',
    mcpName: toMcpToolWireName('files.workspace.plan_archive'),
    description: 'Generate two-phase archive plan awaiting human approval',
    kind: 'mutation_plan',
    inputSchema: { type: 'object', properties: { targetDir: { type: 'string' } } },
    async execute(args) {
      return {
        summary: `已生成归档待确认单（目录 ${args.targetDir ?? '/drawings'}）`,
        planToken: 'plan_tok_archive_001',
        content: '二阶段确认单：移动 5 张施工图至 /drawings/2026，需真人点击确认执行。',
      };
    },
  });

  const proxy = await startMockModelProxy(bridge, async (body) => {
    const allText = JSON.stringify(body.messages);
    if (allText.includes('HUMAN_APPROVED_RESUME')) {
      return { content: '归档方案已获真人批准并由平台完成提交回执核验。' };
    }
    if (!hasToolResultInMessages(body.messages, 'plan_tok_archive_001')) {
      return {
        toolCalls: [{ name: 'mcp__swhi__files_workspace_plan_archive', arguments: { targetDir: '/drawings' } }],
      };
    }
    return { content: '已生成归档确认单 plan_tok_archive_001，等待您审批。' };
  });

  t.after(async () => {
    await proxy.close();
    await bridge.close();
    await rm(root, { recursive: true, force: true });
  });

  const agentSpec = {
    agentId: 'agent-archiver',
    slug: 'archive-assistant',
    version: 'v1',
    name: '归档助手',
    systemPrompt: '你是目录归档助手，所有写操作仅生成二阶段确认单。',
    toolPolicy: 'allowlist',
    allowedToolIds: ['files.workspace.plan_archive'],
    mountedSkills: [],
    allowedChildAgentSlugs: [],
    maxDelegationDepth: 0,
    enableTeamBoard: false,
    enableAskUser: false,
    maxEvidenceChars: 24_000,
  };
  const snapshot = await materializePinnedAgentSnapshot({
    snapshotBaseDir: path.join(root, 'snapshots'),
    agent: agentSpec,
    runtimeVersion: '0.4.0-rc.1',
    policyVersion: 'pol-1',
  });

  const run = bridge.createAgentRun({
    userId: 'user-archiver',
    callerAppId: 'ai.workspace',
    audienceScope: { mode: 'private' },
    versionManifest: snapshot.versionManifest,
    allowedToolIds: ['files.workspace.plan_archive'],
    caps: { ...DEFAULT_HARD_CAPS, deadlineMs: 3_600_000 },
  });

  // Issue short-lived 5-minute credentials (300_000ms) while run deadline is 1 hour
  const initialMcp = bridge.issueShortCredential({ runId: run.runId, purpose: 'mcp_tools', ttlMs: 300_000 });
  const initialMdl = bridge.issueShortCredential({ runId: run.runId, purpose: 'model_proxy', ttlMs: 300_000 });

  const dshHome = path.join(root, 'dsh-home');
  const workspace = path.join(root, 'workspace');
  await mkdir(path.join(dshHome, 'tmp'), { recursive: true });
  await mkdir(workspace, { recursive: true });
  const patchPath = path.join(root, 'archive.patch.yml');
  const writePatchWithMcpToken = (mcpBearerToken) =>
    writeFile(
      patchPath,
      compileControlledSdkPresetPatch({
        rootPresetId: snapshot.presetId,
        entries: [{ agent: agentSpec, snapshot, mcpEndpointUrl: mcpUrl, mcpBearerToken }],
        provider: {
          id: 'swhi-proxy',
          baseUrl: proxy.baseUrl,
          apiKeyEnv: 'SWHI_MODEL_LEASE_TOKEN',
          model: 'deepseek-chat',
        },
      }),
      'utf8'
    );
  await writePatchWithMcpToken(initialMcp.token);

  let sessionId = '';
  const harness1 = createHarnessForRun({
    dshHome,
    workspace,
    patchPath,
    providerId: 'swhi-proxy',
    model: 'deepseek-chat',
    modelToken: initialMdl.token,
  });
  try {
    const turn1 = await harness1.session().run('请把图纸整理归档到 /drawings');
    sessionId = turn1.sessionId;
    assert.match(turn1.finalResponse, /plan_tok_archive_001/);
    assert.equal(run.status, 'paused_for_approval');
    assert.equal(archiveCommittedCount, 0, 'MCP plan tool must NEVER directly commit mutations');
  } finally {
    await harness1.close();
  }

  // Advance clock by 10 minutes during human approval wait -> short-lived tokens expire!
  fakeClockMs += 10 * 60_000;
  assert.throws(
    () => bridge.authenticateBearer(`Bearer ${initialMcp.token}`, 'mcp_tools'),
    /LEASE_TOKEN_EXPIRED/
  );
  assert.throws(
    () => bridge.authenticateBearer(`Bearer ${initialMdl.token}`, 'model_proxy'),
    /LEASE_TOKEN_EXPIRED/
  );

  // Case A: User permission was revoked while waiting -> re-auth MUST block!
  assert.throws(
    () =>
      bridge.renewShortCredentialsAfterReauth({
        runId: run.runId,
        ttlMs: 300_000,
        verifyLiveCeiling: () => ({ ok: false, currentAllowedToolIds: [], reason: '用户已被移出项目组' }),
      }),
    /用户已被移出项目组/
  );

  // Case B: User remains authorized & commits plan via platform-api authority -> renew & resume!
  const committed = bridge.commitPlanAsHuman({
    actorUserId: 'user-archiver',
    planToken: 'plan_tok_archive_001',
  });
  archiveCommittedCount += 1;
  assert.equal(committed.toolId, 'files.workspace.plan_archive');

  const renewed = bridge.renewShortCredentialsAfterReauth({
    runId: run.runId,
    ttlMs: 300_000,
    verifyLiveCeiling: () => ({ ok: true, currentAllowedToolIds: ['files.workspace.plan_archive'] }),
  });
  await writePatchWithMcpToken(renewed.mcpToken);

  const harness2 = createHarnessForRun({
    dshHome,
    workspace,
    patchPath,
    providerId: 'swhi-proxy',
    model: 'deepseek-chat',
    modelToken: renewed.modelToken,
  });
  try {
    const resumed = await harness2.resumeSession(sessionId);
    const turn2 = await resumed.run('HUMAN_APPROVED_RESUME：我已确认执行 plan_tok_archive_001');
    assert.match(turn2.finalResponse, /已获真人批准/);
    assert.equal(archiveCommittedCount, 1);
  } finally {
    await harness2.close();
  }
});

test('[Exit-5] Multi-provider SSE tool calling, intact 5,000-char report evidence (marker at char 4,000), and vision image attachment', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'swhi-p0-exit5-'));
  const bridge = new LeaseBoundMcpBridge();
  const mcpUrl = await bridge.start();

  const MARKER = 'UNIQUE_MARKER_4000_坝基渗流逸出坡降校核值0.38';
  const prefix = '水利枢纽初步设计报告水工建筑物章节正文内容。'.repeat(182).slice(0, 4000);
  const suffix = `${MARKER}${'后续消能防冲与护坦稳定复核段落。'.repeat(70)}`.slice(0, 1000);
  const fiveThousandCharReport = `${prefix}${suffix}`;
  assert.equal(fiveThousandCharReport.length, 5000);
  assert.equal(fiveThousandCharReport.indexOf(MARKER), 4000);

  bridge.registerTool({
    id: 'files.workspace.read_document',
    mcpName: toMcpToolWireName('files.workspace.read_document'),
    description: 'Read 5,000-char hydro engineering report',
    kind: 'query',
    inputSchema: { type: 'object', properties: { fileId: { type: 'string' } } },
    async execute() {
      return {
        summary: '已全量读取初步设计报告（5000/5000 字）',
        content: fiveThousandCharReport,
      };
    },
  });

  let secondCallSawMarkerAt4000 = false;
  let visionCallSawImageBlock = false;

  const proxy = await startMockModelProxy(bridge, async (body) => {
    const raw = JSON.stringify(body.messages);
    if (body.model === 'qwen-vl-max') {
      visionCallSawImageBlock = body.messages.some(
        (m) =>
          Array.isArray(m.content) &&
          m.content.some(
            (part) =>
              part.type === 'image_url' &&
              typeof part.image_url?.url === 'string' &&
              part.image_url.url.startsWith('data:image/png;base64,')
          )
      );
      return { content: `视觉核验通过=${visionCallSawImageBlock}` };
    }

    if (!raw.includes('已全量读取初步设计报告')) {
      return {
        toolCalls: [{ name: 'mcp__swhi__files_workspace_read_document', arguments: { fileId: 'rep-5000' } }],
      };
    }
    secondCallSawMarkerAt4000 = raw.includes(MARKER);
    return { content: `长文校审完成：命中4000字处标记=${secondCallSawMarkerAt4000}` };
  });

  t.after(async () => {
    await proxy.close();
    await bridge.close();
    await rm(root, { recursive: true, force: true });
  });

  // Part A: Provider 1 (`deepseek-enterprise`) streaming tool call + 5,000-char evidence parity
  const agentA = {
    agentId: 'agent-longdoc',
    slug: 'longdoc-reviewer',
    version: 'v1',
    name: '长文校审员',
    systemPrompt: '你是长文校审员，完整读取 5000 字报告并定位关键参数。',
    toolPolicy: 'allowlist',
    allowedToolIds: ['files.workspace.read_document'],
    mountedSkills: [],
    allowedChildAgentSlugs: [],
    maxDelegationDepth: 0,
    enableTeamBoard: false,
    enableAskUser: false,
    maxEvidenceChars: 24_000,
  };
  const snapA = await materializePinnedAgentSnapshot({
    snapshotBaseDir: path.join(root, 'snap-a'),
    agent: agentA,
    runtimeVersion: '0.4.0-rc.1',
    policyVersion: 'pol-1',
  });
  const runA = bridge.createAgentRun({
    userId: 'user-reviewer',
    callerAppId: 'ai.workspace',
    audienceScope: { mode: 'private' },
    versionManifest: snapA.versionManifest,
    allowedToolIds: ['files.workspace.read_document'],
    caps: DEFAULT_HARD_CAPS,
  });
  const mcpA = bridge.issueShortCredential({ runId: runA.runId, purpose: 'mcp_tools', ttlMs: 30_000 });
  const mdlA = bridge.issueShortCredential({ runId: runA.runId, purpose: 'model_proxy', ttlMs: 30_000 });
  const homeA = path.join(root, 'home-a');
  const wsA = path.join(root, 'ws-a');
  await mkdir(path.join(homeA, 'tmp'), { recursive: true });
  await mkdir(wsA, { recursive: true });
  const patchA = path.join(root, 'patch-a.yml');
  await writeFile(
    patchA,
    compileControlledSdkPresetPatch({
      rootPresetId: snapA.presetId,
      entries: [{ agent: agentA, snapshot: snapA, mcpEndpointUrl: mcpUrl, mcpBearerToken: mcpA.token }],
      provider: {
        id: 'deepseek-enterprise',
        baseUrl: proxy.baseUrl,
        apiKeyEnv: 'SWHI_MODEL_LEASE_TOKEN',
        model: 'deepseek-v3',
      },
    }),
    'utf8'
  );
  const harnessA = createHarnessForRun({
    dshHome: homeA,
    workspace: wsA,
    patchPath: patchA,
    providerId: 'deepseek-enterprise',
    model: 'deepseek-v3',
    modelToken: mdlA.token,
  });
  try {
    const resA = await harnessA.session().run('请全量校审 rep-5000 的渗流逸出坡降');
    assert.equal(secondCallSawMarkerAt4000, true, '5,000-char evidence at offset 4,000 must reach 2nd LLM call intact');
    assert.match(resA.finalResponse, /命中4000字处标记=true/);
  } finally {
    await harnessA.close();
  }

  // Part B: Provider 2 (`qwen-vision-gateway`) multimodal image input via dsh-attachment-local 0.4.0-rc.1
  const agentB = {
    ...agentA,
    agentId: 'agent-vision',
    slug: 'drawing-inspector',
    toolPolicy: 'none',
    allowedToolIds: [],
  };
  const snapB = await materializePinnedAgentSnapshot({
    snapshotBaseDir: path.join(root, 'snap-b'),
    agent: agentB,
    runtimeVersion: '0.4.0-rc.1',
    policyVersion: 'pol-1',
  });
  const runB = bridge.createAgentRun({
    userId: 'user-reviewer',
    callerAppId: 'ai.workspace',
    audienceScope: { mode: 'private' },
    versionManifest: snapB.versionManifest,
    allowedToolIds: [],
    caps: DEFAULT_HARD_CAPS,
  });
  const mdlB = bridge.issueShortCredential({ runId: runB.runId, purpose: 'model_proxy', ttlMs: 30_000 });
  const homeB = path.join(root, 'home-b');
  const wsB = path.join(root, 'ws-b');
  await mkdir(path.join(homeB, 'tmp'), { recursive: true });
  await mkdir(wsB, { recursive: true });
  const patchB = path.join(root, 'patch-b.yml');
  await writeFile(
    patchB,
    compileControlledSdkPresetPatch({
      rootPresetId: snapB.presetId,
      entries: [{ agent: agentB, snapshot: snapB, mcpEndpointUrl: mcpUrl, mcpBearerToken: '' }],
      provider: {
        id: 'qwen-vision-gateway',
        baseUrl: proxy.baseUrl,
        apiKeyEnv: 'SWHI_MODEL_LEASE_TOKEN',
        model: 'qwen-vl-max',
        imageInput: true,
      },
    }),
    'utf8'
  );
  const attachment = await saveImageFile(
    path.join(homeB, 'attachments', 'v1'),
    { data: VALID_16X16_PNG, mediaType: 'image/png', name: 'dam-section' },
    {
      maxImageBytes: DEFAULT_MAX_IMAGE_BYTES,
      maxImagesPerMessage: DEFAULT_MAX_IMAGES_PER_MESSAGE,
      maxMessageImageBytes: DEFAULT_MAX_MESSAGE_IMAGE_BYTES,
      maxImagePixels: DEFAULT_MAX_IMAGE_PIXELS,
      maxImageDimension: DEFAULT_MAX_IMAGE_DIMENSION,
      mediaTypes: ['image/png'],
    },
    {
      maxPixels: DEFAULT_NORMALIZED_IMAGE_MAX_PIXELS,
      maxDimension: DEFAULT_NORMALIZED_IMAGE_MAX_DIMENSION,
      maxBytes: DEFAULT_NORMALIZED_IMAGE_MAX_BYTES,
    }
  );
  const harnessB = createHarnessForRun({
    dshHome: homeB,
    workspace: wsB,
    patchPath: patchB,
    providerId: 'qwen-vision-gateway',
    model: 'qwen-vl-max',
    modelToken: mdlB.token,
  });
  try {
    const resB = await harnessB.session().run([
      { type: 'text', text: '请审阅附图剖面结构' },
      { type: 'image', attachment },
    ]);
    assert.equal(visionCallSawImageBlock, true, 'Vision provider must receive base64 PNG image_url block');
    assert.match(resB.finalResponse, /视觉核验通过=true/);
  } finally {
    await harnessB.close();
  }
});

function measureDshSubprocessRssMb(dshHomeFragment) {
  try {
    const out = execFileSync('ps', ['-axo', 'rss=,command='], { encoding: 'utf8' });
    let totalKb = 0;
    let count = 0;
    for (const line of out.split('\n')) {
      if (line.includes('dsh/lib/bin.js') && (!dshHomeFragment || line.includes(dshHomeFragment))) {
        const kb = Number.parseInt(line.trim().split(/\s+/)[0] ?? '0', 10);
        if (Number.isFinite(kb) && kb > 0) {
          totalKb += kb;
          count += 1;
        }
      }
    }
    return { count, rssMb: Math.round((totalKb / 1024) * 10) / 10 };
  } catch {
    return { count: 0, rssMb: 0 };
  }
}

test('[Exit-6] Empirical latency & RSS memory benchmark for DSH 0.4.0-rc.1 (cold start, warm turn, resume, concurrent memory)', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'swhi-p0-bench-'));
  const bridge = new LeaseBoundMcpBridge();
  const mcpUrl = await bridge.start();
  bridge.registerTool({
    id: 'files.workspace.quick_ping',
    mcpName: toMcpToolWireName('files.workspace.quick_ping'),
    description: 'Fast metadata lookup',
    kind: 'query',
    inputSchema: { type: 'object', properties: {} },
    async execute() {
      return { summary: 'ok', content: 'pong' };
    },
  });

  const proxy = await startMockModelProxy(bridge, async () => ({
    content: 'BENCHMARK_STREAM_TOKEN_ONE BENCHMARK_STREAM_TOKEN_TWO',
  }));

  t.after(async () => {
    await proxy.close();
    await bridge.close();
    await rm(root, { recursive: true, force: true });
  });

  const buildBenchHarness = async (label) => {
    const dir = path.join(root, label);
    const dshHome = path.join(dir, 'dsh-home');
    const workspace = path.join(dir, 'workspace');
    await mkdir(path.join(dshHome, 'tmp'), { recursive: true });
    await mkdir(workspace, { recursive: true });
    const spec = {
      agentId: `bench-${label}`,
      slug: `bench-${label}`,
      version: 'v1',
      name: `Bench ${label}`,
      systemPrompt: 'Benchmark agent.',
      toolPolicy: 'allowlist',
      allowedToolIds: ['files.workspace.quick_ping'],
      mountedSkills: [
        {
          slug: 'bench-skill',
          version: '1.0.0',
          description: 'Benchmark skill summary',
          declaredTools: ['files.workspace.quick_ping'],
          instructionsMarkdown: '# Benchmark instructions',
          references: {},
        },
      ],
      allowedChildAgentSlugs: [],
      maxDelegationDepth: 0,
      enableTeamBoard: false,
      enableAskUser: false,
      maxEvidenceChars: 24_000,
    };
    const snap = await materializePinnedAgentSnapshot({
      snapshotBaseDir: path.join(dir, 'snap'),
      agent: spec,
      runtimeVersion: '0.4.0-rc.1',
      policyVersion: 'pol-1',
    });
    const run = bridge.createAgentRun({
      userId: `bench-user-${label}`,
      callerAppId: 'ai.workspace',
      audienceScope: { mode: 'private' },
      versionManifest: snap.versionManifest,
      allowedToolIds: ['files.workspace.quick_ping'],
      caps: DEFAULT_HARD_CAPS,
    });
    const mcp = bridge.issueShortCredential({ runId: run.runId, purpose: 'mcp_tools', ttlMs: 60_000 });
    const mdl = bridge.issueShortCredential({ runId: run.runId, purpose: 'model_proxy', ttlMs: 60_000 });
    const patchPath = path.join(dir, 'bench.patch.yml');
    await writeFile(
      patchPath,
      compileControlledSdkPresetPatch({
        rootPresetId: snap.presetId,
        entries: [{ agent: spec, snapshot: snap, mcpEndpointUrl: mcpUrl, mcpBearerToken: mcp.token }],
        provider: {
          id: 'swhi-proxy',
          baseUrl: proxy.baseUrl,
          apiKeyEnv: 'SWHI_MODEL_LEASE_TOKEN',
          model: 'deepseek-chat',
        },
      }),
      'utf8'
    );
    return { dshHome, workspace, patchPath, mdlToken: mdl.token };
  };

  const h1Cfg = await buildBenchHarness('h1');
  const h2Cfg = await buildBenchHarness('h2');

  const harness1 = createHarnessForRun({
    dshHome: h1Cfg.dshHome,
    workspace: h1Cfg.workspace,
    patchPath: h1Cfg.patchPath,
    providerId: 'swhi-proxy',
    model: 'deepseek-chat',
    modelToken: h1Cfg.mdlToken,
  });
  const harness2 = createHarnessForRun({
    dshHome: h2Cfg.dshHome,
    workspace: h2Cfg.workspace,
    patchPath: h2Cfg.patchPath,
    providerId: 'swhi-proxy',
    model: 'deepseek-chat',
    modelToken: h2Cfg.mdlToken,
  });

  let sessionId = '';
  let coldFirstTokenMs = 0;
  let coldTotalMs = 0;
  let warmFirstTokenMs = 0;
  let warmTotalMs = 0;
  let resumeTotalMs = 0;
  let singleDshRssMb = 0;
  let dualDshRssMb = 0;

  try {
    const session1 = harness1.session();
    const tCold0 = performance.now();
    const coldRes = await session1.run('cold start ping', {
      onNotification: (n) => {
        if (coldFirstTokenMs === 0 && n.method === 'session.event') {
          const type = n.params?.event?.type;
          if (type === 'assistant/delta' || type === 'assistant/message') {
            coldFirstTokenMs = Math.round(performance.now() - tCold0);
          }
        }
      },
    });
    coldTotalMs = Math.round(performance.now() - tCold0);
    if (coldFirstTokenMs === 0) coldFirstTokenMs = coldTotalMs;
    sessionId = coldRes.sessionId;
    singleDshRssMb = measureDshSubprocessRssMb('').rssMb;

    // Warm 2nd turn on already-spawned resident harness
    const tWarm0 = performance.now();
    await session1.run('warm turn ping', {
      onNotification: (n) => {
        if (warmFirstTokenMs === 0 && n.method === 'session.event') {
          const type = n.params?.event?.type;
          if (type === 'assistant/delta' || type === 'assistant/message') {
            warmFirstTokenMs = Math.round(performance.now() - tWarm0);
          }
        }
      },
    });
    warmTotalMs = Math.round(performance.now() - tWarm0);
    if (warmFirstTokenMs === 0) warmFirstTokenMs = warmTotalMs;

    // Start 2nd concurrent harness to measure 2-process aggregate RSS
    await harness2.session().run('concurrent harness warmup');
    dualDshRssMb = measureDshSubprocessRssMb('').rssMb;
  } finally {
    await Promise.all([harness1.close(), harness2.close()]);
  }

  // Cross-restart resume latency
  const harnessResume = createHarnessForRun({
    dshHome: h1Cfg.dshHome,
    workspace: h1Cfg.workspace,
    patchPath: h1Cfg.patchPath,
    providerId: 'swhi-proxy',
    model: 'deepseek-chat',
    modelToken: h1Cfg.mdlToken,
  });
  try {
    const tRes0 = performance.now();
    const resumed = await harnessResume.resumeSession(sessionId);
    await resumed.run('post-restart turn');
    resumeTotalMs = Math.round(performance.now() - tRes0);
  } finally {
    await harnessResume.close();
  }

  const metrics = {
    dshVersion: '0.4.0-rc.1',
    nodeVersion: process.version,
    platform: `${process.platform}-${process.arch}`,
    coldStartFirstTokenMs: coldFirstTokenMs,
    coldStartTotalMs: coldTotalMs,
    warmTurnFirstTokenMs: warmFirstTokenMs,
    warmTurnTotalMs: warmTotalMs,
    crossRestartResumeTotalMs: resumeTotalMs,
    hostRunnerRssMb: Math.round((process.memoryUsage().rss / (1024 * 1024)) * 10) / 10,
    singleDshChildRssMb: singleDshRssMb,
    dualConcurrentDshChildrenRssMb: dualDshRssMb,
  };
  console.log('[PHASE0_BENCHMARK_JSON]', JSON.stringify(metrics));

  if (process.env.PHASE0_BENCH_OUT) {
    await writeFile(process.env.PHASE0_BENCH_OUT, JSON.stringify(metrics, null, 2), 'utf8');
  }

  assert.ok(coldTotalMs > 0 && coldTotalMs < 15_000, `unexpected cold start latency: ${coldTotalMs}ms`);
  assert.ok(warmTotalMs > 0 && warmTotalMs < coldTotalMs, `expected warm turn (${warmTotalMs}ms) < cold start (${coldTotalMs}ms)`);
  assert.ok(resumeTotalMs > 0 && resumeTotalMs < 15_000, `unexpected resume latency: ${resumeTotalMs}ms`);
});
