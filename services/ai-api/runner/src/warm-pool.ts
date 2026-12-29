import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  DeepSeekHarness,
  type HarnessNotification,
  type SdkPromptContentBlock,
} from '@deepseek-ai/dsh-sdk-client';
import { TurnConcurrencyLimiter } from './concurrency-limiter.js';
import { buildTurnPatchBundle } from './preset-compiler.js';
import type { RunnerTurnRequest, RunnerTurnResponse } from './schemas.js';

const MODEL_PROXY_KEY_ENV = 'SWHI_MODEL_PROXY_TOKEN';
const CREDENTIAL_SAFETY_MARGIN_MS = 25_000;

interface WarmSlot {
  slotKey: string;
  harness: DeepSeekHarness;
  sessionHomeDir: string;
  cwdDir: string;
  dshSessionId: string | null;
  manifestSha256: string;
  model: string;
  modelToken: string;
  mcpToken: string;
  credentialExpiresAtMs: number;
  busy: boolean;
  lastUsedAtMs: number;
}

export interface RestrictedDshPoolOptions {
  workRoot: string;
  maxWarmSlots: number;
  maxConcurrentTurns?: number;
  maxQueuedTurns?: number;
  queueTimeoutMs?: number;
  idleTtlMs: number;
  dshBin?: string;
}

function deriveSessionDirectoryId(
  actorUserId: string,
  callerAppId: string,
  sessionKey: string
): string {
  return createHash('sha256')
    .update(`${actorUserId}\0${callerAppId}\0${sessionKey}`)
    .digest('hex')
    .slice(0, 32);
}

function buildScrubbedChildEnv(
  sessionRootDir: string,
  modelToken: string
): NodeJS.ProcessEnv {
  return {
    PATH: process.env.PATH ?? '/usr/local/bin:/usr/bin:/bin',
    HOME: path.join(sessionRootDir, 'os-home'),
    TMPDIR: path.join(sessionRootDir, 'tmp'),
    XDG_CACHE_HOME: path.join(sessionRootDir, 'os-home', '.cache'),
    LANG: process.env.LANG ?? 'C.UTF-8',
    NODE_ENV: 'production',
    NO_COLOR: '1',
    [MODEL_PROXY_KEY_ENV]: modelToken,
  };
}

function parseTurnTelemetry(notifications: readonly HarnessNotification[]): {
  skillsUsed: string[];
  subagentSessions: string[];
  toolCallCount: number;
  usage: {
    modelCalls: number;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  };
} {
  const skills = new Set<string>();
  const subagents = new Set<string>();
  const pendingSkillCalls = new Map<string, string>();
  let toolCallCount = 0;
  let modelCalls = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let totalTokens = 0;

  for (const note of notifications) {
    if (note.method === 'subagent.started') {
      const childId = note.params.childSessionId;
      if (typeof childId === 'string' && childId) subagents.add(childId);
      continue;
    }
    if (note.method !== 'session.event') continue;
    const ev = note.params.event as
      | { type?: unknown; data?: Record<string, unknown> }
      | undefined;
    if (!ev || typeof ev.type !== 'string') continue;

    if (ev.type === 'assistant/message' || ev.type === 'assistant/attempt') {
      modelCalls += 1;
      const msg = ev.data?.message as { usage?: Record<string, unknown> } | undefined;
      const usage = (ev.data?.usage ?? msg?.usage) as Record<string, unknown> | undefined;
      const inp = Math.max(0, Number(usage?.inputTokens ?? 0) || 0);
      const out = Math.max(0, Number(usage?.outputTokens ?? 0) || 0);
      const tot = Math.max(0, Number(usage?.totalTokens ?? 0) || inp + out);
      inputTokens += inp;
      outputTokens += out;
      totalTokens += tot;
    } else if (ev.type === 'tool/call') {
      toolCallCount += 1;
      if (ev.data?.name === 'skill') {
        try {
          const parsed = JSON.parse(String(ev.data?.arguments ?? '{}')) as { name?: string };
          const callId = typeof ev.data?.callId === 'string' ? ev.data.callId : '';
          if (parsed.name && callId) pendingSkillCalls.set(callId, parsed.name);
        } catch {
          // ignore malformed arguments
        }
      }
    } else if (ev.type === 'tool/result') {
      const msg = ev.data?.message as
        | { toolCallId?: unknown; source?: { callId?: unknown }; isError?: unknown }
        | undefined;
      const callId =
        typeof msg?.toolCallId === 'string'
          ? msg.toolCallId
          : typeof msg?.source?.callId === 'string'
            ? msg.source.callId
            : '';
      const skillName = pendingSkillCalls.get(callId);
      pendingSkillCalls.delete(callId);
      if (skillName && msg?.isError !== true && ev.data?.error === undefined) {
        skills.add(skillName);
      }
    }
  }

  return {
    skillsUsed: [...skills].sort(),
    subagentSessions: [...subagents],
    toolCallCount,
    usage: { modelCalls, inputTokens, outputTokens, totalTokens },
  };
}

