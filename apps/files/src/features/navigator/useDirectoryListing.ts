import { useCallback, useEffect, useRef, useState } from 'react';
import type { FileListResponse } from '@swhi/system-contracts';
import { fetchNodes, type ListNodesParams } from '../../api';

interface DirectoryState extends FileListResponse {
  key: string;
  firstPage: number;
  lastPage: number;
}

const selectionPageConcurrency = 4;

export function useDirectoryListing(query: ListNodesParams | null) {
  const key = query ? JSON.stringify(query) : '';
  const [state, setState] = useState<DirectoryState>();
  const stateRef = useRef<DirectoryState | undefined>(state);
  stateRef.current = state;
  const [activity, setActivity] = useState<{ key: string; loading: boolean; error: string | null }>();
  const current = useRef<{ generation: number; controller?: AbortController }>({ generation: 0 });
  const committedKey = useRef(key);
  const collection = useRef<AbortController | null>(null);

  const load = useCallback(async (
    page: number, mode: 'reset' | 'previous' | 'next', focus?: string | true
  ) => {
    if (!key || committedKey.current !== key) return;
    if (mode !== 'reset' && current.current.controller) return;
    current.current.controller?.abort();
    const controller = new AbortController();
    const generation = current.current.generation + 1;
    current.current = { generation, controller };
    const isCurrent = () => current.current.generation === generation && !controller.signal.aborted;
    setActivity({ key, loading: true, error: null });

    try {
      const params = JSON.parse(key) as ListNodesParams;
      const result = await fetchNodes({ ...params, page, focusId: focus === true ? params.focusId : focus }, controller.signal);
      if (!isCurrent()) return;
      setState((previous) => {
        if (mode === 'reset' || previous?.key !== key) {
          return { ...result, key, firstPage: result.page, lastPage: result.page };
        }
        const combined = mode === 'previous'
          ? [...result.items, ...previous.items]
          : [...previous.items, ...result.items];
        return {
          ...result,
          key,
          firstPage: Math.min(previous.firstPage, result.page),
          lastPage: Math.max(previous.lastPage, result.page),
          items: [...new Map(combined.map((item) => [item.id, item])).values()],
        };
      });
      setActivity({ key, loading: false, error: null });
    } catch (err) {
      if (isCurrent()) {
        setActivity({ key, loading: false, error: err instanceof Error ? err.message : '加载目录失败' });
      }
    } finally {
      if (isCurrent()) current.current = { generation };
    }
  }, [key]);

  useEffect(() => {
    committedKey.current = key;
    if (!key) {
      setState(undefined);
      setActivity(undefined);
      return;
    }
    void load(1, 'reset', true);
    return () => {
      committedKey.current = '';
      current.current.controller?.abort();
      collection.current?.abort();
      current.current = { generation: current.current.generation + 1 };
    };
  }, [key, load]);

  const collectAll = useCallback(async () => {
    if (!key || committedKey.current !== key) return [];
    collection.current?.abort();
    const controller = new AbortController();
    collection.current = controller;
    const params = JSON.parse(key) as ListNodesParams;
    const request = { ...params, focusId: undefined, pageSize: 200 };
    try {
      const first = await fetchNodes({ ...request, page: 1 }, controller.signal);
      const items = [...first.items];
      const lastPage = Math.ceil(first.total / first.pageSize);
      for (let start = 2; start <= lastPage; start += selectionPageConcurrency) {
        const batchSize = Math.min(selectionPageConcurrency, lastPage - start + 1);
        const pages = await Promise.all(Array.from({ length: batchSize }, (_, index) =>
          fetchNodes({ ...request, page: start + index }, controller.signal)
        ));
        for (const page of pages) items.push(...page.items);
      }
      controller.signal.throwIfAborted();
      return [...new Map(items.map((item) => [item.id, item])).values()];
    } finally {
      controller.abort();
      if (collection.current === controller) collection.current = null;
    }
  }, [key]);

  const findAdjacentImage = useCallback(async (id: string, direction: -1 | 1, signal: AbortSignal) => {
    if (!key || committedKey.current !== key) return null;
    const params = JSON.parse(key) as ListNodesParams;
    const result = await fetchNodes({
      ...params, focusId: id, imageStep: direction === 1 ? 'next' : 'previous',
    }, signal);
    signal.throwIfAborted();
    if (committedKey.current !== key) return null;
    return result.items.find((node) => node.id === result.adjacentImageId && node.capabilities.includes('preview')) ?? null;
  }, [key]);

  const refresh = useCallback(async () => {
    const existing = stateRef.current;
    if (!key || committedKey.current !== key) return;
    if (!existing || existing.key !== key || (existing.firstPage === 1 && existing.lastPage === 1)) {
      await load(1, 'reset', true);
      return;
    }
    current.current.controller?.abort();
    const controller = new AbortController();
    const generation = current.current.generation + 1;
    current.current = { generation, controller };
    const isCurrent = () => current.current.generation === generation && !controller.signal.aborted;
    setActivity({ key, loading: true, error: null });
    try {
      const params = JSON.parse(key) as ListNodesParams;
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
        setActivity({ key, loading: false, error: null });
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
        items: [...new Map(combined.map((item) => [item.id, item])).values()],
      });
      setActivity({ key, loading: false, error: null });
    } catch (err) {
      if (isCurrent()) {
        setActivity({ key, loading: false, error: err instanceof Error ? err.message : '加载目录失败' });
      }
    } finally {
      if (isCurrent()) current.current = { generation };
    }
  }, [key, load]);

  const listing = state?.key === key ? state : undefined;
  return {
    listing,
    collectAll,
    findAdjacentImage,
    loading: Boolean(key) && (activity?.key !== key || activity.loading),
    error: activity?.key === key ? activity.error : null,
    refresh,
    focusNode: useCallback((id: string) => load(1, 'reset', id), [load]),
    loadPrevious: listing && listing.firstPage > 1 ? () => load(listing.firstPage - 1, 'previous') : undefined,
    loadNext: listing && listing.lastPage * listing.pageSize < listing.total
      ? () => load(listing.lastPage + 1, 'next')
      : undefined,
  };
}
