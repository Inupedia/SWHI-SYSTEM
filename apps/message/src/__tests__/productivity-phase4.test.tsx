// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  AggregatedAssetItem,
  ConversationSummary,
  GlobalMessageSearchHit,
  ServerConversationDraft,
} from '@swhi/system-contracts';
import { SystemUIProvider } from '@swhi/system-ui';
import { AssetsHubDialog } from '../AssetsHubDialog';
import { GlobalSearchDialog } from '../GlobalSearchDialog';
import { KeyboardShortcutsDialog } from '../KeyboardShortcutsDialog';
import { useDraftSync } from '../useDraftSync';
import type { ConversationDraft } from '../useMessageDispatch';
import { useMessageShortcuts } from '../useMessageShortcuts';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}
if (typeof window.matchMedia !== 'function') {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
}

const CONV_A = '11111111-1111-4111-8111-111111111111';
const CONV_B = '22222222-2222-4222-8222-222222222222';
const MSG_ID = '44444444-4444-4444-8444-444444444444';
const FILE_ID = '66666666-6666-4666-8666-666666666666';

const SAMPLE_CONVS: ConversationSummary[] = [
  {
    id: CONV_A,
    kind: 'project',
    title: '青溪水库施工图群',
    memberCount: 8,
    unreadCount: 0,
    hasUnreadMentionMe: false,
    createdAt: '2026-12-22T08:00:00.000Z',
    updatedAt: '2026-12-22T10:00:00.000Z',
  },
  {
    id: CONV_B,
    kind: 'group',
    title: '水文复核组',
    memberCount: 4,
    unreadCount: 0,
    hasUnreadMentionMe: false,
    createdAt: '2026-12-22T08:00:00.000Z',
    updatedAt: '2026-12-22T09:00:00.000Z',
  },
];

let container: HTMLDivElement;
let root: Root | null = null;
const originalFetch = globalThis.fetch;

beforeEach(() => {
  vi.useFakeTimers();
  container = document.createElement('div');
  document.body.appendChild(container);
});

