import path from 'node:path';
import type { FactoryModelPolicy } from './runtime/model-router.js';
import type { ExecutionMode } from './orchestration.js';

export interface RunnerConfig {
  port: number;
  host: string;
  runnerToken: string;
  apiKey: string;
  modelProvider: string;
  model: string;
  visualModel: string;
  reasoningModel?: string;
  coordinatorEnabled?: boolean;
  /** Admin-only flag permitting explicit cross-provider resume migration. Default: false. */
  allowProviderMigration?: boolean;
  /** Admin/benchmark-only flag permitting forcedExecutionMode. Default: false. */
  benchmarkMode?: boolean;
  /** Forced execution mode when benchmarkMode is enabled. */
  forcedExecutionMode?: ExecutionMode;
  softTokens?: number;
  modelBaseUrl?: string;
  modelPolicy?: FactoryModelPolicy;
  artifactRoot: string;
  templateRoot: string;
  skillsRoot: string;
  hiddenTestRoot: string;
  referencesRoot: string;
  workspaceRoot: string;
  dshHomeRoot: string;
  maxParallelJobs: number;
  requestTimeoutMs: number;
  phaseTimeoutMs?: number;
  headless: boolean;
  expectedCallbackBaseUrl: string | null;
  enforceNetworkIsolation: boolean;
}

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function parseForcedExecutionMode(raw: string | undefined, benchmarkMode: boolean): ExecutionMode | undefined {
  if (!benchmarkMode) return undefined;
  const trimmed = raw?.trim();
  if (!trimmed) return undefined;
  if (trimmed === 'direct' || trimmed === 'standard' || trimmed === 'coordinator') {
    return trimmed;
  }
  throw new Error(`Invalid FACTORY_DSH_FORCED_MODE: ${trimmed} (expected direct | standard | coordinator)`);
}

export function loadRunnerConfig(): RunnerConfig {
  const requestTimeoutMs = Number(process.env.FACTORY_REQUEST_TIMEOUT_MS ?? 360_000);
  if (!Number.isSafeInteger(requestTimeoutMs) || requestTimeoutMs < 1_000 || requestTimeoutMs > 1_800_000) {
    throw new Error('FACTORY_REQUEST_TIMEOUT_MS must be between 1000 and 1800000');
  }
  const phaseTimeoutMs = Number(process.env.FACTORY_PHASE_TIMEOUT_MS ?? 1_800_000);
  if (!Number.isSafeInteger(phaseTimeoutMs) || phaseTimeoutMs < 60_000 || phaseTimeoutMs > 7_200_000) {
    throw new Error('FACTORY_PHASE_TIMEOUT_MS must be between 60000 and 7200000');
  }
  const softTokens = Number(process.env.FACTORY_DSH_SOFT_TOKENS || 0);
  if (!Number.isSafeInteger(softTokens) || softTokens < 0) throw new Error('Invalid FACTORY_DSH_SOFT_TOKENS');
  const benchmarkMode = process.env.FACTORY_BENCHMARK_MODE === 'true';
  const runnerToken = required('FACTORY_RUNNER_TOKEN');
  const apiKey = process.env.DEEPSEEK_API_KEY?.trim() ?? '';
  if (process.env.NODE_ENV !== 'test') {
    delete process.env.FACTORY_RUNNER_TOKEN;
    delete process.env.DEEPSEEK_API_KEY;
  }
  return {
    reasoningModel: process.env.FACTORY_DSH_REASONING_MODEL?.trim() || undefined,
    coordinatorEnabled: process.env.FACTORY_DSH_COORDINATOR_ENABLED === 'true',
    allowProviderMigration: process.env.FACTORY_ALLOW_PROVIDER_MIGRATION === 'true',
    benchmarkMode,
    forcedExecutionMode: parseForcedExecutionMode(process.env.FACTORY_DSH_FORCED_MODE, benchmarkMode),
    softTokens,
    port: Number(process.env.FACTORY_RUNNER_PORT ?? 3010),
    host: process.env.FACTORY_RUNNER_HOST ?? '0.0.0.0',
    runnerToken,
    apiKey,
    modelProvider: process.env.FACTORY_MODEL_PROVIDER?.trim() || 'deepseek-official',
    model: process.env.FACTORY_MODEL?.trim() || 'deepseek-chat',
    visualModel: process.env.FACTORY_VISUAL_MODEL?.trim() || 'deepseek-chat',
    artifactRoot: path.resolve(
      process.env.FACTORY_ARTIFACT_ROOT?.trim() || '/data/app-factory/artifacts'
    ),
    templateRoot: path.resolve(
      process.env.FACTORY_TEMPLATE_ROOT?.trim() || '/opt/app-factory/template'
    ),
    skillsRoot: path.resolve(
      process.env.FACTORY_SKILLS_ROOT?.trim() || '/opt/app-factory/skills'
    ),
    hiddenTestRoot: path.resolve(
      process.env.FACTORY_HIDDEN_TEST_ROOT?.trim() || '/opt/app-factory/hidden-tests'
    ),
    referencesRoot: path.resolve(
      process.env.FACTORY_REFERENCES_ROOT?.trim() || '/opt/app-factory/references'
    ),
    workspaceRoot: path.resolve(
      process.env.FACTORY_WORKSPACE_ROOT?.trim() || '/data/app-factory/workspaces'
    ),
    dshHomeRoot: path.resolve(
      process.env.FACTORY_DSH_HOME_ROOT?.trim() || '/data/app-factory/dsh-home'
    ),
    maxParallelJobs: Number(process.env.FACTORY_RUNNER_MAX_PARALLEL ?? 1),
    requestTimeoutMs,
    phaseTimeoutMs,
    headless: process.env.FACTORY_RUNNER_HEADLESS !== 'false',
    expectedCallbackBaseUrl: process.env.FACTORY_CALLBACK_BASE_URL?.trim().replace(/\/+$/, '') || null,
    enforceNetworkIsolation: process.env.FACTORY_ENFORCE_NETWORK_ISOLATION === 'true',
  };
}
