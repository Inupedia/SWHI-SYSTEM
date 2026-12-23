// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FileListResponse, FileNode } from '@swhi/system-contracts';
import { SystemUIProvider } from '@swhi/system-ui';
import * as fileApi from '../api';
import { NodesBrowser } from '../features/browser/NodesBrowser';
import { mergeUniqueNodes, useDirectoryListing } from '../features/navigator/useDirectoryListing';
import {
  DEFAULT_FILE_EVENTS_DEBOUNCE_MS,
  parseNodeChangedEventData,
  shouldInvalidateForNodeEvent,
  useFileEvents,
} from '../features/navigator/useFileEvents';
import type { Directory } from '../features/navigator/useFilesNavigation';

beforeAll(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  if (typeof window.matchMedia !== 'function') {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }),
    });
  }
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

function makeNode(id: string, name = `${id}.pdf`): FileNode {
  return {
    id,
    locationId: 'space.personal',
    parentId: null,
    kind: 'file',
    name,
    virtualPath: `/${name}`,
    mimeType: 'application/pdf',
    extension: 'pdf',
    sizeBytes: 1024,
    sha256: null,
    etag: null,
    version: 1,
    tags: [],
    ownerLogin: 'alice',
    status: 'active',
    isFavorite: false,
    readOnly: false,
    canBrowseLocation: true,
    capabilities: ['open', 'preview', 'download'],
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-08T00:00:00Z',
    trashedAt: null,
    resourceRef: {
      resourceId: id,
      kind: 'file',
      appId: 'files.workspace',
      locationId: 'space.personal',
      name,
      route: `/location/space.personal?node=${id}`,
    },
  };
}

function makeListing(
  items: FileNode[],
  opts: Partial<FileListResponse> = {}
): FileListResponse {
  return {
    items,
    breadcrumbs: [{ id: null, name: '我的文件' }],
    total: opts.total ?? items.length,
    canCreate: true,
    page: opts.page ?? 1,
    pageSize: opts.pageSize ?? 100,
    nextCursor: opts.nextCursor ?? null,
    ...opts,
  };
}

async function flushMicrotasks(rounds = 6): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

class FakeEventSource {
  readonly url: string;
  closed = false;
  private listeners = new Map<string, Set<EventListener>>();

  constructor(url: string) {
    this.url = url;
  }

  addEventListener(type: string, listener: EventListener): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(listener);
  }

  removeEventListener(type: string, listener: EventListener): void {
    this.listeners.get(type)?.delete(listener);
  }

  emit(type: string, data?: unknown): void {
    if (this.closed) return;
    const event =
      data !== undefined
        ? new MessageEvent(type, { data: typeof data === 'string' ? data : JSON.stringify(data) })
        : new Event(type);
    for (const listener of [...(this.listeners.get(type) ?? [])]) {
      listener(event);
    }
  }

  close(): void {
    this.closed = true;
    this.listeners.clear();
  }
}

let mountedContainer: HTMLDivElement | null = null;
let mountedRoot: Root | null = null;

