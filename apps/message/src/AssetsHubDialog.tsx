import React, { useEffect, useState } from 'react';
import type {
  AggregatedAssetItem,
  ConversationAssetKind,
  ConversationSummary,
  FileRef,
} from '@swhi/system-contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  MiddleTruncate,
  ScrollArea,
  SearchInput,
  SegmentedControl,
  Skeleton,
  ToneBadge,
} from '@swhi/system-ui';
import { renderTextWithThemedEmojis } from '@swhi/system-ui/themed-emoji';
import {
  AlertCircle,
  CheckSquare,
  ExternalLink,
  FileText,
  Layers,
  Link2,
  MessageSquare,
  RefreshCw,
} from '@swhi/system-ui/icons';
import { listAggregatedAssets, resolveResources } from './api';
import { fileRefKey, formatFileSize, formatRelativeChatTime } from './chat-format';

interface ResolvedFileMeta {
  name: string;
  sizeBytes?: number;
}

export interface AssetsHubDialogProps {
  open: boolean;
  initialTab?: ConversationAssetKind;
  onOpenChange: (open: boolean) => void;
  activeConversation: ConversationSummary | null;
  onPreviewFile: (ref: FileRef) => void;
  onOpenTask: (taskId: string, provider: string, route?: string, sourceMessageId?: string) => void;
  onJumpToMessage: (conversationId: string, messageId: string, seq: number) => void;
}

