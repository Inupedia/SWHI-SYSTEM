import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { LockedRunVersionManifest } from './declarative-preset.js';

export type ShortCredentialPurpose = 'model_proxy' | 'mcp_tools';

export interface RunHardExecutionCaps {
  maxDelegationDepth: number;
  maxParallelSubagents: number;
  maxToolCalls: number;
  maxMutationPlans: number;
  maxEvidenceBytes: number;
  deadlineMs: number;
  /** Optional token quota; 0 = unlimited fee/token quota for full testing. */
  maxTotalTokens: number;
}

export interface RootRunBudgetLedger {
  readonly rootRunId: string;
  readonly startedAtMs: number;
  readonly caps: RunHardExecutionCaps;
  toolCalls: number;
  mutationPlans: number;
  modelCalls: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export interface AgentRunRecord {
  readonly runId: string;
  readonly rootRunId: string;
  readonly parentRunId: string | null;
  readonly delegationDepth: number;
  readonly userId: string;
  readonly callerAppId: string;
  readonly audienceScope: { mode: 'private' | 'shared'; memberIds?: string[]; projectId?: string };
  readonly versionManifest: LockedRunVersionManifest;
  /** Immutable tool authorization ceiling computed at run creation / re-verified on renewal. */
  allowedToolIds: Set<string>;
  readonly referenceFiles: Map<string, string>;
  status: 'active' | 'paused_for_approval' | 'completed' | 'failed';
}

export interface ShortAccessCredential {
  readonly tokenHash: string;
  readonly purpose: ShortCredentialPurpose;
  readonly runId: string;
  readonly expiresAtMs: number;
  revoked: boolean;
}

export interface SwhiMcpToolSpec {
  /** SWHI canonical tool id, e.g. `files.workspace.read_document`. */
  id: string;
  /** MCP-safe wire name `[a-zA-Z0-9_-]+`, e.g. `files_workspace__read_document`. */
  mcpName: string;
  description: string;
  kind: 'query' | 'mutation_plan';
  inputSchema: Record<string, unknown>;
  execute: (
    args: Record<string, unknown>,
    ctx: { run: AgentRunRecord; ledger: RootRunBudgetLedger }
  ) => Promise<{
    summary: string;
    content: string;
    planToken?: string;
    evidenceChars?: number;
  }>;
}

function sha256(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}

export function toMcpToolWireName(swhiToolId: string): string {
  return swhiToolId.replace(/\./g, '_');
}

/**
 * Lease-bound Governance & Internal MCP Streamable-HTTP Bridge.
 *
 * Enforces all expert-review invariants:
 *  1. Separates long-lived AgentRunRecord lifecycle from short-lived, single-purpose
 *     (`model_proxy` vs `mcp_tools`) renewable credentials.
 *  2. Enforces per-agent MCP authorization ceiling; MCP only exposes `query` and
 *     two-phase `mutation_plan` tools (never direct `commit`).
 *  3. Shares one `RootRunBudgetLedger` across parent and all delegated child subagents.
 *  4. Re-verifies live user/audience permissions before renewing expired credentials
 *     after a human-approval pause.
 */
export class LeaseBoundMcpBridge {
  private readonly rootLedgers = new Map<string, RootRunBudgetLedger>();
  private readonly runs = new Map<string, AgentRunRecord>();
  private readonly credentials = new Map<string, ShortAccessCredential>();
  private readonly toolsByWireName = new Map<string, SwhiMcpToolSpec>();
  private readonly toolsById = new Map<string, SwhiMcpToolSpec>();
  private readonly pendingPlans = new Map<
    string,
    { planToken: string; runId: string; userId: string; toolId: string; payload: Record<string, unknown>; status: 'pending' | 'committed' }
  >();
  private server: http.Server | null = null;
  private nowFn: () => number;

  constructor(options?: { now?: () => number }) {
    this.nowFn = options?.now ?? (() => Date.now());
  }

  registerTool(tool: SwhiMcpToolSpec): void {
    this.toolsByWireName.set(tool.mcpName, tool);
    this.toolsById.set(tool.id, tool);
  }

