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

export interface IncomingVisualConnection {
  connectionId?: string;
  baseUrl: string;
  model: string;
  apiKey: string;
}

export interface IncomingModelConnection {
  connectionId?: string;
  baseUrl: string;
  model: string;
  visualModel: string;
  reasoningModel?: string;
  apiKey: string;
  accessTokenExpiresAt?: string;
  visualConnection?: IncomingVisualConnection;
}

export type PolicyMigrationAction = 'allow' | 'reset_sessions' | 'block_provider_migration';

export interface PolicyValidationResult {
  compatible: boolean;
  action: PolicyMigrationAction;
  warnings: string[];
  providerChanged: boolean;
  modelChanged: boolean;
  capabilitiesMissing: boolean;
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
    const visualRoute: ModelRoute = modelConnection.visualConnection
      ? {
          connectionId:
            modelConnection.visualConnection.connectionId?.trim() ||
            `conn:visual:${new URL(modelConnection.visualConnection.baseUrl).host}`,
          provider: 'factory-visual-provider',
          baseUrl: modelConnection.visualConnection.baseUrl,
          apiKey: modelConnection.visualConnection.apiKey,
          model: modelConnection.visualConnection.model || modelConnection.visualModel,
          capabilities: ['text', 'vision', 'tools'],
        }
      : {
          ...base,
          model: modelConnection.visualModel,
          capabilities: ['text', 'vision', 'tools'],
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
      visual: visualRoute,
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
  private accessTokenExpiresAtMs: number | null;

  constructor(policy: FactoryModelPolicy, accessTokenExpiresAt?: string) {
    this.policy = policy;
    const parsed = accessTokenExpiresAt ? Date.parse(accessTokenExpiresAt) : NaN;
    this.accessTokenExpiresAtMs = Number.isFinite(parsed) ? parsed : null;
  }

  static fromConfig(config: RunnerConfig, modelConnection?: IncomingModelConnection): ModelRouter {
    return new ModelRouter(
      config.modelPolicy ?? buildModelPolicy(config, modelConnection),
      modelConnection?.accessTokenExpiresAt
    );
  }

  needsTokenRenewal(safetyMarginMs = 180_000, nowMs = Date.now()): boolean {
    if (this.accessTokenExpiresAtMs === null) return false;
    return this.accessTokenExpiresAtMs - nowMs <= safetyMarginMs;
  }

  rotateAccessToken(nextApiKey: string, nextExpiresAt?: string): void {
    const prevKey = this.policy.developer.apiKey;
    this.policy.coordinator.apiKey = nextApiKey;
    this.policy.developer.apiKey = nextApiKey;
    this.policy.reviewer.apiKey = nextApiKey;
    if (this.policy.visual.apiKey === prevKey) {
      this.policy.visual.apiKey = nextApiKey;
    }
    if (this.policy.fallback) {
      this.policy.fallback.apiKey = nextApiKey;
    }
    if (nextExpiresAt) {
      const parsed = Date.parse(nextExpiresAt);
      if (Number.isFinite(parsed)) this.accessTokenExpiresAtMs = parsed;
    }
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

  /**
   * Validates the active policy against a frozen checkpoint policy across
   * connectionId, provider, baseUrl, model, and required capabilities.
   *
   * - API key rotation on the same connection & model -> 'allow'
   * - Same provider/connection with a different model -> 'reset_sessions'
   * - Provider/baseUrl/connectionId change or missing capability -> 'block_provider_migration'
   */
  validateAgainstFrozen(frozen: FrozenModelPolicySnapshot): PolicyValidationResult {
    const warnings: string[] = [];
    const current = this.snapshot();
    let providerChanged = false;
    let modelChanged = false;
    let capabilitiesMissing = false;

    for (const role of ['coordinator', 'developer', 'reviewer', 'visual'] as const) {
      const prev = frozen[role];
      const next = current[role];
      if (!prev) continue;

      if (prev.provider !== next.provider || prev.baseUrl !== next.baseUrl || prev.connectionId !== next.connectionId) {
        providerChanged = true;
        warnings.push(
          `角色 ${role} 的模型连接已变更（原 ${prev.connectionId}/${prev.provider}/${prev.baseUrl ?? 'default'}，现 ${next.connectionId}/${next.provider}/${next.baseUrl ?? 'default'}）`
        );
      }
      if (prev.model !== next.model) {
        modelChanged = true;
        warnings.push(`角色 ${role} 的模型已变更（原 ${prev.model}，现 ${next.model}）`);
      }
      const missingCaps = prev.capabilities.filter((cap) => !next.capabilities.includes(cap));
      if (missingCaps.length > 0) {
        capabilitiesMissing = true;
        warnings.push(`角色 ${role} 缺少必需能力：${missingCaps.join(', ')}`);
      }
    }

    const action: PolicyMigrationAction =
      providerChanged || capabilitiesMissing
        ? 'block_provider_migration'
        : modelChanged
          ? 'reset_sessions'
          : 'allow';

    return {
      compatible: action === 'allow',
      action,
      warnings,
      providerChanged,
      modelChanged,
      capabilitiesMissing,
    };
  }
}
