import { useEffect, useState } from 'react';
import type { JobEvent, VersionSummary } from '@swhi/app-factory-contracts';
import type { WorkspaceClient } from '@swhi/system-sdk';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
} from '@swhi/system-ui';
import { RefreshCw } from '@swhi/system-ui/icons';
import type { FactoryCreationDetail, FactoryJobSnapshot } from '../../api';
import { ErrorNotice } from '../../components/ErrorNotice';
import { StatusPill } from '../../components/StatusPill';
import { JobTimeline } from '../conversation/JobTimeline';
import { PreviewPanel } from '../preview/PreviewPanel';
import { ReleasesPanel } from '../releases/ReleasesPanel';
import {
  creationDisplayStatus,
  formatDateTime,
  versionStatusLabel,
  versionStatusTone,
} from './status';

export type DetailTab = 'overview' | 'preview' | 'releases';

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-supporting text-muted-foreground">{label}</dt>
      <dd className="truncate text-control font-medium text-foreground">{value}</dd>
    </div>
  );
}

export function CreationDetail({
  creation,
  job,
  events,
  loading,
  error,
  pollError,
  cancelling,
  cancelError,
  tab,
  onTabChange,
  onRefresh,
  onCancel,
  client,
  onRefine,
  refining,
  refineError,
}: {
  creation: FactoryCreationDetail;
  job: FactoryJobSnapshot | null;
  events: JobEvent[];
  loading: boolean;
  error: Error | null;
  pollError: Error | null;
  cancelling: boolean;
  cancelError: Error | null;
  tab: DetailTab;
  onTabChange: (tab: DetailTab) => void;
  onRefresh: () => void;
  onCancel: () => void;
  client: WorkspaceClient | null;
  onRefine: (feedback: string, baseVersionId: string) => Promise<{ jobId: string }>;
  refining: boolean;
  refineError: unknown | null;
}) {
  const status = creationDisplayStatus(creation);
  const recentVersions = creation.versions.slice(0, 4);
  const refinableVersions = creation.versions.filter(
    (version) => ['approved', 'installed', 'superseded'].includes(version.status) && version.artifactSha256
  );
  const installedVersion = creation.versions.find(
    (version) => version.version === creation.installedVersion
  );
  const baseVersion: VersionSummary | null =
    installedVersion && refinableVersions.some((version) => version.id === installedVersion.id)
      ? installedVersion
      : (refinableVersions[0] ?? null);
  const [feedback, setFeedback] = useState('');
  const [localRefineError, setLocalRefineError] = useState(false);

  useEffect(() => {
    setFeedback('');
    setLocalRefineError(false);
  }, [creation.id]);

  const submitRefinement = async () => {
    if (!baseVersion || feedback.trim().length < 5 || refining) return;
    try {
      await onRefine(feedback.trim(), baseVersion.id);
      setFeedback('');
    } catch {
      setLocalRefineError(true);
    }
  };

  return (
    <article className="mx-auto w-full max-w-3xl space-y-5 p-4 lg:p-6">
      <header className="space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-page-title font-semibold text-foreground">{creation.title}</h1>
              <StatusPill
                tone={status.tone}
                testId="creation-status"
                dataStatus={job?.status ?? creation.activeJob?.status ?? creation.latestJob?.status ?? creation.state}
                dataJobId={job?.id ?? creation.activeJob?.id ?? creation.latestJob?.id}
              >
                {status.label}
              </StatusPill>
            </div>
            <p className="text-supporting text-muted-foreground">
              {creation.appId} · 创建于 {formatDateTime(creation.createdAt)}
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="刷新应用详情"
            onClick={onRefresh}
            disabled={loading}
          >
            <RefreshCw aria-hidden="true" className={loading ? 'animate-spin' : undefined} />
          </Button>
        </div>

        {pollError && (
          <p role="status" aria-live="polite" className="text-supporting text-warning">
            状态更新暂时中断，正在重试…
          </p>
        )}
        {error && (
          <ErrorNotice
            title="无法刷新应用详情"
            error={error}
            onRetry={onRefresh}
            retryLabel="重新加载"
          />
        )}
      </header>

      <Tabs
        value={tab}
        onValueChange={(value) => onTabChange(value as DetailTab)}
        className="space-y-3"
      >
        <TabsList aria-label="应用详情视图">
          <TabsTrigger value="overview">概览</TabsTrigger>
          <TabsTrigger value="preview">试用</TabsTrigger>
          <TabsTrigger value="releases">版本与发布</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="m-0 space-y-5">
          <dl className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-surface p-4 sm:grid-cols-4">
            <Meta label="应用状态" value={creation.state === 'active' ? '正常' : '已卸载'} />
            <Meta label="已安装版本" value={creation.installedVersion ?? '未安装'} />
            <Meta
              label="候选版本"
              value={creation.latestVersion ? `v${creation.latestVersion.version}` : '暂无'}
            />
            <Meta label="版本数" value={String(creation.versionCount)} />
          </dl>

          <Card>
            <CardHeader className="p-4 pb-0">
              <CardTitle className="text-section-title">需求</CardTitle>
            </CardHeader>
            <CardContent className="p-4">
              <p className="factory-text text-body leading-relaxed text-foreground">
                {creation.requirement}
              </p>
            </CardContent>
          </Card>

          {baseVersion ? (
            <Card>
              <CardHeader className="p-4 pb-0">
                <CardTitle className="text-section-title">提出修改</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 p-4">
                <p className="text-supporting text-muted-foreground">
                  基于 v{baseVersion.version} 启动新的 Design → Build → Ship 任务。当前安装版本保持可启动，新版本通过验收后再显式更新。
                </p>
                <Textarea
                  aria-label="修改需求"
                  placeholder="描述要补充或调整的功能，例如：增加阶乘与反三角函数。"
                  value={feedback}
                  onChange={(event) => {
                    setFeedback(event.target.value);
                    setLocalRefineError(false);
                  }}
                  rows={3}
                  maxLength={2000}
                  disabled={refining}
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-supporting text-muted-foreground">
                    {feedback.trim().length}/2000
                  </p>
                  <Button
                    type="button"
                    onClick={() => void submitRefinement()}
                    disabled={refining || feedback.trim().length < 5}
                  >
                    {refining ? '正在创建修改任务…' : '提交修改'}
                  </Button>
                </div>
                {(localRefineError || Boolean(refineError)) && (
                  <p role="alert" className="text-supporting text-destructive">
                    修改任务未能创建。请确认选择的基础版本仍可用，然后重试。
                  </p>
                )}
              </CardContent>
            </Card>
          ) : null}

          {job ? (
            <JobTimeline
              job={job}
              events={events}
              cancelling={cancelling}
              cancelError={cancelError}
              onCancel={onCancel}
            />
          ) : (
            <Card>
              <CardContent className="p-4">
                <p className="text-control text-muted-foreground">
                  还没有任务。创建应用后，这里会显示设计、开发和验收进度。
                </p>
              </CardContent>
            </Card>
          )}

          <section aria-labelledby="factory-detail-versions-heading" className="space-y-2">
            <h2 id="factory-detail-versions-heading" className="text-section-title font-semibold">
              版本
            </h2>
            {recentVersions.length === 0 ? (
              <p className="text-control text-muted-foreground">
                还没有版本。任务通过 Ship 验收后会生成候选版本。
              </p>
            ) : (
              <ul className="space-y-1.5">
                {recentVersions.map((version) => (
                  <li
                    key={version.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2"
                  >
                    <span className="flex items-center gap-2">
                      <span className="text-control font-medium">v{version.version}</span>
                      <StatusPill tone={versionStatusTone(version.status)}>
                        {versionStatusLabel(version.status)}
                      </StatusPill>
                      {version.version === creation.installedVersion && (
                        <StatusPill tone="success">当前安装</StatusPill>
                      )}
                    </span>
                    <span className="text-supporting text-muted-foreground">
                      {formatDateTime(version.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-supporting text-muted-foreground">
              在「版本与发布」中查看门禁、安装、回滚与卸载。
            </p>
          </section>
        </TabsContent>

        <TabsContent value="preview" forceMount className="m-0 pt-1 data-[state=inactive]:hidden">
          <PreviewPanel key={`preview-${creation.id}`} job={job} latestVersion={creation.latestVersion} client={client} />
        </TabsContent>

        <TabsContent value="releases" forceMount className="m-0 pt-1 data-[state=inactive]:hidden">
          <ReleasesPanel key={`releases-${creation.id}`} creation={creation} client={client} onRefresh={onRefresh} />
        </TabsContent>
      </Tabs>
    </article>
  );
}
