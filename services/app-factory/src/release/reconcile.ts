import type { OperationKind, ReleaseOperation } from '@swhi/app-factory-contracts';
import { rebuildGatewayRegistry } from '../gateway/registry.js';
import {
  commitLocalPublish,
  commitLocalUninstall,
  setOperation,
  type ReleaseOperationDeps,
} from './operation-store.js';

export interface ReconcileOperationsResult {
  checked: number;
  completed: number;
  aborted: number;
  skipped: number;
}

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
