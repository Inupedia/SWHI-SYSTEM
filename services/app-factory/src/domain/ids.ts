import { randomBytes, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type { AppFactoryConfig } from '../config/env.js';

export function newId(): string {
  return randomUUID();
}

export function generatedAppId(): string {
  const suffix = BigInt(`0x${randomBytes(8).toString('hex')}`)
    .toString(36)
    .padStart(10, '0')
    .slice(-10);
  return `factory.generated.${suffix}`;
}

export function previewAppId(): string {
  const suffix = BigInt(`0x${randomBytes(8).toString('hex')}`)
    .toString(36)
    .padStart(12, '0')
    .slice(-12);
  return `factory.preview.${suffix}`;
}

export function titleFromRequirement(requirement: string): string {
  const normalized = requirement.replace(/\s+/g, ' ').trim();
  const stripped = normalized
    .replace(/^(?:(?:请|麻烦|帮我|给我|我要|我想|需要|希望|能否|可以|能不能)\s*)+/u, '')
    .replace(/^(?:创建|制作|开发|生成|设计|写|做|构建|打造)(?:一个|一款|一套|个)?\s*/u, '')
    .replace(/^(?:please\s+)?(?:create|build|make|develop|generate|design)\s+(?:a|an|the)?\s*/i, '')
    .replace(/[。！？!?.，,;；:：]+$/u, '')
    .trim();
  const base = stripped.length >= 2 ? stripped : normalized;
  if (base.length <= 28) return base;
  return `${base.slice(0, 27)}…`;
}

export function versionForJob(jobIndex: number, attempt = 1): string {
  return `0.1.${jobIndex + attempt - 1}`;
}

export async function allocateOfficialOrigin(
  client: PoolClient,
  config: AppFactoryConfig,
  appId: string
): Promise<{ origin: string; port: number }> {
  const used = await client.query<{ port: number }>(
    `SELECT port FROM factory_origins WHERE port >= $1 AND port < $2`,
    [config.officialPortBase, config.officialPortBase + config.officialPortCount]
  );
  const usedPorts = new Set(used.rows.map((row) => row.port));
  for (let port = config.officialPortBase; port < config.officialPortBase + config.officialPortCount; port += 1) {
    if (usedPorts.has(port)) continue;
    const origin = `${config.originScheme}://${config.publicHost}:${port}`;
    await client.query(
      `INSERT INTO factory_origins (app_id, official_origin, port) VALUES ($1, $2, $3)`,
      [appId, origin, port]
    );
    return { origin, port };
  }
  throw new Error('No official app origin is available in the configured range');
}

export async function allocatePreviewOrigin(
  client: Pool | PoolClient,
  config: AppFactoryConfig
): Promise<{ origin: string; port: number }> {
  const used = await client.query<{ port: number }>(
    `SELECT port FROM factory_previews WHERE status = 'ready' AND port >= $1 AND port < $2`,
    [config.previewPortBase, config.previewPortBase + config.previewPortCount]
  );
  const usedPorts = new Set(used.rows.map((row) => row.port));
  for (let port = config.previewPortBase; port < config.previewPortBase + config.previewPortCount; port += 1) {
    if (usedPorts.has(port)) continue;
    return { origin: `${config.originScheme}://${config.publicHost}:${port}`, port };
  }
  throw new Error('No preview origin is available in the configured range');
}

export function jobWorkspacePath(config: AppFactoryConfig, jobId: string): string {
  return `${config.workspaceRoot}/${jobId}`;
}

export function jobDshHomePath(config: AppFactoryConfig, jobId: string): string {
  return `${config.dshHomeRoot}/${jobId}`;
}

export function jobArtifactDir(config: AppFactoryConfig, jobId: string): string {
  return `${config.artifactRoot}/jobs/${jobId}`;
}
