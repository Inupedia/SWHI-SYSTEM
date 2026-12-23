import { useCallback, useEffect, useState } from 'react';
import type { FileNode } from '@swhi/system-contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  ScrollArea,
  Skeleton,
  ToneBadge,
} from '@swhi/system-ui';
import {
  ArrowUpRight,
  FolderOpen,
  MapPin,
  MessageSquare,
  RefreshCw,
  Share2,
} from '@swhi/system-ui/icons';
import { fetchNodeSources, type FileNodeSources } from '../../api';
import { formatBytes } from '../../file-handlers';
import {
  formatAccessTierLabel,
  formatGrantSourceLabel,
  formatUserDisplayName,
} from '../preview/permission-labels';

export interface FileSourcesDialogProps {
  node: FileNode;
  onClose: () => void;
  onOpenLocation: (target: {
    locationId: string;
    parentId: string | null;
    nodeId: string;
  }) => void;
  onJumpToMessage: (conversationId: string, messageId: string) => void;
  onManageShare?: (node: FileNode) => void;
}

function formatConversationLabel(title?: string | null, kind?: string | null): string {
  const cleanTitle = title?.trim();
  if (kind === 'direct') {
    return cleanTitle ? `与 ${cleanTitle} 的私聊` : '私聊会话';
  }
  if (kind === 'project') {
    return cleanTitle ? `项目群「${cleanTitle}」` : '项目群聊';
  }
  return cleanTitle ? `群聊「${cleanTitle}」` : '群聊会话';
}

