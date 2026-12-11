import { useEffect, useState } from 'react';
import type { PreviewResponse, VersionSummary } from '@swhi/app-factory-contracts';
import { WorkspaceSdkError, type WorkspaceClient } from '@swhi/system-sdk';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  Spinner,
} from '@swhi/system-ui';
import { ExternalLink, Info, MonitorUp } from '@swhi/system-ui/icons';
import { requestJobPreview, type FactoryJobSnapshot } from '../../api';
import { ErrorNotice } from '../../components/ErrorNotice';
import { openPreviewInHost } from '../../factory-sdk';

export function PreviewPanel({
  job,
  latestVersion,
  client,
}: {
  job: FactoryJobSnapshot | null;
  latestVersion: VersionSummary | null;
  client: WorkspaceClient | null;
}) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [unsupported, setUnsupported] = useState(false);
  const [error, setError] = useState<unknown | null>(null);
  const [serverPreview, setServerPreview] = useState<PreviewResponse | null>(null);

  const snapshotPreview = job?.preview ?? null;
  const previewId = serverPreview?.previewId ?? snapshotPreview?.previewId ?? null;
  const previewStatus = serverPreview?.status ?? snapshotPreview?.status ?? null;
  const hasVersionReport = Boolean(latestVersion?.gates) || latestVersion?.status === 'approved';
  const canAttemptPreview = Boolean(
    job?.id && (snapshotPreview?.available || (hasVersionReport && previewStatus !== 'revoked'))
  );

  // Read the authoritative expiry for an already-ready preview without minting a
  // second one. The BFF returns the existing ready record for this job.
  useEffect(() => {
    setServerPreview(null);
    if (!job?.id || !job.preview.available) return;
    let cancelled = false;
    void requestJobPreview(job.id)
      .then((next) => {
        if (!cancelled) setServerPreview(next);
      })
      .catch(() => {
        // The snapshot still drives the primary preview state.
      });
    return () => {
      cancelled = true;
    };
  }, [job?.id, job?.preview.available]);

  const handleOpen = async () => {
    setBusy(true);
    setError(null);
    setUnsupported(false);
    setNotice(null);
    try {
      let targetPreviewId = previewId;
      if (!targetPreviewId) {
        if (!job?.id) {
          throw new Error('当前没有可试用的任务。');
        }
        const requested = await requestJobPreview(job.id);
        setServerPreview(requested);
        targetPreviewId = requested.previewId;
      }
      const result = await openPreviewInHost(client, targetPreviewId);
      if (result === 'unsupported') {
        setUnsupported(true);
        return;
      }
      setNotice('已请求系统窗口打开预览。关闭预览窗口不会停止后台任务。');
    } catch (caught) {
      if (caught instanceof WorkspaceSdkError && caught.code === 'NOT_SUPPORTED') {
        setUnsupported(true);
        return;
      }
      setError(caught);
    } finally {
      setBusy(false);
    }
  };

  if (!canAttemptPreview && !busy && !error) return null;

  return (
    <div className="space-y-2">
      {canAttemptPreview && (
        <Button type="button" onClick={() => void handleOpen()} disabled={busy}>
          {busy ? <Spinner aria-hidden="true" /> : <ExternalLink aria-hidden="true" />}
          {busy ? '正在打开…' : '在系统窗口中试用'}
        </Button>
      )}

      {unsupported && (
        <Alert variant="warning">
          <MonitorUp aria-hidden="true" />
          <AlertTitle>当前宿主版本不支持系统窗口预览</AlertTitle>
          <AlertDescription>
            请更新 InupediaOS 后重试；你的任务与版本仍然保留。
          </AlertDescription>
        </Alert>
      )}

      {notice && (
        <Alert variant="success">
          <Info aria-hidden="true" />
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      )}

      {error ? <ErrorNotice title="无法打开预览" error={error} /> : null}
    </div>
  );
}