afterEach(() => {
  if (mountedRoot) {
    act(() => {
      mountedRoot!.unmount();
    });
    mountedRoot = null;
  }
  if (mountedContainer) {
    mountedContainer.remove();
    mountedContainer = null;
  }
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Files M3 — Keyset Cursor Pagination & In-Flight Abort/Deduplication', () => {
  it('merges incremental cursor batches deduplicated by node.id and discards stale cursors/requests on directory, sort, or account change', async () => {
    const requests: Array<{ params: fileApi.ListNodesParams; signal?: AbortSignal }> = [];
    let pendingSlowResolve: ((res: FileListResponse) => void) | null = null;

    vi.spyOn(fileApi, 'fetchNodes').mockImplementation((params, signal) => {
      requests.push({ params, signal });

      if (params.locationId === 'space.personal' && !params.cursor && !params.sort) {
        return Promise.resolve(
          makeListing([makeNode('n1'), makeNode('n2')], {
            total: 4,
            pageSize: 100,
            nextCursor: 'cursor-batch-2',
          })
        );
      }

      if (params.locationId === 'space.personal' && params.cursor === 'cursor-batch-2') {
        // Intentional duplicate 'n2' simulating concurrent insert shifting window
        return Promise.resolve(
          makeListing([makeNode('n2', 'n2-updated.pdf'), makeNode('n3'), makeNode('n4')], {
            total: 4,
            pageSize: 100,
            nextCursor: null,
          })
        );
      }

      if (params.locationId === 'space.personal' && params.sort === 'size') {
        return new Promise<FileListResponse>((resolve) => {
          pendingSlowResolve = resolve;
        });
      }

      if (params.locationId === 'space.project') {
        return Promise.resolve(
          makeListing([makeNode('p1', 'project.dwg')], {
            total: 1,
            pageSize: 100,
            nextCursor: null,
          })
        );
      }

      return Promise.resolve(makeListing([makeNode('u2-n1', 'bob.pdf')], { total: 1 }));
    });

    let latest!: ReturnType<typeof useDirectoryListing>;
    function Harness({
      query,
      owner,
    }: {
      query: fileApi.ListNodesParams | null;
      owner: string | null;
    }) {
      latest = useDirectoryListing(query, owner);
      return null;
    }

    mountedContainer = document.createElement('div');
    document.body.appendChild(mountedContainer);
    mountedRoot = createRoot(mountedContainer);

    const baseQuery: fileApi.ListNodesParams = {
      view: 'browse',
      locationId: 'space.personal',
      parentId: null,
      limit: 100,
    };

    act(() => {
      mountedRoot!.render(<Harness query={baseQuery} owner="user-a" />);
    });
    await flushMicrotasks();

    // First call omits cursor and sends limit=100
    expect(requests[0]!.params.cursor).toBeUndefined();
    expect(requests[0]!.params.limit).toBe(100);
    expect(latest.listing?.items.map((i) => i.id)).toEqual(['n1', 'n2']);
    expect(latest.hasMore).toBe(true);
    expect(latest.loadNext).toBeDefined();

    // Load next cursor batch -> deduplicates overlapping 'n2' and updates metadata
    await act(async () => {
      await latest.loadNext?.();
    });
    expect(requests[1]!.params.cursor).toBe('cursor-batch-2');
    expect(requests[1]!.params.limit).toBe(100);
    expect(latest.listing?.items.map((i) => i.id)).toEqual(['n1', 'n2', 'n3', 'n4']);
    expect(latest.listing?.items.find((i) => i.id === 'n2')?.name).toBe('n2-updated.pdf');
    expect(latest.hasMore).toBe(false);

    // Change sort -> starts slow request; then switch directory before slow request resolves
    act(() => {
      mountedRoot!.render(<Harness query={{ ...baseQuery, sort: 'size' }} owner="user-a" />);
    });
    await flushMicrotasks();
    const slowRequestSignal = requests[2]!.signal!;
    expect(slowRequestSignal.aborted).toBe(false);

    act(() => {
      mountedRoot!.render(
        <Harness
          query={{ view: 'browse', locationId: 'space.project', parentId: null, limit: 100 }}
          owner="user-a"
        />
      );
    });
    await flushMicrotasks();

    // Previous slow request MUST have been aborted, and resolving it late MUST NOT overwrite project listing
    expect(slowRequestSignal.aborted).toBe(true);
    expect(latest.listing?.items.map((i) => i.id)).toEqual(['p1']);

    await act(async () => {
      pendingSlowResolve?.(makeListing([makeNode('stale-id', 'stale.pdf')], { total: 1 }));
      await Promise.resolve();
    });
    expect(latest.listing?.items.map((i) => i.id)).toEqual(['p1']);

    // Switch account under same locationId -> discards previous user's cache & fetches fresh
    act(() => {
      mountedRoot!.render(
        <Harness
          query={{ view: 'browse', locationId: 'space.personal', parentId: null, limit: 100 }}
          owner="user-b"
        />
      );
    });
    await flushMicrotasks();
    expect(requests.at(-1)!.params.cursor).toBeUndefined();
    expect(mergeUniqueNodes([makeNode('a')], [makeNode('a'), makeNode('b')]).map((n) => n.id)).toEqual([
      'a',
      'b',
    ]);
  });

  it('triggers onLoadMore in NodesBrowser when scrolling near the bottom', () => {
    const onLoadMore = vi.fn();
    mountedContainer = document.createElement('div');
    document.body.appendChild(mountedContainer);
    mountedRoot = createRoot(mountedContainer);

    act(() => {
      mountedRoot!.render(
        <SystemUIProvider>
          <NodesBrowser
            mode="list"
            nodes={[makeNode('n1'), makeNode('n2')]}
            activeId={null}
            total={200}
            selected={[]}
            hasMore={true}
            loadingMore={false}
            onLoadMore={onLoadMore}
            onSelect={vi.fn()}
            onOpen={vi.fn()}
            onContextSelect={vi.fn()}
            onDragStart={vi.fn()}
            onDragEnd={vi.fn()}
            dropHandlers={() => ({ onDragOver: vi.fn(), onDrop: vi.fn() })}
            renderMenu={() => null}
            onPreview={vi.fn()}
            onFavorite={vi.fn()}
            onPurge={vi.fn()}
            onRestore={vi.fn()}
          />
        </SystemUIProvider>
      );
    });

    const viewport = mountedContainer.querySelector('[data-testid="files-browser-viewport"]') as HTMLDivElement;
    expect(viewport).not.toBeNull();
    Object.defineProperty(viewport, 'scrollHeight', { value: 2000, configurable: true });
    Object.defineProperty(viewport, 'clientHeight', { value: 500, configurable: true });
    Object.defineProperty(viewport, 'scrollTop', { value: 1400, configurable: true });

    act(() => {
      viewport.dispatchEvent(new Event('scroll'));
    });
    expect(onLoadMore).toHaveBeenCalledTimes(1);
  });
});

