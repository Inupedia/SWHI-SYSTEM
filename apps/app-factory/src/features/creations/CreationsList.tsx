import { useMemo, useState, type FormEvent } from 'react';
import type { CreationSummary } from '@swhi/app-factory-contracts';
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
  ContentSurface,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyState,
  EmptyTitle,
  IconButton,
  Input,
  Label,
  PageToolbar,
  Progress,
  REDUCED_OPACITY_TRANSITION,
  SearchInput,
  SegmentedControl,
  Skeleton,
  Spinner,
  StageTransition,
  motionTransitions,
  notify,
  useEffectiveReduceMotion,
} from '@swhi/system-ui';
import { AnimatePresence } from '@swhi/system-ui/motion';
import * as m from '@swhi/system-ui/motion/m';
import {
  ArrowRight,
  Blocks,
  LayoutGrid,
  List,
  MoreHorizontal,
  PackageOpen,
  Pencil,
  Trash2,
} from '@swhi/system-ui/icons';
import { deleteCreation, describeFactoryError, renameCreation } from '../../api';
import { ErrorNotice } from '../../components/ErrorNotice';
import { StatusPill } from '../../components/StatusPill';
import {
  creationDisplayStatus,
  formatRelativeTime,
  isActiveJobStatus,
  jobStageLabel,
} from './status';

export type CreationFilter = 'all' | 'building' | 'ready' | 'installed';

function hasUninstalledVersion(creation: CreationSummary): boolean {
  return (
    creation.state !== 'uninstalled' &&
    creation.latestVersion?.status === 'approved' &&
    creation.latestVersion.version !== creation.installedVersion
  );
}

