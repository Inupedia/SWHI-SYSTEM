import { useCallback, useEffect, useRef, useState } from 'react';
import type { FileListResponse, FileNode } from '@swhi/system-contracts';
import { fetchNodes, type ListNodesParams } from '../../api';
import { DirectoryListingCache } from './directoryCache';

interface DirectoryState extends FileListResponse {
  key: string;
  owner: string;
  firstPage: number;
  lastPage: number;
  cursorMode: boolean;
  nextCursor: string | null;
  loadedBatches: number;
}

const selectionPageConcurrency = 4;
const maxCursorRefreshBatches = 3;
const SKELETON_DELAY_MS = 160;

export function mergeUniqueNodes(
  existing: ReadonlyArray<FileNode>,
  incoming: ReadonlyArray<FileNode>,
  position: 'append' | 'prepend' = 'append'
): FileNode[] {
  const combined =
    position === 'prepend' ? [...incoming, ...existing] : [...existing, ...incoming];
  const byId = new Map<string, FileNode>();
  for (const item of combined) {
    byId.set(item.id, item);
  }
  return [...byId.values()];
}

export function useDirectoryListing(
  query: ListNodesParams | null,
  ownerKey?: string | null
) {
  const owner = ownerKey ?? '';
  const key = query ? JSON.stringify({ owner, query }) : '';
  const cacheRef = useRef<DirectoryListingCache<DirectoryState>>(new DirectoryListingCache());
  cacheRef.current.syncOwner(owner || null);
  const [state, setState] = useState<DirectoryState>();
  const stateRef = useRef<DirectoryState | undefined>(state);
  stateRef.current = state;
  const [skeletonKey, setSkeletonKey] = useState<string>('');
  const [activity, setActivity] = useState<{
    key: string;
    loading: boolean;
    loadingMore: boolean;
    error: string | null;
  }>();
  const current = useRef<{ generation: number; controller?: AbortController }>({ generation: 0 });
  const committedKey = useRef(key);
  const collection = useRef<AbortController | null>(null);

  const commitState = useCallback(
    (updater: (previous: DirectoryState | undefined) => DirectoryState) => {
      setState((previous) => {
        const next = updater(previous);
        cacheRef.current.set(next.owner || null, next.key, next);
        return next;
      });
    },
    []
  );

  const parseQuery = (serialized: string): ListNodesParams =>
    (JSON.parse(serialized) as { query: ListNodesParams }).query;

  const loadOffset = useCallback(
    async (page: number, mode: 'reset' | 'previous' | 'next', focus?: string | true) => {
      if (!key || committedKey.current !== key) return;
      if (mode !== 'reset' && current.current.controller) return;
      current.current.controller?.abort();
      const controller = new AbortController();
      const generation = current.current.generation + 1;
      current.current = { generation, controller };
      const isCurrent = () =>
        current.current.generation === generation &&
        !controller.signal.aborted &&
        committedKey.current === key;

      setActivity({ key, loading: true, loadingMore: mode !== 'reset', error: null });

      try {
        const params = parseQuery(key);
        const result = await fetchNodes(
          {
            ...params,
            cursor: undefined,
            limit: undefined,
            page,
            focusId: focus === true ? params.focusId : focus,
          },
          controller.signal
        );
        if (!isCurrent()) return;
        commitState((previous) => {
          if (mode === 'reset' || previous?.key !== key) {
            return {
              ...result,
              key,
              owner,
              firstPage: result.page,
              lastPage: result.page,
              cursorMode: false,
              nextCursor: result.nextCursor ?? null,
              loadedBatches: 1,
            };
          }
          return {
            ...result,
            key,
            owner,
            firstPage: Math.min(previous.firstPage, result.page),
            lastPage: Math.max(previous.lastPage, result.page),
            cursorMode: false,
            nextCursor: result.nextCursor ?? null,
            loadedBatches: previous.loadedBatches + 1,
            items: mergeUniqueNodes(
              previous.items,
              result.items,
              mode === 'previous' ? 'prepend' : 'append'
            ),
          };
        });
        setActivity({ key, loading: false, loadingMore: false, error: null });
      } catch (err) {
        if (isCurrent()) {
          setActivity({
            key,
            loading: false,
            loadingMore: false,
            error: err instanceof Error ? err.message : '加载目录失败',
          });
        }
      } finally {
        if (isCurrent()) current.current = { generation };
      }
    },
    [key]
  );

  const loadCursor = useCallback(
    async (mode: 'reset' | 'next', cursor?: string) => {
      if (!key || committedKey.current !== key) return;
      if (mode === 'next' && (!cursor || current.current.controller)) return;
      current.current.controller?.abort();
      const controller = new AbortController();
      const generation = current.current.generation + 1;
      current.current = { generation, controller };
      const isCurrent = () =>
        current.current.generation === generation &&
        !controller.signal.aborted &&
        committedKey.current === key;

      setActivity({ key, loading: true, loadingMore: mode === 'next', error: null });

      try {
        const params = parseQuery(key);
        const result = await fetchNodes(
          {
            ...params,
            limit: params.limit ?? 100,
            cursor: mode === 'next' ? cursor : undefined,
          },
          controller.signal
        );
        if (!isCurrent()) return;
        commitState((previous) => {
          if (mode === 'reset' || previous?.key !== key) {
            return {
              ...result,
              key,
              owner,
              firstPage: 1,
              lastPage: 1,
              cursorMode: true,
              nextCursor: result.nextCursor ?? null,
              loadedBatches: 1,
            };
          }
          return {
            ...result,
            key,
            owner,
            firstPage: 1,
            lastPage: 1,
            cursorMode: true,
            nextCursor: result.nextCursor ?? null,
            loadedBatches: previous.loadedBatches + 1,
            items: mergeUniqueNodes(previous.items, result.items, 'append'),
          };
        });
        setActivity({ key, loading: false, loadingMore: false, error: null });
      } catch (err) {
        if (isCurrent()) {
          setActivity({
            key,
            loading: false,
            loadingMore: false,
            error: err instanceof Error ? err.message : '加载目录失败',
          });
        }
      } finally {
        if (isCurrent()) current.current = { generation };
      }
    },
    [key]
  );

  useEffect(() => {
    committedKey.current = key;
    if (!key) {
      current.current.controller?.abort();
      collection.current?.abort();
      current.current = { generation: current.current.generation + 1 };
      setState(undefined);
      setActivity(undefined);
      return;
    }
    const params = parseQuery(key);
    if (params.limit !== undefined) {
      void loadCursor('reset');
    } else {
      void loadOffset(1, 'reset', true);
    }
    return () => {
      committedKey.current = '';
      current.current.controller?.abort();
      collection.current?.abort();
      current.current = { generation: current.current.generation + 1 };
    };
  }, [key, loadCursor, loadOffset]);

  // Delay skeleton reveal on uncached navigations so fast responses swap seamlessly in-place.
  useEffect(() => {
    setSkeletonKey('');
    if (!key) return;
    if (stateRef.current?.key === key || cacheRef.current.get(owner || null, key)) return;
    const timer = window.setTimeout(() => setSkeletonKey(key), SKELETON_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [key, owner]);

  const collectAll = useCallback(async () => {
    if (!key || committedKey.current !== key) return [];
    collection.current?.abort();
    const controller = new AbortController();
    collection.current = controller;
    const params = parseQuery(key);
    try {
      if (params.limit !== undefined) {
        const items: FileNode[] = [];
        let cursor: string | undefined;
        for (;;) {
          const batch = await fetchNodes(
            { ...params, focusId: undefined, limit: 200, cursor },
            controller.signal
          );
          items.push(...batch.items);
          if (!batch.nextCursor) break;
          cursor = batch.nextCursor;
        }
        controller.signal.throwIfAborted();
        return mergeUniqueNodes([], items);
      }

      const request = { ...params, focusId: undefined, pageSize: 200 };
      const first = await fetchNodes({ ...request, page: 1 }, controller.signal);
      const items = [...first.items];
      const lastPage = Math.ceil(first.total / first.pageSize);
      for (let start = 2; start <= lastPage; start += selectionPageConcurrency) {
        const batchSize = Math.min(selectionPageConcurrency, lastPage - start + 1);
        const pages = await Promise.all(
          Array.from({ length: batchSize }, (_, index) =>
            fetchNodes({ ...request, page: start + index }, controller.signal)
          )
        );
        for (const page of pages) items.push(...page.items);
      }
      controller.signal.throwIfAborted();
      return mergeUniqueNodes([], items);
    } finally {
      controller.abort();
      if (collection.current === controller) collection.current = null;
    }
  }, [key]);

  const findAdjacentImage = useCallback(
    async (id: string, direction: -1 | 1, signal: AbortSignal) => {
      if (!key || committedKey.current !== key) return null;
      const params = parseQuery(key);
      const result = await fetchNodes(
        {
          ...params,
          cursor: undefined,
          limit: undefined,
          page: 1,
          pageSize: params.pageSize ?? 80,
          focusId: id,
          imageStep: direction === 1 ? 'next' : 'previous',
        },
        signal
      );
      signal.throwIfAborted();
      if (committedKey.current !== key) return null;
      return (
        result.items.find(
          (node) => node.id === result.adjacentImageId && node.capabilities.includes('preview')
        ) ?? null
      );
    },
    [key]
  );

  const refresh = useCallback(async () => {
    const existing = stateRef.current;
    if (!key || committedKey.current !== key) return;
    const params = parseQuery(key);

    if (params.limit !== undefined) {
      if (!existing || existing.key !== key || existing.loadedBatches <= 1) {
        await loadCursor('reset');
        return;
      }
      current.current.controller?.abort();
      const controller = new AbortController();
      const generation = current.current.generation + 1;
      current.current = { generation, controller };
      const isCurrent = () =>
        current.current.generation === generation &&
        !controller.signal.aborted &&
        committedKey.current === key;

      setActivity({ key, loading: true, loadingMore: false, error: null });
      try {
        const targetBatches = Math.min(existing.loadedBatches, maxCursorRefreshBatches);
        let cursor: string | undefined;
        let lastResult: FileListResponse | null = null;
        let combined: FileNode[] = [];
        let fetchedBatches = 0;

        for (let b = 0; b < targetBatches; b += 1) {
          const res = await fetchNodes(
            { ...params, limit: params.limit, cursor },
            controller.signal
          );
          if (!isCurrent()) return;
          lastResult = res;
          combined = mergeUniqueNodes(combined, res.items, 'append');
          fetchedBatches += 1;
          if (!res.nextCursor) break;
          cursor = res.nextCursor;
        }
        if (!isCurrent() || !lastResult) return;
        commitState(() => ({
          ...lastResult,
          key,
          owner,
          firstPage: 1,
          lastPage: 1,
          cursorMode: true,
          nextCursor: lastResult.nextCursor ?? null,
          loadedBatches: fetchedBatches,
          items: combined,
        }));
        setActivity({ key, loading: false, loadingMore: false, error: null });
      } catch (err) {
        if (isCurrent()) {
          setActivity({
            key,
            loading: false,
            loadingMore: false,
            error: err instanceof Error ? err.message : '加载目录失败',
          });
        }
      } finally {
        if (isCurrent()) current.current = { generation };
      }
      return;
    }

    if (!existing || existing.key !== key || (existing.firstPage === 1 && existing.lastPage === 1)) {
      await loadOffset(1, 'reset', true);
      return;
    }
    current.current.controller?.abort();
    const controller = new AbortController();
    const generation = current.current.generation + 1;
    current.current = { generation, controller };
    const isCurrent = () =>
      current.current.generation === generation &&
      !controller.signal.aborted &&
      committedKey.current === key;
    setActivity({ key, loading: true, loadingMore: false, error: null });
    try {
      const pagesToFetch: number[] = [];
      for (let p = existing.firstPage; p <= existing.lastPage; p += 1) pagesToFetch.push(p);
      const fetched: FileListResponse[] = [];
      for (let i = 0; i < pagesToFetch.length; i += selectionPageConcurrency) {
        const batch = pagesToFetch.slice(i, i + selectionPageConcurrency);
        const results = await Promise.all(
          batch.map((page) => fetchNodes({ ...params, page, focusId: undefined }, controller.signal))
        );
        fetched.push(...results);
      }
      if (!isCurrent()) return;
      const firstResult = fetched[0];
      const lastResult = fetched.at(-1);
      if (!firstResult || !lastResult) {
        setActivity({ key, loading: false, loadingMore: false, error: null });
        return;
      }
      const combined = fetched.flatMap((res) => res.items);
      const totalPages = Math.max(1, Math.ceil(lastResult.total / lastResult.pageSize));
      const clampedFirst = Math.min(existing.firstPage, totalPages);
      const clampedLast = Math.min(existing.lastPage, totalPages);
      commitState(() => ({
        ...lastResult,
        key,
        owner,
        firstPage: clampedFirst,
        lastPage: clampedLast,
        cursorMode: false,
        nextCursor: lastResult.nextCursor ?? null,
        loadedBatches: fetched.length,
        items: mergeUniqueNodes([], combined),
      }));
      setActivity({ key, loading: false, loadingMore: false, error: null });
    } catch (err) {
      if (isCurrent()) {
        setActivity({
          key,
          loading: false,
          loadingMore: false,
          error: err instanceof Error ? err.message : '加载目录失败',
        });
      }
    } finally {
      if (isCurrent()) current.current = { generation };
    }
  }, [key, loadCursor, loadOffset]);

  const exactListing = state?.key === key ? state : undefined;
  const cachedListing = !exactListing && key ? cacheRef.current.get(owner || null, key) : undefined;
  const error = activity?.key === key ? activity.error : null;
  const loading = Boolean(key) && (activity?.key !== key || activity.loading);
  const keepPrevious =
    !exactListing &&
    !cachedListing &&
    !error &&
    Boolean(key) &&
    skeletonKey !== key &&
    state?.owner === owner;
  const listing = exactListing ?? cachedListing ?? (keepPrevious ? state : undefined);
  const paginationListing = exactListing ?? cachedListing;
  const loadPrevious =
    paginationListing && !paginationListing.cursorMode && paginationListing.firstPage > 1
      ? () => loadOffset(paginationListing.firstPage - 1, 'previous')
      : undefined;
  const loadNext = paginationListing
    ? paginationListing.cursorMode
      ? paginationListing.nextCursor
        ? () => loadCursor('next', paginationListing.nextCursor!)
        : undefined
      : paginationListing.lastPage * paginationListing.pageSize < paginationListing.total
        ? () => loadOffset(paginationListing.lastPage + 1, 'next')
        : undefined
    : undefined;

  return {
    listing,
    collectAll,
    findAdjacentImage,
    loading,
    showSkeleton: Boolean(key) && !listing && loading && !error && skeletonKey === key,
    loadingMore: Boolean(key) && activity?.key === key && activity.loadingMore,
    hasMore: Boolean(loadNext),
    error,
    refresh,
    focusNode: useCallback((id: string) => loadOffset(1, 'reset', id), [loadOffset]),
    loadPrevious,
    loadNext,
  };
}