  createAgentRun(params: {
    runId?: string;
    parentRunId?: string | null;
    userId: string;
    callerAppId: string;
    audienceScope: AgentRunRecord['audienceScope'];
    versionManifest: LockedRunVersionManifest;
    allowedToolIds: Iterable<string>;
    referenceFiles?: Map<string, string>;
    caps: RunHardExecutionCaps;
  }): AgentRunRecord {
    const runId = params.runId ?? randomUUID();
    let rootRunId = runId;
    let delegationDepth = 0;

    if (params.parentRunId) {
      const parent = this.runs.get(params.parentRunId);
      if (!parent) throw new Error(`Unknown parentRunId: ${params.parentRunId}`);
      rootRunId = parent.rootRunId;
      delegationDepth = parent.delegationDepth + 1;
      const ledger = this.rootLedgers.get(rootRunId)!;
      if (delegationDepth > ledger.caps.maxDelegationDepth) {
        throw new Error(`DELEGATION_DEPTH_EXCEEDED: ${delegationDepth} > ${ledger.caps.maxDelegationDepth}`);
      }
      for (const toolId of params.allowedToolIds) {
        if (!parent.allowedToolIds.has(toolId)) {
          throw new Error(`CHILD_SCOPE_ESCALATION: child requested "${toolId}" outside parent ceiling`);
        }
      }
    } else {
      this.rootLedgers.set(rootRunId, {
        rootRunId,
        startedAtMs: this.nowFn(),
        caps: params.caps,
        toolCalls: 0,
        mutationPlans: 0,
        modelCalls: 0,
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
      });
    }

    const record: AgentRunRecord = {
      runId,
      rootRunId,
      parentRunId: params.parentRunId ?? null,
      delegationDepth,
      userId: params.userId,
      callerAppId: params.callerAppId,
      audienceScope: params.audienceScope,
      versionManifest: params.versionManifest,
      allowedToolIds: new Set(params.allowedToolIds),
      referenceFiles: params.referenceFiles ?? new Map(),
      status: 'active',
    };
    this.runs.set(runId, record);
    return record;
  }

  issueShortCredential(params: {
    runId: string;
    purpose: ShortCredentialPurpose;
    ttlMs: number;
  }): { token: string; expiresAtMs: number } {
    const run = this.runs.get(params.runId);
    if (!run) throw new Error(`Unknown runId: ${params.runId}`);
    const prefix = params.purpose === 'mcp_tools' ? 'swhi_mcp_' : 'swhi_mdl_';
    const token = `${prefix}${randomBytes(24).toString('hex')}`;
    const expiresAtMs = this.nowFn() + Math.max(1, params.ttlMs);
    this.credentials.set(sha256(token), {
      tokenHash: sha256(token),
      purpose: params.purpose,
      runId: params.runId,
      expiresAtMs,
      revoked: false,
    });
    return { token, expiresAtMs };
  }

  /**
   * Re-authenticates a paused run after human approval or short-credential expiry.
   * Re-computes live user permission ceiling before minting new short-lived tokens.
   */
  renewShortCredentialsAfterReauth(params: {
    runId: string;
    ttlMs: number;
    verifyLiveCeiling: (run: AgentRunRecord) => { ok: boolean; currentAllowedToolIds: string[]; reason?: string };
  }): { mcpToken: string; modelToken: string; expiresAtMs: number } {
    const run = this.runs.get(params.runId);
    if (!run) throw new Error(`Unknown runId: ${params.runId}`);
    const check = params.verifyLiveCeiling(run);
    if (!check.ok) {
      run.status = 'failed';
      throw Object.assign(new Error(check.reason ?? 'REAUTH_PERMISSION_REVOKED'), {
        statusCode: 403,
        code: 'REAUTH_PERMISSION_REVOKED',
      });
    }
    run.allowedToolIds = new Set(check.currentAllowedToolIds);
    run.status = 'active';
    const mcp = this.issueShortCredential({ runId: run.runId, purpose: 'mcp_tools', ttlMs: params.ttlMs });
    const mdl = this.issueShortCredential({ runId: run.runId, purpose: 'model_proxy', ttlMs: params.ttlMs });
    return { mcpToken: mcp.token, modelToken: mdl.token, expiresAtMs: mcp.expiresAtMs };
  }