describe('Files M3 — SSE Directory Invalidation (useFileEvents)', () => {
  it('debounces matching locationId node.changed events by 250ms, ignores unrelated locations, reconciles on reconnect/visibility/focus, and closes on logout/unmount', () => {
    vi.useFakeTimers();
    const createdStreams: FakeEventSource[] = [];
    const onInvalidate = vi.fn();

    function Harness({
      enabled,
      owner,
      section,
    }: {
      enabled: boolean;
      owner: string | null;
      section: Directory;
    }) {
      useFileEvents({
        enabled,
        owner,
        section,
        onInvalidate,
        createEventSource: (url) => {
          const stream = new FakeEventSource(url);
          createdStreams.push(stream);
          return stream as unknown as EventSource;
        },
      });
      return null;
    }

    mountedContainer = document.createElement('div');
    document.body.appendChild(mountedContainer);
    mountedRoot = createRoot(mountedContainer);

    // 1. Subscribes to /api/v1/events when authenticated on a server space
    act(() => {
      mountedRoot!.render(
        <Harness
          enabled={true}
          owner="user-a"
          section={{ kind: 'location', locationId: 'space.personal' }}
        />
      );
    });
    expect(createdStreams).toHaveLength(1);
    expect(createdStreams[0]!.url).toBe('/api/v1/events');

    const stream = createdStreams[0]!;

    // 2. Unrelated locationId does NOT trigger invalidation
    act(() => {
      stream.emit('node.changed', {
        type: 'node.changed',
        locationId: 'space.other',
        parentId: null,
        nodeId: 'n-other',
        action: 'file.upload',
        at: '2026-12-17T00:00:00.000Z',
      });
      vi.advanceTimersByTime(500);
    });
    expect(onInvalidate).not.toHaveBeenCalled();

    // 3. Burst of matching events coalesces into ONE refresh after 250ms
    act(() => {
      stream.emit('node.changed', {
        type: 'node.changed',
        locationId: 'space.personal',
        parentId: null,
        nodeId: 'n-1',
        action: 'file.upload',
        at: '2026-12-17T00:00:01.000Z',
      });
      vi.advanceTimersByTime(100);
      stream.emit('node.changed', {
        type: 'node.changed',
        locationId: 'space.personal',
        parentId: null,
        nodeId: 'n-2',
        action: 'file.rename',
        at: '2026-12-17T00:00:01.100Z',
      });
      vi.advanceTimersByTime(DEFAULT_FILE_EVENTS_DEBOUNCE_MS - 1);
    });
    expect(onInvalidate).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(onInvalidate).toHaveBeenCalledTimes(1);

    // 4. Reconnect after error triggers reconciliation refresh
    act(() => {
      stream.emit('error');
      stream.emit('open');
      vi.advanceTimersByTime(DEFAULT_FILE_EVENTS_DEBOUNCE_MS);
    });
    expect(onInvalidate).toHaveBeenCalledTimes(2);

    // 5. visibilitychange (visible) reconciles immediately; immediate window focus within cooldown is skipped while SSE is healthy
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
      vi.advanceTimersByTime(DEFAULT_FILE_EVENTS_DEBOUNCE_MS);
    });
    expect(onInvalidate).toHaveBeenCalledTimes(3);

    // Dragging the desktop window titlebar and clicking back into Files within cooldown must NOT trigger a redundant refetch
    act(() => {
      window.dispatchEvent(new Event('focus'));
      vi.advanceTimersByTime(DEFAULT_FILE_EVENTS_DEBOUNCE_MS);
    });
    expect(onInvalidate).toHaveBeenCalledTimes(3);

    // Once cooldown expires, focus reconciles again cleanly
    act(() => {
      vi.advanceTimersByTime(15_000);
      window.dispatchEvent(new Event('focus'));
      vi.advanceTimersByTime(DEFAULT_FILE_EVENTS_DEBOUNCE_MS);
    });
    expect(onInvalidate).toHaveBeenCalledTimes(4);

    // 6. Logout (owner -> null) immediately closes EventSource & clears timers
    act(() => {
      stream.emit('node.changed', {
        type: 'node.changed',
        locationId: 'space.personal',
        parentId: null,
        nodeId: 'n-3',
        action: 'file.delete',
        at: '2026-12-17T00:00:02.000Z',
      });
    });
    act(() => {
      mountedRoot!.render(
        <Harness
          enabled={false}
          owner={null}
          section={{ kind: 'location', locationId: 'space.personal' }}
        />
      );
    });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(stream.closed).toBe(true);
    expect(onInvalidate).toHaveBeenCalledTimes(4); // Pending timer was canceled!

    // Helper unit assertions
    expect(parseNodeChangedEventData('not-json')).toBeNull();
    expect(
      shouldInvalidateForNodeEvent(
        {
          type: 'node.changed',
          locationId: 'space.project',
          parentId: null,
          nodeId: 'x',
          action: 'file.upload',
          at: '',
        },
        { kind: 'smart', view: 'recent', label: '最近使用' }
      )
    ).toBe(true);
    expect(
      shouldInvalidateForNodeEvent(
        {
          type: 'node.changed',
          locationId: 'space.project',
          parentId: null,
          nodeId: 'x',
          action: 'file.upload',
          at: '',
        },
        { kind: 'local' }
      )
    ).toBe(false);
  });
});