export class RestrictedDshPool {
  private readonly slots = new Map<string, WarmSlot>();
  private readonly limiter: TurnConcurrencyLimiter;
  private readonly sweepTimer: NodeJS.Timeout;

  constructor(private readonly options: RestrictedDshPoolOptions) {
    this.limiter = new TurnConcurrencyLimiter({
      maxConcurrentTurns: options.maxConcurrentTurns ?? options.maxWarmSlots,
      maxQueuedTurns: options.maxQueuedTurns ?? 32,
      queueTimeoutMs: options.queueTimeoutMs ?? 60_000,
    });
    const intervalMs = Math.max(250, Math.min(30_000, Math.floor(options.idleTtlMs / 2)));
    this.sweepTimer = setInterval(() => {
      void this.evictExpiredIdleSlots();
    }, intervalMs);
    this.sweepTimer.unref();
  }

  stats(): {
    warmSlots: number;
    activeSlots: number;
    activeTurns: number;
    queuedTurns: number;
    maxWarmSlots: number;
    maxConcurrentTurns: number;
    idleTtlMs: number;
  } {
    let activeSlots = 0;
    for (const s of this.slots.values()) {
      if (s.busy) activeSlots += 1;
    }
    return {
      warmSlots: this.slots.size,
      activeSlots,
      ...this.limiter.stats(),
      maxWarmSlots: this.options.maxWarmSlots,
      idleTtlMs: this.options.idleTtlMs,
    };
  }

  async evictSession(
    actorUserId: string,
    callerAppId: string,
    sessionKey: string
  ): Promise<boolean> {
    const slotKey = `${actorUserId}\0${callerAppId}\0${sessionKey}`;
    const existing = this.slots.get(slotKey);
    if (!existing) return false;
    this.slots.delete(slotKey);
    await existing.harness.close().catch(() => {});
    return true;
  }

  async evictExpiredIdleSlots(nowMs = Date.now()): Promise<number> {
    let evicted = 0;
    for (const [key, slot] of this.slots.entries()) {
      if (slot.busy) continue;
      const idleExpired = nowMs - slot.lastUsedAtMs >= this.options.idleTtlMs;
      const credExpired = slot.credentialExpiresAtMs - nowMs <= CREDENTIAL_SAFETY_MARGIN_MS;
      if (idleExpired || credExpired) {
        this.slots.delete(key);
        evicted += 1;
        await slot.harness.close().catch(() => {});
      }
    }
    return evicted;
  }

  private async evictLeastRecentlyUsedIdleSlot(): Promise<boolean> {
    let oldestKey: string | null = null;
    let oldestUsedAt = Infinity;
    for (const [key, slot] of this.slots.entries()) {
      if (!slot.busy && slot.lastUsedAtMs < oldestUsedAt) {
        oldestUsedAt = slot.lastUsedAtMs;
        oldestKey = key;
      }
    }
    if (!oldestKey) return false;
    const victim = this.slots.get(oldestKey);
    this.slots.delete(oldestKey);
    await victim?.harness.close().catch(() => {});
    return true;
  }

  async runTurn(
    req: RunnerTurnRequest,
    signal?: AbortSignal
  ): Promise<RunnerTurnResponse> {
    const releaseTurn = await this.limiter.acquire(signal);
    try {
      return await this.executeBoundedTurn(req, signal);
    } finally {
      releaseTurn();
    }
  }

