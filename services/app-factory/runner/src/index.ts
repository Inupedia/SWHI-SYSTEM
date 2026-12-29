import { mkdir, readFile, writeFile } from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import Fastify from 'fastify';
import { RunnerStartRequestSchema, type RunnerCompletion, type RunnerEvent, type UsageSummary } from './types.js';
import { loadRunnerConfig, type RunnerConfig } from './config.js';
import { JobRuntime } from './job.js';
import { buildModelPolicy } from './runtime/model-router.js';

const config = loadRunnerConfig();

async function packageVersion(name: string): Promise<string | null> {
  try {
    const raw = await readFile(
      path.join(process.cwd(), 'node_modules', name, 'package.json'),
      'utf8'
    );
    return (JSON.parse(raw) as { version?: string }).version ?? null;
  } catch {
    return null;
  }
}

function assertInside(root: string, candidate: string, label: string): void {
  const resolvedRoot = path.resolve(root);
  const resolved = path.resolve(candidate);
  if (resolved !== resolvedRoot && !resolved.startsWith(`${resolvedRoot}${path.sep}`)) {
    throw new Error(`${label} escapes its configured root`);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const FORBIDDEN_RUNNER_TARGETS: ReadonlyArray<{ label: string; host: string; port: number }> = [
  { label: 'postgres', host: 'postgres', port: 5432 },
  { label: 'platform-api', host: 'platform-api', port: 3001 },
  { label: 'public-egress', host: '1.1.1.1', port: 443 },
];

function probeTcpReachable(host: string, port: number, timeoutMs = 700): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    let settled = false;
    const finish = (reachable: boolean) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(reachable);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

async function verifySandboxNetworkIsolation(
  enforce: boolean
): Promise<{ isolated: boolean; reachableViolations: string[] }> {
  if (!enforce) {
    return { isolated: true, reachableViolations: [] };
  }
  const checks = await Promise.all(
    FORBIDDEN_RUNNER_TARGETS.map(async (target) => ({
      label: target.label,
      reachable: await probeTcpReachable(target.host, target.port),
    }))
  );
  const reachableViolations = checks.filter((c) => c.reachable).map((c) => c.label);
  return {
    isolated: reachableViolations.length === 0,
    reachableViolations,
  };
}

class JobRegistry {
  private readonly jobs = new Map<string, JobRuntime>();

  constructor(private readonly runnerConfig: RunnerConfig) {}

  activeCount(): number {
    return this.jobs.size;
  }

  isActive(jobId: string): boolean {
    return this.jobs.has(jobId);
  }

  async start(
    body: import('zod').z.infer<typeof RunnerStartRequestSchema>
  ): Promise<void> {
    const { spec, token, callbackBaseUrl, modelConnection } = body;
    assertInside(this.runnerConfig.workspaceRoot, spec.workspacePath, 'workspacePath');
    assertInside(this.runnerConfig.artifactRoot, spec.artifactRoot, 'artifactRoot');
    assertInside(this.runnerConfig.dshHomeRoot, spec.dshHome, 'dshHome');
    if (
      this.runnerConfig.expectedCallbackBaseUrl &&
      callbackBaseUrl.replace(/\/+$/, '') !== this.runnerConfig.expectedCallbackBaseUrl
    ) {
      throw new Error('Callback base URL is not the configured Factory API');
    }

    const callbacks = {
      postEvents: async (events: RunnerEvent[], usage?: UsageSummary) => {
        for (let attempt = 0; attempt < 3; attempt += 1) {
          try {
            const response = await fetch(`${callbackBaseUrl}/internal/runner/events`, {
              method: 'POST',
              headers: {
                'content-type': 'application/json',
                'x-factory-runner-token': this.runnerConfig.runnerToken,
                'x-factory-job-token': token,
              },
              body: JSON.stringify({ jobId: spec.jobId, events, usage }),
              signal: AbortSignal.timeout(10_000),
            });
            if (response.ok) return;
          } catch {
            // retry
          }
          await sleep(500 * (attempt + 1));
        }
        console.error('[runner] could not deliver events for job', spec.jobId);
      },
      postCompletion: async (completion: RunnerCompletion) => {
        for (let attempt = 0; attempt < 5; attempt += 1) {
          try {
            const response = await fetch(`${callbackBaseUrl}/internal/runner/complete`, {
              method: 'POST',
              headers: {
                'content-type': 'application/json',
                'x-factory-runner-token': this.runnerConfig.runnerToken,
              },
              body: JSON.stringify({ jobId: spec.jobId, token, completion }),
              signal: AbortSignal.timeout(30_000),
            });
            if (response.ok) {
              await writeFile(
                path.join(spec.artifactRoot, 'jobs', spec.jobId, 'completion-delivered.json'),
                JSON.stringify({ at: new Date().toISOString() })
              ).catch(() => {});
              return;
            }
            if (response.status === 409) {
              console.error('[runner] completion rejected by Factory API');
              return;
            }
            if (response.status === 400) {
              const body = await response.text().catch(() => '');
              console.error('[runner] completion invalid', body.slice(0, 2400));
            }
          } catch {
            // retry
          }
          await sleep(1_000 * (attempt + 1));
        }
        console.error('[runner] could not deliver completion for job', spec.jobId);
      },
      postPrototypePreview: async (payload: { relativePath: string; sha256: string; title?: string }) => {
        for (let attempt = 0; attempt < 3; attempt += 1) {
          try {
            const response = await fetch(`${callbackBaseUrl}/internal/runner/prototype-preview`, {
              method: 'POST',
              headers: {
                'content-type': 'application/json',
                'x-factory-runner-token': this.runnerConfig.runnerToken,
                'x-factory-job-token': token,
              },
              body: JSON.stringify({
                jobId: spec.jobId,
                relativePath: payload.relativePath,
                sha256: payload.sha256,
                ...(payload.title ? { title: payload.title } : {}),
              }),
              signal: AbortSignal.timeout(15_000),
            });
            if (response.ok || response.status === 409) return;
          } catch {
            // retry
          }
          await sleep(500 * (attempt + 1));
        }
        console.warn('[runner] could not register prototype preview for job', spec.jobId);
      },
      renewModelLease: async () => {
        for (let attempt = 0; attempt < 2; attempt += 1) {
          try {
            const response = await fetch(`${callbackBaseUrl}/internal/runner/renew-lease`, {
              method: 'POST',
              headers: {
                'content-type': 'application/json',
                'x-factory-runner-token': this.runnerConfig.runnerToken,
                'x-factory-job-token': token,
              },
              body: JSON.stringify({ jobId: spec.jobId }),
              signal: AbortSignal.timeout(10_000),
            });
            if (response.ok) {
              return (await response.json()) as {
                apiKey: string;
                accessTokenExpiresAt?: string;
              };
            }
          } catch {
            // retry
          }
          await sleep(400 * (attempt + 1));
        }
        return null;
      },
    };

    const modelPolicy = buildModelPolicy(this.runnerConfig, modelConnection);
    const jobConfig: RunnerConfig = modelConnection
      ? {
          ...this.runnerConfig,
          modelProvider: modelPolicy.developer.provider,
          model: modelPolicy.developer.model,
          visualModel: modelPolicy.visual.model,
          reasoningModel: modelConnection.reasoningModel?.trim() || undefined,
          modelBaseUrl: modelPolicy.developer.baseUrl,
          apiKey: modelPolicy.developer.apiKey,
          modelPolicy,
        }
      : {
          ...this.runnerConfig,
          modelPolicy,
        };
    const runtime = new JobRuntime({
      spec,
      token,
      config: jobConfig,
      callbacks,
      accessTokenExpiresAt: modelConnection?.accessTokenExpiresAt,
    });
    this.jobs.set(spec.jobId, runtime);
    const heartbeat = setInterval(() => void callbacks.postEvents([], runtime.usageSnapshot()), 20_000);
    heartbeat.unref();
    void runtime
      .run()
      .catch((error) => {
        console.error('[runner] job crashed', spec.jobId, error instanceof Error ? error.message : error);
      })
      .finally(() => {
        clearInterval(heartbeat);
        this.jobs.delete(spec.jobId);
      });
  }

  cancel(jobId: string): boolean {
    const runtime = this.jobs.get(jobId);
    if (!runtime) return false;
    runtime.cancel();
    return true;
  }

  state(jobId: string): 'running' | 'idle' | 'unknown' {
    return this.jobs.has(jobId) ? 'running' : 'idle';
  }

  cancelAll(): void {
    for (const runtime of this.jobs.values()) runtime.interrupt();
  }
}

async function main(): Promise<void> {
  const registry = new JobRegistry(config);
  const app = Fastify({ logger: { level: process.env.LOG_LEVEL ?? 'info' }, bodyLimit: 1024 * 1024 });
  const runnerToken = config.runnerToken;
  let cachedIsolation = await verifySandboxNetworkIsolation(config.enforceNetworkIsolation);
  let lastIsolationCheckAt = Date.now();
  if (!cachedIsolation.isolated) {
    app.log.error(
      { reachableViolations: cachedIsolation.reachableViolations },
      'Runner sandbox network isolation check failed: forbidden internal/external targets are reachable'
    );
  }

  const getIsolationStatus = async () => {
    if (!config.enforceNetworkIsolation) return cachedIsolation;
    if (Date.now() - lastIsolationCheckAt >= 30_000) {
      cachedIsolation = await verifySandboxNetworkIsolation(true);
      lastIsolationCheckAt = Date.now();
    }
    return cachedIsolation;
  };

  const authorized = (token: unknown): boolean => typeof token === 'string' && token === runnerToken;

  app.addHook('onRequest', async (request, reply) => {
    if (!request.url.startsWith('/internal/')) return;
    if (!authorized(request.headers['x-factory-runner-token'])) {
      return reply.code(401).send({ error: { code: 'UNAUTHORIZED_RUNNER' } });
    }
  });

  app.get('/health/live', async () => ({
    status: 'ok',
    service: '@swhi/app-factory-runner',
    timestamp: new Date().toISOString(),
  }));

  app.get('/health/ready', async (_request, reply) => {
    try {
      const isolation = await getIsolationStatus();
      if (!isolation.isolated) {
        return reply.code(503).send({
          status: 'degraded',
          service: '@swhi/app-factory-runner',
          node: process.version,
          dsh: null,
          sdk: null,
          activeJobs: registry.activeCount(),
          sandboxReachable: false,
          networkIsolated: false,
          violations: isolation.reachableViolations,
          timestamp: new Date().toISOString(),
        });
      }
      await mkdir(path.join(config.workspaceRoot, '.health'), { recursive: true });
      const probe = path.join(config.workspaceRoot, '.health', 'probe.txt');
      await writeFile(probe, 'ok');
      return {
        status: 'ok',
        service: '@swhi/app-factory-runner',
        node: process.version,
        dsh: await packageVersion('@deepseek-ai/dsh'),
        sdk: await packageVersion('@deepseek-ai/dsh-sdk-client'),
        activeJobs: registry.activeCount(),
        sandboxReachable: true,
        networkIsolated: true,
        timestamp: new Date().toISOString(),
      };
    } catch {
      return reply.code(503).send({
        status: 'degraded',
        service: '@swhi/app-factory-runner',
        node: process.version,
        dsh: null,
        sdk: null,
        activeJobs: registry.activeCount(),
        sandboxReachable: false,
        timestamp: new Date().toISOString(),
      });
    }
  });

  app.post('/internal/runner/jobs', async (request, reply) => {
    const isolation = await getIsolationStatus();
    if (!isolation.isolated) {
      return reply.code(503).send({ error: { code: 'SANDBOX_ISOLATION_FAILED' } });
    }
    const parsed = RunnerStartRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: { code: 'VALIDATION_ERROR' } });
    }
    if (!parsed.data.modelConnection && !config.apiKey) {
      return reply.code(503).send({ error: { code: 'MODEL_NOT_CONFIGURED' } });
    }
    if (registry.isActive(parsed.data.spec.jobId)) {
      return reply.code(409).send({ error: { code: 'JOB_ALREADY_RUNNING' } });
    }
    if (registry.activeCount() >= config.maxParallelJobs) {
      return reply.code(429).send({ error: { code: 'RUNNER_BUSY' } });
    }
    try {
      await registry.start(parsed.data);
      return reply.send({ accepted: true, runnerId: `runner-${process.pid}` });
    } catch (error) {
      request.log.error({ err: error }, 'runner start rejected');
      return reply.code(400).send({ error: { code: 'INVALID_JOB_SPEC' } });
    }
  });

  app.post('/internal/runner/jobs/:id/cancel', async (request, reply) => {
    const jobId = (request.params as { id: string }).id;
    const cancelled = registry.cancel(jobId);
    return reply.send({ ok: cancelled, state: cancelled ? 'cancelling' : 'idle' });
  });

  app.get('/internal/runner/jobs/:id', async (request, reply) => {
    const jobId = (request.params as { id: string }).id;
    return reply.send({ state: registry.state(jobId) });
  });

  const shutdown = async () => {
    registry.cancelAll();
    await app.close();
    setTimeout(() => process.exit(0), 2_000).unref();
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());

  await app.listen({ host: config.host, port: config.port });
  app.log.info({ port: config.port, node: process.version }, 'App Factory runner ready');
}

main().catch((error) => {
  console.error('Failed to start @swhi/app-factory-runner:', error);
  process.exit(1);
});