afterEach(() => {
  if (root) {
    act(() => {
      root?.unmount();
    });
    root = null;
  }
  container.remove();
  globalThis.fetch = originalFetch;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Phase 4 GlobalSearchDialog, AssetsHubDialog & KeyboardShortcuts', () => {
  it('queries global search API with debounce, highlights matches safely, and jumps to selected hit', async () => {
    const hit: GlobalMessageSearchHit = {
      messageId: MSG_ID,
      seq: 14,
      conversationId: CONV_A,
      conversationTitle: '青溪水库施工图群',
      conversationKind: 'project',
      senderUserId: '33333333-3333-4333-8333-333333333333',
      senderDisplayName: '林知夏',
      body: '请核对溢洪道闸墩配筋 <script>alert(1)</script>',
      hasAttachments: true,
      linkedTaskId: null,
      createdAt: '2026-12-22T10:00:00.000Z',
    };

    globalThis.fetch = vi.fn(async (url) => {
      expect(String(url)).toContain('/api/v1/search/messages');
      return new Response(JSON.stringify({ items: [hit], hasMore: false }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const onSelectHit = vi.fn();
    const onOpenChange = vi.fn();

    root = createRoot(container);
    act(() => {
      root!.render(
        <SystemUIProvider>
          <GlobalSearchDialog
            open
            onOpenChange={onOpenChange}
            activeConversation={SAMPLE_CONVS[0]!}
            onSelectHit={onSelectHit}
          />
        </SystemUIProvider>
      );
    });

    const input = document.body.querySelector<HTMLInputElement>(
      'input[aria-label="全局消息搜索关键词"]'
    )!;
    expect(input).toBeTruthy();

    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(input, '溢洪道');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      vi.advanceTimersByTime(250);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(document.body.querySelector('script')).toBeNull();
    expect(document.body.querySelector('mark')?.textContent).toBe('溢洪道');

    const optionBtn = document.body.querySelector<HTMLButtonElement>('[role="option"]')!;
    act(() => {
      optionBtn.click();
    });
    expect(onSelectHit).toHaveBeenCalledWith(hit);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('renders aggregated links with rel="noopener noreferrer" and jumps back to source message', async () => {
    const linkAsset: AggregatedAssetItem = {
      kind: 'link',
      id: `${MSG_ID}:https://spec.swhi.local/sl253`,
      messageId: MSG_ID,
      seq: 18,
      conversationId: CONV_A,
      conversationTitle: '青溪水库施工图群',
      senderDisplayName: '林知夏',
      createdAt: '2026-12-22T10:10:00.000Z',
      url: 'https://spec.swhi.local/sl253',
      host: 'spec.swhi.local',
      snippet: '溢洪道设计规范文档',
    };

    globalThis.fetch = vi.fn(async (url) => {
      expect(String(url)).toContain('/api/v1/assets?kind=links');
      return new Response(JSON.stringify({ items: [linkAsset] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const onJumpToMessage = vi.fn();

    root = createRoot(container);
    act(() => {
      root!.render(
        <SystemUIProvider>
          <AssetsHubDialog
            open
            initialTab="links"
            onOpenChange={() => {}}
            activeConversation={SAMPLE_CONVS[0]!}
            onPreviewFile={() => {}}
            onOpenTask={() => {}}
            onJumpToMessage={onJumpToMessage}
          />
        </SystemUIProvider>
      );
    });

    await act(async () => {
      vi.advanceTimersByTime(200);
      await Promise.resolve();
      await Promise.resolve();
    });

    const row = document.body.querySelector('[data-testid="asset-row-link"]')!;
    expect(row).toBeTruthy();
    const anchor = row.querySelector<HTMLAnchorElement>('a[href="https://spec.swhi.local/sl253"]')!;
    expect(anchor.rel).toContain('noopener');
    expect(anchor.rel).toContain('noreferrer');
    expect(anchor.target).toBe('_blank');

    const jumpBtn = Array.from(row.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('原消息')
    )!;
    act(() => {
      jumpBtn.click();
    });
    expect(onJumpToMessage).toHaveBeenCalledWith(CONV_A, MSG_ID, 18);
  });

  it('triggers keyboard shortcuts cleanly, ignores bare ? inside inputs, and renders shortcuts dialog', () => {
    const onSelectConversation = vi.fn();
    const onToggleGlobalSearch = vi.fn();
    const onToggleAssetsHub = vi.fn();
    const onToggleShortcuts = vi.fn();

    function ShortcutHarness() {
      useMessageShortcuts({
        enabled: true,
        conversations: SAMPLE_CONVS,
        activeConvId: CONV_A,
        onSelectConversation,
        onToggleGlobalSearch,
        onToggleAssetsHub,
        onToggleShortcuts,
      });
      return (
        <SystemUIProvider>
          <div>
            <input aria-label="editable-input" />
            <KeyboardShortcutsDialog open onOpenChange={() => {}} />
          </div>
        </SystemUIProvider>
      );
    }

    root = createRoot(container);
    act(() => {
      root!.render(<ShortcutHarness />);
    });

    expect(document.body.textContent).toContain('快捷键速查');
    expect(document.body.textContent).toContain('打开跨会话全局搜索');

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true }));
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'a', metaKey: true, shiftKey: true, bubbles: true })
      );
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true }));
    });
    expect(onToggleGlobalSearch).toHaveBeenCalledTimes(1);
    expect(onToggleAssetsHub).toHaveBeenCalledTimes(1);
    expect(onSelectConversation).toHaveBeenCalledWith(CONV_B);
    expect(onToggleShortcuts).toHaveBeenCalledTimes(1);

    // Bare '?' inside an <input> must NOT trigger shortcuts overlay
    const input = container.querySelector<HTMLInputElement>('input[aria-label="editable-input"]')!;
    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true }));
    });
    expect(onToggleShortcuts).toHaveBeenCalledTimes(1);
  });

  it('hydrates cross-device drafts from server and syncs remote SSE draft updates', async () => {
    const serverDraft: ServerConversationDraft = {
      conversationId: CONV_B,
      segments: [{ kind: 'text', text: '另一台设备未发完的复核意见' }],
      attachments: [{ v: 1, resourceId: FILE_ID, revision: { mode: 'latest' } }],
      replyToMessageId: null,
      updatedAt: '2026-12-22T10:25:00.000Z',
    };

    const putCalls: Array<{ url: string; body: string }> = [];
    globalThis.fetch = vi.fn(async (url, init) => {
      const sUrl = String(url);
      if (sUrl === '/api/v1/drafts') {
        return new Response(JSON.stringify({ items: [serverDraft] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      putCalls.push({ url: sUrl, body: String(init?.body ?? '') });
      return new Response(JSON.stringify({ item: serverDraft }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    let latestPreviews: Record<string, string> = {};
    let triggerSync: ((cid: string, text: string) => void) | null = null;
    let triggerRemote: ((text: string | null) => void) | null = null;

    function DraftHarness() {
      const activeConvRef = React.useRef<string | null>(CONV_A);
      const isEditingRef = React.useRef(false);
      const [draftsByConv, setDraftsByConv] = React.useState<Record<string, ConversationDraft>>({});
      const [, setNonce] = React.useState(0);

      const sync = useDraftSync({
        bootState: 'ready',
        activeConvRef,
        isEditingMessageRef: isEditingRef,
        draftsByConv,
        setDraftsByConv,
        setEditorSyncNonce: setNonce,
      });

      latestPreviews = sync.draftPreviewsByConv;
      triggerSync = (cid, text) =>
        sync.scheduleDraftSync(cid, {
          segments: [{ kind: 'text', text }],
          attachments: [],
          replyToMessageId: null,
        });
      triggerRemote = (text) =>
        sync.applyRemoteDraftUpdate({
          type: 'draft.updated',
          conversationId: CONV_A,
          userId: '11111111-1111-4111-8111-111111111111',
          draft: text
            ? {
                conversationId: CONV_A,
                segments: [{ kind: 'text', text }],
                attachments: [],
                replyToMessageId: null,
                updatedAt: '2026-12-22T10:30:00.000Z',
              }
            : null,
        });
      return null;
    }

    root = createRoot(container);
    await act(async () => {
      root!.render(<DraftHarness />);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(latestPreviews[CONV_B]).toBe('另一台设备未发完的复核意见');

    await act(async () => {
      triggerSync!(CONV_A, '正在同步的新草稿');
      vi.advanceTimersByTime(700);
      await Promise.resolve();
    });
    expect(putCalls).toHaveLength(1);
    expect(putCalls[0]?.url).toBe(`/api/v1/conversations/${CONV_A}/draft`);

    act(() => {
      triggerRemote!('移动端修改后的草稿');
    });
    expect(latestPreviews[CONV_A]).toBe('移动端修改后的草稿');
  });
});
