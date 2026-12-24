import React, { useEffect, useState } from 'react';
import type {
  FileAccessDeniedBy,
  FileAccessExplanation,
  FileRef,
} from '@swhi/system-contracts';
import { Button, Input, notify, ToneBadge } from '@swhi/system-ui';
import { AlertCircle, Check, FolderPlus, KeyRound } from '@swhi/system-ui/icons';

interface AccessExplainResponse extends FileAccessExplanation {
  canRequestAccess?: boolean;
}

export function SaveToPersonalButton({
  previewRef,
  getCsrfToken,
}: {
  previewRef: FileRef;
  getCsrfToken: () => string | null;
}) {
  const [saving, setSaving] = useState(false);
  const [savedName, setSavedName] = useState<string | null>(null);

  const handleSave = async () => {
    if (saving || savedName) return;
    setSaving(true);
    try {
      const csrf = getCsrfToken();
      const res = await fetch(
        `/api/v1/system-files/${encodeURIComponent(previewRef.resourceId)}/save-to-personal`,
        {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            ...(csrf ? { 'x-csrf-token': csrf } : {}),
          },
          body: JSON.stringify(
            previewRef.revision.mode === 'pinned'
              ? { versionId: previewRef.revision.versionId }
              : {}
          ),
        }
      );
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        name?: string;
        error?: { message?: string };
      } | null;
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error?.message || '保存到我的文件失败');
      }
      setSavedName(data.name || '已保存');
      notify.success(`已保存到「我的文件」：${data.name || '文件副本'}`);
    } catch (err) {
      notify.error(err instanceof Error ? err.message : '保存到我的文件失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Button
      size="md"
      variant="outline"
      disabled={saving || Boolean(savedName)}
      onClick={() => void handleSave()}
    >
      {savedName ? (
        <>
          <Check className="mr-1.5 size-3.5 text-primary" />
          已存到我的文件
        </>
      ) : (
        <>
          <FolderPlus className="mr-1.5 size-3.5" />
          {saving ? '保存中…' : '保存到我的文件'}
        </>
      )}
    </Button>
  );
}

export function ForbiddenFileAccessPanel({
  previewRef,
  fileName,
  versionTag,
  initialDeniedBy,
  getCsrfToken,
}: {
  previewRef: FileRef;
  fileName: string;
  versionTag: string;
  initialDeniedBy?: FileAccessDeniedBy;
  getCsrfToken: () => string | null;
}) {
  const [explain, setExplain] = useState<AccessExplainResponse | null>(null);
  const [reasonNote, setReasonNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    const ac = new AbortController();
    const qs = new URLSearchParams();
    if (previewRef.revision.mode === 'pinned') {
      qs.set('versionId', previewRef.revision.versionId);
    }
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    void fetch(
      `/api/v1/system-files/${encodeURIComponent(previewRef.resourceId)}/access-explain${suffix}`,
      { credentials: 'include', signal: ac.signal }
    )
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json().catch(() => null)) as AccessExplainResponse | null;
        if (data && !ac.signal.aborted) setExplain(data);
      })
      .catch(() => {});
    return () => ac.abort();
  }, [previewRef]);

  const effectiveDeniedBy = explain?.deniedBy ?? initialDeniedBy ?? null;
  const canRequest = explain ? Boolean(explain.canRequestAccess) : effectiveDeniedBy?.constraint !== 'clearance';

  const handleRequestAccess = async () => {
    if (submitting || submitted) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const csrf = getCsrfToken();
      const res = await fetch(
        `/api/v1/system-files/${encodeURIComponent(previewRef.resourceId)}/request-access`,
        {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            ...(csrf ? { 'x-csrf-token': csrf } : {}),
          },
          body: JSON.stringify({
            ...(previewRef.revision.mode === 'pinned'
              ? { versionId: previewRef.revision.versionId }
              : {}),
            requestedTier: 'download_watermarked',
            ...(reasonNote.trim() ? { reason: reasonNote.trim() } : {}),
          }),
        }
      );
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        notifiedCount?: number;
        error?: { message?: string };
      } | null;
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error?.message || '发送权限申请失败');
      }
      setSubmitted(true);
      notify.success(
        data.notifiedCount && data.notifiedCount > 0
          ? `已向 ${data.notifiedCount} 位文件所有者/管理员发送访问申请`
          : '已记录访问申请，请联系文件所有者在文件中心授权'
      );
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : '发送权限申请失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      data-testid="forbidden-file-access-panel"
      className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center"
    >
      <AlertCircle className="size-8 text-destructive" />
      <ToneBadge tone="danger">无权访问</ToneBadge>
      <p className="text-control font-medium text-foreground">您当前无权预览该文件</p>
      {effectiveDeniedBy ? (
        <p className="max-w-md rounded-lg border border-border bg-card px-3.5 py-2 text-supporting text-muted-foreground">
          拦截原因：{effectiveDeniedBy.reason}
        </p>
      ) : null}
      <p className="text-caption text-muted-foreground">
        {fileName} · {versionTag}
      </p>

      {canRequest ? (
        <div className="mt-2 flex w-full max-w-sm flex-col gap-2">
          {submitted ? (
            <div className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-supporting text-foreground">
              <Check className="size-4 text-primary" />
              <span>已向文件所有者或管理员发送权限申请通知</span>
            </div>
          ) : (
            <>
              <Input
                size="md"
                maxLength={200}
                value={reasonNote}
                disabled={submitting}
                onChange={(e) => setReasonNote(e.target.value)}
                placeholder="补充申请说明（选填，例如：校核参考）"
              />
              <Button
                size="md"
                disabled={submitting}
                onClick={() => void handleRequestAccess()}
              >
                <KeyRound className="mr-1.5 size-3.5" />
                {submitting ? '正在提交申请…' : '一键申请访问权限'}
              </Button>
              {submitError ? (
                <p role="alert" className="text-caption text-destructive">
                  {submitError}
                </p>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
