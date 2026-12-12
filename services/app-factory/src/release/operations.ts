import { randomUUID } from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import type { Pool } from 'pg';
import type { ReleaseOperation, OperationKind } from '@swhi/app-factory-contracts';
import { AppManifestSchema, type AppManifest } from '@swhi/system-contracts';
import type { AppFactoryConfig } from '../config/env.js';
import type { AuthenticatedFactorySession } from '../auth/session.js';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { createGatewayTicket } from '../gateway/tickets.js';
import { rebuildGatewayRegistry } from '../gateway/registry.js';
import { recordFactoryAudit } from '../audit/audit.js';

interface CreationRow {
  id: string;
  owner_user_id: string;
  owner_login: string;
  app_id: string;
  title: string;
  state: 'active' | 'uninstalled';
  installed_version_id: string | null;
  catalog_revision: number;
}

interface VersionRow {
  id: string;
  creation_id: string;
  app_id: string;
  version: string;
  status: string;
  manifest: unknown;
  official_origin: string;
  artifact_sha256: string | null;
  gates: unknown;
  reports: Record<string, unknown>;
}

const GATE_STAGES = ['design', 'build', 'ship'] as const;

function gatesApproved(gates: unknown): boolean {
  if (!gates || typeof gates !== 'object') return false;
  const record = gates as Record<string, unknown>;
  return GATE_STAGES.every((stage) => record[stage] === 'pass');
}

