import { useCallback, useState } from 'react';
import type {
  OperationError,
  ReleaseOperation,
  VersionSummary,
} from '@swhi/app-factory-contracts';
import type { WorkspaceClient } from '@swhi/system-sdk';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
  Spinner,
} from '@swhi/system-ui';
import { AlertTriangle, Download, Info, RotateCcw, Trash2 } from '@swhi/system-ui/icons';
import {
  installRelease,
  newIdempotencyKey,
  rollbackRelease,
  uninstallCreation,
  type FactoryCreationDetail,
} from '../../api';
import { ErrorNotice } from '../../components/ErrorNotice';
import { StatusPill } from '../../components/StatusPill';
import { refreshCatalogInHost } from '../../factory-sdk';
import {
  GATE_KEYS,
  GATE_LABELS,
  formatDateTime,
  gateStatusLabel,
  gateStatusTone,
  operationKindLabel,
  operationStatusLabel,
  operationStatusTone,
  versionStatusLabel,
  versionStatusTone,
  type GateKey,
} from '../creations/status';
import { useReleaseOperation } from './useReleaseOperation';

type ConfirmAction =
  | { kind: 'rollback'; version: VersionSummary }
  | { kind: 'uninstall' }
  | null;

function gatePill(version: VersionSummary, key: GateKey) {
  const status = version.gates ? version.gates[key] : 'not_run';
  return (
    <StatusPill key={key} tone={gateStatusTone(status)}>
      {GATE_LABELS[key]} {gateStatusLabel(status)}
    </StatusPill>
  );
}

function operationAdvice(error: OperationError): string {
  switch (error.code) {
    case 'revision_conflict':
      return '应用目录版本已变化，请刷新应用详情后在最新版本上重试。';
    case 'version_not_approved':
    case 'evidence_incomplete':
      return '该版本的验收证据不完整，暂不能安装或回滚。';
    case 'health_check_failed':
      return '新版本未通过上线健康检查；已安装版本保持可用。';
    case 'catalog_unavailable':
      return '系统应用目录暂不可用，请稍后刷新后重试。';
    case 'rollback_target_incompatible':
      return '该版本与当前数据不兼容，不能作为回滚目标。';
    case 'already_installed':
      return '该版本已经是当前安装版本。';
    case 'not_installed':
      return '当前没有已安装版本，请先安装候选版本。';
    case 'invalid_transition':
      return '发布状态已变化，请刷新应用详情后重试。';
    case 'cancelled':
      return '发布操作已取消。';
    default:
      return '发布操作未完成，请稍后刷新后重试。';
  }
}

