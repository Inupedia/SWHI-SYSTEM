import { useState } from 'react';
import {
  Button,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@swhi/system-ui';
import { ChevronDown } from '@swhi/system-ui/icons';
import type { JobEvent } from '@swhi/app-factory-contracts';
import type { WorkspaceClient } from '@swhi/system-sdk';
import type { FactoryCreationDetail, FactoryJobSnapshot } from '../../api';
import { ErrorNotice } from '../../components/ErrorNotice';
import { StatusPill } from '../../components/StatusPill';
import { JobTimeline } from '../conversation/JobTimeline';
import { RequirementComposer } from '../conversation/RequirementComposer';
import { PreviewPanel } from '../preview/PreviewPanel';
import { ReleasesPanel } from '../releases/ReleasesPanel';
import { creationDisplayStatus, formatDateTime, isActiveJobStatus, jobStatusLabel } from './status';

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
  canConfigureModels = false,
  refineFeedback,
  refineBaseVersionId,
  onRefineFeedbackChange,
  onRefineBaseVersionChange,
  onRefine,
  refining,
  refineError,
  onRefineChange,
  onRecreate,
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
  canConfigureModels?: boolean;
  refineFeedback: string;
  refineBaseVersionId: string | null;
  onRefineFeedbackChange: (value: string) => void;
  onRefineBaseVersionChange: (versionId: string) => void;
  onRefine: (feedback: string, baseVersionId: string) => Promise<void>;
  refining: boolean;
  refineError: unknown | null;
  onRefineChange: () => void;
  onRecreate: (requirement: string) => void;
}) {
  const [appInfoOpen, setAppInfoOpen] = useState(false);
  const status = creationDisplayStatus(creation);
  const refinableVersions = creation.versions.filter(
    (version) => ['approved', 'installed', 'superseded'].includes(version.status) && version.artifactSha256
  );
  const baseVersion =
    refinableVersions.find((version) => version.id === refineBaseVersionId) ??
    refinableVersions.find((version) => version.status === 'approved') ??
    refinableVersions.find((version) => version.version === creation.installedVersion) ??
    refinableVersions[0];
  const active = isActiveJobStatus(creation.activeJob?.status ?? job?.status);
  const latestTask = job ?? creation.latestJob;
  const unsuccessful = latestTask && ['failed', 'blocked', 'cancelled'].includes(latestTask.status);
  const previewVersion =
    creation.versions.find(
      (version) => version.version === (job?.preview.version ?? job?.candidateVersion)
    ) ??
    creation.versions.find(
      (version) => version.status === 'approved' && Boolean(version.artifactSha256)
    ) ??
    creation.versions.find(
      (version) => version.version === creation.installedVersion && Boolean(version.artifactSha256)
    ) ??
    null;

  const submitRefinement = async () => {
    if (!baseVersion || active || refining) return;
    try {
      await onRefine(refineFeedback.trim(), baseVersion.id);
      onRefineFeedbackChange('');
    } catch {
      // The caller preserves the request error for the composer retry.
    }
  };

  return (
    <article className="@container mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-8">
      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1
            data-view-heading
            tabIndex={-1}
            className="min-w-0 break-words text-page-title font-semibold focus:outline-none"
          >
            {creation.title}
          </h1>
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

      <div className="grid min-w-0 gap-6 @4xl:grid-cols-[minmax(0,1fr)_minmax(18rem,22rem)]">
        <div className="min-w-0 space-y-6">
          {job && (
            <JobTimeline
              key={job.id}
              job={job}
              events={events}
              cancelling={cancelling}
              cancelError={cancelError}
              onCancel={onCancel}
              onResume={onRefresh}
              canConfigureModels={canConfigureModels}
            />
          )}

          <section aria-labelledby="factory-requirement-heading" className="space-y-3 border-t border-border pt-5">
            <h2 id="factory-requirement-heading" className="text-section-title font-semibold">需求</h2>
            <p className="factory-text max-w-prose rounded-lg bg-surface-secondary px-3 py-2 text-body leading-relaxed">
              {creation.requirement}
            </p>
            {creation.refinementHistory.length > 0 && (
              <ol aria-label="修改记录" className="space-y-3">
                {[...creation.refinementHistory].reverse().map((entry) => {
                  const version = creation.versions.find((item) => item.id === entry.baseVersionId);
                  return (
                    <li key={entry.id} className="max-w-prose space-y-1 rounded-lg bg-surface-secondary px-3 py-2">
                      <p className="text-supporting text-muted-foreground">
                        {formatDateTime(entry.createdAt)} · {jobStatusLabel(entry.status)}{version ? ` · 基于 v${version.version}` : ''}
                      </p>
                      <p className="factory-text text-body leading-relaxed">{entry.feedback}</p>
                    </li>
                  );
                })}
              </ol>
            )}
            {unsuccessful && !active && !baseVersion && (
              <Button type="button" variant="outline" onClick={() => onRecreate(latestTask.requirement)}>
                调整需求并重新创建
              </Button>
            )}
            {baseVersion && (
              <div className="space-y-1.5">
                <p className="text-control font-medium">修改基于版本</p>
                <Select
                  value={baseVersion.id}
                  onValueChange={onRefineBaseVersionChange}
                  disabled={active || refining}
                >
                  <SelectTrigger aria-label="修改基于版本" className="max-w-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {refinableVersions.map((version) => (
                      <SelectItem key={version.id} value={version.id}>
                        v{version.version}
                        {version.version === creation.installedVersion
                          ? ' · 当前安装'
                          : version.status === 'approved'
                            ? ' · 验收通过'
                            : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            {baseVersion && active && (
              <p className="text-supporting text-muted-foreground">可先填写修改需求，当前任务结束后提交。</p>
            )}
            {baseVersion && (
              <RequirementComposer
                mode="refine"
                value={refineFeedback}
                onChange={(value) => {
                  onRefineFeedbackChange(value);
                  onRefineChange();
                }}
                onSubmit={submitRefinement}
                submitting={refining}
                submitDisabled={active}
                error={refineError}
              />
            )}
          </section>
        </div>

        <aside
          className="min-w-0 space-y-3 border-t border-border pt-5 @4xl:border-l @4xl:border-t-0 @4xl:pl-6 @4xl:pt-0"
          aria-labelledby="factory-delivery-heading"
        >
          <h2 id="factory-delivery-heading" className="text-section-title font-semibold">应用交付</h2>
          <ReleasesPanel
            creation={creation}
            client={client}
            onRefresh={onRefresh}
            preview={
              <PreviewPanel
                key={`${job?.id ?? 'no-job'}:${previewVersion?.id ?? 'no-version'}`}
                job={job}
                version={previewVersion}
                client={client}
              />
            }
          />
        </aside>
      </div>

      <Collapsible open={appInfoOpen} onOpenChange={setAppInfoOpen} className="border-t border-border pt-3">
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
            应用信息
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="pl-2 pt-2">
          <p className="factory-text text-supporting text-muted-foreground">
            {creation.appId} · 创建于 {formatDateTime(creation.createdAt)}
          </p>
        </CollapsibleContent>
      </Collapsible>
    </article>
  );
}
