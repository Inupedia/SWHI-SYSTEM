import { useState, type FormEvent } from 'react';
import {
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
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Spinner,
  notify,
} from '@swhi/system-ui';
import {
  Blocks,
  MessageSquarePlus,
  Pencil,
  RefreshCw,
  RotateCcw,
  Trash2,
} from '@swhi/system-ui/icons';
import type { JobEvent } from '@swhi/app-factory-contracts';
import type { WorkspaceClient } from '@swhi/system-sdk';
import {
  deleteCreation,
  describeFactoryError,
  renameCreation,
  type FactoryCreationDetail,
  type FactoryJobSnapshot,
} from '../../api';
import { ErrorNotice } from '../../components/ErrorNotice';
import { StatusPill } from '../../components/StatusPill';
import { JobTimeline } from '../conversation/JobTimeline';
import { RequirementComposer } from '../conversation/RequirementComposer';
import { ReleasesPanel } from '../releases/ReleasesPanel';
import {
  creationDisplayStatus,
  formatDateTime,
  isActiveJobStatus,
  jobStatusLabel,
  jobStatusTone,
} from './status';

const QUICK_REFINEMENT_PROMPTS = [
  '优化主界面信息层级与紧凑窗口（400×320）下的布局自适应，保留现有全部功能。',
  '补充 JSON / CSV 导出与导入功能，并保证刷新后数据持久化不丢失。',
  '增加关键词搜索、分类筛选与排序切换，同时保留已有操作流程。',
  '优化键盘快捷键支持与操作结果提示（Toast 反馈），保留现有数据与交互。',
] as const;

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
  onDeleted,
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
  onDeleted: () => void;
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
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameDraft, setRenameDraft] = useState(creation.title);
  const [renaming, setRenaming] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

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
  const isInstalledActive = creation.state === 'active' && Boolean(creation.installedVersion);
  const canDelete = !active && !isInstalledActive;

  const submitRefinement = async () => {
    if (!baseVersion || active || refining) return;
    try {
      await onRefine(refineFeedback.trim(), baseVersion.id);
      onRefineFeedbackChange('');
      notify.success('已创建迭代修改任务');
    } catch {
      // Caller preserves the request error for the composer retry.
    }
  };

  const handleRenameSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = renameDraft.trim();
    if (!trimmed || renaming) return;
    setRenaming(true);
    setRenameError(null);
    try {
      await renameCreation(creation.id, trimmed);
      setRenameOpen(false);
      notify.success('应用名称已更新');
      onRefresh();
    } catch (caught) {
      setRenameError(describeFactoryError(caught));
    } finally {
      setRenaming(false);
    }
  };

  const handleDelete = async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      await deleteCreation(creation.id);
      setDeleteOpen(false);
      notify.success(`已删除「${creation.title}」`);
      onDeleted();
    } catch (caught) {
      notify.error(describeFactoryError(caught));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <article className="@container mx-auto w-full max-w-6xl space-y-5 p-4 sm:p-8">
      {/* Mission Control Header */}
      <Card className="border-border shadow-soft">
        <CardContent className="space-y-3 p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-3.5">
              <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl border border-primary/20 bg-accent text-primary">
                <Blocks className="size-5" aria-hidden="true" />
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2.5">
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
                <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-supporting text-muted-foreground">
                  <span className="font-mono">{creation.appId}</span>
                  <span aria-hidden="true">·</span>
                  <span>{creation.versionCount} 个版本</span>
                  {creation.installedVersion && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>线上 v{creation.installedVersion}</span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>创建于 {formatDateTime(creation.createdAt)}</span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={onRefresh}>
                <RefreshCw className="size-3.5" aria-hidden="true" />
                刷新
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setRenameDraft(creation.title);
                  setRenameError(null);
                  setRenameOpen(true);
                }}
              >
                <Pencil className="size-3.5" aria-hidden="true" />
                重命名
              </Button>
              {canDelete && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground hover:text-destructive"
                  onClick={() => setDeleteOpen(true)}
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                  删除
                </Button>
              )}
            </div>
          </div>

          {pollError && (
            <p role="status" className="text-supporting text-warning">
              实时状态同步暂时中断，正在自动重连…
            </p>
          )}
          {error && <ErrorNotice title="无法刷新应用详情" error={error} onRetry={onRefresh} />}
        </CardContent>
      </Card>

      {/* Studio 2-Column Workspace */}
      <div className="grid min-w-0 gap-5 @4xl:grid-cols-[minmax(0,1.35fr)_minmax(20rem,25rem)]">
        <div className="min-w-0 space-y-5">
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

          {/* Requirement & Conversational Refinement Studio */}
          <Card className="border-border shadow-soft">
            <CardHeader className="border-b border-border/70 bg-surface-secondary/40 px-5 py-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle id="factory-requirement-heading" className="flex items-center gap-2 text-section-title font-semibold">
                  <MessageSquarePlus className="size-4 text-primary" aria-hidden="true" />
                  需求规格与迭代修改
                </CardTitle>
                {unsuccessful && !active && !baseVersion && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onRecreate(latestTask.requirement)}
                  >
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                    调整需求并重新创建
                  </Button>
                )}
              </div>
            </CardHeader>

            <CardContent className="space-y-4 p-5">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-caption font-medium text-muted-foreground">当前产品规格 · 原始需求</p>
                  <span className="text-caption text-muted-foreground">
                    后续修改会自动继承已验收规格并执行回归保护
                  </span>
                </div>
                <p className="factory-text rounded-xl border border-border/80 bg-surface-secondary/50 px-4 py-3 text-body leading-relaxed text-foreground">
                  {creation.requirement}
                </p>
              </div>

              {creation.refinementHistory.length > 0 && (
                <div className="space-y-2">
                  <p className="text-caption font-medium text-muted-foreground">
                    迭代修改记录（{creation.refinementHistory.length}）
                  </p>
                  <ol aria-label="修改记录" className="space-y-2.5">
                    {[...creation.refinementHistory].reverse().map((entry, idx) => {
                      const version = creation.versions.find((item) => item.id === entry.baseVersionId);
                      return (
                        <li
                          key={entry.id}
                          className="space-y-1.5 rounded-xl border border-border/70 bg-surface-secondary/35 px-4 py-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-caption font-medium text-muted-foreground">
                              第 {idx + 1} 次迭代{version ? ` · 基于 v${version.version}` : ''}
                              {entry.status === 'succeeded' ? ' · 已合入产品规格' : ''}
                            </span>
                            <div className="flex items-center gap-2">
                              <StatusPill tone={jobStatusTone(entry.status)}>
                                {jobStatusLabel(entry.status)}
                              </StatusPill>
                              <span className="text-caption text-muted-foreground">
                                {formatDateTime(entry.createdAt)}
                              </span>
                            </div>
                          </div>
                          <p className="factory-text text-body leading-relaxed text-foreground">
                            {entry.feedback}
                          </p>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              )}

              {baseVersion && (
                <div className="space-y-3 border-t border-border/70 pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label htmlFor="refine-base-version" className="text-control font-medium">
                      基于已验收版本继续迭代
                    </Label>
                    <Select
                      value={baseVersion.id}
                      onValueChange={onRefineBaseVersionChange}
                      disabled={active || refining}
                    >
                      <SelectTrigger id="refine-base-version" aria-label="修改基于版本" className="w-56">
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
                  <div className="flex flex-wrap items-center gap-1.5" aria-label="快捷修改建议">
                    {QUICK_REFINEMENT_PROMPTS.map((suggestion, index) => (
                      <Button
                        key={index}
                        type="button"
                        variant="outline"
                        size="xs"
                        disabled={refining}
                        className="h-auto rounded-full px-2.5 py-1 text-caption font-normal text-muted-foreground hover:text-foreground"
                        onClick={() => {
                          const next = refineFeedback.trim()
                            ? `${refineFeedback.trim()}\n${suggestion}`
                            : suggestion;
                          onRefineFeedbackChange(next);
                          onRefineChange();
                        }}
                      >
                        + {suggestion.slice(0, 14)}…
                      </Button>
                    ))}
                  </div>
                  {active && (
                    <p className="text-supporting text-muted-foreground">
                      可先草拟修改意见，当前任务结束后即可提交。
                    </p>
                  )}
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
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <aside className="min-w-0" aria-labelledby="factory-delivery-heading">
          <ReleasesPanel
            creation={creation}
            job={job}
            client={client}
            onRefresh={onRefresh}
          />
        </aside>
      </div>

      {/* Rename Dialog */}
      <Dialog open={renameOpen} onOpenChange={(open) => !renaming && setRenameOpen(open)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>重命名应用</DialogTitle>
            <DialogDescription>修改应用在应用工厂中的展示名称（最长 80 字）。</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={(event) => void handleRenameSubmit(event)}>
            <div className="space-y-2">
              <Label htmlFor="rename-creation-input">应用名称</Label>
              <Input
                id="rename-creation-input"
                value={renameDraft}
                maxLength={80}
                disabled={renaming}
                autoFocus
                onChange={(event) => {
                  setRenameDraft(event.target.value);
                  setRenameError(null);
                }}
              />
              {renameError && <p role="alert" className="text-supporting text-destructive">{renameError}</p>}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={renaming} onClick={() => setRenameOpen(false)}>
                取消
              </Button>
              <Button type="submit" disabled={renaming || !renameDraft.trim()}>
                {renaming && <Spinner aria-hidden="true" />}
                {renaming ? '保存中…' : '保存名称'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog open={deleteOpen} onOpenChange={(open) => !deleting && setDeleteOpen(open)}>
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>删除「{creation.title}」？</AlertDialogTitle>
            <AlertDialogDescription>
              将永久移除该应用的所有历史任务、构建产物与预览记录，此操作不可撤销。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting} onClick={() => setDeleteOpen(false)}>
              取消
            </AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={deleting} onClick={() => void handleDelete()}>
              {deleting ? '正在删除…' : '确认删除'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </article>
  );
}
