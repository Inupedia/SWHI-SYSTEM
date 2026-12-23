import React, { useEffect, useState } from 'react';
import type { ConversationSummary, GlobalMessageSearchHit } from '@swhi/system-contracts';
import {
  Button,
  cn,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Kbd,
  ScrollArea,
  SearchInput,
  SegmentedControl,
  Skeleton,
  ToneBadge,
} from '@swhi/system-ui';
import { renderTextWithThemedEmojis } from '@swhi/system-ui/themed-emoji';
import { AlertCircle, Paperclip, RefreshCw, Search } from '@swhi/system-ui/icons';
import { searchGlobalMessages } from './api';
import { CONVERSATION_KIND_LABEL, formatRelativeChatTime } from './chat-format';

function HighlightedSnippet({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <>{renderTextWithThemedEmojis(text, { keyPrefix: 'gsearch-plain', size: 16 })}</>;
  const lower = text.toLowerCase();
  const qLower = q.toLowerCase();
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  let matchIdx = lower.indexOf(qLower, cursor);
  let key = 0;
  while (matchIdx !== -1 && key < 12) {
    if (matchIdx > cursor) {
      parts.push(
        <React.Fragment key={`pre-${key}`}>
          {renderTextWithThemedEmojis(text.slice(cursor, matchIdx), {
            keyPrefix: `gsearch-pre-${key}`,
            size: 16,
          })}
        </React.Fragment>
      );
    }
    parts.push(
      <mark
        key={`hit-${key}`}
        className="rounded bg-primary/18 px-0.5 font-medium text-foreground"
      >
        {renderTextWithThemedEmojis(text.slice(matchIdx, matchIdx + q.length), {
          keyPrefix: `gsearch-hit-${key}`,
          size: 16,
        })}
      </mark>
    );
    cursor = matchIdx + q.length;
    matchIdx = lower.indexOf(qLower, cursor);
    key += 1;
  }
  if (cursor < text.length) {
    parts.push(
      <React.Fragment key="tail">
        {renderTextWithThemedEmojis(text.slice(cursor), {
          keyPrefix: 'gsearch-tail',
          size: 16,
        })}
      </React.Fragment>
    );
  }
  return <>{parts}</>;
}

export interface GlobalSearchDialogProps {
  open: boolean;
  initialQuery?: string;
  onOpenChange: (open: boolean) => void;
  activeConversation: ConversationSummary | null;
  onSelectHit: (hit: GlobalMessageSearchHit) => void;
}

export function GlobalSearchDialog({
  open,
  initialQuery = '',
  onOpenChange,
  activeConversation,
  onSelectHit,
}: GlobalSearchDialogProps) {
  const [query, setQuery] = useState(initialQuery);
  const [scope, setScope] = useState<'all' | 'current'>('all');
  const [onlyWithAttachments, setOnlyWithAttachments] = useState(false);
  const [hits, setHits] = useState<GlobalMessageSearchHit[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const [selectedIdx, setSelectedIdx] = useState(0);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setHits([]);
      setHasMore(false);
      setError(null);
      setSelectedIdx(0);
      return;
    }
    if (initialQuery.trim()) {
      setQuery(initialQuery.trim());
    }
    if (!activeConversation && scope === 'current') {
      setScope('all');
    }
  }, [activeConversation, initialQuery, open, scope]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setHits([]);
      setHasMore(false);
      setError(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    const timer = window.setTimeout(() => {
      void searchGlobalMessages({
        q: trimmed,
        ...(scope === 'current' && activeConversation
          ? { conversationId: activeConversation.id }
          : {}),
        ...(onlyWithAttachments ? { onlyWithAttachments: true } : {}),
        limit: 30,
      })
        .then((res) => {
          if (cancelled) return;
          setHits(res.items);
          setHasMore(res.hasMore);
          setSelectedIdx(0);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setError(err instanceof Error ? err.message : '搜索失败，请稍后重试');
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeConversation, onlyWithAttachments, open, query, retryNonce, scope]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (hits.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIdx((i) => (i + 1) % hits.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIdx((i) => (i - 1 + hits.length) % hits.length);
    } else if (e.key === 'Enter') {
      const target = hits[selectedIdx];
      if (target) {
        e.preventDefault();
        onSelectHit(target);
        onOpenChange(false);
      }
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        scrollable={false}
        className="max-w-xl gap-0 p-0 sm:p-0"
        onKeyDown={handleKeyDown}
      >
        <DialogHeader className="px-5 pb-3 pt-5">
          <DialogTitle className="flex items-center gap-2">
            <Search className="size-4 text-primary" aria-hidden="true" />
            <span>搜索聊天记录</span>
          </DialogTitle>
          <DialogDescription className="sr-only">
            跨会话检索历史消息、发言人与附件记录
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2.5 px-5 pb-3.5">
          <SearchInput
            autoFocus
            size="default"
            value={query}
            onChange={setQuery}
            onClear={() => setQuery('')}
            placeholder="输入关键词、发言人或会话名称…"
            aria-label="全局消息搜索关键词"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            {activeConversation ? (
              <SegmentedControl<'all' | 'current'>
                size="xs"
                ariaLabel="搜索范围"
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
            ) : (
              <span className="text-caption text-muted-foreground">范围：全部可见会话</span>
            )}

            <Button
              type="button"
              size="xs"
              variant={onlyWithAttachments ? 'secondary' : 'outline'}
              aria-pressed={onlyWithAttachments}
              onClick={() => setOnlyWithAttachments((v) => !v)}
            >
              <Paperclip className="mr-1 size-3.5" aria-hidden="true" />
              仅含附件
            </Button>
          </div>
        </div>

        <ScrollArea className="h-[360px] max-h-[55dvh] border-t border-border/75">
          <div className="px-3 py-2.5">
            {!query.trim() ? (
              <div className="py-14 text-center text-supporting text-muted-foreground">
                输入关键词即可跨会话定位历史消息
              </div>
            ) : loading && hits.length === 0 ? (
              <div className="space-y-1.5 p-2">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div key={idx} className="space-y-1.5 rounded-lg px-3 py-2.5">
                    <Skeleton className="h-3.5 w-36" />
                    <Skeleton className="h-3 w-full opacity-75" />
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
            ) : hits.length === 0 ? (
              <div className="py-14 text-center text-supporting text-muted-foreground">
                未找到包含「{query.trim()}」的可见消息
              </div>
            ) : (
              <div className="space-y-1" role="listbox" aria-label="全局检索结果">
                {hits.map((hit, idx) => (
                  <button
                    key={hit.messageId}
                    type="button"
                    data-ui-surface="custom-trigger"
                    role="option"
                    aria-selected={idx === selectedIdx}
                    onMouseEnter={() => setSelectedIdx(idx)}
                    onClick={() => {
                      onSelectHit(hit);
                      onOpenChange(false);
                    }}
                    className={cn(
                      'flex w-full flex-col items-start gap-1 rounded-lg px-3 py-2.5 text-left transition-colors',
                      idx === selectedIdx ? 'bg-primary/10' : 'hover:bg-muted/70'
                    )}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate text-control font-semibold text-foreground">
                          {hit.conversationTitle}
                        </span>
                        <ToneBadge tone="neutral">
                          {CONVERSATION_KIND_LABEL[hit.conversationKind]}
                        </ToneBadge>
                        {hit.hasAttachments ? (
                          <Paperclip
                            aria-label="包含附件"
                            className="size-3.5 shrink-0 text-muted-foreground"
                          />
                        ) : null}
                      </div>
                      <span className="shrink-0 text-caption text-muted-foreground tabular">
                        {formatRelativeChatTime(hit.createdAt)}
                      </span>
                    </div>
                    <p className="line-clamp-2 w-full text-supporting text-foreground/90">
                      <span className="mr-1 font-medium text-muted-foreground">
                        {hit.senderDisplayName}：
                      </span>
                      <HighlightedSnippet
                        text={hit.body.replace(/\s+/g, ' ').trim() || '[文件/卡片消息]'}
                        query={query}
                      />
                    </p>
                  </button>
                ))}
                {hasMore ? (
                  <p className="py-2 text-center text-caption text-muted-foreground">
                    仅展示最新 30 条结果，请输入更精确的关键词缩小范围
                  </p>
                ) : null}
              </div>
            )}
          </div>
        </ScrollArea>

        <div className="flex items-center justify-between border-t border-border/75 bg-muted/20 px-5 py-2.5 text-caption text-muted-foreground">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <Kbd>↑</Kbd>
              <Kbd>↓</Kbd>
              <span>选择</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <Kbd>Enter</Kbd>
              <span>直达消息</span>
            </span>
          </div>
          <span className="inline-flex items-center gap-1">
            <Kbd>Esc</Kbd>
            <span>关闭</span>
          </span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
