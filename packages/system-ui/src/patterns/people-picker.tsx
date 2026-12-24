'use client';

import * as React from 'react';
import {
  parseUserAvatarSpec,
  type BusinessResourceSearchQuery,
  type BusinessResourceSearchResult,
  type ResolvedBusinessResource,
} from '@swhi/system-contracts';
import { AlertCircle, Check, RefreshCw, Search, Users, X } from 'lucide-react';

import { cn } from '../lib/cn';
import { Button } from '../ui/button';
import { ScrollArea } from '../ui/scroll-area';
import { Skeleton } from '../ui/skeleton';
import { UserAvatar } from '../ui/user-avatar';

export type PeoplePickerSearchFn = (
  query: BusinessResourceSearchQuery
) => Promise<BusinessResourceSearchResult | ResolvedBusinessResource[]>;

export interface PeoplePickerProps {
  /** Whether the picker is active/visible; triggers immediate initial load when true. */
  active?: boolean;
  /** Controlled selected people (when using built-in toggle selection). */
  selected?: readonly ResolvedBusinessResource[];
  /** Callback when selection changes (omit when rendering custom per-row actions). */
  onSelectedChange?: (next: ResolvedBusinessResource[]) => void;
  /** Async search callback returning either a full search result or resolved items array. */
  onSearch: PeoplePickerSearchFn;
  /** User IDs to filter out from candidates (e.g. current user or existing members). */
  excludeIds?: readonly string[];
  /** Maximum number of people selectable (1 for single-select). */
  maxSelection?: number;
  /** Maximum candidates requested per search (defaults to 50). */
  limit?: number;
  /** Optional custom placeholder when no chips are selected. */
  placeholder?: string;
  /** Optional compact placeholder when chips are already present. */
  selectedPlaceholder?: string;
  /** Optional custom empty message when query is empty. */
  emptyMessage?: string;
  /** Automatically focus the search input when active becomes true. */
  autoFocus?: boolean;
  /** Only query once the user enters text (useful for secondary invite inputs). */
  requireQuery?: boolean;
  /** Optional custom action on the right side of each row (replaces default checkmark toggle). */
  renderItemAction?: (user: ResolvedBusinessResource) => React.ReactNode;
  /** Extra classes for the outer wrapper. */
  className?: string;
  /** Extra classes for the top input bar container. */
  inputContainerClassName?: string;
  /** Extra classes for the scrollable list container (e.g. fixed dialog height). */
  listClassName?: string;
  /** Optional slot rendered between the token input bar and the hairline above the list. */
  headerSlot?: React.ReactNode;
  /** Show hairline divider between top input zone and list (default true). */
  showDivider?: boolean;
}

function normalizeSearchResponse(
  raw: BusinessResourceSearchResult | ResolvedBusinessResource[]
): BusinessResourceSearchResult {
  if (Array.isArray(raw)) {
    return { items: raw, total: raw.length };
  }
  return raw;
}

