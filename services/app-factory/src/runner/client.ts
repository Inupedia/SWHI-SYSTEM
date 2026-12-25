import {
  RunnerHealthSchema,
  RunnerStartResponseSchema,
  type RunnerHealth,
  type RunnerJobSpec,
  type RunnerModelConnection,
} from '@swhi/app-factory-contracts';
import type { AppFactoryConfig } from '../config/env.js';

export class RunnerUnavailableError extends Error {}
export class RunnerBusyError extends Error {}
export class RunnerModelNotConfiguredError extends Error {}
export class RunnerRejectedJobError extends Error {}

export interface RunnerClient {
  start(spec: RunnerJobSpec, jobToken: string, callbackBaseUrl: string, modelConnection?: RunnerModelConnection): Promise<void>;
  cancel(jobId: string): Promise<boolean>;
  status(jobId: string): Promise<'running' | 'idle' | 'unknown'>;
  health(): Promise<RunnerHealth | null>;
}

export function createRunnerClient(config: AppFactoryConfig): RunnerClient {
  const headers = {
    'content-type': 'application/json',
    'x-factory-runner-token': config.runnerToken,
  };

  return {
    async start(spec, jobToken, callbackBaseUrl, modelConnection) {
      let res: Response;
      try {
        res = await fetch(`${config.runnerUrl}/internal/runner/jobs`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ spec, token: jobToken, callbackBaseUrl, modelConnection }),
          signal: AbortSignal.timeout(20_000),
        });
      } catch (error) {
        throw new RunnerUnavailableError(
          `Runner is unreachable: ${error instanceof Error ? error.message : 'unknown'}`
        );
      }
      if (!res.ok) {
        if (res.status === 429) {
          throw new RunnerBusyError('Runner 正在执行其他任务，请等待空位');
        }
        if (res.status === 503) {
          const body = await res.json().catch(() => null) as { error?: { code?: string } } | null;
          if (body?.error?.code === 'MODEL_NOT_CONFIGURED') {
            throw new RunnerModelNotConfiguredError('应用工厂尚未配置模型连接');
          }
        }
        if (res.status >= 400 && res.status < 500) {
          const body = await res.json().catch(() => null) as { error?: { message?: string } } | null;
          throw new RunnerRejectedJobError(
            body?.error?.message || `Runner 拒绝了任务参数（HTTP ${res.status}）`
          );
        }
        throw new RunnerUnavailableError(`Runner rejected the job (${res.status})`);
      }
      const parsed = RunnerStartResponseSchema.safeParse(await res.json().catch(() => null));
      if (!parsed.success || !parsed.data.accepted) {
        throw new RunnerUnavailableError('Runner did not accept the job');
      }
    },

    async cancel(jobId) {
      try {
        const res = await fetch(`${config.runnerUrl}/internal/runner/jobs/${jobId}/cancel`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ jobId }),
          signal: AbortSignal.timeout(10_000),
        });
        return res.ok;
      } catch {
        return false;
      }
    },

    async status(jobId) {
      try {
        const res = await fetch(`${config.runnerUrl}/internal/runner/jobs/${jobId}`, {
          headers,
          signal: AbortSignal.timeout(5_000),
        });
        if (!res.ok) return 'unknown';
        const body = (await res.json()) as { state?: string };
        return body.state === 'running' || body.state === 'idle' ? body.state : 'unknown';
      } catch {
        return 'unknown';
      }
    },

    async health() {
      try {
        const res = await fetch(`${config.runnerUrl}/health/ready`, {
          signal: AbortSignal.timeout(5_000),
        });
        if (!res.ok) return null;
        const parsed = RunnerHealthSchema.safeParse(await res.json().catch(() => null));
        return parsed.success ? parsed.data : null;
      } catch {
        return null;
      }
    },
  };
}