  authenticateBearer(
    authHeader: string | undefined,
    expectedPurpose: ShortCredentialPurpose
  ): { run: AgentRunRecord; ledger: RootRunBudgetLedger } {
    if (!authHeader?.startsWith('Bearer ')) {
      throw Object.assign(new Error('MISSING_BEARER_TOKEN'), { statusCode: 401, code: 'MISSING_BEARER_TOKEN' });
    }
    const raw = authHeader.slice('Bearer '.length).trim();
    const cred = this.credentials.get(sha256(raw));
    if (!cred || cred.revoked) {
      throw Object.assign(new Error('INVALID_LEASE_TOKEN'), { statusCode: 401, code: 'INVALID_LEASE_TOKEN' });
    }
    if (cred.purpose !== expectedPurpose) {
      throw Object.assign(
        new Error(`TOKEN_PURPOSE_MISMATCH: expected ${expectedPurpose}, got ${cred.purpose}`),
        { statusCode: 403, code: 'TOKEN_PURPOSE_MISMATCH' }
      );
    }
    if (this.nowFn() >= cred.expiresAtMs) {
      throw Object.assign(new Error('LEASE_TOKEN_EXPIRED'), { statusCode: 401, code: 'LEASE_TOKEN_EXPIRED' });
    }
    const run = this.runs.get(cred.runId)!;
    const ledger = this.rootLedgers.get(run.rootRunId)!;
    if (this.nowFn() - ledger.startedAtMs > ledger.caps.deadlineMs) {
      throw Object.assign(new Error('RUN_DEADLINE_EXCEEDED'), { statusCode: 429, code: 'RUN_DEADLINE_EXCEEDED' });
    }
    return { run, ledger };
  }

  /**
   * Single authoritative token usage accounting point (called ONLY by the model proxy).
   */
  recordAuthoritativeModelUsage(
    authHeader: string | undefined,
    delta: { inputTokens: number; outputTokens: number; totalTokens: number }
  ): { run: AgentRunRecord; ledger: RootRunBudgetLedger } {
    const { run, ledger } = this.authenticateBearer(authHeader, 'model_proxy');
    if (ledger.caps.maxTotalTokens > 0 && ledger.totalTokens + delta.totalTokens > ledger.caps.maxTotalTokens) {
      throw Object.assign(new Error('TOKEN_QUOTA_EXCEEDED'), { statusCode: 429, code: 'TOKEN_QUOTA_EXCEEDED' });
    }
    ledger.modelCalls += 1;
    ledger.inputTokens += delta.inputTokens;
    ledger.outputTokens += delta.outputTokens;
    ledger.totalTokens += delta.totalTokens;
    return { run, ledger };
  }

  getRootLedger(rootRunId: string): RootRunBudgetLedger | undefined {
    return this.rootLedgers.get(rootRunId);
  }

  commitPlanAsHuman(params: { actorUserId: string; planToken: string }): { toolId: string; payload: Record<string, unknown> } {
    const plan = this.pendingPlans.get(params.planToken);
    if (!plan) throw Object.assign(new Error('PLAN_NOT_FOUND'), { statusCode: 404 });
    if (plan.userId !== params.actorUserId) {
      throw Object.assign(new Error('PLAN_ACTOR_MISMATCH'), { statusCode: 403 });
    }
    plan.status = 'committed';
    return { toolId: plan.toolId, payload: plan.payload };
  }

  async start(port = 0): Promise<string> {
    this.server = http.createServer((req, res) => {
      void this.handleHttp(req, res);
    });
    await new Promise<void>((resolve) => this.server!.listen(port, '127.0.0.1', resolve));
    const addr = this.server.address() as AddressInfo;
    return `http://127.0.0.1:${addr.port}/mcp`;
  }

  async close(): Promise<void> {
    if (!this.server) return;
    const srv = this.server;
    this.server = null;
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }

