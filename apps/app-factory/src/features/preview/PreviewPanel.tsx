import { useEffect, useRef, useState } from 'react';
import type { VersionSummary } from '@swhi/app-factory-contracts';
import { WorkspaceSdkError, type WorkspaceClient } from '@swhi/system-sdk';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  Spinner,
} from '@swhi/system-ui';
import { ExternalLink, Info, MonitorUp, Play } from '@swhi/system-ui/icons';
import { isAbortError, requestJobPreview, type FactoryJobSnapshot } from '../../api';
import { ErrorNotice } from '../../components/ErrorNotice';
import { openPreviewInHost } from '../../factory-sdk';
import { formatDateTime } from '../creations/status';

export function PreviewPanel({
  job,
  version,
  client,
}: {
  job: FactoryJobSnapshot | null;
  version: VersionSummary | null;
  client: WorkspaceClient | null;
}) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [unsupported, setUnsupported] = useState(false);
  const [error, setError] = useState<unknown | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const canAttemptPreview = Boolean(
    job?.id && version?.artifactSha256 && version.status !== 'revoked'
  );
  const effectiveExpiresAt =
    expiresAt ?? (job?.preview.version === version?.version ? job?.previewExpiresAt ?? null : null);

  const handleOpen = async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setError(null);
    setUnsupported(false);
    setNotice(null);
    try {
      if (!job?.id || !version) throw new Error('当前没有可试用的版本。');
      const requested = await requestJobPreview(job.id, version.id, controller.signal);
      if (!mountedRef.current || controller.signal.aborted) return;
      if (requested.versionId !== version.id || requested.status !== 'ready') {
        throw new Error('预览版本与选择的版本不一致或尚未就绪，请刷新后重试。');
      }
      if (requested.expiresAt) setExpiresAt(requested.expiresAt);
      const result = await openPreviewInHost(client, requested.previewId);
      if (!mountedRef.current || controller.signal.aborted) return;
      if (result === 'unsupported') {
        setUnsupported(true);
        return;
      }
      setNotice('已在系统独立窗口中打开试用预览。关闭预览窗口不会影响当前任务。');
    } catch (caught) {
      if (!mountedRef.current || controller.signal.aborted || isAbortError(caught)) return;
      if (caught instanceof WorkspaceSdkError && caught.code === 'NOT_SUPPORTED') {
        setUnsupported(true);
        return;
      }
      setError(caught);
    } finally {
      if (mountedRef.current && abortRef.current === controller) {
        setBusy(false);
      }
    }
  };

  if (!canAttemptPreview && !busy && !error) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-surface-secondary/35 p-3.5 text-supporting text-muted-foreground">
        等待应用通过构建与验收后，可在这里一键打开隔离窗口试玩与体验。
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {canAttemptPreview && (
        <div className="space-y-2.5 rounded-xl border border-primary/20 bg-accent/35 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-control font-semibold text-foreground">
              <Play className="size-3.5 text-primary" aria-hidden="true" />
              试用预览 v{version?.version}
            </span>
            {effectiveExpiresAt && (
              <span className="text-caption text-muted-foreground">
                有效至 {formatDateTime(effectiveExpiresAt)}
              </span>
            )}
          </div>
          <Button
            type="button"
            variant="secondary"
            className="w-full justify-center"
            onClick={() => void handleOpen()}
            disabled={busy}
          >
            {busy ? <Spinner aria-hidden="true" /> : <ExternalLink aria-hidden="true" />}
            {busy ? '正在启动预览窗口…' : `在系统窗口中试用 v${version?.version}`}
          </Button>
        </div>
      )}

      {unsupported && (
        <Alert variant="warning">
          <MonitorUp className="size-4" aria-hidden="true" />
          <AlertTitle>当前宿主版本不支持系统窗口预览</AlertTitle>
          <AlertDescription>请更新 InupediaOS 后重试；你的任务与版本仍然保留。</AlertDescription>
        </Alert>
      )}

      {notice && (
        <Alert variant="success">
          <Info className="size-4" aria-hidden="true" />
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      )}

      {error ? (
        <ErrorNotice
          title="无法打开预览"
          error={error}
          onRetry={busy || !canAttemptPreview ? undefined : () => void handleOpen()}
          retryLabel="重试打开"
        />
      ) : null}
    </div>
  );
}
