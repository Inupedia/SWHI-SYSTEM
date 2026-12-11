import { useState } from 'react';
import type { JobEvent } from '@swhi/app-factory-contracts';
import type { WorkspaceClient } from '@swhi/system-sdk';
import type { FactoryCreationDetail, FactoryJobSnapshot } from '../../api';
import { ErrorNotice } from '../../components/ErrorNotice';
import { StatusPill } from '../../components/StatusPill';
import { JobTimeline } from '../conversation/JobTimeline';
import { RequirementComposer } from '../conversation/RequirementComposer';
import { PreviewPanel } from '../preview/PreviewPanel';
import { ReleasesPanel } from '../releases/ReleasesPanel';
import { creationDisplayStatus, formatDateTime, isActiveJobStatus } from './status';

export function CreationDetail({
  creation,
  job,
  events,
  error,
  pollError,
  cancelling,
  cancelError,
  onRefresh,
  onCancel,
  client,
  onRefine,
  refining,
  refineError,
  onRefineChange,
}: {
  creation: FactoryCreationDetail;
  job: FactoryJobSnapshot | null;
  events: JobEvent[];
  error: Error | null;
  pollError: Error | null;
  cancelling: boolean;
  cancelError: Error | null;
  onRefresh: () => void;
  onCancel: () => void;
  client: WorkspaceClient | null;
  onRefine: (feedback: string, baseVersionId: string) => Promise<void>;
  refining: boolean;
  refineError: unknown | null;
  onRefineChange: () => void;
}) {
  const status = creationDisplayStatus(creation);
  const refinableVersions = creation.versions.filter(
    (version) => ['approved', 'installed', 'superseded'].includes(version.status) && version.artifactSha256
  );
  const baseVersion =
    refinableVersions.find((version) => version.version === creation.installedVersion) ??
    refinableVersions[0];
  const active = isActiveJobStatus(job?.status ?? creation.activeJob?.status);
  const [feedback, setFeedback] = useState('');

  const submitRefinement = async () => {
    if (!baseVersion || active || refining) return;
    try {
      await onRefine(feedback.trim(), baseVersion.id);
      setFeedback('');
    } catch {
      // The caller preserves the request error for the composer retry.
    }
  };

  return (
    <article className="mx-auto w-full max-w-3xl space-y-6 p-4 sm:p-8">
      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="min-w-0 break-words text-page-title font-semibold">{creation.title}</h1>
          <StatusPill
            tone={status.tone}
            testId="creation-status"
            dataStatus={job?.status ?? creation.activeJob?.status ?? creation.latestJob?.status ?? creation.state}
            dataJobId={job?.id ?? creation.activeJob?.id ?? creation.latestJob?.id}
          >
            {status.label}
          </StatusPill>
        </div>

        {pollError && (
          <p role="status" className="text-supporting text-warning">
            状态更新暂时中断，正在重试…
          </p>
        )}
        {error && <ErrorNotice title="无法刷新应用详情" error={error} onRetry={onRefresh} />}
      </header>

      <ReleasesPanel
        creation={creation}
        client={client}
        onRefresh={onRefresh}
        preview={<PreviewPanel job={job} latestVersion={creation.latestVersion} client={client} />}
      />

      {job && (
        <JobTimeline
          job={job}
          events={events}
          cancelling={cancelling}
          cancelError={cancelError}
          onCancel={onCancel}
        />
      )}

      <section aria-labelledby="factory-requirement-heading" className="space-y-3 border-t border-border pt-5">
        <h2 id="factory-requirement-heading" className="text-section-title font-semibold">需求</h2>
        <p className="factory-text max-w-prose rounded-lg bg-surface-secondary px-3 py-2 text-body leading-relaxed">
          {creation.requirement}
        </p>
        {baseVersion && active && (
          <p className="text-supporting text-muted-foreground">可先填写修改需求，当前任务结束后提交。</p>
        )}
        {baseVersion && (
          <RequirementComposer
            mode="refine"
            value={feedback}
            onChange={(value) => {
              setFeedback(value);
              onRefineChange();
            }}
            onSubmit={submitRefinement}
            submitting={refining}
            submitDisabled={active}
            error={refineError}
          />
        )}
      </section>

      <details className="border-t border-border pt-3">
        <summary className="cursor-pointer text-control font-medium">应用信息</summary>
        <p className="factory-text mt-2 text-supporting text-muted-foreground">
          {creation.appId} · 创建于 {formatDateTime(creation.createdAt)}
        </p>
      </details>
    </article>
  );
}
