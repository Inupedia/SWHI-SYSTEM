import React, { useEffect, useState } from 'react';
import type { ConversationSummary, GlobalMessageSearchHit } from '@swhi/system-contracts';
import {
  cn,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Kbd,
  ScrollArea,
  SearchInput,
  ToneBadge,
} from '@swhi/system-ui';
import { renderTextWithThemedEmojis } from '@swhi/system-ui/themed-emoji';
import { Paperclip, Search } from '@swhi/system-ui/icons';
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
  onOpenChange: (open: boolean) => void;
  activeConversation: ConversationSummary | null;
  onSelectHit: (hit: GlobalMessageSearchHit) => void;
}

export function GlobalSearchDialog({
  open,
  onOpenChange,
  activeConversation,
  onSelectHit,
}: GlobalSearchDialogProps) {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<'all' | 'current'>('all');
  const [onlyWithAttachments, setOnlyWithAttachments] = useState(false);
  const [hits, setHits] = useState<GlobalMessageSearchHit[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
    if (!activeConversation && scope === 'current') {
      setScope('all');
    }
  }, [activeConversation, open, scope]);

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
  }, [activeConversation, onlyWithAttachments, open, query, scope]);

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
        className="max-w-xl gap-0 overflow-hidden p-0"
        onKeyDown={handleKeyDown}
      >
        <DialogHeader className="border-b border-border px-5 pb-3 pt-4">
          <DialogTitle className="flex items-center gap-2 text-section-title">
            <Search className="size-4 text-primary" />
            <span>全局消息检索</span>
          </DialogTitle>
          <DialogDescription className="text-caption">
            按成员权限与入群可见范围检索全部会话中的历史消息、发言人与附件记录
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2.5 border-b border-border bg-muted/25 px-5 py-3">
          <SearchInput
            autoFocus
            size="sm"
            value={query}
            onChange={setQuery}
            onClear={() => setQuery('')}
            placeholder="输入关键词、发言人或会话名称..."
            aria-label="全局消息搜索关键词"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-ui-surface="custom-trigger"
                aria-pressed={scope === 'all'}
                onClick={() => setScope('all')}
                className={cn(
                  'rounded-md px-2.5 py-1 text-caption font-medium transition-colors',
                  scope === 'all'
                    ? 'bg-primary/14 text-primary dark:text-blue-200'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                )}
              >
                全部会话
              </button>
              {activeConversation ? (
                <button
                  type="button"
                  data-ui-surface="custom-trigger"
                  aria-pressed={scope === 'current'}
                  onClick={() => setScope('current')}
                  className={cn(
                    'max-w-44 truncate rounded-md px-2.5 py-1 text-caption font-medium transition-colors',
                    scope === 'current'
                      ? 'bg-primary/14 text-primary dark:text-blue-200'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                  )}
                >
                  仅「{activeConversation.title}」
                </button>
              ) : null}
            </div>

            <button
              type="button"
              data-ui-surface="custom-trigger"
              aria-pressed={onlyWithAttachments}
              onClick={() => setOnlyWithAttachments((v) => !v)}
              className={cn(
                'inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-caption font-medium transition-colors',
                onlyWithAttachments
                  ? 'bg-primary/14 text-primary dark:text-blue-200'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              )}
            >
              <Paperclip className="size-3.5" />
              <span>仅含附件</span>
            </button>
          </div>
        </div>

        <ScrollArea className="max-h-[380px] px-3 py-2">
          {!query.trim() ? (
            <div className="py-12 text-center text-supporting text-muted-foreground">
              输入关键词即可跨会话定位历史消息
            </div>
          ) : loading ? (
            <div className="py-12 text-center text-supporting text-muted-foreground">
              正在检索...
            </div>
          ) : error ? (
            <div className="py-10 text-center text-supporting text-destructive">{error}</div>
          ) : hits.length === 0 ? (
            <div className="py-12 text-center text-supporting text-muted-foreground">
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
        </ScrollArea>

        <div className="flex items-center justify-between border-t border-border bg-muted/20 px-5 py-2 text-caption text-muted-foreground">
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
