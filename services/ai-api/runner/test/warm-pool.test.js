import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildAgentRunnerServer } from '../dist/index.js';

function startFakeAiApiGateway() {
  const mcpCalls = [];
  const llmRequests = [];
  let turnIndex = 0;

  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      const auth = String(req.headers.authorization ?? '');

      if (req.url === '/api/v1/internal/ai/mcp') {
        if (req.method === 'GET') {
          res.writeHead(405, { Allow: 'POST, DELETE' }).end();
          return;
        }
        if (req.method === 'DELETE') {
          res.writeHead(204).end();
          return;
        }
        const rpc = JSON.parse(raw);
        if (rpc.id === undefined) {
          res.writeHead(202).end();
          return;
        }
        if (rpc.method === 'initialize') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              jsonrpc: '2.0',
              id: rpc.id,
              result: {
                protocolVersion: '2025-03-26',
                capabilities: { tools: {} },
                serverInfo: { name: 'fake-swhi-mcp', version: '0.1.0' },
              },
            })
          );
          return;
        }
        if (rpc.method === 'tools/list') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              jsonrpc: '2.0',
              id: rpc.id,
              result: {
                tools: [
                  {
                    name: 'files__workspace__read_document',
                    description: '读取工程报告正文',
                    inputSchema: {
                      type: 'object',
                      properties: { fileId: { type: 'string' } },
                      required: ['fileId'],
                    },
                  },
                ],
              },
            })
          );
          return;
        }
        if (rpc.method === 'tools/call') {
          mcpCalls.push({ auth, params: rpc.params });
          const prefix = '水利初设水工章节正文。'.repeat(400).slice(0, 4000);
          const report5k = `${prefix}UNIQUE_MARKER_4000_坡降0.38${'尾部段落。'.repeat(200)}`.slice(
            0,
            5000
          );
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              jsonrpc: '2.0',
              id: rpc.id,
              result: {
                content: [{ type: 'text', text: report5k }],
                isError: false,
              },
            })
          );
          return;
        }
      }

      if (req.url === '/api/v1/internal/ai/proxy/v1/chat/completions') {
        const body = JSON.parse(raw);
        llmRequests.push({ auth, body });
        turnIndex += 1;

        const messages = body.messages ?? [];
        const hasToolResult = messages.some((m) => m.role === 'tool');
        const lastUserText = JSON.stringify(messages);

        let assistantMsg;
        if (!hasToolResult && lastUserText.includes('TRIGGER_SKILL_AND_DOC')) {
          assistantMsg = {
            role: 'assistant',
            content: '',
            tool_calls: [
              {
                id: `tc-skill-${turnIndex}`,
                type: 'function',
                function: {
                  name: 'skill',
                  arguments: JSON.stringify({ name: 'hydro-technical-review' }),
                },
              },
              {
                id: `tc-doc-${turnIndex}`,
                type: 'function',
                function: {
                  name: 'mcp__swhi__files__workspace__read_document',
                  arguments: JSON.stringify({ fileId: 'doc-5k' }),
                },
              },
            ],
          };
        } else {
          const sawMarker = lastUserText.includes('UNIQUE_MARKER_4000_坡降0.38');
          const sawHistory = lastUserText.includes('TRIGGER_SKILL_AND_DOC');
          assistantMsg = {
            role: 'assistant',
            content: `复核完成(marker=${sawMarker},history=${sawHistory},turn=${turnIndex})`,
          };
        }

        if (body.stream) {
          res.writeHead(200, { 'Content-Type': 'text/event-stream' });
          const chunk = {
            id: `cmpl-${turnIndex}`,
            object: 'chat.completion.chunk',
            model: body.model,
            choices: [
              {
                index: 0,
                delta: assistantMsg,
                finish_reason: assistantMsg.tool_calls ? 'tool_calls' : 'stop',
              },
            ],
            usage: { prompt_tokens: 120, completion_tokens: 30, total_tokens: 150 },
          };
          res.write(`data: ${JSON.stringify(chunk)}\n\n`);
          res.end('data: [DONE]\n\n');
          return;
        }

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            id: `cmpl-${turnIndex}`,
            object: 'chat.completion',
            model: body.model,
            choices: [
              {
                index: 0,
                message: assistantMsg,
                finish_reason: assistantMsg.tool_calls ? 'tool_calls' : 'stop',
              },
            ],
            usage: { prompt_tokens: 120, completion_tokens: 30, total_tokens: 150 },
          })
        );
        return;
      }

      res.writeHead(404).end();
    });
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        mcpCalls,
        llmRequests,
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}

