import { useCallback, useEffect, useRef, useState } from 'react';
import type { FileListResponse, FileNode } from '@swhi/system-contracts';
import { fetchNodes, type ListNodesParams } from '../../api';

interface DirectoryState extends FileListResponse {
  key: string;
  firstPage: number;
  lastPage: number;
  cursorMode: boolean;
  nextCursor: string | null;
  loadedBatches: number;
}

const selectionPageConcurrency = 4;
const maxCursorRefreshBatches = 3;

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
  const key = query ? JSON.stringify({ owner: ownerKey ?? '', query }) : '';
  const [state, setState] = useState<DirectoryState>();
  const stateRef = useRef<DirectoryState | undefined>(state);
  stateRef.current = state;
  const [activity, setActivity] = useState<{
    key: string;
    loading: boolean;
    loadingMore: boolean;
    error: string | null;
  }>();
  const current = useRef<{ generation: number; controller?: AbortController }>({ generation: 0 });
  const committedKey = useRef(key);
  const collection = useRef<AbortController | null>(null);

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
        setState((previous) => {
          if (mode === 'reset' || previous?.key !== key) {
            return {
              ...result,
              key,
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
        setState((previous) => {
          if (mode === 'reset' || previous?.key !== key) {
            return {
              ...result,
              key,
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
        setState({
          ...lastResult,
          key,
          firstPage: 1,
          lastPage: 1,
          cursorMode: true,
          nextCursor: lastResult.nextCursor ?? null,
          loadedBatches: fetchedBatches,
          items: combined,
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
      setState({
        ...lastResult,
        key,
        firstPage: clampedFirst,
        lastPage: clampedLast,
        cursorMode: false,
        nextCursor: lastResult.nextCursor ?? null,
        loadedBatches: fetched.length,
        items: mergeUniqueNodes([], combined),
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
  }, [key, loadCursor, loadOffset]);

  const listing = state?.key === key ? state : undefined;
  const loadPrevious =
    listing && !listing.cursorMode && listing.firstPage > 1
      ? () => loadOffset(listing.firstPage - 1, 'previous')
      : undefined;
  const loadNext = listing
    ? listing.cursorMode
      ? listing.nextCursor
        ? () => loadCursor('next', listing.nextCursor!)
        : undefined
      : listing.lastPage * listing.pageSize < listing.total
        ? () => loadOffset(listing.lastPage + 1, 'next')
        : undefined
    : undefined;

  return {
    listing,
    collectAll,
    findAdjacentImage,
    loading: Boolean(key) && (activity?.key !== key || activity.loading),
    loadingMore: Boolean(key) && activity?.key === key && activity.loadingMore,
    hasMore: Boolean(loadNext),
    error: activity?.key === key ? activity.error : null,
    refresh,
    focusNode: useCallback((id: string) => loadOffset(1, 'reset', id), [loadOffset]),
    loadPrevious,
    loadNext,
  };
}
