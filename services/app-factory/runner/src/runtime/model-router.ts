import type { RunnerConfig } from '../config.js';

export type ModelCapability = 'text' | 'vision' | 'tools';
export type ModelRole = 'coordinator' | 'developer' | 'reviewer' | 'visual';

export interface ModelRoute {
  connectionId: string;
  provider: string;
  baseUrl?: string;
  apiKey: string;
  model: string;
  capabilities: ModelCapability[];
}

export interface FactoryModelPolicy {
  coordinator: ModelRoute;
  developer: ModelRoute;
  reviewer: ModelRoute;
  visual: ModelRoute;
  fallback?: ModelRoute;
}

export interface FrozenModelRouteSnapshot {
  connectionId: string;
  provider: string;
  baseUrl: string | null;
  model: string;
  capabilities: ModelCapability[];
}

export interface FrozenModelPolicySnapshot {
  coordinator: FrozenModelRouteSnapshot;
  developer: FrozenModelRouteSnapshot;
  reviewer: FrozenModelRouteSnapshot;
  visual: FrozenModelRouteSnapshot;
  fallback?: FrozenModelRouteSnapshot;
}

export interface IncomingModelConnection {
  connectionId?: string;
  baseUrl: string;
  model: string;
  visualModel: string;
  reasoningModel?: string;
  apiKey: string;
}

function freezeRoute(route: ModelRoute): FrozenModelRouteSnapshot {
  return {
    connectionId: route.connectionId,
    provider: route.provider,
    baseUrl: route.baseUrl ?? null,
    model: route.model,
    capabilities: [...route.capabilities],
  };
}

/**
 * Builds a provider-consistent multi-role model policy.
 *
 * When a user-supplied modelConnection is active, all roles bind to that
 * connection's baseUrl and apiKey; an admin env reasoningModel from a different
 * provider is never mixed into the user's connection.
 */
export function buildModelPolicy(
  config: RunnerConfig,
  modelConnection?: IncomingModelConnection
): FactoryModelPolicy {
  if (modelConnection) {
    const connectionId = modelConnection.connectionId?.trim() || `conn:${new URL(modelConnection.baseUrl).host}`;
    const provider = 'factory-provider';
    const base = {
      connectionId,
      provider,
      baseUrl: modelConnection.baseUrl,
      apiKey: modelConnection.apiKey,
    };
    const strongModel = modelConnection.reasoningModel?.trim() || modelConnection.model;
    const developer: ModelRoute = {
      ...base,
      model: modelConnection.model,
      capabilities: ['text', 'tools'],
    };
    return {
      coordinator: {
        ...base,
        model: strongModel,
        capabilities: ['text', 'tools'],
      },
      developer,
      reviewer: {
        ...base,
        model: strongModel,
        capabilities: ['text', 'tools'],
      },
      visual: {
        ...base,
        model: modelConnection.visualModel,
        capabilities: ['text', 'vision', 'tools'],
      },
      fallback: developer,
    };
  }

  const connectionId = `env:${config.modelProvider}`;
  const base = {
    connectionId,
    provider: config.modelProvider,
    baseUrl: config.modelBaseUrl,
    apiKey: config.apiKey,
  };
  const strongModel = config.reasoningModel?.trim() || config.model;
  const developer: ModelRoute = {
    ...base,
    model: config.model,
    capabilities: ['text', 'tools'],
  };
  return {
    coordinator: {
      ...base,
      model: strongModel,
      capabilities: ['text', 'tools'],
    },
    developer,
    reviewer: {
      ...base,
      model: strongModel,
      capabilities: ['text', 'tools'],
    },
    visual: {
      ...base,
      model: config.visualModel,
      capabilities: ['text', 'vision', 'tools'],
    },
    fallback: developer,
  };
}

export class ModelRouter {
  readonly policy: FactoryModelPolicy;

  constructor(policy: FactoryModelPolicy) {
    this.policy = policy;
  }

  static fromConfig(config: RunnerConfig, modelConnection?: IncomingModelConnection): ModelRouter {
    return new ModelRouter(config.modelPolicy ?? buildModelPolicy(config, modelConnection));
  }

  resolve(
    phase: 'design' | 'build' | 'ship' | 'review' | 'worker' | 'visual',
    options?: { mode?: 'direct' | 'standard' | 'coordinator'; escalated?: boolean }
  ): ModelRoute {
    if (phase === 'visual') return this.policy.visual;
    if (phase === 'review') return this.policy.reviewer;
    if (phase === 'design' && options?.mode === 'coordinator') return this.policy.coordinator;
    if ((phase === 'design' || phase === 'build') && options?.escalated) return this.policy.coordinator;
    return this.policy.developer;
  }

  snapshot(): FrozenModelPolicySnapshot {
    return {
      coordinator: freezeRoute(this.policy.coordinator),
      developer: freezeRoute(this.policy.developer),
      reviewer: freezeRoute(this.policy.reviewer),
      visual: freezeRoute(this.policy.visual),
      ...(this.policy.fallback ? { fallback: freezeRoute(this.policy.fallback) } : {}),
    };
  }

  validateAgainstFrozen(frozen: FrozenModelPolicySnapshot): { compatible: boolean; warnings: string[] } {
    const warnings: string[] = [];
    const current = this.snapshot();
    for (const role of ['coordinator', 'developer', 'reviewer', 'visual'] as const) {
      const prev = frozen[role];
      const next = current[role];
      if (!prev) continue;
      if (prev.provider !== next.provider || prev.baseUrl !== next.baseUrl) {
        warnings.push(
          `角色 ${role} 的模型连接已变更（原 ${prev.provider}/${prev.baseUrl ?? 'default'}，现 ${next.provider}/${next.baseUrl ?? 'default'}）`
        );
      }
    }
    return { compatible: warnings.length === 0, warnings };
  }
}