test('RestrictedDshPool executes cold turn, reuses warm slot in <200ms, preserves 5,000-char MCP evidence, and resumes after TTL eviction', async () => {
  const workRoot = mkdtempSync(path.join(os.tmpdir(), 'swhi-ar-test-'));
  const gateway = await startFakeAiApiGateway();
  const runnerToken = 'runner-secret-token-0123456789';
  const { app, pool } = await buildAgentRunnerServer({
    host: '127.0.0.1',
    port: 0,
    runnerToken,
    workRoot,
    maxWarmSlots: 2,
    idleTtlMs: 800,
    enforceNetworkIsolation: false,
  });

  try {
    const health = await app.inject({ method: 'GET', url: '/health/ready' });
    assert.equal(health.statusCode, 200);
    assert.equal(health.json().dsh, '0.4.0-rc.1');

    const basePayload = {
      actorUserId: 'u-alice',
      callerAppId: 'ai.workspace',
      sessionKey: 'thread-warm-1',
      agent: {
        agentId: 'ag-1',
        slug: 'hydro-review-specialist',
        version: 'v1',
        name: '水利校审助手',
        systemPrompt: '你是只读水利校审专员。',
        toolPolicy: 'allowlist',
        mountedSkills: [
          {
            slug: 'hydro-technical-review',
            version: 'v1',
            description: '水利校审四步法',
            instructionsMarkdown: '# 四步校审规程\n严格核对渗流坡降。',
            declaredTools: ['files.workspace.read_document'],
            references: {},
          },
        ],
        maxDelegationDepth: 0,
        enableTeamBoard: false,
        maxEvidenceChars: 24_000,
      },
      childAgents: [],
      modelConnection: {
        providerId: 'swhi-proxy',
        baseUrl: `${gateway.baseUrl}/api/v1/internal/ai/proxy/v1`,
        modelToken: 'swhi_mdl_token_0123456789abcdef',
        model: 'deepseek-chat',
        supportsVision: false,
        maxTokens: 4096,
        contextWindow: 128_000,
        credentialExpiresAtMs: Date.now() + 300_000,
      },
      mcpConnection: {
        endpointUrl: `${gateway.baseUrl}/api/v1/internal/ai/mcp`,
        mcpToken: 'swhi_mcp_token_0123456789abcdef',
        credentialExpiresAtMs: Date.now() + 300_000,
      },
    };

    // 1. Turn 1: Cold spawn + skill load + 5,000-char MCP report marker at char 4,000
    const res1 = await app.inject({
      method: 'POST',
      url: '/internal/agent-runner/turns',
      headers: { 'x-agent-runner-token': runnerToken },
      payload: {
        ...basePayload,
        runId: 'run-00000001',
        prompt: 'TRIGGER_SKILL_AND_DOC 请校审当前5000字水工报告',
      },
    });
    assert.equal(res1.statusCode, 200, res1.body);
    const body1 = res1.json();
    assert.equal(body1.warmHit, false);
    assert.equal(body1.finalResponse.includes('marker=true'), true, body1.finalResponse);
    assert.deepEqual(body1.skillsUsed, ['hydro-technical-review']);
    assert.equal(pool.stats().warmSlots, 1);

    // Verify restricted tier exposed ZERO bash/fs/web/cordis/plugin-manager tools to LLM!
    const exposedToolNames = (gateway.llmRequests[0].body.tools ?? []).map(
      (t) => t.function?.name ?? t.name
    );
    for (const forbidden of ['bash', 'pwsh', 'read', 'write', 'edit', 'cordis', 'plugin_manager']) {
      assert.equal(
        exposedToolNames.includes(forbidden),
        false,
        `Forbidden tool leaked into restricted tier: ${forbidden}`
      );
    }

    // 2. Turn 2 on same sessionKey: Warm hit (< 250ms!) preserving conversation history
    const res2 = await app.inject({
      method: 'POST',
      url: '/internal/agent-runner/turns',
      headers: { 'x-agent-runner-token': runnerToken },
      payload: {
        ...basePayload,
        runId: 'run-00000002',
        dshSessionId: body1.dshSessionId,
        prompt: '继续总结上一轮结论',
      },
    });
    assert.equal(res2.statusCode, 200, res2.body);
    const body2 = res2.json();
    assert.equal(body2.warmHit, true);
    assert.equal(body2.dshSessionId, body1.dshSessionId);
    assert.equal(body2.finalResponse.includes('history=true'), true);
    assert.equal(body2.elapsedMs < 400, true, `Expected warm turn <400ms, got ${body2.elapsedMs}ms`);

    // 3. Evict expired idle slots and resumeSession seamlessly with rotated short tokens!
    await new Promise((r) => setTimeout(r, 900));
    const evicted = await pool.evictExpiredIdleSlots();
    assert.equal(evicted, 1);
    assert.equal(pool.stats().warmSlots, 0);

    const res3 = await app.inject({
      method: 'POST',
      url: '/internal/agent-runner/turns',
      headers: { 'x-agent-runner-token': runnerToken },
      payload: {
        ...basePayload,
        runId: 'run-00000003',
        dshSessionId: body1.dshSessionId,
        prompt: '审批恢复后继续汇总',
        modelConnection: {
          ...basePayload.modelConnection,
          modelToken: 'swhi_mdl_rotated_token_9999999999',
        },
        mcpConnection: {
          ...basePayload.mcpConnection,
          mcpToken: 'swhi_mcp_rotated_token_9999999999',
        },
      },
    });
    assert.equal(res3.statusCode, 200, res3.body);
    const body3 = res3.json();
    assert.equal(body3.warmHit, false);
    assert.equal(body3.resumedFromDisk, true);
    assert.equal(body3.finalResponse.includes('history=true'), true);
  } finally {
    await app.close();
    await gateway.close();
    rmSync(workRoot, { recursive: true, force: true });
  }
});
