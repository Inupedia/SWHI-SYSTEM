import type { ReleaseOperation } from '@swhi/app-factory-contracts';
import type { AuthenticatedFactorySession } from '../auth/session.js';
import { rebuildGatewayRegistry } from '../gateway/registry.js';
import { recordFactoryAudit } from '../audit/audit.js';
import { compensatePlatformPublish, defaultReleaseHealthCheck } from './health-check.js';
import {
  commitLocalPublish,
  commitLocalUninstall,
  createOperation,
  gatesApproved,
  loadCreationForOwner,
  parseManifest,
  restoreLocalStateAfterPostHealthFailure,
  setOperation,
  type CreationRow,
  type ReleaseOperationDeps,
  type VersionRow,
} from './operation-store.js';

export { loadLatestOperation, loadOperation, type ReleaseOperationDeps } from './operation-store.js';
export { reconcilePendingOperations, type ReconcileOperationsResult } from './reconcile.js';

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
      : defaultReleaseHealthCheck(pool, config, target, session.user.id);

  let previousVersion: VersionRow | null = null;
  if (creation.installed_version_id && creation.installed_version_id !== version.id) {
    const prevRes = await pool.query<VersionRow>('SELECT * FROM factory_versions WHERE id = $1', [
      creation.installed_version_id,
    ]);
    previousVersion = prevRes.rows[0] ?? null;
  }

  try {
    await setOperation(pool, operationId, 'preparing', '校验版本证据与目标 Origin');
    const manifest = parseManifest(version);
    if (!manifest)
      throw Object.assign(new Error('Manifest 结构非法'), { code: 'evidence_incomplete' });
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
          .query(
            'UPDATE factory_creations SET catalog_revision = $2, updated_at = now() WHERE id = $1',
            [creation.id, comp.revision]
          )
          .catch(() => {});
        await setOperation(pool, operationId, 'failed', '本地状态写入失败，已自动回滚平台目录变更', {
          revision: comp.revision,
          error: {
            code: 'internal',
            message:
              `本地发布记录写入失败，已自动补偿回滚平台目录（${localError instanceof Error ? localError.message : 'db error'}）`.slice(
                0,
                600
              ),
            retryable: true,
          },
        });
      } else {
        await setOperation(pool, operationId, 'blocked', '跨库状态待对账，请等待系统自动恢复', {
          revision: publishResult.revision,
          error: {
            code: 'internal',
            message:
              `平台目录已提交（rev.${publishResult.revision}），但本地写入与补偿均失败，将在下次对账时自动对齐`.slice(
                0,
                600
              ),
            retryable: true,
          },
        });
      }
      return;
    }

    await rebuildGatewayRegistry(pool, config);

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
            message:
              `激活后健康检查失败（${postHealth.detail}），补偿失败：${comp.detail ?? 'unknown'}`.slice(
                0,
                600
              ),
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
            .query(
              'UPDATE factory_creations SET catalog_revision = $2, updated_at = now() WHERE id = $1',
              [creation.id, comp.revision]
            )
            .catch(() => {});
          await setOperation(pool, operationId, 'failed', '本地卸载写入失败，已自动恢复平台安装状态', {
            revision: comp.revision,
            error: {
              code: 'internal',
              message:
                `本地卸载记录写入失败，已自动补偿恢复安装（${localError instanceof Error ? localError.message : 'db error'}）`.slice(
                  0,
                  600
                ),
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
          message:
            `平台目录已撤销授权（rev.${result.revision}），本地写入失败，将在下次对账时自动对齐`.slice(
              0,
              600
            ),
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
  if (!creation)
    throw Object.assign(new Error('未找到该应用'), { statusCode: 404, code: 'CREATION_NOT_FOUND' });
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
  if (!version)
    throw Object.assign(new Error('未找到该版本'), { statusCode: 404, code: 'VERSION_NOT_FOUND' });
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
  if (!creation)
    throw Object.assign(new Error('未找到该应用'), { statusCode: 404, code: 'CREATION_NOT_FOUND' });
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
  if (!version)
    throw Object.assign(new Error('未找到回滚目标'), { statusCode: 404, code: 'VERSION_NOT_FOUND' });
  if (version.id === creation.installed_version_id) {
    throw Object.assign(new Error('该版本已在使用中'), {
      statusCode: 409,
      code: 'INVALID_TRANSITION',
    });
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
  if (!creation)
    throw Object.assign(new Error('未找到该应用'), { statusCode: 404, code: 'CREATION_NOT_FOUND' });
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