export function ReleasesPanel({
  creation,
  client,
  onRefresh,
}: {
  creation: FactoryCreationDetail;
  client: WorkspaceClient | null;
  onRefresh: () => void;
}) {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<unknown | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction>(null);
  const [catalogNotice, setCatalogNotice] = useState<string | null>(null);
  const expectedRevision = creation.expectedRevision ?? 0;
  const fallbackRevision = creation.expectedRevision === null;

  const handleSettled = useCallback(
    (operation: ReleaseOperation) => {
      if (operation.status === 'completed') {
        void refreshCatalogInHost(client).then((result) => {
          setCatalogNotice(
            result === 'ok'
              ? '发布完成，已通知宿主刷新应用目录。'
              : result === 'unsupported'
                ? '发布完成。当前宿主未提供目录刷新，请重新打开 Launchpad 查看最新状态。'
                : '发布完成，但目录刷新请求失败。请重新打开 Launchpad 查看最新状态。'
          );
        });
      }
      onRefresh();
    },
    [client, onRefresh]
  );

  const {
    operation,
    active: operationActive,
    error: operationError,
    start,
    refresh: refreshOperation,
  } = useReleaseOperation(handleSettled);

  const runInstall = async (version: VersionSummary) => {
    const key = `install:${version.id}`;
    setBusyKey(key);
    setActionError(null);
    setCatalogNotice(null);
    try {
      const accepted = await installRelease(
        creation.id,
        version.version,
        expectedRevision,
        newIdempotencyKey()
      );
      start(accepted.operationId);
    } catch (caught) {
      setActionError(caught);
    } finally {
      setBusyKey(null);
    }
  };

  const runRollback = async (version: VersionSummary) => {
    const key = `rollback:${version.id}`;
    setBusyKey(key);
    setActionError(null);
    setCatalogNotice(null);
    try {
      const accepted = await rollbackRelease(
        creation.id,
        version.id,
        expectedRevision,
        newIdempotencyKey()
      );
      start(accepted.operationId);
    } catch (caught) {
      setActionError(caught);
    } finally {
      setBusyKey(null);
    }
  };

  const runUninstall = async () => {
    setBusyKey('uninstall');
    setActionError(null);
    setCatalogNotice(null);
    try {
      const accepted = await uninstallCreation(
        creation.id,
        expectedRevision,
        newIdempotencyKey()
      );
      start(accepted.operationId);
    } catch (caught) {
      setActionError(caught);
    } finally {
      setBusyKey(null);
    }
  };

  const confirm = () => {
    const current = confirmAction;
    setConfirmAction(null);
    if (!current) return;
    if (current.kind === 'uninstall') void runUninstall();
    else void runRollback(current.version);
  };

  const orderedVersions = [...creation.versions].sort(
    (left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime()
  );
  const disabled = operationActive || busyKey !== null;
  const confirmTitle =
    confirmAction?.kind === 'uninstall' ? '卸载这个应用？' : '回滚到此版本？';
  const confirmDescription =
    confirmAction?.kind === 'uninstall'
      ? '卸载会从 Launchpad 移除该应用并撤销启动授权。版本记录与证据会保留，之后可重新安装。'
      : '回滚会让应用引用旧的已验收版本，并产生新的目录 revision；当前数据需保持兼容。';

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="p-4 pb-0">
          <CardTitle className="text-section-title">版本与发布</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 p-4">
          <dl className="grid grid-cols-1 gap-2 text-control sm:grid-cols-3">
            <div>
              <dt className="text-supporting text-muted-foreground">应用状态</dt>
              <dd className="font-medium">{creation.state === 'active' ? '正常' : '已卸载'}</dd>
            </div>
            <div>
              <dt className="text-supporting text-muted-foreground">已安装版本</dt>
              <dd className="font-medium">{creation.installedVersion ?? '未安装'}</dd>
            </div>
            <div>
              <dt className="text-supporting text-muted-foreground">目录版本</dt>
              <dd className="font-medium">{expectedRevision}</dd>
            </div>
          </dl>
          {fallbackRevision && (
            <p className="text-supporting text-muted-foreground">
              应用目录 revision 尚未返回；首次安装按 0 提交，如提示冲突请刷新应用详情后重试。
            </p>
          )}

          {creation.state === 'active' && creation.installedVersion ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3">
              <div>
                <p className="text-control font-medium">卸载应用</p>
                <p className="text-supporting text-muted-foreground">
                  从 Launchpad 移除并撤销启动授权，保留版本记录。
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={disabled}
                onClick={() => setConfirmAction({ kind: 'uninstall' })}
              >
                {busyKey === 'uninstall' ? <Spinner aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
                卸载
              </Button>
            </div>
          ) : (
            <p className="text-supporting text-muted-foreground">
              安装后可从 Launchpad 独立启动；卸载会撤销授权并保留版本证据。
            </p>
          )}

          {actionError ? (
            <ErrorNotice
              title="发布操作未提交"
              error={actionError}
              onRetry={onRefresh}
              retryLabel="刷新应用详情"
            />
          ) : null}

          {catalogNotice && (
            <Alert variant="info">
              <Info aria-hidden="true" />
              <AlertDescription>{catalogNotice}</AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="p-4 pb-0">
          <CardTitle className="text-section-title">最近操作</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 p-4">
          {!operation && !operationActive && (
            <p className="text-control text-muted-foreground">
              尚无发布操作。安装、回滚和卸载会在此显示实时状态；本视图只保留最近一次操作。
            </p>
          )}

          {operationActive && !operation && (
            <p role="status" aria-live="polite" className="flex items-center gap-2 text-control text-muted-foreground">
              <Spinner aria-hidden="true" />
              正在启动发布操作…
            </p>
          )}

          {operation && (
            <div className="space-y-2" aria-live="polite">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-control font-medium">
                  {operationKindLabel(operation.kind)}
                  {operation.version ? ` v${operation.version}` : ''}
                </span>
                <StatusPill tone={operationStatusTone(operation.status)}>
                  {operationStatusLabel(operation.status)}
                </StatusPill>
                {operationActive && <Spinner aria-label="发布操作进行中" className="size-3.5" />}
              </div>
              {operation.message && (
                <p className="factory-text text-control text-muted-foreground">{operation.message}</p>
              )}
              <p className="text-supporting text-muted-foreground">
                更新于 {formatDateTime(operation.updatedAt)}
              </p>
              {operationActive && (
                <p className="text-supporting text-muted-foreground">
                  可关闭页面稍后回来查看；操作完成前请勿重复提交。
                </p>
              )}
              {operation.error && (
                <Alert variant={operation.status === 'blocked' ? 'warning' : 'destructive'}>
                  <AlertTriangle aria-hidden="true" />
                  <AlertTitle>{operation.error.message}</AlertTitle>
                  <AlertDescription>
                    <p>{operationAdvice(operation.error)}</p>
                    <p className="mt-1 font-mono text-supporting">错误码：{operation.error.code}</p>
                    {operation.error.retryable && (
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        className="mt-2"
                        onClick={onRefresh}
                      >
                        刷新应用详情
                      </Button>
                    )}
                  </AlertDescription>
                </Alert>
              )}
            </div>
          )}

          {operationError && (
            <ErrorNotice
              title="无法更新发布操作状态"
              error={operationError}
              onRetry={refreshOperation}
              retryLabel="重新检查"
            />
          )}
        </CardContent>
      </Card>

      <section aria-labelledby="factory-versions-heading" className="space-y-2">
        <h3 id="factory-versions-heading" className="text-section-title font-semibold">
          版本
        </h3>
        {orderedVersions.length === 0 ? (
          <EmptyState className="border border-dashed border-border bg-surface-secondary/50 p-6">
            <EmptyHeader>
              <EmptyTitle>还没有版本</EmptyTitle>
              <EmptyDescription>任务完成 Ship 验收后会生成可安装的候选版本。</EmptyDescription>
            </EmptyHeader>
          </EmptyState>
        ) : (
          <ul className="space-y-2">
            {orderedVersions.map((version) => {
              const isInstalled = version.version === creation.installedVersion;
              const canInstall = version.status === 'approved' && !isInstalled;
              const canRollback =
                version.rollbackEligible &&
                !isInstalled &&
                creation.state === 'active' &&
                Boolean(creation.installedVersion);
              const installBusy = busyKey === `install:${version.id}`;
              const rollbackBusy = busyKey === `rollback:${version.id}`;
              return (
                <li key={version.id}>
                  <Card>
                    <CardContent className="space-y-3 p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-detail-title font-semibold">v{version.version}</span>
                          <StatusPill tone={versionStatusTone(version.status)}>
                            {versionStatusLabel(version.status)}
                          </StatusPill>
                          {isInstalled && <StatusPill tone="success">当前安装</StatusPill>}
                          {version.rollbackEligible && <StatusPill tone="info">可回滚</StatusPill>}
                        </div>
                        <span className="text-supporting text-muted-foreground">
                          {formatDateTime(version.approvedAt ?? version.createdAt)}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {GATE_KEYS.map((key) => gatePill(version, key))}
                      </div>

                      {(canInstall || canRollback) && (
                        <div className="flex flex-wrap gap-2">
                          {canInstall && (
                            <Button
                              type="button"
                              size="sm"
                              disabled={disabled}
                              onClick={() => void runInstall(version)}
                            >
                              {installBusy ? <Spinner aria-hidden="true" /> : <Download aria-hidden="true" />}
                              {installBusy
                                ? '正在提交…'
                                : creation.installedVersion
                                  ? '更新到此版本'
                                  : '安装此版本'}
                            </Button>
                          )}
                          {canRollback && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={disabled}
                              onClick={() => setConfirmAction({ kind: 'rollback', version })}
                            >
                              {rollbackBusy ? <Spinner aria-hidden="true" /> : <RotateCcw aria-hidden="true" />}
                              回滚到此版本
                            </Button>
                          )}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <Dialog
        open={confirmAction !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmAction(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{confirmTitle}</DialogTitle>
            <DialogDescription>{confirmDescription}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setConfirmAction(null)}>
              取消
            </Button>
            <Button
              type="button"
              variant={confirmAction?.kind === 'uninstall' ? 'destructive' : 'default'}
              onClick={confirm}
            >
              确认
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
