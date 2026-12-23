import { useCallback, useEffect, useState } from 'react';
import {
  AnimatedDisclosure,
  Button,
  FeedbackModal,
  ScrollArea,
  Skeleton,
  ToneBadge,
} from '@swhi/system-ui';
import { ArrowUpRight, GitBranch, Link2, RefreshCw } from '@swhi/system-ui/icons';
import {
  fetchNodeChangeImpact,
  fetchReferenceLinks,
  type ResourceLink,
  type UpstreamImpactReport,
} from '../../api';
import { formatUserDisplayName } from '../preview/permission-labels';

export interface FileInspectorCollabSectionsProps {
  nodeId: string;
  nodeVersion: number;
  canViewLinks: boolean;
  canViewVersions: boolean;
  onOpenBusinessLink?: (link: ResourceLink) => void;
}

export function FileInspectorCollabSections({
  nodeId,
  nodeVersion,
  canViewLinks,
  canViewVersions,
  onOpenBusinessLink,
}: FileInspectorCollabSectionsProps) {
  const [links, setLinks] = useState<ResourceLink[]>([]);
  const [linksLoading, setLinksLoading] = useState(false);
  const [linksError, setLinksError] = useState<string | null>(null);
  const [linksOpen, setLinksOpen] = useState(false);

  const [impact, setImpact] = useState<UpstreamImpactReport | null>(null);
  const [impactLoading, setImpactLoading] = useState(false);
  const [impactError, setImpactError] = useState<string | null>(null);
  const [impactOpen, setImpactOpen] = useState(false);

  const loadLinks = useCallback(
    (signal: AbortSignal) => {
      setLinksLoading(true);
      setLinksError(null);
      void fetchReferenceLinks(nodeId, signal)
        .then((rows) => {
          if (!signal.aborted) setLinks(rows);
        })
        .catch((err: unknown) => {
          if (!signal.aborted) {
            setLinksError(err instanceof Error ? err.message : '无法加载关联引用');
          }
        })
        .finally(() => {
          if (!signal.aborted) setLinksLoading(false);
        });
    },
    [nodeId]
  );

  const loadImpact = useCallback(
    (signal: AbortSignal) => {
      setImpactLoading(true);
      setImpactError(null);
      void fetchNodeChangeImpact(nodeId, undefined, signal)
        .then((report) => {
          if (!signal.aborted) setImpact(report);
        })
        .catch((err: unknown) => {
          if (!signal.aborted) {
            setImpactError(err instanceof Error ? err.message : '无法加载版本依赖与影响分析');
          }
        })
        .finally(() => {
          if (!signal.aborted) setImpactLoading(false);
        });
    },
    [nodeId]
  );

  useEffect(() => {
    setLinks([]);
    setLinksError(null);
    setImpact(null);
    setImpactError(null);
  }, [nodeId]);

  useEffect(() => {
    if (!canViewLinks || !linksOpen) return;
    const controller = new AbortController();
    loadLinks(controller.signal);
    return () => controller.abort();
  }, [canViewLinks, linksOpen, loadLinks]);

  useEffect(() => {
    if (!canViewVersions || !impactOpen) return;
    const controller = new AbortController();
    loadImpact(controller.signal);
    return () => controller.abort();
  }, [canViewVersions, impactOpen, loadImpact, nodeVersion]);

  return (
    <>
      {canViewLinks && (
        <section
          data-testid="inspector-links-section"
          className="mt-4 space-y-2 border-t border-border pt-3"
        >
          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="inspector-links-toggle"
              aria-expanded={linksOpen}
              onClick={() => setLinksOpen((open) => !open)}
            >
              <Link2 className="size-3.5" aria-hidden="true" />
              关联引用
            </Button>
          </div>
          <AnimatedDisclosure open={linksOpen}>
            {linksLoading ? (
              <div
                role="status"
                aria-busy="true"
                aria-label="正在加载关联引用"
                className="space-y-2 py-1"
              >
                <span className="sr-only">正在加载关联引用</span>
                <Skeleton className="h-3.5 w-36 rounded" />
                <Skeleton className="h-3 w-28 rounded" />
              </div>
            ) : linksError ? (
              <div className="flex items-center justify-between gap-2 py-1 text-caption text-muted-foreground">
                <span>关联引用暂不可用</span>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => loadLinks(new AbortController().signal)}
                >
                  <RefreshCw className="size-3" />
                  重试
                </Button>
                <FeedbackModal
                  open
                  tone="error"
                  title="无法加载关联引用"
                  message={linksError}
                  onRetry={() => loadLinks(new AbortController().signal)}
                />
              </div>
            ) : links.length === 0 ? (
              <p className="text-caption text-muted-foreground" data-testid="inspector-links-empty">
                暂无业务关联引用
              </p>
            ) : (
              <ScrollArea className="max-h-52">
                <ul className="divide-y" data-testid="inspector-links-list">
                  {links.map((link) => (
                    <li key={link.id} className="space-y-1 py-2 text-caption">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <ToneBadge tone={link.purpose === 'submission' ? 'brand' : 'neutral'}>
                          {link.purpose === 'submission' ? '正式提资' : '普通引用'}
                        </ToneBadge>
                        <span className="break-all font-medium text-foreground">
                          {link.targetType} · {link.targetId}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-muted-foreground">
                        <span>
                          {link.versionId
                            ? `锁定版本 (${link.versionId.slice(0, 8)})`
                            : '跟随最新版'}
                        </span>
                        {link.projectId && <span>· 项目 {link.projectId}</span>}
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <time className="tabular block text-muted-foreground">
                          {new Date(link.createdAt).toLocaleString('zh-CN')}
                        </time>
                        {onOpenBusinessLink &&
                          link.targetType.startsWith('pm.') &&
                          link.projectId && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              onClick={() => onOpenBusinessLink(link)}
                            >
                              <ArrowUpRight className="size-3" />
                              前往生产管理
                            </Button>
                          )}
                      </div>
                    </li>
                  ))}
                </ul>
              </ScrollArea>
            )}
          </AnimatedDisclosure>
        </section>
      )}

      {canViewVersions && (
        <section
          data-testid="inspector-impact-section"
          className="mt-4 space-y-2 border-t border-border pt-3"
        >
          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="inspector-impact-toggle"
              aria-expanded={impactOpen}
              onClick={() => setImpactOpen((open) => !open)}
            >
              <GitBranch className="size-3.5" aria-hidden="true" />
              工程版本依赖与影响
            </Button>
            {impact && impact.reviewNeededCount > 0 && (
              <ToneBadge tone="warning" data-testid="inspector-impact-review-badge">
                待复核 {impact.reviewNeededCount}
              </ToneBadge>
            )}
          </div>
          <AnimatedDisclosure open={impactOpen}>
            {impactLoading ? (
              <div
                role="status"
                aria-busy="true"
                aria-label="正在分析版本影响"
                className="space-y-2 py-1"
              >
                <span className="sr-only">正在分析版本影响</span>
                <Skeleton className="h-3.5 w-36 rounded" />
                <Skeleton className="h-3 w-28 rounded" />
              </div>
            ) : impactError ? (
              <div className="flex items-center justify-between gap-2 py-1 text-caption text-muted-foreground">
                <span>版本影响分析暂不可用</span>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => loadImpact(new AbortController().signal)}
                >
                  <RefreshCw className="size-3" />
                  重试
                </Button>
                <FeedbackModal
                  open
                  tone="error"
                  title="无法分析版本影响"
                  message={impactError}
                  onRetry={() => loadImpact(new AbortController().signal)}
                />
              </div>
            ) : !impact || impact.items.length === 0 ? (
              <p className="text-caption text-muted-foreground" data-testid="inspector-impact-empty">
                暂无下游工程成果依赖此文件版本
              </p>
            ) : (
              <div className="space-y-2">
                {impact.impactedCount > 0 && (
                  <p className="text-caption text-warning" data-testid="inspector-impact-summary">
                    最新版本 V{impact.latestVersion} 发布后，有 {impact.impactedCount} 项下游成果仍基于旧版
                    {impact.impactedDisciplines.length > 0
                      ? `（涉及：${impact.impactedDisciplines.join('、')}）`
                      : ''}
                  </p>
                )}
                <ScrollArea className="max-h-48">
                  <ul className="divide-y" data-testid="inspector-impact-list">
                    {impact.items.map((item) => (
                      <li key={item.dependencyId} className="space-y-1 py-2 text-caption">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <ToneBadge
                            tone={
                              item.reviewStatus === 'review_needed'
                                ? 'warning'
                                : item.reviewStatus === 'verified_valid'
                                  ? 'success'
                                  : 'neutral'
                            }
                          >
                            {item.reviewStatus === 'review_needed'
                              ? '需复核'
                              : item.reviewStatus === 'verified_valid'
                                ? '原版仍有效'
                                : item.reviewStatus === 'updated'
                                  ? '已更新'
                                  : '同步中'}
                          </ToneBadge>
                          <span className="break-all font-medium text-foreground">
                            {item.downstreamName}
                          </span>
                        </div>
                        <div className="text-muted-foreground">
                          依据 V{item.pinnedUpstreamVersion}
                          {item.downstreamDiscipline ? ` · ${item.downstreamDiscipline}` : ''} · 负责人{' '}
                          {formatUserDisplayName(undefined, item.ownerLogin)}
                        </div>
                      </li>
                    ))}
                  </ul>
                </ScrollArea>
              </div>
            )}
          </AnimatedDisclosure>
        </section>
      )}
    </>
  );
}