function PeopleSkeletonRows({ count = 5 }: { count?: number }) {
  return (
    <div
      data-slot="people-picker-loading"
      aria-busy="true"
      aria-label="正在加载人员列表"
      className="space-y-1 p-2"
    >
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="flex items-center gap-3 rounded-lg px-2.5 py-2">
          <Skeleton className="size-8 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-3 w-40 opacity-75" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Reusable async people selector built on InupediaOS tokens.
 *
 * Provides a unified token input (selected avatar chips + live search), explicit
 * loading skeletons, recoverable error state with retry, partial-degradation notice,
 * and keyboard navigation (ArrowUp / ArrowDown / Enter / Backspace).
 */
export function PeoplePicker({
  active = true,
  selected = [],
  onSelectedChange,
  onSearch,
  excludeIds,
  maxSelection,
  limit = 50,
  placeholder = '搜索姓名、部门或账号…',
  selectedPlaceholder = '继续搜索添加…',
  emptyMessage = '暂无可选人员',
  autoFocus = false,
  requireQuery = false,
  renderItemAction,
  className,
  inputContainerClassName,
  listClassName,
  headerSlot,
  showDivider = true,
}: PeoplePickerProps) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const onSearchRef = React.useRef(onSearch);
  onSearchRef.current = onSearch;

  const [query, setQuery] = React.useState('');
  const [candidates, setCandidates] = React.useState<ResolvedBusinessResource[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [partial, setPartial] = React.useState(false);
  const [retryNonce, setRetryNonce] = React.useState(0);
  const [highlightedIdx, setHighlightedIdx] = React.useState(0);
  const hasLoadedOnceRef = React.useRef(false);
  const requestSeqRef = React.useRef(0);
  const wasActiveRef = React.useRef(false);

  const excludeKey = excludeIds ? excludeIds.join('\0') : '';
  const excludeSet = React.useMemo(
    () => new Set(excludeKey ? excludeKey.split('\0') : []),
    [excludeKey]
  );

  React.useEffect(() => {
    if (!active) {
      wasActiveRef.current = false;
      hasLoadedOnceRef.current = false;
      setQuery('');
      setError(null);
      setPartial(false);
      setHighlightedIdx(0);
      return;
    }
    if (!wasActiveRef.current && autoFocus) {
      wasActiveRef.current = true;
      const frame = window.requestAnimationFrame(() => inputRef.current?.focus());
      return () => window.cancelAnimationFrame(frame);
    }
    wasActiveRef.current = true;
  }, [active, autoFocus]);

  React.useEffect(() => {
    if (!active) return;
    const trimmed = query.trim();
    if (requireQuery && !trimmed) {
      setCandidates([]);
      setLoading(false);
      setError(null);
      setPartial(false);
      return;
    }

    let cancelled = false;
    const reqId = ++requestSeqRef.current;
    const isInitialImmediate = !hasLoadedOnceRef.current && trimmed === '';
    setLoading(true);
    setError(null);

    const run = () => {
      void onSearchRef
        .current({
          query: trimmed,
          types: ['user'],
          limit,
        })
        .then((raw) => {
          if (cancelled || reqId !== requestSeqRef.current) return;
          const res = normalizeSearchResponse(raw);
          setCandidates(res.items);
          setPartial(Boolean(res.partial));
          hasLoadedOnceRef.current = true;
          setHighlightedIdx(0);
        })
        .catch((err: unknown) => {
          if (cancelled || reqId !== requestSeqRef.current) return;
          setCandidates([]);
          setPartial(false);
          setError(err instanceof Error && err.message ? err.message : '无法加载通讯录，请重试');
        })
        .finally(() => {
          if (!cancelled && reqId === requestSeqRef.current) {
            setLoading(false);
          }
        });
    };

    if (isInitialImmediate || retryNonce > 0) {
      run();
      return () => {
        cancelled = true;
      };
    }

    const timer = window.setTimeout(run, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [active, query, limit, requireQuery, retryNonce]);

  const visibleCandidates = React.useMemo(
    () => candidates.filter((u) => !excludeSet.has(u.ref.id)),
    [candidates, excludeSet]
  );

  const selectedIds = React.useMemo(() => new Set(selected.map((u) => u.ref.id)), [selected]);

  const toggleUser = React.useCallback(
    (user: ResolvedBusinessResource) => {
      if (!onSelectedChange) return;
      if (selectedIds.has(user.ref.id)) {
        onSelectedChange(selected.filter((u) => u.ref.id !== user.ref.id));
        return;
      }
      if (maxSelection === 1) {
        onSelectedChange([user]);
        return;
      }
      if (maxSelection !== undefined && selected.length >= maxSelection) return;
      onSelectedChange([...selected, user]);
    },
    [maxSelection, onSelectedChange, selected, selectedIds]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Backspace' && !query && selected.length > 0 && onSelectedChange) {
      e.preventDefault();
      onSelectedChange(selected.slice(0, -1));
      return;
    }
    if (visibleCandidates.length === 0 || !onSelectedChange) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIdx((idx) => (idx + 1) % visibleCandidates.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIdx((idx) => (idx - 1 + visibleCandidates.length) % visibleCandidates.length);
    } else if (e.key === 'Enter') {
      const target = visibleCandidates[highlightedIdx];
      if (target) {
        e.preventDefault();
        toggleUser(target);
      }
    }
  };

  const trimmedQuery = query.trim();
  const shouldRenderList = !requireQuery || Boolean(trimmedQuery);

  return (
    <div data-slot="people-picker" className={cn('flex min-h-0 flex-col', className)}>
      <div className={cn('space-y-2.5', inputContainerClassName)}>
        <div
          onClick={() => inputRef.current?.focus()}
          className="flex min-h-(--control-height) cursor-text flex-wrap items-center gap-1.5 rounded-md border border-input bg-card px-2.5 py-1.5 transition-[border-color,box-shadow] focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/15"
        >
          <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          {selected.map((u) => (
            <span
              key={u.ref.id}
              data-slot="people-picker-chip"
              className="inline-flex h-6 max-w-full items-center gap-1 rounded-full bg-secondary pl-1 pr-1.5 text-caption font-medium text-secondary-foreground"
            >
              <UserAvatar
                avatar={parseUserAvatarSpec(u.metadata?.avatar)}
                displayName={u.title}
                seed={u.ref.id || u.title}
                size="md"
                className="size-4.5"
                decorative
              />
              <span className="max-w-28 truncate">{u.title}</span>
              {onSelectedChange ? (
                <button
                  type="button"
                  aria-label={`移除 ${u.title}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleUser(u);
                  }}
                  className="inline-flex size-4 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted-foreground/20 hover:text-foreground"
                >
                  <X className="size-3" aria-hidden="true" />
                </button>
              ) : null}
            </span>
          ))}
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={selected.length > 0 ? selectedPlaceholder : placeholder}
            aria-label={placeholder}
            className="min-w-24 flex-1 bg-transparent py-0.5 text-control text-foreground outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:appearance-none"
          />
          {query ? (
            <button
              type="button"
              aria-label="清空搜索"
              onClick={(e) => {
                e.stopPropagation();
                setQuery('');
                inputRef.current?.focus();
              }}
              className="inline-flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </div>
        {headerSlot}
      </div>

      {shouldRenderList ? (
        <div
          className={cn(
            'flex min-h-0 flex-1 flex-col',
            showDivider && 'border-t border-border/75'
          )}
        >
          {partial && !error ? (
            <div className="bg-warning-soft/70 px-4 py-1.5 text-caption text-warning">
              部分目录服务暂不可用，结果可能不完整
            </div>
          ) : null}

          <ScrollArea className={cn('min-h-0 flex-1', listClassName)}>
            {loading && visibleCandidates.length === 0 ? (
              <PeopleSkeletonRows count={requireQuery ? 3 : 5} />
            ) : error ? (
              <div
                data-slot="people-picker-error"
                role="alert"
                className="flex flex-col items-center justify-center gap-2.5 px-4 py-10 text-center"
              >
                <AlertCircle className="size-6 text-destructive" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="text-control font-medium text-foreground">无法加载人员列表</p>
                  <p className="text-caption text-muted-foreground">{error}</p>
                </div>
                <Button
                  type="button"
                  size="md"
                  variant="outline"
                  onClick={() => setRetryNonce((n) => n + 1)}
                >
                  <RefreshCw className="mr-1.5 size-3.5" aria-hidden="true" />
                  重试
                </Button>
              </div>
            ) : visibleCandidates.length === 0 ? (
              <div
                data-slot="people-picker-empty"
                className="flex flex-col items-center justify-center gap-1.5 px-4 py-10 text-center text-supporting text-muted-foreground"
              >
                <Users className="size-6 opacity-45" aria-hidden="true" />
                <p>{trimmedQuery ? `未找到匹配「${trimmedQuery}」的人员` : emptyMessage}</p>
              </div>
            ) : (
              <div
                role="listbox"
                aria-label="可选人员"
                aria-multiselectable={maxSelection !== 1 || undefined}
                className="space-y-0.5 px-2.5 py-2"
              >
                {visibleCandidates.map((user, idx) => {
                  const picked = selectedIds.has(user.ref.id);
                  const highlighted = idx === highlightedIdx;
                  const metaDept =
                    typeof user.metadata?.departmentName === 'string'
                      ? user.metadata.departmentName
                      : null;
                  const metaHandle =
                    typeof user.metadata?.username === 'string' ? `@${user.metadata.username}` : null;
                  const secondary =
                    user.subtitle || [metaDept, metaHandle].filter(Boolean).join(' · ');

                  if (renderItemAction) {
                    return (
                      <div
                        key={user.ref.id}
                        role="option"
                        aria-selected={picked}
                        className="flex items-center justify-between gap-2.5 rounded-lg px-2.5 py-2 transition-colors hover:bg-muted/70"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <UserAvatar
                            avatar={parseUserAvatarSpec(user.metadata?.avatar)}
                            displayName={user.title}
                            seed={user.ref.id || user.title}
                            size="md"
                            toneClassName="bg-muted text-foreground/80"
                            decorative
                          />
                          <div className="min-w-0">
                            <p className="truncate text-control font-medium text-foreground">
                              {user.title}
                            </p>
                            {secondary ? (
                              <p className="truncate text-caption text-muted-foreground">
                                {secondary}
                              </p>
                            ) : null}
                          </div>
                        </div>
                        <div className="shrink-0">{renderItemAction(user)}</div>
                      </div>
                    );
                  }

                  return (
                    <button
                      key={user.ref.id}
                      type="button"
                      role="option"
                      aria-selected={picked}
                      onMouseMove={() => {
                        if (highlightedIdx !== idx) setHighlightedIdx(idx);
                      }}
                      onClick={() => toggleUser(user)}
                      className={cn(
                        'flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left transition-colors',
                        picked
                          ? 'bg-primary/10 text-foreground'
                          : highlighted
                            ? 'bg-muted/70 text-foreground'
                            : 'text-foreground'
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <UserAvatar
                          avatar={parseUserAvatarSpec(user.metadata?.avatar)}
                          displayName={user.title}
                          seed={user.ref.id || user.title}
                          size="md"
                          toneClassName="bg-muted text-foreground/80"
                          decorative
                        />
                        <div className="min-w-0">
                          <p className="truncate text-control font-medium text-foreground">
                            {user.title}
                          </p>
                          {secondary ? (
                            <p className="truncate text-caption text-muted-foreground">
                              {secondary}
                            </p>
                          ) : null}
                        </div>
                      </div>
                      <span
                        aria-hidden="true"
                        className={cn(
                          'flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors',
                          picked
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border bg-transparent'
                        )}
                      >
                        {picked ? <Check className="size-3" strokeWidth={2.5} /> : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </ScrollArea>
        </div>
      ) : null}
    </div>
  );
}