  private async executeBoundedTurn(
    req: RunnerTurnRequest,
    signal?: AbortSignal
  ): Promise<RunnerTurnResponse> {
    const startedAt = Date.now();
    const slotKey = `${req.actorUserId}\0${req.callerAppId}\0${req.sessionKey}`;
    const dirId = deriveSessionDirectoryId(req.actorUserId, req.callerAppId, req.sessionKey);
    const sessionRootDir = path.join(this.options.workRoot, 'sessions', dirId);
    const sessionHomeDir = path.join(sessionRootDir, 'dsh-home');
    const cwdDir = path.join(sessionRootDir, 'empty-cwd');
    const snapshotBaseDir = path.join(sessionRootDir, 'snapshots');

    await Promise.all([
      mkdir(sessionHomeDir, { recursive: true, mode: 0o700 }),
      mkdir(cwdDir, { recursive: true, mode: 0o700 }),
      mkdir(snapshotBaseDir, { recursive: true, mode: 0o700 }),
      mkdir(path.join(sessionRootDir, 'os-home', '.cache'), { recursive: true, mode: 0o700 }),
      mkdir(path.join(sessionRootDir, 'tmp'), { recursive: true, mode: 0o700 }),
    ]);

    const credentialExpiresAtMs = Math.min(
      req.modelConnection.credentialExpiresAtMs,
      req.mcpConnection.credentialExpiresAtMs
    );

    const { patchJson, manifestSha256 } = await buildTurnPatchBundle({
      snapshotBaseDir,
      agent: req.agent,
      childAgents: req.childAgents,
      runtimeVersion: req.runtimeVersion,
      policyVersion: req.policyVersion,
      mcpEndpointUrl: req.mcpConnection.endpointUrl,
      mcpToken: req.mcpConnection.mcpToken,
      provider: {
        id: req.modelConnection.providerId,
        baseUrl: req.modelConnection.baseUrl,
        apiKeyEnv: MODEL_PROXY_KEY_ENV,
        model: req.modelConnection.model,
        supportsVision: req.modelConnection.supportsVision,
        maxTokens: req.modelConnection.maxTokens,
        contextWindow: req.modelConnection.contextWindow,
        timeoutMs: Math.min(req.timeoutMs, 120_000),
      },
    });

    if (signal?.aborted) {
      throw Object.assign(new Error('Turn aborted before launching DSH harness'), {
        code: 'CLIENT_ABORTED',
      });
    }

    let slot = this.slots.get(slotKey);
    let warmHit = false;
    let transientSlot = false;

    const canReuseSlot =
      Boolean(slot) &&
      req.reuseWarmSession &&
      !slot!.busy &&
      slot!.manifestSha256 === manifestSha256 &&
      slot!.model === req.modelConnection.model &&
      slot!.mcpToken === req.mcpConnection.mcpToken &&
      slot!.modelToken === req.modelConnection.modelToken &&
      slot!.credentialExpiresAtMs - Date.now() > CREDENTIAL_SAFETY_MARGIN_MS &&
      (!req.dshSessionId || !slot!.dshSessionId || slot!.dshSessionId === req.dshSessionId);

    if (canReuseSlot && slot) {
      warmHit = true;
      slot.busy = true;
      slot.lastUsedAtMs = Date.now();
    } else {
      if (slot && !slot.busy) {
        this.slots.delete(slotKey);
        await slot.harness.close().catch(() => {});
        slot = undefined;
      }

      if (!slot && this.slots.size >= this.options.maxWarmSlots) {
        await this.evictExpiredIdleSlots();
        if (this.slots.size >= this.options.maxWarmSlots) {
          const freed = await this.evictLeastRecentlyUsedIdleSlot();
          if (!freed) {
            // All warm slots are actively busy; run as transient process and close on exit.
            transientSlot = true;
          }
        }
      } else if (slot?.busy) {
        transientSlot = true;
      }

      const patchFile = path.join(sessionRootDir, `preset.${req.runId}.patch.json`);
      await writeFile(patchFile, patchJson, { mode: 0o600 });

      const harness = new DeepSeekHarness({
        profile: 'sdk-preset',
        dshHome: sessionHomeDir,
        patches: [patchFile],
        cwd: cwdDir,
        processCwd: cwdDir,
        provider: req.modelConnection.providerId,
        model: req.modelConnection.model,
        maxTokens: req.modelConnection.maxTokens,
        requestTimeoutMs: req.timeoutMs,
        ...(this.options.dshBin ? { dshBin: this.options.dshBin } : {}),
        env: buildScrubbedChildEnv(sessionRootDir, req.modelConnection.modelToken),
      });

      slot = {
        slotKey,
        harness,
        sessionHomeDir,
        cwdDir,
        dshSessionId: req.dshSessionId ?? null,
        manifestSha256,
        model: req.modelConnection.model,
        modelToken: req.modelConnection.modelToken,
        mcpToken: req.mcpConnection.mcpToken,
        credentialExpiresAtMs,
        busy: true,
        lastUsedAtMs: Date.now(),
      };
      if (!transientSlot && req.reuseWarmSession) {
        this.slots.set(slotKey, slot);
      }
    }

    const activeSlot = slot;
    let aborted = false;
    const onAbort = () => {
      aborted = true;
      if (this.slots.get(slotKey) === activeSlot) {
        this.slots.delete(slotKey);
      }
      void activeSlot.harness.close().catch(() => {});
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    if (signal?.aborted) {
      onAbort();
      throw Object.assign(new Error('Turn aborted before session execution'), {
        code: 'CLIENT_ABORTED',
      });
    }

    let resumedFromDisk = false;
    try {
      const targetSessionId = req.dshSessionId ?? activeSlot.dshSessionId;
      let sessionHandle;
      if (targetSessionId) {
        if (warmHit && activeSlot.dshSessionId === targetSessionId) {
          sessionHandle = activeSlot.harness.session(targetSessionId);
        } else {
          sessionHandle = await activeSlot.harness.resumeSession(targetSessionId);
          resumedFromDisk = true;
        }
      } else {
        sessionHandle = activeSlot.harness.session();
      }

      const contentBlocks: SdkPromptContentBlock[] = [
        { type: 'text', text: req.prompt },
        ...req.images.map((img) => ({
          type: 'image' as const,
          mimeType: img.mimeType,
          data: img.dataBase64,
        })),
      ];
      const runInput = req.images.length > 0 ? contentBlocks : req.prompt;
      const runResult = await sessionHandle.run(runInput);

      activeSlot.dshSessionId = runResult.sessionId;
      activeSlot.lastUsedAtMs = Date.now();
      const telemetry = parseTurnTelemetry(runResult.notifications);

      if (runResult.finishReason === 'error') {
        if (this.slots.get(slotKey) === activeSlot) {
          this.slots.delete(slotKey);
        }
        await activeSlot.harness.close().catch(() => {});
        throw new Error(runResult.finalResponse || 'DSH runtime turn returned error');
      }

      return {
        runId: req.runId,
        dshSessionId: runResult.sessionId,
        finalResponse: runResult.finalResponse,
        finishReason: runResult.finishReason,
        warmHit,
        resumedFromDisk,
        elapsedMs: Date.now() - startedAt,
        skillsUsed: telemetry.skillsUsed,
        subagentSessions: telemetry.subagentSessions,
        toolCallCount: telemetry.toolCallCount,
        usage: telemetry.usage,
        manifestSha256,
      };
    } catch (err) {
      if (this.slots.get(slotKey) === activeSlot) {
        this.slots.delete(slotKey);
      }
      await activeSlot.harness.close().catch(() => {});
      if (aborted || signal?.aborted) {
        throw Object.assign(new Error('Agent turn aborted by caller'), {
          code: 'CLIENT_ABORTED',
        });
      }
      throw err;
    } finally {
      signal?.removeEventListener('abort', onAbort);
      activeSlot.busy = false;
      activeSlot.lastUsedAtMs = Date.now();
      if (transientSlot || !req.reuseWarmSession) {
        await activeSlot.harness.close().catch(() => {});
      }
    }
  }

  async closeAll(): Promise<void> {
    clearInterval(this.sweepTimer);
    const entries = [...this.slots.values()];
    this.slots.clear();
    await Promise.all(entries.map((s) => s.harness.close().catch(() => {})));
  }
}
