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

export interface ReleaseOperationDeps {
  pool: Pool;
  config: AppFactoryConfig;
  platform: PlatformAuthClient;
  /** Optional test seam for fault-injection testing of pre/post-activation health probes. */
  healthChecker?: (version: VersionRow, ownerUserId: string) => Promise<{ ok: boolean; detail: string }>;
}

const GATE_STAGES = ['design', 'build', 'ship'] as const;

function gatesApproved(gates: unknown): boolean {
  if (!gates || typeof gates !== 'object') return false;
  const record = gates as Record<string, unknown>;
  return GATE_STAGES.every((stage) => record[stage] === 'pass');
}

async function defaultHealthCheck(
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
    if (config.gatewayInternalHost) {
      const internal = new URL(
        `${official.pathname}${official.search}`,
        `${official.protocol}//${config.gatewayInternalHost}:${official.port || (official.protocol === 'https:' ? 443 : 80)}/`
      );
      healthUrl = internal.toString();
    }
    let status = 0;
    let body: { ok?: boolean; version?: string; reason?: string; checkedAssets?: number } | null = null;
    if (config.gatewayInternalHost) {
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
      try {
        body = JSON.parse(result.body) as { ok?: boolean; version?: string; reason?: string; checkedAssets?: number };
      } catch {
        body = null;
      }
    } else {
      const response = await fetch(healthUrl, { signal: AbortSignal.timeout(10_000) });
      status = response.status;
      body = (await response.json().catch(() => null)) as {
        ok?: boolean;
        version?: string;
        reason?: string;
        checkedAssets?: number;
      } | null;
    }
    if (status < 200 || status >= 300) {
      return {
        ok: false,
        detail: body?.reason ? `${body.reason}（网关返回 ${status}）` : `网关返回 ${status}`,
      };
    }
    if (!body?.ok || body.version !== version.version) {
      return { ok: false, detail: body?.reason ?? '网关健康响应与目标版本不一致' };
    }
    return {
      ok: true,
      detail:
        typeof body.checkedAssets === 'number'
          ? `正式 Origin 入口与 ${body.checkedAssets} 个静态资源健康`
          : '正式 Origin 资源与摘要健康',
    };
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

/**
 * Serializes release operations per creation under a row lock so two concurrent
 * install/rollback/uninstall calls never race against Platform Catalog CAS.
 */
async function createOperation(
  pool: Pool,
  session: AuthenticatedFactorySession,
  input: CreateOperationInput
): Promise<{ id: string; reused: boolean }> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      'SELECT id FROM factory_creations WHERE id = $1 AND owner_user_id = $2 FOR UPDATE',
      [input.creationId, session.user.id]
    );

    const existingRes = await client.query<{ id: string; creation_id: string; kind: OperationKind }>(
      'SELECT id, creation_id, kind FROM factory_operations WHERE owner_user_id = $1 AND idempotency_key = $2',
      [session.user.id, input.idempotencyKey]
    );
    const existing = existingRes.rows[0];
    if (existing) {
      if (existing.creation_id !== input.creationId || existing.kind !== input.kind) {
        throw Object.assign(new Error('幂等键对应了不同操作'), { statusCode: 409, code: 'IDEMPOTENCY_CONFLICT' });
      }
      await client.query('COMMIT');
      return { id: existing.id, reused: true };
    }

    const activeRes = await client.query<{ id: string }>(
      `SELECT id FROM factory_operations
       WHERE creation_id = $1 AND status IN ('pending', 'preparing', 'checking', 'activating')
       LIMIT 1`,
      [input.creationId]
    );
    if (activeRes.rows[0]) {
      throw Object.assign(new Error('该应用已有进行中的发布操作，请等待完成后再试'), {
        statusCode: 409,
        code: 'OPERATION_IN_PROGRESS',
      });
    }

    const id = randomUUID();
    await client.query(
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
    await client.query('COMMIT');
    return { id, reused: false };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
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

async function commitLocalPublish(
  pool: Pool,
  params: {
    operationId: string;
    creationId: string;
    versionId: string;
    revision: number;
    message?: string;
  }
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const current = await client.query<{ installed_version_id: string | null }>(
      'SELECT installed_version_id FROM factory_creations WHERE id = $1 FOR UPDATE',
      [params.creationId]
    );
    const previousVersionId = current.rows[0]?.installed_version_id ?? null;
    if (previousVersionId && previousVersionId !== params.versionId) {
      await client.query(
        `UPDATE factory_versions SET status = 'superseded' WHERE id = $1 AND status = 'installed'`,
        [previousVersionId]
      );
    }
    await client.query(
      `UPDATE factory_versions SET status = 'installed', installed_at = now() WHERE id = $1`,
      [params.versionId]
    );
    await client.query(
      `UPDATE factory_creations SET installed_version_id = $2, state = 'active',
         catalog_revision = $3, updated_at = now() WHERE id = $1`,
      [params.creationId, params.versionId, params.revision]
    );
    await client.query(
      `UPDATE factory_operations SET status = 'completed', message = $3,
         catalog_revision = $2, error = NULL, updated_at = now() WHERE id = $1`,
      [params.operationId, params.revision, params.message ?? '已安装并出现在 Launchpad']
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function commitLocalUninstall(
  pool: Pool,
  params: {
    operationId: string;
    creationId: string;
    installedVersionId: string | null;
    revision: number;
    message?: string;
  }
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT id FROM factory_creations WHERE id = $1 FOR UPDATE', [params.creationId]);
    if (params.installedVersionId) {
      await client.query(
        `UPDATE factory_versions SET status = 'approved' WHERE id = $1 AND status = 'installed'`,
        [params.installedVersionId]
      );
    }
    await client.query(
      `UPDATE factory_creations SET installed_version_id = NULL, state = 'uninstalled',
         catalog_revision = $2, updated_at = now() WHERE id = $1`,
      [params.creationId, params.revision]
    );
    await client.query(
      `UPDATE factory_previews SET status = 'revoked', revoked_at = now()
       WHERE creation_id = $1 AND status = 'ready'`,
      [params.creationId]
    );
    await client.query(
      `UPDATE factory_operations SET status = 'completed', message = $3,
         catalog_revision = $2, error = NULL, updated_at = now() WHERE id = $1`,
      [params.operationId, params.revision, params.message ?? '已卸载并撤销授权']
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function compensatePlatformPublish(
  deps: ReleaseOperationDeps,
  params: {
    operationId: string;
    appId: string;
    userId: string;
    committedRevision: number;
    previousVersion: VersionRow | null;
  }
): Promise<{ ok: boolean; revision?: number; detail?: string }> {
  const compOpId = `${params.operationId}:compensate`;
  try {
    const prevManifest = params.previousVersion ? parseManifest(params.previousVersion) : null;
    if (prevManifest) {
      const res = await deps.platform.publishApp({
        appId: params.appId,
        manifest: prevManifest,
        enabled: true,
        userId: params.userId,
        expectedRevision: params.committedRevision,
        operationId: compOpId,
      });
      return { ok: true, revision: res.revision };
    }
    const res = await deps.platform.unpublishApp({
      appId: params.appId,
      userId: params.userId,
      expectedRevision: params.committedRevision,
      operationId: compOpId,
    });
    return { ok: true, revision: res.revision };
  } catch (error) {
    return {
      ok: false,
      detail: error instanceof Error ? error.message : 'compensation failed',
    };
  }
}

async function restoreLocalStateAfterPostHealthFailure(
  pool: Pool,
  params: {
    creationId: string;
    failedVersionId: string;
    previousVersion: VersionRow | null;
    compensatedRevision: number;
  }
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT id FROM factory_creations WHERE id = $1 FOR UPDATE', [params.creationId]);
    await client.query(
      `UPDATE factory_versions SET status = 'approved' WHERE id = $1 AND status = 'installed'`,
      [params.failedVersionId]
    );
    if (params.previousVersion) {
      await client.query(
        `UPDATE factory_versions SET status = 'installed' WHERE id = $1`,
        [params.previousVersion.id]
      );
      await client.query(
        `UPDATE factory_creations SET installed_version_id = $2, state = 'active',
           catalog_revision = $3, updated_at = now() WHERE id = $1`,
        [params.creationId, params.previousVersion.id, params.compensatedRevision]
      );
    } else {
      await client.query(
        `UPDATE factory_creations SET installed_version_id = NULL, state = 'active',
           catalog_revision = $2, updated_at = now() WHERE id = $1`,
        [params.creationId, params.compensatedRevision]
      );
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function processPublishOperation(
  deps: ReleaseOperationDeps,
  operationId: string,
  session: AuthenticatedFactorySession,
  creation: CreationRow,
  version: VersionRow,
  kind: 'install' | 'rollback'
): Promise<void> {
  const { pool, config, platform } = deps;
  const runHealth = (target: VersionRow) =>
    deps.healthChecker
      ? deps.healthChecker(target, session.user.id)
      : defaultHealthCheck(pool, config, target, session.user.id);

  let previousVersion: VersionRow | null = null;
  if (creation.installed_version_id && creation.installed_version_id !== version.id) {
    const prevRes = await pool.query<VersionRow>(
      'SELECT * FROM factory_versions WHERE id = $1',
      [creation.installed_version_id]
    );
    previousVersion = prevRes.rows[0] ?? null;
  }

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

    await setOperation(pool, operationId, 'checking', '在正式 Origin 执行预激活健康探测');
    const health = await runHealth(version);
    if (!health.ok) {
      throw Object.assign(new Error(`正式 Origin 健康检查失败：${health.detail}`), {
        code: 'health_check_failed',
      });
    }

    await setOperation(pool, operationId, 'activating', '写入可信目录与用户授权');
    let publishResult: { revision: number; created?: boolean };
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

    // Platform DB is now committed at publishResult.revision. Commit local DB
    // with one automatic retry; if local commit still fails, compensate Platform DB
    // so the two databases never silently diverge.
    let localCommitted = false;
    let localError: unknown = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        await commitLocalPublish(pool, {
          operationId,
          creationId: creation.id,
          versionId: version.id,
          revision: publishResult.revision,
        });
        localCommitted = true;
        break;
      } catch (err) {
        localError = err;
      }
    }

    if (!localCommitted) {
      const comp = await compensatePlatformPublish(deps, {
        operationId,
        appId: creation.app_id,
        userId: session.user.id,
        committedRevision: publishResult.revision,
        previousVersion,
      });
      if (comp.ok && typeof comp.revision === 'number') {
        await pool
          .query('UPDATE factory_creations SET catalog_revision = $2, updated_at = now() WHERE id = $1', [
            creation.id,
            comp.revision,
          ])
          .catch(() => {});
        await setOperation(pool, operationId, 'failed', '本地状态写入失败，已自动回滚平台目录变更', {
          revision: comp.revision,
          error: {
            code: 'internal',
            message: `本地发布记录写入失败，已自动补偿回滚平台目录（${localError instanceof Error ? localError.message : 'db error'}）`.slice(0, 600),
            retryable: true,
          },
        });
      } else {
        await setOperation(pool, operationId, 'blocked', '跨库状态待对账，请等待系统自动恢复', {
          revision: publishResult.revision,
          error: {
            code: 'internal',
            message: `平台目录已提交（rev.${publishResult.revision}），但本地写入与补偿均失败，将在下次对账时自动对齐`.slice(0, 600),
            retryable: true,
          },
        });
      }
      return;
    }

    await rebuildGatewayRegistry(pool, config);

    // Post-activation health check (architecture.md §6.5): verify the newly
    // published release is healthy after gateway routing update; compensate on failure.
    const postHealth = await runHealth(version);
    if (!postHealth.ok) {
      const comp = await compensatePlatformPublish(deps, {
        operationId,
        appId: creation.app_id,
        userId: session.user.id,
        committedRevision: publishResult.revision,
        previousVersion,
      });
      if (comp.ok && typeof comp.revision === 'number') {
        await restoreLocalStateAfterPostHealthFailure(pool, {
          creationId: creation.id,
          failedVersionId: version.id,
          previousVersion,
          compensatedRevision: comp.revision,
        }).catch(() => {});
        await rebuildGatewayRegistry(pool, config).catch(() => {});
        await setOperation(pool, operationId, 'failed', '激活后健康检查失败，已自动回滚至上一健康版本', {
          revision: comp.revision,
          error: {
            code: 'health_check_failed',
            message: `激活后健康检查失败并已自动回滚：${postHealth.detail}`.slice(0, 600),
            retryable: true,
          },
        });
      } else {
        await setOperation(pool, operationId, 'blocked', '激活后健康检查失败且自动回滚受阻，待对账', {
          revision: publishResult.revision,
          error: {
            code: 'health_check_failed',
            message: `激活后健康检查失败（${postHealth.detail}），补偿失败：${comp.detail ?? 'unknown'}`.slice(0, 600),
            retryable: true,
          },
        });
      }
      return;
    }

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

export async function processUninstall(
  deps: ReleaseOperationDeps,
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
    const prevVersionRes = await pool.query<VersionRow>(
      'SELECT * FROM factory_versions WHERE id = $1',
      [creation.installed_version_id]
    );
    const prevVersion = prevVersionRes.rows[0] ?? null;

    await setOperation(pool, operationId, 'activating', '撤销目录授权与访问许可');
    let result: { revision: number };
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

    let localCommitted = false;
    let localError: unknown = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        await commitLocalUninstall(pool, {
          operationId,
          creationId: creation.id,
          installedVersionId: creation.installed_version_id,
          revision: result.revision,
        });
        localCommitted = true;
        break;
      } catch (err) {
        localError = err;
      }
    }

    if (!localCommitted) {
      const prevManifest = prevVersion ? parseManifest(prevVersion) : null;
      if (prevManifest) {
        try {
          const comp = await platform.publishApp({
            appId: creation.app_id,
            manifest: prevManifest,
            enabled: true,
            userId: session.user.id,
            expectedRevision: result.revision,
            operationId: `${operationId}:compensate`,
          });
          await pool
            .query('UPDATE factory_creations SET catalog_revision = $2, updated_at = now() WHERE id = $1', [
              creation.id,
              comp.revision,
            ])
            .catch(() => {});
          await setOperation(pool, operationId, 'failed', '本地卸载写入失败，已自动恢复平台安装状态', {
            revision: comp.revision,
            error: {
              code: 'internal',
              message: `本地卸载记录写入失败，已自动补偿恢复安装（${localError instanceof Error ? localError.message : 'db error'}）`.slice(0, 600),
              retryable: true,
            },
          });
          return;
        } catch {
          // Fall through to blocked state for background reconciliation.
        }
      }
      await setOperation(pool, operationId, 'blocked', '跨库卸载状态待对账，请等待系统自动恢复', {
        revision: result.revision,
        error: {
          code: 'internal',
          message: `平台目录已撤销授权（rev.${result.revision}），本地写入失败，将在下次对账时自动对齐`.slice(0, 600),
          retryable: true,
        },
      });
      return;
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

export interface ReconcileOperationsResult {
  checked: number;
  completed: number;
  aborted: number;
  skipped: number;
}

/**
 * Reconciles in-flight or blocked cross-DB release operations against the
 * authoritative Platform API publish operation log (architecture.md §6.5).
 *
 * - Pass `minAgeSeconds = 0` on startup to recover immediately from crashes.
 * - Pass `minAgeSeconds = 45` during periodic ticks so live requests finish undisturbed.
 */
export async function reconcilePendingOperations(
  deps: Pick<ReleaseOperationDeps, 'pool' | 'config' | 'platform'>,
  minAgeSeconds = 45
): Promise<ReconcileOperationsResult> {
  const { pool, config, platform } = deps;
  const summary: ReconcileOperationsResult = { checked: 0, completed: 0, aborted: 0, skipped: 0 };
  if (typeof platform.getPublishOperation !== 'function') return summary;

  const pendingRes = await pool.query<{
    id: string;
    creation_id: string;
    kind: OperationKind;
    status: ReleaseOperation['status'];
    version_id: string | null;
    app_id: string;
    installed_version_id: string | null;
  }>(
    `SELECT o.id, o.creation_id, o.kind, o.status, o.version_id, c.app_id, c.installed_version_id
     FROM factory_operations o
     JOIN factory_creations c ON c.id = o.creation_id
     WHERE o.status IN ('pending', 'preparing', 'checking', 'activating', 'blocked')
       AND o.updated_at <= now() - ($1::int * interval '1 second')
     ORDER BY o.created_at ASC
     LIMIT 50`,
    [Math.max(0, Math.floor(minAgeSeconds))]
  );

  let needsGatewayRebuild = false;

  for (const op of pendingRes.rows) {
    summary.checked += 1;
    let lookup;
    try {
      lookup = await platform.getPublishOperation(op.id, op.app_id);
    } catch {
      summary.skipped += 1;
      continue;
    }

    if (lookup.found && lookup.operation) {
      try {
        if (lookup.operation.action === 'publish' && op.version_id) {
          await commitLocalPublish(pool, {
            operationId: op.id,
            creationId: op.creation_id,
            versionId: op.version_id,
            revision: lookup.operation.revision,
            message: '已与平台目录自动对账并完成安装同步',
          });
          needsGatewayRebuild = true;
          summary.completed += 1;
        } else if (lookup.operation.action === 'unpublish') {
          await commitLocalUninstall(pool, {
            operationId: op.id,
            creationId: op.creation_id,
            installedVersionId: op.version_id ?? op.installed_version_id,
            revision: lookup.operation.revision,
            message: '已与平台目录自动对账并完成卸载同步',
          });
          needsGatewayRebuild = true;
          summary.completed += 1;
        } else {
          summary.skipped += 1;
        }
      } catch {
        summary.skipped += 1;
      }
      continue;
    }

    // Not found in Platform API operation log -> Platform never committed this op.
    // Abort safely so the creation is unblocked for retry.
    if (op.status !== 'blocked') {
      await setOperation(pool, op.id, 'failed', '发布操作在提交前中断，已安全中止', {
        error: {
          code: 'internal',
          message: '服务重启或超时检测到未提交的发布操作，平台目录未发生变更，可重新提交',
          retryable: true,
        },
      });
      summary.aborted += 1;
    } else {
      summary.skipped += 1;
    }
  }

  if (needsGatewayRebuild) {
    await rebuildGatewayRegistry(pool, config).catch(() => {});
  }
  return summary;
}

export async function installVersion(
  deps: ReleaseOperationDeps,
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
  deps: ReleaseOperationDeps,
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
  deps: ReleaseOperationDeps,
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
