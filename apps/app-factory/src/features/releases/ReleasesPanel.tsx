import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  OperationError,
  ReleaseOperation,
  VersionSummary,
} from '@swhi/app-factory-contracts';
import type { WorkspaceClient } from '@swhi/system-sdk';
import {
  Alert,
  AlertDescription,
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertTitle,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Separator,
  Spinner,
} from '@swhi/system-ui';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Download,
  Eye,
  Info,
  PackageCheck,
  RotateCcw,
  Trash2,
} from '@swhi/system-ui/icons';
import {
  installRelease,
  newIdempotencyKey,
  rollbackRelease,
  uninstallCreation,
  type FactoryCreationDetail,
  type FactoryJobSnapshot,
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
import { PreviewPanel } from '../preview/PreviewPanel';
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
  job,
  client,
  onRefresh,
}: {
  creation: FactoryCreationDetail;
  job: FactoryJobSnapshot | null;
  client: WorkspaceClient | null;
  onRefresh: () => void;
}) {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<unknown | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const [versionsOpen, setVersionsOpen] = useState(creation.versions.length <= 4);
  const [selectedInspectVersionId, setSelectedInspectVersionId] = useState<string | null>(null);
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
              ? '发布完成，已同步刷新启动台应用目录。'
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
  const defaultPreviewVersion =
    orderedVersions.find((version) => version.id === selectedInspectVersionId) ??
    orderedVersions.find(
      (version) => version.version === (job?.preview.version ?? job?.candidateVersion) && Boolean(version.artifactSha256)
    ) ??
    candidate ??
    orderedVersions.find(
      (version) => version.version === creation.installedVersion && Boolean(version.artifactSha256)
    ) ??
    orderedVersions.find((version) => Boolean(version.artifactSha256)) ??
    null;

  const reportVersion =
    orderedVersions.find((version) => version.id === selectedInspectVersionId) ??
    candidate ??
    orderedVersions.find((version) => version.version === creation.installedVersion) ??
    orderedVersions[0] ??
    null;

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
      ? '卸载会从 Launchpad 移除该应用并撤销启动授权。版本记录与证据会保留，之后可重新安装或删除记录。'
      : '回滚会让应用引用旧的已验收版本，并产生新的目录 revision；当前数据需保持兼容。';

  return (
    <div className="space-y-4">
      <Card className="overflow-hidden border-border shadow-soft">
        <CardHeader className="border-b border-border/70 bg-surface-secondary/40 px-4 py-3.5">
          <div className="flex items-center justify-between gap-2">
            <CardTitle id="factory-delivery-heading" className="flex items-center gap-2 text-section-title font-semibold">
              <PackageCheck className="size-4 text-primary" aria-hidden="true" />
              试用与安装交付
            </CardTitle>
            {creation.installedVersion && (
              <StatusPill tone="success">已安装 v{creation.installedVersion}</StatusPill>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-4 p-4">
          <PreviewPanel
            key={`${job?.id ?? 'no-job'}:${defaultPreviewVersion?.id ?? 'no-version'}`}
            job={job}
            version={defaultPreviewVersion}
            client={client}
          />

          {candidate && (
            <div className="space-y-3 rounded-xl border border-success/25 bg-success-soft/40 p-3.5">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-control font-semibold text-foreground">
                    <CheckCircle2 className="size-4 text-success" aria-hidden="true" />
                    可安装候选 v{candidate.version}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {GATE_KEYS.map((key) => gatePill(candidate, key))}
                </div>
              </div>

              <Button
                type="button"
                className="w-full justify-center"
                disabled={disabled}
                onClick={() => void runInstall(candidate)}
              >
                {candidateBusy ? <Spinner aria-hidden="true" /> : <Download aria-hidden="true" />}
                {candidateBusy
                  ? '正在提交安装…'
                  : creation.installedVersion
                    ? `更新到 v${candidate.version}`
                    : `安装 v${candidate.version} 到启动台`}
              </Button>
            </div>
          )}

          {creation.installedVersion && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-secondary/40 px-3.5 py-2.5">
              <div className="text-supporting">
                <p className="font-medium text-foreground">当前线上版本 v{creation.installedVersion}</p>
                <p className="text-caption text-muted-foreground">可在 InupediaOS 启动台直接打开</p>
              </div>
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
                  {busyKey === 'uninstall' ? '正在卸载…' : '卸载'}
                </Button>
              )}
            </div>
          )}

          {reportVersion && reportVersion.status !== 'candidate' && (
            <AcceptanceReport
              key={reportVersion.id}
              creationId={creation.id}
              versionId={reportVersion.id}
              versionLabel={reportVersion.version}
            />
          )}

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
            <div className="space-y-2 rounded-xl border border-border bg-surface-secondary/35 p-3.5" aria-live="polite">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-control font-semibold text-foreground">
                  {operationKindLabel(operation.kind)}
                  {operation.version ? ` v${operation.version}` : ''}
                </span>
                <div className="flex items-center gap-1.5">
                  <StatusPill tone={operationStatusTone(operation.status)}>
                    {operationStatusLabel(operation.status)}
                  </StatusPill>
                  {operationActive && <Spinner aria-label="发布操作进行中" className="size-3.5" />}
                </div>
              </div>
              {operation.message && (
                <p className="factory-text text-supporting text-muted-foreground">{operation.message}</p>
              )}
              <p className="text-caption text-muted-foreground">
                更新于 {formatDateTime(operation.updatedAt)}
              </p>
              {operation.error && (
                <Alert variant={operation.status === 'blocked' ? 'warning' : 'destructive'}>
                  <AlertTriangle className="size-4" aria-hidden="true" />
                  <AlertTitle>{operation.error.message}</AlertTitle>
                  <AlertDescription>
                    <p>{operationAdvice(operation.error)}</p>
                    <p className="mt-1 font-mono text-caption">错误码：{operation.error.code}</p>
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
        </CardContent>
      </Card>

      {orderedVersions.length > 0 && (
        <Card className="overflow-hidden border-border shadow-soft">
          <Collapsible open={versionsOpen} onOpenChange={setVersionsOpen}>
            <CollapsibleTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                className="group h-12 w-full justify-between rounded-none px-4 text-control font-semibold text-foreground"
              >
                <span className="flex items-center gap-2">
                  <span>版本历史</span>
                  <span className="tabular-nums text-supporting font-normal text-muted-foreground">
                    （{orderedVersions.length} 个版本）
                  </span>
                </span>
                <ChevronDown
                  aria-hidden="true"
                  className="size-4 text-muted-foreground transition-transform group-data-[state=open]:rotate-180"
                />
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent className="border-t border-border/70 p-4">
              <div className="mb-3 flex items-center justify-between text-caption text-muted-foreground">
                <span>点击任意版本可切换上方预览与验收报告</span>
                <span>{fallbackRevision ? '目录 revision 未知' : `目录 rev.${expectedRevision}`}</span>
              </div>
              <ul className="space-y-2.5">
                {orderedVersions.map((version) => {
                  const isInstalled = version.version === creation.installedVersion;
                  const isSelected = reportVersion?.id === version.id;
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
                    <li
                      key={version.id}
                      className={[
                        'space-y-2.5 rounded-xl border p-3.5 transition-colors',
                        isSelected
                          ? 'border-primary/40 bg-accent/30'
                          : 'border-border bg-surface-secondary/35',
                      ].join(' ')}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-control font-semibold text-foreground">
                            v{version.version}
                          </span>
                          <StatusPill tone={versionStatusTone(version.status)}>
                            {versionStatusLabel(version.status)}
                          </StatusPill>
                          {isInstalled && <StatusPill tone="success">当前安装</StatusPill>}
                        </div>
                        <span className="text-caption text-muted-foreground">
                          {formatDateTime(version.approvedAt ?? version.createdAt)}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {GATE_KEYS.map((key) => gatePill(version, key))}
                      </div>

                      <Separator className="opacity-60" />

                      <div className="flex flex-wrap items-center gap-2">
                        {version.artifactSha256 && (
                          <Button
                            type="button"
                            variant={isSelected ? 'secondary' : 'ghost'}
                            size="xs"
                            onClick={() => setSelectedInspectVersionId(version.id)}
                          >
                            <Eye className="size-3.5" aria-hidden="true" />
                            {isSelected ? '正在查看' : '预览与报告'}
                          </Button>
                        )}
                        {canInstall && (
                          <Button
                            type="button"
                            size="xs"
                            disabled={disabled}
                            onClick={() => void runInstall(version)}
                          >
                            {installBusy ? <Spinner aria-hidden="true" /> : <Download aria-hidden="true" />}
                            {installBusy ? '提交中…' : creation.installedVersion ? '更新到此版' : '安装'}
                          </Button>
                        )}
                        {canRollback && (
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            disabled={disabled}
                            onClick={() => openConfirm({ kind: 'rollback', version })}
                          >
                            {rollbackBusy ? <Spinner aria-hidden="true" /> : <RotateCcw aria-hidden="true" />}
                            {rollbackBusy ? '回滚中…' : '回滚'}
                          </Button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </CollapsibleContent>
          </Collapsible>
        </Card>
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