export function AssetsHubDialog({
  open,
  initialTab = 'files',
  onOpenChange,
  activeConversation,
  onPreviewFile,
  onOpenTask,
  onJumpToMessage,
}: AssetsHubDialogProps) {
  const [tab, setTab] = useState<ConversationAssetKind>(initialTab);
  const [scope, setScope] = useState<'all' | 'current'>('all');
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<AggregatedAssetItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const [fileMetaMap, setFileMetaMap] = useState<Record<string, ResolvedFileMeta>>({});

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      if (!activeConversation && scope === 'current') setScope('all');
    } else {
      setQuery('');
    }
  }, [activeConversation, initialTab, open, scope]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    const timer = window.setTimeout(() => {
      void listAggregatedAssets({
        kind: tab,
        ...(scope === 'current' && activeConversation
          ? { conversationId: activeConversation.id }
          : {}),
        ...(query.trim() ? { q: query.trim() } : {}),
        limit: 50,
      })
        .then((res) => {
          if (cancelled) return;
          setItems(res);
          if (tab === 'files' && res.length > 0) {
            const refs = res
              .filter((x): x is Extract<AggregatedAssetItem, { kind: 'file' }> => x.kind === 'file')
              .map((x) => ({
                v: 1 as const,
                type: 'file' as const,
                id: x.file.resourceId,
                provider: 'system.files',
                ...(x.file.revision.mode === 'pinned'
                  ? { versionId: x.file.revision.versionId }
                  : {}),
              }));
            if (refs.length > 0) {
              void resolveResources(refs.slice(0, 50))
                .then((resolved) => {
                  if (cancelled) return;
                  const map: Record<string, ResolvedFileMeta> = {};
                  for (const r of resolved) {
                    if (r.status === 'available' && r.title) {
                      const k = r.ref.versionId
                        ? `${r.ref.id}@${r.ref.versionId}`
                        : `${r.ref.id}@latest`;
                      const rawSize = r.metadata?.sizeBytes;
                      map[k] = {
                        name: r.title,
                        ...(typeof rawSize === 'number' ? { sizeBytes: rawSize } : {}),
                      };
                    }
                  }
                  setFileMetaMap((prev) => ({ ...prev, ...map }));
                })
                .catch(() => {});
            }
          }
        })
        .catch((err: unknown) => {
          if (!cancelled) setError(err instanceof Error ? err.message : '加载聚合资产失败');
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 150);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeConversation, open, query, retryNonce, scope, tab]);

  const emptyLabel =
    tab === 'files'
      ? '暂无符合条件的共享文件'
      : tab === 'links'
        ? '暂无符合条件的共享链接'
        : '暂无符合条件的关联任务';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent scrollable={false} className="max-w-2xl gap-0 p-0 sm:p-0">
        <DialogHeader className="px-5 pb-3 pt-5">
          <DialogTitle className="flex items-center gap-2">
            <Layers className="size-4 text-primary" aria-hidden="true" />
            <span>文件 · 链接 · 任务汇总</span>
          </DialogTitle>
          <DialogDescription className="sr-only">
            聚合各会话中的共享文件、外部链接与协作任务
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2.5 px-5 pb-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SegmentedControl<ConversationAssetKind>
              size="xs"
              ariaLabel="资产类别"
              value={tab}
              onValueChange={setTab}
              options={[
                { value: 'files', label: '文件' },
                { value: 'links', label: '链接' },
                { value: 'tasks', label: '任务' },
              ]}
            />

            {activeConversation ? (
              <SegmentedControl<'all' | 'current'>
                size="xs"
                ariaLabel="汇总范围"
                value={scope}
                onValueChange={setScope}
                options={[
                  { value: 'all', label: '全部会话' },
                  {
                    value: 'current',
                    label:
                      activeConversation.title.length > 10
                        ? `仅「${activeConversation.title.slice(0, 10)}…」`
                        : `仅「${activeConversation.title}」`,
                  },
                ]}
              />
            ) : null}
          </div>

          <SearchInput
            size="sm"
            value={query}
            onChange={setQuery}
            onClear={() => setQuery('')}
            placeholder={
              tab === 'files'
                ? '按会话、发送人或消息摘要筛选文件…'
                : tab === 'links'
                  ? '按域名、网址或摘要筛选链接…'
                  : '按任务名称、会话或发送人筛选…'
            }
            aria-label="筛选聚合资产"
          />
        </div>

        <ScrollArea className="h-[400px] max-h-[58dvh] border-t border-border/75">
          <div className="px-4 py-3">
            {loading && items.length === 0 ? (
              <div className="space-y-2">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div key={idx} className="flex items-center gap-3 rounded-lg px-3 py-2.5">
                    <Skeleton className="size-9 shrink-0 rounded-md" />
                    <div className="flex-1 space-y-1.5">
                      <Skeleton className="h-3.5 w-48" />
                      <Skeleton className="h-3 w-32 opacity-75" />
                    </div>
                  </div>
                ))}
              </div>
            ) : error ? (
              <div className="flex flex-col items-center gap-2 py-12 text-center">
                <AlertCircle className="size-6 text-destructive" aria-hidden="true" />
                <p className="text-supporting text-destructive">{error}</p>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => setRetryNonce((n) => n + 1)}
                >
                  <RefreshCw className="mr-1.5 size-3.5" aria-hidden="true" />
                  重试
                </Button>
              </div>
            ) : items.length === 0 ? (
              <div className="py-14 text-center text-supporting text-muted-foreground">
                {emptyLabel}
              </div>
            ) : (
              <div className="space-y-2">
                {items.map((item) => {
                  if (item.kind === 'file') {
                    const key = fileRefKey(item.file);
                    const meta = fileMetaMap[key];
                    return (
                      <div
                        key={item.id}
                        data-testid="asset-row-file"
                        className="flex items-center justify-between gap-3 rounded-lg border border-border/75 bg-card px-3.5 py-2.5"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                            <FileText className="size-4" />
                          </span>
                          <div className="min-w-0">
                            <MiddleTruncate
                              as="p"
                              text={meta?.name ?? `文件 ${item.file.resourceId.slice(0, 8)}`}
                              className="block text-control font-medium text-foreground"
                            />
                            <p className="truncate text-caption text-muted-foreground tabular">
                              {item.conversationTitle} · {item.senderDisplayName}
                              {meta?.sizeBytes ? ` · ${formatFileSize(meta.sizeBytes)}` : ''} ·{' '}
                              {formatRelativeChatTime(item.createdAt)}
                            </p>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <Button
                            size="xs"
                            variant="outline"
                            onClick={() => onPreviewFile(item.file)}
                          >
                            预览
                          </Button>
                          <Button
                            size="xs"
                            variant="ghost"
                            onClick={() => {
                              onJumpToMessage(item.conversationId, item.messageId, item.seq);
                              onOpenChange(false);
                            }}
                          >
                            <MessageSquare className="mr-1 size-3.5" />
                            原消息
                          </Button>
                        </div>
                      </div>
                    );
                  }

                  if (item.kind === 'link') {
                    return (
                      <div
                        key={item.id}
                        data-testid="asset-row-link"
                        className="flex items-center justify-between gap-3 rounded-lg border border-border/75 bg-card px-3.5 py-2.5"
                      >
                        <div className="flex min-w-0 items-start gap-2.5">
                          <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-md bg-info-soft text-info">
                            <Link2 className="size-4" />
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <ToneBadge tone="neutral">{item.host}</ToneBadge>
                              <span className="truncate text-caption text-muted-foreground tabular">
                                {item.conversationTitle} · {item.senderDisplayName} ·{' '}
                                {formatRelativeChatTime(item.createdAt)}
                              </span>
                            </div>
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-1 block truncate text-control font-medium text-primary hover:underline"
                            >
                              {item.url}
                            </a>
                            <p className="mt-0.5 line-clamp-1 text-caption text-muted-foreground">
                              {renderTextWithThemedEmojis(item.snippet, {
                                keyPrefix: `asset-link-${item.id}`,
                                size: 15,
                              })}
                            </p>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <Button asChild size="xs" variant="outline">
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`打开链接 ${item.host}`}
                            >
                              <ExternalLink className="mr-1 size-3.5" />
                              打开
                            </a>
                          </Button>
                          <Button
                            size="xs"
                            variant="ghost"
                            onClick={() => {
                              onJumpToMessage(item.conversationId, item.messageId, item.seq);
                              onOpenChange(false);
                            }}
                          >
                            原消息
                          </Button>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={item.id}
                      data-testid="asset-row-task"
                      className="flex items-center justify-between gap-3 rounded-lg border border-border/75 bg-card px-3.5 py-2.5"
                    >
                      <div className="flex min-w-0 items-start gap-2.5">
                        <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                          <CheckSquare className="size-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-control font-medium text-foreground">
                            {item.title}
                          </p>
                          <p className="truncate text-caption text-muted-foreground tabular">
                            {item.conversationTitle} · {item.senderDisplayName} ·{' '}
                            {formatRelativeChatTime(item.createdAt)}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() => {
                            onOpenTask(item.taskId, item.provider, item.route, item.messageId);
                            onOpenChange(false);
                          }}
                        >
                          查看任务
                        </Button>
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={() => {
                            onJumpToMessage(item.conversationId, item.messageId, item.seq);
                            onOpenChange(false);
                          }}
                        >
                          原消息
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