async function healthCheck(
  pool: Pool,
  config: AppFactoryConfig,
  version: VersionRow,
  ownerUserId: string
): Promise<{ ok: boolean; detail: string }> {
  const ticket = await createGatewayTicket(pool, config, {
    mode: 'release',
    appId: version.app_id,
    origin: version.official_origin,
    version: version.version,
    userId: ownerUserId,
    ttlMs: 60_000,
  });
  try {
    const official = new URL(`${version.official_origin}/__gw/health`);
    official.searchParams.set('__gw', ticket.token);
    let healthUrl = official.toString();
    const headers: Record<string, string> = {};
    if (config.gatewayInternalHost) {
      // The official origin is browser-facing (often host loopback). Inside the
      // compose network the API reaches the same gateway port by service name
      // and preserves the official Host for routing.
      const internal = new URL(
        `${official.pathname}${official.search}`,
        `${official.protocol}//${config.gatewayInternalHost}:${official.port || (official.protocol === 'https:' ? 443 : 80)}/`
      );
      healthUrl = internal.toString();
      headers.host = official.host;
    }
    let status = 0;
    let body: { ok?: boolean; version?: string } | null = null;
    if (config.gatewayInternalHost) {
      // Node fetch drops the forbidden Host header; the gateway routes by Host.
      const officialHost = official.host;
      const result = await new Promise<{ status: number; body: string }>((resolve, reject) => {
        const request = (official.protocol === 'https:' ? https : http).request(
          {
            protocol: official.protocol,
            hostname: config.gatewayInternalHost!,
            port: official.port || (official.protocol === 'https:' ? 443 : 80),
            path: `${official.pathname}${official.search}`,
            method: 'GET',
            headers: { host: officialHost },
            timeout: 10_000,
          },
          (response) => {
            const chunks: Buffer[] = [];
            response.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
            response.on('end', () =>
              resolve({ status: response.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') })
            );
          }
        );
        request.on('timeout', () => request.destroy(new Error('timeout')));
        request.on('error', reject);
        request.end();
      });
      status = result.status;
      try { body = JSON.parse(result.body) as { ok?: boolean; version?: string }; } catch { body = null; }
    } else {
      const response = await fetch(healthUrl, { signal: AbortSignal.timeout(10_000) });
      status = response.status;
      body = (await response.json().catch(() => null)) as {
        ok?: boolean;
        version?: string;
      } | null;
    }
    if (status < 200 || status >= 300) return { ok: false, detail: `网关返回 ${status}` };
    if (!body?.ok || body.version !== version.version) {
      return { ok: false, detail: '网关健康响应与目标版本不一致' };
    }
    return { ok: true, detail: '正式 Origin 资源与摘要健康' };
  } catch (error) {
    return {
      ok: false,
      detail: `正式 Origin 不可达：${error instanceof Error ? error.message : 'unknown'}`,
    };
  }
}

function parseManifest(version: VersionRow): AppManifest | null {
  const parsed = AppManifestSchema.safeParse(version.manifest);
  return parsed.success ? parsed.data : null;
}

async function findIdempotentOperation(
  pool: Pool,
  ownerUserId: string,
  idempotencyKey: string
): Promise<{ id: string; creationId: string; kind: OperationKind } | null> {
  const result = await pool.query<{ id: string; creation_id: string; kind: OperationKind }>(
    'SELECT id, creation_id, kind FROM factory_operations WHERE owner_user_id = $1 AND idempotency_key = $2',
    [ownerUserId, idempotencyKey]
  );
  const row = result.rows[0];
  return row ? { id: row.id, creationId: row.creation_id, kind: row.kind } : null;
}

async function loadCreationForOwner(
  pool: Pool,
  creationId: string,
  ownerUserId: string
): Promise<CreationRow | null> {
  const result = await pool.query<CreationRow>(
    'SELECT id, owner_user_id, owner_login, app_id, title, state, installed_version_id, catalog_revision FROM factory_creations WHERE id = $1',
    [creationId]
  );
  const row = result.rows[0];
  return row && row.owner_user_id === ownerUserId ? row : null;
}

function mapOperation(row: Record<string, unknown>): ReleaseOperation {
  return {
    id: row.id as string,
    creationId: row.creation_id as string,
    jobId: (row.job_id as string | null) ?? null,
    kind: row.kind as ReleaseOperation['kind'],
    status: row.status as ReleaseOperation['status'],
    version: (row.version as string | null) ?? null,
    targetVersionId: (row.version_id as string | null) ?? null,
    expectedRevision: (row.expected_revision as number | null) ?? null,
    catalogRevision: (row.catalog_revision as number | null) ?? null,
    message: (row.message as string) ?? '',
    error: (row.error as ReleaseOperation['error']) ?? null,
    createdAt: (row.created_at as Date).toISOString(),
    updatedAt: (row.updated_at as Date).toISOString(),
  };
}

export async function loadOperation(
  pool: Pool,
  operationId: string,
  ownerUserId: string
): Promise<ReleaseOperation | null> {
  const result = await pool.query('SELECT * FROM factory_operations WHERE id = $1', [operationId]);
  const row = result.rows[0];
  if (!row || row.owner_user_id !== ownerUserId) return null;
  return mapOperation(row);
}

export async function loadLatestOperation(
  pool: Pool,
  creationId: string,
  ownerUserId: string
): Promise<ReleaseOperation | null> {
  const result = await pool.query(
    `SELECT * FROM factory_operations
     WHERE creation_id = $1 AND owner_user_id = $2
     ORDER BY created_at DESC, id DESC LIMIT 1`,
    [creationId, ownerUserId]
  );
  const row = result.rows[0];
  return row ? mapOperation(row) : null;
}

interface CreateOperationInput {
  creationId: string;
  kind: OperationKind;
  versionId: string | null;
  version: string | null;
  expectedRevision: number;
  idempotencyKey: string;
}

async function createOperation(
  pool: Pool,
  session: AuthenticatedFactorySession,
  input: CreateOperationInput
): Promise<{ id: string; reused: boolean }> {
  const existing = await findIdempotentOperation(pool, session.user.id, input.idempotencyKey);
  if (existing) {
    if (existing.creationId !== input.creationId || existing.kind !== input.kind) {
      throw Object.assign(new Error('幂等键对应了不同操作'), { statusCode: 409, code: 'IDEMPOTENCY_CONFLICT' });
    }
    return { id: existing.id, reused: true };
  }
  const id = randomUUID();
  await pool.query(
    `INSERT INTO factory_operations (
       id, creation_id, owner_user_id, kind, status, version_id, version,
       expected_revision, idempotency_key, message
     ) VALUES ($1, $2, $3, $4, 'pending', $5, $6, $7, $8, '操作已受理')`,
    [
      id,
      input.creationId,
      session.user.id,
      input.kind,
      input.versionId,
      input.version,
      input.expectedRevision,
      input.idempotencyKey,
    ]
  );
  return { id, reused: false };
}

async function setOperation(
  pool: Pool,
  operationId: string,
  status: ReleaseOperation['status'],
  message: string,
  extra: { catalogRevision?: number; revision?: number; error?: ReleaseOperation['error'] } = {}
): Promise<void> {
  await pool.query(
    `UPDATE factory_operations SET status = $2, message = $3,
       catalog_revision = COALESCE($4, catalog_revision), error = $5::jsonb, updated_at = now()
     WHERE id = $1`,
    [
      operationId,
      status,
      message.slice(0, 280),
      extra.revision ?? extra.catalogRevision ?? null,
      extra.error ? JSON.stringify(extra.error) : null,
    ]
  );
}

async function processPublishOperation(
  deps: { pool: Pool; config: AppFactoryConfig; platform: PlatformAuthClient },
  operationId: string,
  session: AuthenticatedFactorySession,
  creation: CreationRow,
  version: VersionRow,
  kind: 'install' | 'rollback'
): Promise<void> {
  const { pool, config, platform } = deps;
  try {
    await setOperation(pool, operationId, 'preparing', '校验版本证据与目标 Origin');
    const manifest = parseManifest(version);
    if (!manifest) throw Object.assign(new Error('Manifest 结构非法'), { code: 'evidence_incomplete' });
    if (!gatesApproved(version.gates)) {
      throw Object.assign(new Error('该版本未通过全部可信门禁'), { code: 'version_not_approved' });
    }
    if (!version.artifact_sha256) {
      throw Object.assign(new Error('该版本缺少不可变制品摘要'), { code: 'evidence_incomplete' });
    }

    await setOperation(pool, operationId, 'checking', '在正式 Origin 执行健康探测');
    const health = await healthCheck(pool, config, version, session.user.id);
    if (!health.ok) {
      throw Object.assign(new Error(`正式 Origin 健康检查失败：${health.detail}`), {
        code: 'health_check_failed',
      });
    }

    await setOperation(pool, operationId, 'activating', '写入可信目录与用户授权');
    let publishResult;
    try {
      publishResult = await platform.publishApp({
        appId: creation.app_id,
        manifest,
        enabled: true,
        userId: session.user.id,
        expectedRevision: creation.catalog_revision,
        operationId,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : '发布器拒绝';
      throw Object.assign(new Error(message), {
        code: message.includes('REVISION_CONFLICT') ? 'revision_conflict' : 'catalog_unavailable',
      });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const current = await client.query<{ installed_version_id: string | null }>(
        'SELECT installed_version_id FROM factory_creations WHERE id = $1 FOR UPDATE',
        [creation.id]
      );
      const previousVersionId = current.rows[0]?.installed_version_id ?? null;
      if (previousVersionId && previousVersionId !== version.id) {
        await client.query(
          `UPDATE factory_versions SET status = 'superseded' WHERE id = $1 AND status = 'installed'`,
          [previousVersionId]
        );
      }
      await client.query(
        `UPDATE factory_versions SET status = 'installed', installed_at = now() WHERE id = $1`,
        [version.id]
      );
      await client.query(
        `UPDATE factory_creations SET installed_version_id = $2, state = 'active',
           catalog_revision = $3, updated_at = now() WHERE id = $1`,
        [creation.id, version.id, publishResult.revision]
      );
      await client.query(
        `UPDATE factory_operations SET status = 'completed', message = '已安装并出现在 Launchpad',
           catalog_revision = $2, updated_at = now() WHERE id = $1`,
        [operationId, publishResult.revision]
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }

    await rebuildGatewayRegistry(pool, config);
    await recordFactoryAudit(pool, {
      actorUserId: session.user.id,
      actorLogin: session.user.login,
      action: `factory.release.${kind}`,
      targetType: 'app',
      targetId: creation.app_id,
      outcome: 'success',
      metadata: { operationId, version: version.version, revision: publishResult.revision },
    });
  } catch (error) {
    const coded = error as { code?: string; message?: string };
    await setOperation(pool, operationId, 'failed', '发布未激活', {
      error: {
        code: (coded.code ?? 'internal') as NonNullable<ReleaseOperation['error']>['code'],
        message: (coded.message ?? '发布失败').slice(0, 600),
        retryable: coded.code === 'revision_conflict' || coded.code === 'catalog_unavailable',
      },
    });
  }
}

async function processUninstall(
  deps: { pool: Pool; config: AppFactoryConfig; platform: PlatformAuthClient },
  operationId: string,
  session: AuthenticatedFactorySession,
  creation: CreationRow
): Promise<void> {
  const { pool, config, platform } = deps;
  try {
    await setOperation(pool, operationId, 'preparing', '校验当前安装状态');
    if (creation.state !== 'active' || !creation.installed_version_id) {
      throw Object.assign(new Error('应用当前未安装'), { code: 'not_installed' });
    }
    await setOperation(pool, operationId, 'activating', '撤销目录授权与访问许可');
    let result;
    try {
      result = await platform.unpublishApp({
        appId: creation.app_id,
        userId: session.user.id,
        expectedRevision: creation.catalog_revision,
        operationId,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : '发布器拒绝';
      throw Object.assign(new Error(message), {
        code: message.includes('REVISION_CONFLICT') ? 'revision_conflict' : 'catalog_unavailable',
      });
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        // Uninstall removes the catalog grant but keeps the accepted build
        // reinstallable; `superseded` is reserved for a replaced install.
        `UPDATE factory_versions SET status = 'approved' WHERE id = $1 AND status = 'installed'`,
        [creation.installed_version_id]
      );
      await client.query(
        `UPDATE factory_creations SET installed_version_id = NULL, state = 'uninstalled',
           catalog_revision = $2, updated_at = now() WHERE id = $1`,
        [creation.id, result.revision]
      );
      await client.query(
        `UPDATE factory_previews SET status = 'revoked', revoked_at = now()
         WHERE creation_id = $1 AND status = 'ready'`,
        [creation.id]
      );
      await client.query(
        `UPDATE factory_operations SET status = 'completed', message = '已卸载并撤销授权',
           catalog_revision = $2, updated_at = now() WHERE id = $1`,
        [operationId, result.revision]
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
    await rebuildGatewayRegistry(pool, config);
    await recordFactoryAudit(pool, {
      actorUserId: session.user.id,
      actorLogin: session.user.login,
      action: 'factory.release.uninstall',
      targetType: 'app',
      targetId: creation.app_id,
      outcome: 'success',
      metadata: { operationId, revision: result.revision },
    });
  } catch (error) {
    const coded = error as { code?: string; message?: string };
    await setOperation(pool, operationId, 'failed', '卸载未完成', {
      error: {
        code: (coded.code ?? 'internal') as NonNullable<ReleaseOperation['error']>['code'],
        message: (coded.message ?? '卸载失败').slice(0, 600),
        retryable: false,
      },
    });
  }
}

export async function installVersion(
  deps: { pool: Pool; config: AppFactoryConfig; platform: PlatformAuthClient },
  session: AuthenticatedFactorySession,
  creationId: string,
  versionString: string,
  expectedRevision: number,
  idempotencyKey: string
): Promise<{ operationId: string }> {
  const { pool } = deps;
  const creation = await loadCreationForOwner(pool, creationId, session.user.id);
  if (!creation) throw Object.assign(new Error('未找到该应用'), { statusCode: 404, code: 'CREATION_NOT_FOUND' });
  if (creation.catalog_revision !== expectedRevision) {
    throw Object.assign(new Error('目录版本已变化，请刷新后重试'), {
      statusCode: 409,
      code: 'REVISION_CONFLICT',
    });
  }
  const versionResult = await pool.query<VersionRow>(
    'SELECT * FROM factory_versions WHERE creation_id = $1 AND version = $2',
    [creationId, versionString]
  );
  const version = versionResult.rows[0];
  if (!version) throw Object.assign(new Error('未找到该版本'), { statusCode: 404, code: 'VERSION_NOT_FOUND' });
  if (creation.installed_version_id === version.id) {
    throw Object.assign(new Error('该版本已安装'), { statusCode: 409, code: 'ALREADY_INSTALLED' });
  }
  if (!['approved', 'superseded', 'installed'].includes(version.status)) {
    throw Object.assign(new Error('该版本未通过验收，不能安装'), {
      statusCode: 409,
      code: 'VERSION_NOT_APPROVED',
    });
  }
  const op = await createOperation(pool, session, {
    creationId,
    kind: creation.installed_version_id ? 'update' : 'install',
    versionId: version.id,
    version: version.version,
    expectedRevision,
    idempotencyKey,
  });
  if (!op.reused) {
    void processPublishOperation(deps, op.id, session, creation, version, 'install');
  }
  return { operationId: op.id };
}

export async function rollbackVersion(
  deps: { pool: Pool; config: AppFactoryConfig; platform: PlatformAuthClient },
  session: AuthenticatedFactorySession,
  creationId: string,
  versionId: string,
  expectedRevision: number,
  idempotencyKey: string
): Promise<{ operationId: string }> {
  const { pool } = deps;
  const creation = await loadCreationForOwner(pool, creationId, session.user.id);
  if (!creation) throw Object.assign(new Error('未找到该应用'), { statusCode: 404, code: 'CREATION_NOT_FOUND' });
  if (creation.catalog_revision !== expectedRevision) {
    throw Object.assign(new Error('目录版本已变化，请刷新后重试'), {
      statusCode: 409,
      code: 'REVISION_CONFLICT',
    });
  }
  const versionResult = await pool.query<VersionRow>(
    'SELECT * FROM factory_versions WHERE id = $1 AND creation_id = $2',
    [versionId, creationId]
  );
  const version = versionResult.rows[0];
  if (!version) throw Object.assign(new Error('未找到回滚目标'), { statusCode: 404, code: 'VERSION_NOT_FOUND' });
  if (version.id === creation.installed_version_id) {
    throw Object.assign(new Error('该版本已在使用中'), { statusCode: 409, code: 'INVALID_TRANSITION' });
  }
  if (!['approved', 'installed', 'superseded'].includes(version.status) || !version.artifact_sha256) {
    throw Object.assign(new Error('回滚目标缺少完整证据'), {
      statusCode: 409,
      code: 'ROLLBACK_TARGET_INCOMPATIBLE',
    });
  }
  const op = await createOperation(pool, session, {
    creationId,
    kind: 'rollback',
    versionId: version.id,
    version: version.version,
    expectedRevision,
    idempotencyKey,
  });
  if (!op.reused) {
    void processPublishOperation(deps, op.id, session, creation, version, 'rollback');
  }
  return { operationId: op.id };
}

export async function uninstallApp(
  deps: { pool: Pool; config: AppFactoryConfig; platform: PlatformAuthClient },
  session: AuthenticatedFactorySession,
  creationId: string,
  expectedRevision: number,
  idempotencyKey: string
): Promise<{ operationId: string }> {
  const { pool } = deps;
  const creation = await loadCreationForOwner(pool, creationId, session.user.id);
  if (!creation) throw Object.assign(new Error('未找到该应用'), { statusCode: 404, code: 'CREATION_NOT_FOUND' });
  if (creation.catalog_revision !== expectedRevision) {
    throw Object.assign(new Error('目录版本已变化，请刷新后重试'), {
      statusCode: 409,
      code: 'REVISION_CONFLICT',
    });
  }
  const op = await createOperation(pool, session, {
    creationId,
    kind: 'uninstall',
    versionId: creation.installed_version_id,
    version: null,
    expectedRevision,
    idempotencyKey,
  });
  if (!op.reused) {
    void processUninstall(deps, op.id, session, creation);
  }
  return { operationId: op.id };
}