  private async handleHttp(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    if (req.url !== '/mcp') {
      res.writeHead(404, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: 'not_found' }));
      return;
    }
    if (req.method !== 'POST') {
      res.writeHead(405, { 'Content-Type': 'application/json', Allow: 'POST' }).end(
        JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message: 'Method Not Allowed' }, id: null })
      );
      return;
    }

    let auth: { run: AgentRunRecord; ledger: RootRunBudgetLedger };
    try {
      auth = this.authenticateBearer(req.headers.authorization, 'mcp_tools');
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 401;
      const code = (err as { code?: string }).code ?? 'UNAUTHORIZED';
      res.writeHead(status, { 'Content-Type': 'application/json' }).end(
        JSON.stringify({ error: code, message: (err as Error).message })
      );
      return;
    }

    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk));
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
      jsonrpc: '2.0';
      id?: string | number | null;
      method: string;
      params?: Record<string, unknown>;
    };

    if (body.id === undefined) {
      res.writeHead(202).end();
      return;
    }

    const reply = (result: unknown) => {
      res
        .writeHead(200, {
          'Content-Type': 'application/json',
          'Mcp-Session-Id': auth.run.runId,
        })
        .end(JSON.stringify({ jsonrpc: '2.0', id: body.id, result }));
    };
    const replyError = (code: number, message: string) => {
      res
        .writeHead(200, { 'Content-Type': 'application/json' })
        .end(JSON.stringify({ jsonrpc: '2.0', id: body.id, error: { code, message } }));
    };

    if (body.method === 'initialize') {
      reply({
        protocolVersion: '2025-03-26',
        capabilities: { tools: {} },
        serverInfo: { name: 'swhi-internal-mcp-bridge', version: '0.1.0' },
      });
      return;
    }

    if (body.method === 'ping') {
      reply({});
      return;
    }

    if (body.method === 'tools/list') {
      const tools: Array<Record<string, unknown>> = [];
      for (const toolId of [...auth.run.allowedToolIds].sort()) {
        const spec = this.toolsById.get(toolId);
        if (!spec) continue;
        tools.push({
          name: spec.mcpName,
          description: spec.description,
          inputSchema: spec.inputSchema,
        });
      }
      if (auth.run.referenceFiles.size > 0) {
        tools.push({
          name: 'read_skill_reference',
          description: 'Read an authorized reference document bundled with a mounted Skill version.',
          inputSchema: {
            type: 'object',
            properties: {
              key: {
                type: 'string',
                description: `Reference key (<skillSlug>/<file>). Available: ${[...auth.run.referenceFiles.keys()].join(', ')}`,
              },
            },
            required: ['key'],
          },
        });
      }
      reply({ tools });
      return;
    }

    if (body.method === 'tools/call') {
      const rawName = String(body.params?.name ?? '');
      const args = (body.params?.arguments ?? {}) as Record<string, unknown>;

      if (auth.ledger.toolCalls >= auth.ledger.caps.maxToolCalls) {
        replyError(-32001, `MAX_TOOL_CALLS_EXCEEDED (${auth.ledger.caps.maxToolCalls})`);
        return;
      }

      if (rawName === 'read_skill_reference') {
        const key = String(args.key ?? '');
        const filePath = auth.run.referenceFiles.get(key);
        if (!filePath) {
          replyError(-32003, `SKILL_REFERENCE_NOT_AUTHORIZED: ${key}`);
          return;
        }
        auth.ledger.toolCalls += 1;
        const rawText = await readFile(filePath, 'utf8');
        const sliced = Buffer.from(rawText, 'utf8')
          .subarray(0, auth.ledger.caps.maxEvidenceBytes)
          .toString('utf8');
        reply({ content: [{ type: 'text', text: sliced }], isError: false });
        return;
      }

      const spec = this.toolsByWireName.get(rawName);
      if (!spec || !auth.run.allowedToolIds.has(spec.id)) {
        replyError(-32003, `TOOL_NOT_AUTHORIZED: ${rawName}`);
        return;
      }
      if (spec.kind === 'mutation_plan' && auth.ledger.mutationPlans >= auth.ledger.caps.maxMutationPlans) {
        replyError(-32002, `MAX_MUTATION_PLANS_EXCEEDED (${auth.ledger.caps.maxMutationPlans})`);
        return;
      }

      auth.ledger.toolCalls += 1;
      if (spec.kind === 'mutation_plan') auth.ledger.mutationPlans += 1;

      const out = await spec.execute(args, auth);
      if (spec.kind === 'mutation_plan') {
        const planToken = out.planToken ?? `plan_${randomUUID()}`;
        this.pendingPlans.set(planToken, {
          planToken,
          runId: auth.run.runId,
          userId: auth.run.userId,
          toolId: spec.id,
          payload: args,
          status: 'pending',
        });
        auth.run.status = 'paused_for_approval';
      }

      const fullBytes = Buffer.from(out.content, 'utf8');
      const truncated = fullBytes.byteLength > auth.ledger.caps.maxEvidenceBytes;
      const delivered = truncated
        ? fullBytes.subarray(0, auth.ledger.caps.maxEvidenceBytes).toString('utf8')
        : out.content;
      const coverageHeader = JSON.stringify({
        summary: out.summary,
        planToken: out.planToken,
        coverage: {
          totalChars: out.content.length,
          deliveredChars: delivered.length,
          complete: !truncated,
        },
      });
      reply({
        content: [{ type: 'text', text: `${coverageHeader}\n\n${delivered}` }],
        isError: false,
      });
      return;
    }

    replyError(-32601, `Method not found: ${body.method}`);
  }
}
