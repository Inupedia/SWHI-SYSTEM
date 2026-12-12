import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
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
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  Card,
  CardContent,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Spinner,
} from '@swhi/system-ui';
import { AlertTriangle, ChevronDown, Download, Info, RotateCcw, Trash2 } from '@swhi/system-ui/icons';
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
import { AcceptanceReport } from './AcceptanceReport';

type ConfirmAction =
  | { kind: 'rollback'; version: VersionSummary }
  | { kind: 'uninstall' };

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
  preview,
}: {
  creation: FactoryCreationDetail;
  client: WorkspaceClient | null;
  onRefresh: () => void;
  preview: ReactNode;
}) {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<unknown | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [catalogNotice, setCatalogNotice] = useState<string | null>(null);
  const intentKeyRef = useRef<{ intent: string; key: string } | null>(null);
  const expectedRevision = creation.expectedRevision ?? 0;
  const fallbackRevision = creation.expectedRevision === null;

  useEffect(() => {
    setActionError(null);
    intentKeyRef.current = null;
  }, [creation.id, creation.expectedRevision]);

  const keyForIntent = (intent: string): string => {
    if (intentKeyRef.current?.intent === intent) return intentKeyRef.current.key;
    const key = newIdempotencyKey();
    intentKeyRef.current = { intent, key };
    return key;
  };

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
  } = useReleaseOperation(creation.latestOperation, handleSettled);

  const handleRefresh = () => {
    setActionError(null);
    onRefresh();
  };

  const runInstall = async (version: VersionSummary) => {
    const key = `install:${version.id}`;
    const intent = `${key}:${expectedRevision}`;
    setBusyKey(key);
    setActionError(null);
    setCatalogNotice(null);
    try {
      const accepted = await installRelease(
        creation.id,
        version.version,
        expectedRevision,
        keyForIntent(intent)
      );
      intentKeyRef.current = null;
      start(accepted.operationId);
    } catch (caught) {
      setActionError(caught);
    } finally {
      setBusyKey(null);
    }
  };

  const runRollback = async (version: VersionSummary) => {
    const key = `rollback:${version.id}`;
    const intent = `${key}:${expectedRevision}`;
    setBusyKey(key);
    setActionError(null);
    setCatalogNotice(null);
    try {
      const accepted = await rollbackRelease(
        creation.id,
        version.id,
        expectedRevision,
        keyForIntent(intent)
      );
      intentKeyRef.current = null;
      start(accepted.operationId);
    } catch (caught) {
      setActionError(caught);
    } finally {
      setBusyKey(null);
    }
  };

  const runUninstall = async () => {
    const intent = `uninstall:${creation.id}:${expectedRevision}`;
    setBusyKey('uninstall');
    setActionError(null);
    setCatalogNotice(null);
    try {
      const accepted = await uninstallCreation(
        creation.id,
        expectedRevision,
        keyForIntent(intent)
      );
      intentKeyRef.current = null;
      start(accepted.operationId);
    } catch (caught) {
      setActionError(caught);
    } finally {
      setBusyKey(null);
    }
  };

  const openConfirm = (action: ConfirmAction) => {
    setConfirmAction(action);
    setConfirmOpen(true);
  };

  const confirm = () => {
    const current = confirmAction;
    setConfirmOpen(false);
    if (!current) return;
    if (current.kind === 'uninstall') void runUninstall();
    else void runRollback(current.version);
  };

  const orderedVersions = [...creation.versions].sort(
    (left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime()
  );
  const candidate = orderedVersions.find(
    (version) => version.status === 'approved' && version.version !== creation.installedVersion
  );
  const reportVersion =
    candidate ??
    orderedVersions.find((version) => version.version === creation.installedVersion) ??
    orderedVersions[0];
  const disabled = operationActive || busyKey !== null;
  const candidateBusy = Boolean(candidate && busyKey === `install:${candidate.id}`);
  const confirmTitle =
    confirmAction?.kind === 'uninstall'
      ? '卸载这个应用？'
      : confirmAction?.kind === 'rollback'
        ? `回滚到 v${confirmAction.version.version}？`
        : '确认操作';
  const confirmDescription =
    confirmAction?.kind === 'uninstall'
      ? '卸载会从 Launchpad 移除该应用并撤销启动授权。版本记录与证据会保留，之后可重新安装。'
      : '回滚会让应用引用旧的已验收版本，并产生新的目录 revision；当前数据需保持兼容。';

  return (
    <div className="space-y-3">
      <div className="space-y-3">
        {preview}
        {candidate && (
          <div className="space-y-1.5">
            <p className="text-control font-medium">可安装版本 v{candidate.version}</p>
            <div className="flex flex-wrap gap-1.5">
              {GATE_KEYS.map((key) => gatePill(candidate, key))}
            </div>
          </div>
        )}
        {candidate && (
          <Button type="button" disabled={disabled} onClick={() => void runInstall(candidate)}>
            {candidateBusy ? <Spinner aria-hidden="true" /> : <Download aria-hidden="true" />}
            {candidateBusy
              ? '正在提交…'
              : creation.installedVersion
                ? '更新到此版本'
                : '安装此版本'}
            {!candidateBusy && <span className="text-supporting opacity-85">v{candidate.version}</span>}
          </Button>
        )}
        {creation.installedVersion && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-supporting text-muted-foreground">
              当前使用 v{creation.installedVersion}
            </p>
            {creation.state === 'active' && (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                className="text-muted-foreground hover:text-destructive"
                disabled={disabled}
                onClick={() => openConfirm({ kind: 'uninstall' })}
              >
                {busyKey === 'uninstall' ? <Spinner aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
                {busyKey === 'uninstall' ? '正在卸载…' : '卸载应用'}
              </Button>
            )}
          </div>
        )}
        {reportVersion && (
          <AcceptanceReport key={reportVersion.id} creationId={creation.id} versionId={reportVersion.id} />
        )}
      </div>

      {actionError ? (
        <ErrorNotice
          title="发布操作未提交"
          error={actionError}
          onRetry={handleRefresh}
          retryLabel="刷新应用详情"
        />
      ) : null}

      {catalogNotice && (
        <Alert variant="info">
          <Info className="size-4" aria-hidden="true" />
          <AlertDescription>{catalogNotice}</AlertDescription>
        </Alert>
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
              <AlertTriangle className="size-4" aria-hidden="true" />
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
                    onClick={handleRefresh}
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

      {orderedVersions.length > 0 && (
        <Collapsible open={versionsOpen} onOpenChange={setVersionsOpen} className="space-y-3">
          <CollapsibleTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="group h-8 px-2 text-control font-medium text-foreground"
            >
              <ChevronDown
                aria-hidden="true"
                className="size-4 transition-transform group-data-[state=open]:rotate-180"
              />
              版本与发布
              <span className="tabular-nums text-supporting font-normal text-muted-foreground">
                （{orderedVersions.length} 个版本）
              </span>
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="space-y-3 pl-1">
            <p className="text-supporting text-muted-foreground">
              {fallbackRevision ? '目录版本暂不可用' : `目录版本 ${expectedRevision}`}
            </p>
            <ul className="space-y-2">
              {orderedVersions.map((version) => {
                const isInstalled = version.version === creation.installedVersion;
                const canInstall =
                  version.status === 'approved' && !isInstalled && version.id !== candidate?.id;
                const canRollback =
                  version.rollbackEligible &&
                  version.status === 'superseded' &&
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
                            {canRollback && <StatusPill tone="info">可回滚</StatusPill>}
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
                                onClick={() => openConfirm({ kind: 'rollback', version })}
                              >
                                {rollbackBusy ? <Spinner aria-hidden="true" /> : <RotateCcw aria-hidden="true" />}
                                {rollbackBusy ? '正在回滚…' : '回滚到此版本'}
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
          </CollapsibleContent>
        </Collapsible>
      )}

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmTitle}</AlertDialogTitle>
            <AlertDialogDescription>{confirmDescription}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setConfirmOpen(false)}>取消</AlertDialogCancel>
            <AlertDialogAction
              variant={confirmAction?.kind === 'uninstall' ? 'destructive' : 'default'}
              onClick={confirm}
            >
              {confirmAction?.kind === 'uninstall' ? '确认卸载' : '确认回滚'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