export function FileSourcesDialog({
  node,
  onClose,
  onOpenLocation,
  onJumpToMessage,
  onManageShare,
}: FileSourcesDialogProps) {
  const [data, setData] = useState<FileNodeSources | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    (signal: AbortSignal) => {
      setLoading(true);
      setError(null);
      void fetchNodeSources(node.id, signal)
        .then((res) => {
          if (!signal.aborted) setData(res);
        })
        .catch((err: unknown) => {
          if (!signal.aborted) {
            setError(err instanceof Error ? err.message : '无法加载文件来源与位置');
          }
        })
        .finally(() => {
          if (!signal.aborted) setLoading(false);
        });
    },
    [node.id]
  );

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const ownerName = formatUserDisplayName(
    data?.node.ownerDisplayName ?? node.ownerDisplayName,
    data?.node.ownerLogin ?? node.ownerLogin
  );

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="sm:max-w-xl" data-testid="file-sources-dialog">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MapPin className="size-4 text-primary" aria-hidden="true" />
            <span className="truncate">来源与位置「{node.name}」</span>
          </DialogTitle>
          <DialogDescription>
            查看该文件的存储路径、共享记录与聊天出处，并可直接追溯跳转到对应位置。
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-border bg-surface-secondary/50 px-3 py-2 text-caption text-muted-foreground">
          <span>所有者：<strong className="font-medium text-foreground">{ownerName}</strong></span>
          {node.kind === 'file' && (
            <>
              <span className="tabular">大小：{formatBytes(data?.node.sizeBytes ?? node.sizeBytes)}</span>
              <span className="tabular">版本：V{data?.node.version ?? node.version}</span>
            </>
          )}
        </div>

        {loading ? (
          <div role="status" aria-busy="true" className="space-y-3 py-2">
            <Skeleton className="h-4 w-32 rounded" />
            <Skeleton className="h-14 w-full rounded-lg" />
            <Skeleton className="h-4 w-36 rounded" />
            <Skeleton className="h-16 w-full rounded-lg" />
          </div>
        ) : error ? (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-danger/30 bg-danger-soft/40 px-3 py-2.5 text-control text-danger">
            <span>{error}</span>
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => load(new AbortController().signal)}
            >
              <RefreshCw className="size-3" />
              重试
            </Button>
          </div>
        ) : data ? (
          <ScrollArea className="max-h-[60vh] pe-2">
            <div className="space-y-4">
              <section className="space-y-2">
                <h3 className="text-caption font-medium text-muted-foreground">
                  文件所在位置（{data.locations.length}）
                </h3>
                {data.locations.length === 0 ? (
                  <p className="text-caption text-muted-foreground">暂无可浏览的目录位置。</p>
                ) : (
                  <ul className="space-y-2" data-testid="file-sources-locations">
                    {data.locations.map((loc) => (
                      <li
                        key={loc.nodeId}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2.5"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5 text-control font-medium">
                            <FolderOpen className="size-4 shrink-0 text-primary" aria-hidden="true" />
                            <span>{loc.locationName}</span>
                            {loc.locationCategory === 'chat' && (
                              <ToneBadge tone="neutral">通讯附件区</ToneBadge>
                            )}
                          </div>
                          <p className="break-all text-caption text-muted-foreground">
                            {loc.virtualPath} · 所有者 {formatUserDisplayName(loc.ownerDisplayName, loc.ownerLogin)}
                          </p>
                        </div>
                        {loc.canBrowseLocation ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            data-testid={`source-open-location-${loc.nodeId}`}
                            onClick={() => {
                              onOpenLocation({
                                locationId: loc.locationId,
                                parentId: loc.parentId,
                                nodeId: loc.nodeId,
                              });
                              onClose();
                            }}
                          >
                            <FolderOpen className="size-3.5" />
                            打开所在目录
                          </Button>
                        ) : (
                          <ToneBadge tone="neutral">仅授权访问</ToneBadge>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="space-y-2 border-t border-border pt-3">
                <h3 className="text-caption font-medium text-muted-foreground">
                  共享与传播来源（{data.shares.length}）
                </h3>
                {data.shares.length === 0 ? (
                  <p className="text-caption text-muted-foreground">
                    该文件暂无共享或聊天传播记录。
                  </p>
                ) : (
                  <ul className="space-y-2" data-testid="file-sources-shares">
                    {data.shares.map((share) => {
                      const granterName = formatUserDisplayName(
                        share.grantedByDisplayName,
                        share.grantedByLogin
                      );
                      const isSent = share.direction === 'sent';
                      const channelName =
                        share.sourceType === 'message'
                          ? formatConversationLabel(share.conversationTitle, share.conversationKind)
                          : share.sourceType === 'share'
                            ? isSent
                              ? `共享给 ${share.subjectLabel}`
                              : `由 ${granterName} 直接共享`
                            : `${formatGrantSourceLabel(share.sourceType) ?? '业务协作'} · ${share.subjectLabel}`;
                      const detailText =
                        share.sourceType === 'message'
                          ? `${isSent ? '我发送于会话' : `由 ${granterName} 发送`} · ${new Date(share.grantedAt).toLocaleString('zh-CN')}`
                          : `${isSent ? '由我发起' : `由 ${granterName} 授予`} · ${new Date(share.grantedAt).toLocaleString('zh-CN')}`;

                      return (
                        <li
                          key={share.grantId}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2.5"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <ToneBadge tone={isSent ? 'info' : 'brand'}>
                                {isSent ? '我共享的' : '他人共享'}
                              </ToneBadge>
                              <ToneBadge tone="neutral">
                                {formatGrantSourceLabel(share.sourceType) ?? '共享'}
                              </ToneBadge>
                              {share.accessTier !== 'full' && (
                                <ToneBadge tone="warning">
                                  {formatAccessTierLabel(share.accessTier)}
                                </ToneBadge>
                              )}
                              {share.versionNumber && (
                                <ToneBadge tone="neutral">固定 V{share.versionNumber}</ToneBadge>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 text-control font-medium text-foreground">
                              {share.sourceType === 'message' ? (
                                <MessageSquare className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                              ) : (
                                <Share2 className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                              )}
                              <span className="truncate">{channelName}</span>
                            </div>
                            <p className="text-caption text-muted-foreground tabular">
                              {detailText}
                              {share.expiresAt
                                ? ` · 到期 ${new Date(share.expiresAt).toLocaleDateString('zh-CN')}`
                                : ''}
                            </p>
                          </div>
                          {share.canJumpToMessage && share.conversationId && (
                            <Button
                              type="button"
                              variant="outline"
                              size="xs"
                              data-testid={`source-jump-message-${share.grantId}`}
                              onClick={() => {
                                onJumpToMessage(share.conversationId!, share.sourceId);
                                onClose();
                              }}
                            >
                              <ArrowUpRight className="size-3.5" />
                              跳转至聊天消息
                            </Button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>
          </ScrollArea>
        ) : null}

        <DialogFooter>
          {onManageShare && node.capabilities.includes('share') && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                onClose();
                onManageShare(node);
              }}
            >
              <Share2 className="size-4" />
              管理共享…
            </Button>
          )}
          <Button type="button" onClick={onClose}>
            关闭
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