export function CreationsList({
  creations,
  loading,
  loadingMore = false,
  hasMore = false,
  error,
  onSelect,
  onRefresh,
  onLoadMore,
  filter,
  onFilterChange,
}: {
  creations: CreationSummary[];
  loading: boolean;
  loadingMore?: boolean;
  hasMore?: boolean;
  error: unknown | null;
  onSelect: (creationId: string) => void;
  onRefresh: () => void;
  onLoadMore?: () => void;
  filter: CreationFilter;
  onFilterChange: (filter: CreationFilter) => void;
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [layoutMode, setLayoutMode] = useState<'grid' | 'list'>('grid');
  const reduceMotion = useEffectiveReduceMotion();

  const [renameTarget, setRenameTarget] = useState<CreationSummary | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<CreationSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  const counts = useMemo(() => {
    let building = 0;
    let ready = 0;
    let installed = 0;
    for (const c of creations) {
      if (isActiveJobStatus(c.activeJob?.status)) building += 1;
      if (hasUninstalledVersion(c)) ready += 1;
      if (c.installedVersion) installed += 1;
    }
    return { all: creations.length, building, ready, installed };
  }, [creations]);

  const filterOptions = useMemo(
    () => [
      { value: 'all' as const, label: `全部 (${counts.all})` },
      { value: 'building' as const, label: `开发中 (${counts.building})` },
      { value: 'ready' as const, label: `待安装 (${counts.ready})` },
      { value: 'installed' as const, label: `已安装 (${counts.installed})` },
    ],
    [counts]
  );

  const rows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return creations.filter((creation) => {
      if (filter === 'installed' && !creation.installedVersion) return false;
      if (filter === 'building' && !isActiveJobStatus(creation.activeJob?.status)) return false;
      if (filter === 'ready' && !hasUninstalledVersion(creation)) return false;
      if (q && !creation.title.toLowerCase().includes(q) && !creation.appId.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [creations, filter, searchQuery]);

  const handleRenameSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!renameTarget || !renameDraft.trim() || renaming) return;
    setRenaming(true);
    setRenameError(null);
    try {
      await renameCreation(renameTarget.id, renameDraft.trim());
      setRenameTarget(null);
      notify.success('应用名称已更新');
      onRefresh();
    } catch (caught) {
      setRenameError(describeFactoryError(caught));
    } finally {
      setRenaming(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await deleteCreation(deleteTarget.id);
      notify.success(`已删除「${deleteTarget.title}」`);
      setDeleteTarget(null);
      onRefresh();
    } catch (caught) {
      notify.error(describeFactoryError(caught));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      {error != null && <ErrorNotice title="无法加载应用列表" error={error} onRetry={onRefresh} />}

      {creations.length > 0 && (
        <PageToolbar
          variant="standalone"
          aria-label="应用筛选与视图"
          start={
            <SegmentedControl
              value={filter}
              options={filterOptions}
              onValueChange={onFilterChange}
              ariaLabel="筛选我的应用"
              className="max-w-full"
            />
          }
          search={
            <SearchInput
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder="搜索应用名称或标识…"
              aria-label="搜索应用名称或标识"
            />
          }
          end={
            <SegmentedControl<'grid' | 'list'>
              ariaLabel="切换应用视图"
              value={layoutMode}
              onValueChange={setLayoutMode}
              options={[
                {
                  value: 'grid',
                  label: '卡片视图',
                  iconOnly: true,
                  icon: <LayoutGrid className="size-4" aria-hidden="true" />,
                },
                {
                  value: 'list',
                  label: '列表视图',
                  iconOnly: true,
                  icon: <List className="size-4" aria-hidden="true" />,
                },
              ]}
            />
          }
        />
      )}

      <ContentSurface variant="plain" className="@container gap-5">

      {loading && creations.length === 0 && (
        <div className="grid gap-4 sm:grid-cols-2 @4xl:grid-cols-3" role="status" aria-label="正在加载应用列表">
          <Skeleton className="h-40 rounded-2xl" />
          <Skeleton className="h-40 rounded-2xl" />
          <Skeleton className="h-40 rounded-2xl" />
        </div>
      )}

      {!loading && rows.length === 0 && !error && (
        <EmptyState data-empty-fill="" className="min-h-[min(26rem,62vh)] flex-1 py-14">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <PackageOpen aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>
              {creations.length === 0
                ? '还没有创建过应用'
                : searchQuery.trim()
                  ? '没有匹配的应用'
                  : '该分类下暂无应用'}
            </EmptyTitle>
            <EmptyDescription>
              {creations.length === 0
                ? '前往「创建应用」描述需求，应用工厂将自动设计、开发并验收。'
                : '可以清空搜索词或切换回「全部」查看。'}
            </EmptyDescription>
          </EmptyHeader>
          {(filter !== 'all' || searchQuery.trim()) && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                onFilterChange('all');
                setSearchQuery('');
              }}
            >
              重置筛选
            </Button>
          )}
        </EmptyState>
      )}

      {rows.length > 0 && (
        <StageTransition transitionKey={layoutMode} className="min-w-0">
          {layoutMode === 'grid' ? (
            <ul className="grid gap-4 sm:grid-cols-2 @4xl:grid-cols-3" aria-label="应用列表">
              <AnimatePresence mode="popLayout" initial={false}>
                {rows.map((creation) => {
                  const status = creationDisplayStatus(creation);
                  const activeJob = isActiveJobStatus(creation.activeJob?.status) ? creation.activeJob : null;
                  const canDelete = !activeJob && !(creation.state === 'active' && Boolean(creation.installedVersion));
                  const actionLabel = activeJob
                    ? '查看进度'
                    : hasUninstalledVersion(creation)
                      ? '试用与安装'
                      : '打开工作台';
                  return (
                    <m.li
                      key={creation.id}
                      layout={reduceMotion ? false : 'position'}
                      initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97 }}
                      transition={{
                        layout: reduceMotion ? REDUCED_OPACITY_TRANSITION : motionTransitions.reflow,
                        opacity: reduceMotion ? REDUCED_OPACITY_TRANSITION : motionTransitions.feedback,
                        scale: reduceMotion ? REDUCED_OPACITY_TRANSITION : motionTransitions.feedback,
                      }}
                      className="min-w-0"
                    >
                      <Card className="app-lift flex h-full flex-col justify-between border-border shadow-soft transition-colors hover:bg-surface-secondary/45">
                        <CardContent className="flex h-full flex-col justify-between gap-4 p-4">
                          <div className="space-y-3">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-2.5">
                                <div className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-accent/60 text-primary">
                                  <Blocks className="size-4" aria-hidden="true" />
                                </div>
                                <div className="min-w-0">
                                  <h2 className="truncate text-control font-semibold text-foreground">
                                    {creation.title}
                                  </h2>
                                  <p className="truncate font-mono text-caption text-muted-foreground">
                                    {creation.appId}
                                  </p>
                                </div>
                              </div>

                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <IconButton
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    aria-label={`更多操作：${creation.title}`}
                                    className="shrink-0 text-muted-foreground"
                                  >
                                    <MoreHorizontal className="size-4" aria-hidden="true" />
                                  </IconButton>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end">
                                  <DropdownMenuItem
                                    onSelect={() => {
                                      setRenameTarget(creation);
                                      setRenameDraft(creation.title);
                                      setRenameError(null);
                                    }}
                                  >
                                    <Pencil className="size-3.5" aria-hidden="true" />
                                    重命名
                                  </DropdownMenuItem>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem
                                    disabled={!canDelete}
                                    className="text-destructive focus:text-destructive"
                                    onSelect={() => {
                                      if (canDelete) setDeleteTarget(creation);
                                    }}
                                  >
                                    <Trash2 className="size-3.5" aria-hidden="true" />
                                    {canDelete ? '删除记录' : '已安装或运行中不可删除'}
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <StatusPill tone={status.tone}>{status.label}</StatusPill>
                              {creation.installedVersion && (
                                <span className="font-mono text-caption text-muted-foreground">
                                  线上 v{creation.installedVersion}
                                </span>
                              )}
                              {!creation.installedVersion && creation.latestVersion && (
                                <span className="font-mono text-caption text-muted-foreground">
                                  v{creation.latestVersion.version}
                                </span>
                              )}
                              <span className="text-caption text-muted-foreground">
                                · {creation.versionCount} 个版本
                              </span>
                            </div>

                            {activeJob && (
                              <div className="space-y-1.5 rounded-xl border border-border/70 bg-surface-secondary/50 p-2.5">
                                <div className="flex items-center justify-between gap-2 text-caption">
                                  <span className="truncate text-muted-foreground">
                                    {jobStageLabel(activeJob.progress?.stage ?? activeJob.stage)} ·{' '}
                                    {activeJob.progress?.message ?? '执行中…'}
                                  </span>
                                  <span className="shrink-0 tabular-nums font-medium text-primary">
                                    {activeJob.progress?.percent ?? 5}%
                                  </span>
                                </div>
                                <Progress
                                  value={activeJob.progress?.percent ?? 5}
                                  aria-label={`${creation.title} 生成进度`}
                                  className="h-1.5"
                                />
                              </div>
                            )}
                          </div>

                          <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-3">
                            <time dateTime={creation.updatedAt} className="text-caption text-muted-foreground">
                              更新于 {formatRelativeTime(creation.updatedAt)}
                            </time>
                            <Button
                              type="button"
                              variant={hasUninstalledVersion(creation) ? 'default' : 'outline'}
                              size="sm"
                              aria-label={`${actionLabel}：${creation.title}`}
                              onClick={() => onSelect(creation.id)}
                            >
                              {actionLabel}
                              <ArrowRight className="size-3.5" aria-hidden="true" />
                            </Button>
                          </div>
                        </CardContent>
                      </Card>
                    </m.li>
                  );
                })}
              </AnimatePresence>
            </ul>
          ) : (
            <Card className="overflow-hidden border-border shadow-soft">
              <ul className="divide-y divide-border" aria-label="应用列表">
                <AnimatePresence mode="popLayout" initial={false}>
                  {rows.map((creation) => {
                    const status = creationDisplayStatus(creation);
                    const activeJob = isActiveJobStatus(creation.activeJob?.status) ? creation.activeJob : null;
                    const canDelete = !activeJob && !(creation.state === 'active' && Boolean(creation.installedVersion));
                    const action = activeJob
                      ? '查看进度'
                      : hasUninstalledVersion(creation)
                        ? '试用与安装'
                        : '打开详情';
                    return (
                      <m.li
                        key={creation.id}
                        layout={reduceMotion ? false : 'position'}
                        initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                        transition={{
                          layout: reduceMotion ? REDUCED_OPACITY_TRANSITION : motionTransitions.reflow,
                          opacity: reduceMotion ? REDUCED_OPACITY_TRANSITION : motionTransitions.feedback,
                          y: reduceMotion ? REDUCED_OPACITY_TRANSITION : motionTransitions.feedback,
                        }}
                        className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3.5 transition-colors hover:bg-surface-secondary/45"
                      >
                        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border bg-accent/50 text-primary">
                          <Blocks className="size-4" aria-hidden="true" />
                        </div>
                        <div className="min-w-0 flex-1 basis-40">
                          <h2 className="truncate text-control font-semibold text-foreground">{creation.title}</h2>
                          <p className="truncate text-caption text-muted-foreground">
                            <span className="font-mono">{creation.appId}</span>
                            {creation.installedVersion && ` · v${creation.installedVersion}`}
                            {' · '}
                            <time dateTime={creation.updatedAt}>{formatRelativeTime(creation.updatedAt)}</time>
                          </p>
                        </div>
                        <StatusPill tone={status.tone}>{status.label}</StatusPill>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-label={`${action}：${creation.title}`}
                          onClick={() => onSelect(creation.id)}
                        >
                          {action}
                        </Button>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <IconButton
                              type="button"
                              variant="ghost"
                              size="sm"
                              aria-label={`更多操作：${creation.title}`}
                            >
                              <MoreHorizontal className="size-4" aria-hidden="true" />
                            </IconButton>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem
                              onSelect={() => {
                                setRenameTarget(creation);
                                setRenameDraft(creation.title);
                                setRenameError(null);
                              }}
                            >
                              <Pencil className="size-3.5" aria-hidden="true" />
                              重命名
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              disabled={!canDelete}
                              className="text-destructive focus:text-destructive"
                              onSelect={() => {
                                if (canDelete) setDeleteTarget(creation);
                              }}
                            >
                              <Trash2 className="size-3.5" aria-hidden="true" />
                              {canDelete ? '删除记录' : '已安装或运行中不可删除'}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </m.li>
                    );
                  })}
                </AnimatePresence>
              </ul>
            </Card>
          )}
        </StageTransition>
      )}

      {hasMore && onLoadMore && (
        <div className="flex justify-center pt-1">
          <Button type="button" variant="outline" size="sm" disabled={loadingMore} onClick={onLoadMore}>
            {loadingMore && <Spinner aria-hidden="true" />}
            {loadingMore ? '正在加载…' : '加载更多应用'}
          </Button>
        </div>
      )}
      </ContentSurface>

      {/* Rename Dialog */}
      <Dialog open={renameTarget !== null} onOpenChange={(open) => !open && !renaming && setRenameTarget(null)}>
        <DialogContent className="max-w-md" hideCloseButton={renaming}>
          <DialogHeader>
            <DialogTitle>重命名应用</DialogTitle>
            <DialogDescription>更新应用在工作台列表中的显示名称。</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={(event) => void handleRenameSubmit(event)}>
            <div className="space-y-2">
              <Label htmlFor="list-rename-input">应用名称</Label>
              <Input
                id="list-rename-input"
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
              <Button type="submit" disabled={renaming || !renameDraft.trim()}>
                {renaming && <Spinner aria-hidden="true" />}
                {renaming ? '保存中…' : '保存'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete AlertDialog */}
      <AlertDialog open={deleteTarget !== null} onOpenChange={(open) => !open && !deleting && setDeleteTarget(null)}>
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>删除「{deleteTarget?.title}」？</AlertDialogTitle>
            <AlertDialogDescription>
              将永久移除该应用的历史任务、版本与预览数据，此操作不可撤销。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting} onClick={() => setDeleteTarget(null)}>
              取消
            </AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={deleting} onClick={() => void handleDeleteConfirm()}>
              {deleting ? '正在删除…' : '确认删除'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
