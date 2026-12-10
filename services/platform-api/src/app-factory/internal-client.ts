import type { PlatformApiConfig } from '../config/env.js';

export interface FactoryInternalConfig {
  baseUrl: string;
  token: string;
}

export class FactoryUpstreamUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FactoryUpstreamUnavailableError';
  }
}

export interface FactoryInternalResponse {
  status: number;
  body: unknown;
}

/** Returns null when the Factory integration is not configured; routes then answer 503. */
export function resolveFactoryInternalConfig(
  config: PlatformApiConfig
): FactoryInternalConfig | null {
  if (!config.appFactoryInternalUrl || !config.appFactoryInternalToken) return null;
  return { baseUrl: config.appFactoryInternalUrl, token: config.appFactoryInternalToken };
}

/**
 * Private server-to-server call to the App Factory BFF. The shared secret travels
 * only in `x-factory-internal-token`, never to browsers or logs.
 */
export async function callFactoryInternal(
  config: FactoryInternalConfig,
  path: string,
  payload: Record<string, string>,
  timeoutMs = 5_000
): Promise<FactoryInternalResponse> {
  try {
    const response = await fetch(`${config.baseUrl}${path}`, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'x-factory-internal-token': config.token,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });

    let body: unknown = null;
    const contentType = response.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      try {
        body = await response.json();
      } catch {
        body = null;
      }
    }
    return { status: response.status, body };
  } catch {
    throw new FactoryUpstreamUnavailableError('App Factory BFF is unreachable');
  }
}
