import { useEffect, useState } from 'react';
import type { PreviewResponse, VersionSummary } from '@swhi/app-factory-contracts';
import { WorkspaceSdkError, type WorkspaceClient } from '@swhi/system-sdk';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Spinner,
} from '@swhi/system-ui';
import { ExternalLink, Info, MonitorUp } from '@swhi/system-ui/icons';
import { requestJobPreview, type FactoryJobSnapshot } from '../../api';
import { ErrorNotice } from '../../components/ErrorNotice';
import { StatusPill } from '../../components/StatusPill';
import { openPreviewInHost } from '../../factory-sdk';
import {
  formatDateTime,
  gateStatusLabel,
  previewStatusLabel,
  previewStatusTone,
} from '../creations/status';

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
  const expiresAt = serverPreview?.expiresAt ?? job?.previewExpiresAt ?? null;
  const candidateVersion =
    snapshotPreview?.version ?? job?.candidateVersion ?? latestVersion?.version ?? '—';
  const hasVersionReport = Boolean(latestVersion?.gates) || latestVersion?.status === 'approved';
  const canAttemptPreview = Boolean(
    job?.id && (snapshotPreview?.available || (hasVersionReport && previewStatus !== 'revoked'))
  );
  const ready = Boolean(previewId && (snapshotPreview?.available || serverPreview?.status === 'ready'));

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

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 p-4 pb-0">
        <CardTitle className="text-section-title">试用</CardTitle>
        <StatusPill tone={previewStatusTone(previewStatus)}>
          {previewStatusLabel(previewStatus)}
        </StatusPill>
      </CardHeader>
      <CardContent className="space-y-3 p-4">
        <dl className="grid grid-cols-1 gap-2 text-control sm:grid-cols-2">
          <div>
            <dt className="text-supporting text-muted-foreground">候选版本</dt>
            <dd className="font-medium">{candidateVersion}</dd>
          </div>
          <div>
            <dt className="text-supporting text-muted-foreground">有效期</dt>
            <dd>{expiresAt ? formatDateTime(expiresAt) : '由系统窗口与后端控制'}</dd>
          </div>
        </dl>

        {ready ? (
          <p className="text-control text-muted-foreground">
            预览已就绪，会在 SWHI 的独立系统窗口中打开；可继续在此查看任务与发布状态。
          </p>
        ) : previewStatus === 'expired' ? (
          <p className="text-control text-warning">预览已过期。重新通过验收后可生成新的预览。</p>
        ) : previewStatus === 'revoked' ? (
          <p className="text-control text-danger">预览已被撤销，无法再打开。</p>
        ) : previewStatus === 'pending' ? (
          <p className="text-control text-muted-foreground">预览正在准备中，请稍候。</p>
        ) : hasVersionReport ? (
          <div className="space-y-1">
            <p className="text-control text-muted-foreground">
              候选版本已有验收报告，可直接生成并在系统窗口中试用。
            </p>
            {latestVersion?.gates && (
              <p className="flex flex-wrap gap-x-2 gap-y-1 text-supporting text-muted-foreground">
                <span>设计 {gateStatusLabel(latestVersion.gates.design)}</span>
                <span aria-hidden="true">·</span>
                <span>开发 {gateStatusLabel(latestVersion.gates.build)}</span>
                <span aria-hidden="true">·</span>
                <span>验收 {gateStatusLabel(latestVersion.gates.ship)}</span>
              </p>
            )}
          </div>
        ) : (
          <p className="text-control text-muted-foreground">
            完成 Ship 验收并生成预览后，可在此试用候选应用。
          </p>
        )}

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
      </CardContent>
    </Card>
  );
}
