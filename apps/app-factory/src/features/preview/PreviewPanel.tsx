import { useState } from 'react';
import type { VersionSummary } from '@swhi/app-factory-contracts';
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
  version,
  client,
}: {
  job: FactoryJobSnapshot | null;
  version: VersionSummary | null;
  client: WorkspaceClient | null;
}) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [unsupported, setUnsupported] = useState(false);
  const [error, setError] = useState<unknown | null>(null);
  const canAttemptPreview = Boolean(
    job?.id && version?.artifactSha256 && job.preview.status !== 'revoked' && version.status !== 'revoked'
  );

  const handleOpen = async () => {
    setBusy(true);
    setError(null);
    setUnsupported(false);
    setNotice(null);
    try {
      if (!job?.id || !version) throw new Error('当前没有可试用的版本。');
      // Resolve on every explicit action so expired previews can be renewed by the server.
      const requested = await requestJobPreview(job.id, version.id);
      if (requested.versionId !== version.id || requested.status !== 'ready') {
        throw new Error('预览版本与选择的版本不一致或尚未就绪，请刷新后重试。');
      }
      const result = await openPreviewInHost(client, requested.previewId);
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

  if (!canAttemptPreview && !busy && !error) return (
    <p className="text-supporting text-muted-foreground">当前任务暂无可试用版本。</p>
  );

  return (
    <div className="space-y-2">
      {canAttemptPreview && (
        <div className="space-y-1.5">
        <p className="text-supporting text-muted-foreground">试用版本 v{version?.version}</p>
        <Button type="button" onClick={() => void handleOpen()} disabled={busy}>
          {busy ? <Spinner aria-hidden="true" /> : <ExternalLink aria-hidden="true" />}
          {busy ? '正在打开…' : '在系统窗口中试用'}
        </Button>
        </div>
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
