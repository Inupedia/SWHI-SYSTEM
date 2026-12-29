import { timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import {
  RunnerEvictSessionSchema,
  RunnerTurnRequestSchema,
} from './schemas.js';
import { RestrictedDshPool } from './warm-pool.js';

export interface AgentRunnerServerConfig {
  host: string;
  port: number;
  runnerToken: string;
  workRoot: string;
  maxWarmSlots: number;
  maxConcurrentTurns: number;
  queueTimeoutMs: number;
  idleTtlMs: number;
  enforceNetworkIsolation: boolean;
  dshBin?: string;
}

export function loadAgentRunnerConfig(): AgentRunnerServerConfig {
  const runnerToken = (process.env.AGENT_RUNNER_TOKEN ?? '').trim();
  if (!runnerToken || runnerToken.length < 16) {
    throw new Error('AGENT_RUNNER_TOKEN (>= 16 chars) is required');
  }
  const maxWarmSlots = Math.max(
    1,
    Math.min(8, Number(process.env.AGENT_RUNNER_MAX_WARM_SLOTS ?? 4) || 4)
  );
  const maxConcurrentTurns = Math.max(
    1,
    Math.min(
      16,
      Number(process.env.AGENT_RUNNER_MAX_CONCURRENT_TURNS ?? maxWarmSlots) || maxWarmSlots
    )
  );
  const queueTimeoutMs = Math.max(
    1_000,
    Math.min(180_000, Number(process.env.AGENT_RUNNER_QUEUE_TIMEOUT_MS ?? 60_000) || 60_000)
  );
  return {
    host: (process.env.AGENT_RUNNER_HOST ?? '0.0.0.0').trim(),
    port: Math.max(1, Number(process.env.AGENT_RUNNER_PORT ?? 3011) || 3011),
    runnerToken,
    workRoot:
      process.env.AGENT_RUNNER_WORK_ROOT?.trim() ||
      path.join(os.tmpdir(), 'swhi-agent-runner'),
    maxWarmSlots,
    maxConcurrentTurns,
    queueTimeoutMs,
    idleTtlMs: Math.max(
      500,
      Math.min(600_000, Number(process.env.AGENT_RUNNER_IDLE_TTL_MS ?? 180_000) || 180_000)
    ),
    enforceNetworkIsolation:
      (process.env.AGENT_RUNNER_ENFORCE_NETWORK_ISOLATION ?? 'false').toLowerCase() === 'true',
    dshBin: process.env.AGENT_RUNNER_DSH_BIN?.trim() || undefined,
  };
}

const FORBIDDEN_TARGETS: ReadonlyArray<{ label: string; host: string; port: number }> = [
  { label: 'postgres', host: 'postgres', port: 5432 },
  { label: 'platform-api', host: 'platform-api', port: 3001 },
  { label: 'public-egress', host: '1.1.1.1', port: 443 },
];

function probeTcpReachable(host: string, port: number, timeoutMs = 600): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

async function verifyNetworkIsolation(
  enforce: boolean
): Promise<{ isolated: boolean; violations: string[] }> {
  if (!enforce) return { isolated: true, violations: [] };
  const results = await Promise.all(
    FORBIDDEN_TARGETS.map(async (t) => ({
      label: t.label,
      reachable: await probeTcpReachable(t.host, t.port),
    }))
  );
  const violations = results.filter((r) => r.reachable).map((r) => r.label);
  return { isolated: violations.length === 0, violations };
}

function safeTokenMatch(actual: unknown, expected: string): boolean {
  if (typeof actual !== 'string') return false;
  const a = Buffer.from(actual);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

async function readPkgVersion(pkgName: string): Promise<string | null> {
  try {
    const raw = await readFile(
      path.join(process.cwd(), 'node_modules', pkgName, 'package.json'),
      'utf8'
    );
    return (JSON.parse(raw) as { version?: string }).version ?? null;
  } catch {
    return null;
  }
}

export async function buildAgentRunnerServer(
  config: AgentRunnerServerConfig
): Promise<{ app: FastifyInstance; pool: RestrictedDshPool }> {
  await mkdir(config.workRoot, { recursive: true, mode: 0o700 });
  const pool = new RestrictedDshPool({
    workRoot: config.workRoot,
    maxWarmSlots: config.maxWarmSlots,
    maxConcurrentTurns: config.maxConcurrentTurns,
    queueTimeoutMs: config.queueTimeoutMs,
    idleTtlMs: config.idleTtlMs,
    dshBin: config.dshBin,
  });

  const app = Fastify({
    logger: process.env.NODE_ENV === 'test' ? false : { level: process.env.LOG_LEVEL ?? 'info' },
    bodyLimit: 16 * 1024 * 1024,
  });

  let cachedIsolation = await verifyNetworkIsolation(config.enforceNetworkIsolation);
  let lastCheckAt = Date.now();
  const getIsolation = async () => {
    if (!config.enforceNetworkIsolation) return cachedIsolation;
    if (Date.now() - lastCheckAt >= 30_000) {
      cachedIsolation = await verifyNetworkIsolation(true);
      lastCheckAt = Date.now();
    }
    return cachedIsolation;
  };

  app.addHook('onRequest', async (request, reply) => {
    if (!request.url.startsWith('/internal/')) return;
    if (!safeTokenMatch(request.headers['x-agent-runner-token'], config.runnerToken)) {
      return reply.code(401).send({ error: { code: 'UNAUTHORIZED_AGENT_RUNNER' } });
    }
  });

  app.get('/health/live', async () => ({
    status: 'ok',
    service: '@swhi/ai-agent-runner',
    timestamp: new Date().toISOString(),
  }));

  app.get('/health/ready', async (_request, reply) => {
    try {
      const isolation = await getIsolation();
      if (!isolation.isolated) {
        return reply.code(503).send({
          status: 'degraded',
          service: '@swhi/ai-agent-runner',
          networkIsolated: false,
          violations: isolation.violations,
          timestamp: new Date().toISOString(),
        });
      }
      const probeDir = path.join(config.workRoot, '.health');
      await mkdir(probeDir, { recursive: true, mode: 0o700 });
      await writeFile(path.join(probeDir, 'probe.txt'), 'ok', 'utf8');
      return {
        status: 'ok',
        service: '@swhi/ai-agent-runner',
        node: process.version,
        dsh: await readPkgVersion('@deepseek-ai/dsh'),
        sdk: await readPkgVersion('@deepseek-ai/dsh-sdk-client'),
        pool: pool.stats(),
        networkIsolated: true,
        timestamp: new Date().toISOString(),
      };
    } catch {
      return reply.code(503).send({
        status: 'degraded',
        service: '@swhi/ai-agent-runner',
        timestamp: new Date().toISOString(),
      });
    }
  });

  app.post('/internal/agent-runner/turns', async (request, reply) => {
    const isolation = await getIsolation();
    if (!isolation.isolated) {
      return reply.code(503).send({
        error: { code: 'RUNNER_ISOLATION_FAILED', message: 'Restricted runner network isolation failed' },
      });
    }
    const parsed = RunnerTurnRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: {
          code: 'INVALID_TURN_REQUEST',
          message: parsed.error.issues.map((i) => i.message).join('; '),
        },
      });
    }

    const abortController = new AbortController();
    const onClose = () => {
      if (!reply.raw.writableFinished) abortController.abort();
    };
    request.raw.once('close', onClose);

    try {
      const result = await pool.runTurn(parsed.data, abortController.signal);
      return reply.code(200).send(result);
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err && typeof err.code === 'string'
          ? err.code
          : 'AGENT_RUNNER_EXECUTION_FAILED';
      const status =
        code === 'CLIENT_ABORTED'
          ? 499
          : code === 'RUNNER_QUEUE_TIMEOUT' || code === 'RUNNER_QUEUE_FULL'
            ? 429
            : 502;
      return reply.code(status).send({
        error: {
          code,
          message: err instanceof Error ? err.message.slice(0, 320) : 'DSH execution failed',
        },
      });
    } finally {
      request.raw.off('close', onClose);
    }
  });

  app.post('/internal/agent-runner/sessions/evict', async (request, reply) => {
    const parsed = RunnerEvictSessionSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: { code: 'INVALID_EVICT_REQUEST' } });
    }
    const evicted = await pool.evictSession(
      parsed.data.actorUserId,
      parsed.data.callerAppId,
      parsed.data.sessionKey
    );
    return reply.code(200).send({ ok: true, evicted });
  });

  app.addHook('onClose', async () => {
    await pool.closeAll();
  });

  return { app, pool };
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]).endsWith(path.join('dist', 'index.js'));

if (isMain) {
  const cfg = loadAgentRunnerConfig();
  buildAgentRunnerServer(cfg)
    .then(async ({ app }) => {
      const shutdown = async () => {
        await app.close().catch(() => {});
        process.exit(0);
      };
      process.on('SIGINT', () => void shutdown());
      process.on('SIGTERM', () => void shutdown());
      await app.listen({ host: cfg.host, port: cfg.port });
    })
    .catch((err) => {
      console.error('Failed to start @swhi/ai-agent-runner:', err);
      process.exit(1);
    });
}
