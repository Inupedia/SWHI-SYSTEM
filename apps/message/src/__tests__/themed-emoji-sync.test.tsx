// @vitest-environment jsdom
import React, { StrictMode, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_THEME_IMMERSION,
  THEME_TOKEN_VERSION,
  type ConversationSummary,
  type SdkThemeState,
} from '@swhi/system-contracts';
import {
  bindWorkspaceTheme,
  shadcnAdapter,
  type ThemeClientLike,
} from '@swhi/system-theme-adapters';
import { SystemUIProvider } from '@swhi/system-ui';
import { ConversationSidebarList } from '../ConversationSidebar';
import { MessageBubbleRow } from '../MessageBubbleRow';
import { MessageComposer } from '../MessageComposer';
import type { RichMessageEditorHandle } from '../RichMessageEditor';
import type { DisplayMessageItem } from '../MessageTimeline';
import { RightDetailPanel } from '../RightDetailPanel';

const sdkMocks = vi.hoisted(() => ({
  createWorkspaceClient: vi.fn(),
  getAuthSession: vi.fn(),
  redeemLaunchTicket: vi.fn(),
}));

vi.mock('@swhi/system-sdk', async () => {
  const actual = await vi.importActual<typeof import('@swhi/system-sdk')>('@swhi/system-sdk');
  return {
    ...actual,
    createWorkspaceClient: sdkMocks.createWorkspaceClient,
  };
});

vi.mock('../api', async () => {
  const actual = await vi.importActual<typeof import('../api')>('../api');
  return {
    ...actual,
    getAuthSession: sdkMocks.getAuthSession,
    redeemLaunchTicket: sdkMocks.redeemLaunchTicket,
  };
});

import { useMessageSessionBootstrap } from '../useMessageSessionBootstrap';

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

const THEME_ROOT_ATTRS = [
  'data-hosted',
  'data-theme-support',
  'data-theme',
  'data-theme-id',
  'data-swhi-theme',
  'data-theme-revision',
  'data-material',
  'data-density',
  'data-font-scale',
  'data-swhi-cursor',
  'data-swhi-emoji',
  'data-swhi-frame-mascot',
  'data-reduce-motion',
  'data-reduce-transparency',
  'data-high-contrast',
] as const;

function resetDocumentThemeRoot() {
  const rootEl = document.documentElement;
  for (const attr of THEME_ROOT_ATTRS) {
    rootEl.removeAttribute(attr);
  }
  rootEl.classList.remove('dark', 'swhi-reduce-motion', 'swhi-reduce-transparency', 'swhi-high-contrast');
  rootEl.style.cssText = '';
  document.getElementById('swhi-theme-cursor-rules')?.remove();
}

let container: HTMLDivElement;
let root: Root | null = null;
let disposeTheme: (() => void) | null = null;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  resetDocumentThemeRoot();
  sdkMocks.createWorkspaceClient.mockReset();
  sdkMocks.getAuthSession.mockReset();
  sdkMocks.redeemLaunchTicket.mockReset();
});

afterEach(() => {
  disposeTheme?.();
  disposeTheme = null;
  if (root) {
    act(() => {
      root?.unmount();
    });
    root = null;
  }
  container.remove();
  resetDocumentThemeRoot();
});

const CONV: ConversationSummary = {
  id: 'conv-theme-1',
  kind: 'group',
  title: '水工协同群',
  memberCount: 3,
  unreadCount: 0,
  lastMessagePreview: '👍 收到，喝杯☕️继续',
  createdAt: '2026-12-23T01:00:00.000Z',
  updatedAt: '2026-12-23T02:00:00.000Z',
  lastMessageAt: '2026-12-23T02:00:00.000Z',
  notifyLevel: 'all',
  pinnedAt: null,
  archivedAt: null,
  hasUnreadMentionMe: false,
};

const QUOTED_MSG: DisplayMessageItem = {
  id: 'msg-quoted-1',
  conversationId: CONV.id,
  seq: 1,
  senderUserId: 'user-2',
  senderDisplayName: '林知夏',
  senderKind: 'user',
  body: '方案已通过 🎉',
  segments: [{ kind: 'text', text: '方案已通过 🎉' }],
  mentions: [],
  attachments: [],
  createdAt: '2026-12-23T01:59:00.000Z',
};

const MAIN_MSG: DisplayMessageItem = {
  id: 'msg-main-2',
  conversationId: CONV.id,
  seq: 2,
  senderUserId: 'user-1',
  senderDisplayName: '张工',
  senderKind: 'user',
  body: '赞 👍 喝杯☕️',
  segments: [{ kind: 'text', text: '赞 👍 喝杯☕️' }],
  mentions: [],
  attachments: [],
  reactions: { '👍': ['user-1'], '🎉': ['user-2'] },
  createdAt: '2026-12-23T02:00:00.000Z',
};

describe('apps/message live cross-origin theme & themed emoji sync', () => {
  it('reactively switches themed emojis across sidebar, bubble, quoted reply, reply/edit banners, and history panel', async () => {
    const listeners = new Set<(next: SdkThemeState) => void>();
    const makePayload = (
      themeId: 'default' | 'panda' | 'tianyuan',
      revision: number
    ): SdkThemeState => ({
      tokenVersion: THEME_TOKEN_VERSION,
      revision,
      resolvedTheme: 'light',
      themeId,
      accentColor: 'theme',
      material: 'liquid-glass',
      density: 'regular',
      immersion:
        themeId === 'default'
          ? { frameMascotEnabled: false, cursorEnabled: false, themedEmojiEnabled: false }
          : { ...DEFAULT_THEME_IMMERSION },
      reducedMotion: false,
      reducedTransparency: false,
      highContrast: false,
      fontScale: 'default',
      supportLevel: 'full',
      tokens: {},
    });
    const defaultPayload = makePayload('default', 1);
    const pandaPayload = makePayload('panda', 2);
    const tianyuanPayload = makePayload('tianyuan', 3);

    const client: ThemeClientLike = {
      theme: {
        get: async () => defaultPayload,
        subscribe: (fn) => {
          listeners.add(fn);
          return () => listeners.delete(fn);
        },
      },
    };

    disposeTheme = bindWorkspaceTheme(client, { adapter: shadcnAdapter() });

    const replyEditorRef = React.createRef<never>();
    const editEditorRef = React.createRef<never>();
    root = createRoot(container);
    await act(async () => {
      root!.render(
        <SystemUIProvider>
          <div data-testid="sidebar-wrap">
            <ConversationSidebarList
              conversations={[CONV]}
              totalCount={1}
              search=""
              activeConvId={null}
              draftPreviewsByConv={{}}
              collapsed={false}
              onSelect={vi.fn()}
            />
          </div>
          <div data-testid="bubble-wrap">
            <MessageBubbleRow
              msg={MAIN_MSG}
              quoted={QUOTED_MSG}
              grouped={false}
              currentUserId="user-1"
              flashed={false}
              fileMetaByKey={{}}
              onToggleReaction={vi.fn()}
              onJumpToMessage={vi.fn()}
              onResourceClick={vi.fn()}
              onReply={vi.fn()}
              onConvertToTask={vi.fn()}
              onOpenTask={vi.fn()}
              onPreviewFile={vi.fn()}
              onRetrySend={vi.fn()}
              onEditFailed={vi.fn()}
              onDiscardFailed={vi.fn()}
              onDirectMessageUser={vi.fn()}
              onMentionUser={vi.fn()}
            />
          </div>
          <div data-testid="composer-reply-wrap">
            <MessageComposer
              editorRef={replyEditorRef}
              disabled={false}
              canSend={false}
              currentUserId="user-1"
              members={[]}
              attachments={[]}
              fileMetaByKey={{}}
              replyTarget={QUOTED_MSG}
              unseenBelowCount={0}
              showScrollToLatest={false}
              activePopover={null}
              onSetPopover={vi.fn()}
              onSegmentsChange={vi.fn()}
              onRemoveAttachment={vi.fn()}
              onPreviewAttachment={vi.fn()}
              onCancelReply={vi.fn()}
              onOpenResourcePicker={vi.fn()}
              onPickFiles={vi.fn()}
              onSend={vi.fn()}
              onScrollToLatest={vi.fn()}
            />
          </div>
          <div data-testid="composer-edit-wrap">
            <MessageComposer
              editorRef={editEditorRef}
              disabled={false}
              canSend={false}
              currentUserId="user-1"
              members={[]}
              attachments={[]}
              fileMetaByKey={{}}
              replyTarget={null}
              editingTarget={MAIN_MSG}
              unseenBelowCount={0}
              showScrollToLatest={false}
              activePopover={null}
              onSetPopover={vi.fn()}
              onSegmentsChange={vi.fn()}
              onRemoveAttachment={vi.fn()}
              onPreviewAttachment={vi.fn()}
              onCancelReply={vi.fn()}
              onCancelEdit={vi.fn()}
              onOpenResourcePicker={vi.fn()}
              onPickFiles={vi.fn()}
              onSend={vi.fn()}
              onScrollToLatest={vi.fn()}
            />
          </div>
          <div data-testid="history-wrap">
            <RightDetailPanel
              pane={{ kind: 'history' }}
              conversation={CONV}
              messages={[QUOTED_MSG, MAIN_MSG]}
              members={[]}
              membersLoading={false}
              fileMetaByKey={{}}
              currentUserId="user-1"
              onClose={vi.fn()}
              onJumpToMessage={vi.fn()}
              onPreviewFile={vi.fn()}
              onReloadMembers={async () => {}}
              onLeftGroup={vi.fn()}
              onMembersChanged={vi.fn()}
              onDirectMessageUser={vi.fn()}
            />
          </div>
        </SystemUIProvider>
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    // Under default native theme: zero themed sticker <img>s and cursor is off
    expect(document.documentElement.getAttribute('data-swhi-theme')).toBe('default');
    expect(document.documentElement.getAttribute('data-swhi-cursor')).toBe('off');
    expect(container.querySelectorAll('[data-slot="themed-emoji"]').length).toBe(0);

    // Push Host `theme.changed` -> panda
    await act(async () => {
      listeners.forEach((fn) => fn(pandaPayload));
      await Promise.resolve();
    });

    expect(document.documentElement.getAttribute('data-swhi-theme')).toBe('panda');
    expect(document.documentElement.getAttribute('data-swhi-cursor')).toBe('on');
    expect(document.documentElement.getAttribute('data-swhi-emoji')).toBe('on');

    expect(
      container.querySelector('[data-testid="sidebar-wrap"] [data-theme-emoji="panda"]')
    ).not.toBeNull();
    expect(
      container.querySelectorAll('[data-testid="bubble-wrap"] [data-theme-emoji="panda"]').length
    ).toBeGreaterThanOrEqual(5);
    expect(
      container.querySelector('[data-testid="composer-reply-wrap"] [data-theme-emoji="panda"]')
    ).not.toBeNull();
    expect(
      container.querySelector('[data-testid="composer-edit-wrap"] [data-theme-emoji="panda"]')
    ).not.toBeNull();
    expect(
      container.querySelector('[data-testid="history-wrap"] [data-theme-emoji="panda"]')
    ).not.toBeNull();

    // Live switch Host `theme.changed` -> tianyuan: every surface updates with zero stale panda nodes
    await act(async () => {
      listeners.forEach((fn) => fn(tianyuanPayload));
      await Promise.resolve();
    });

    expect(document.documentElement.getAttribute('data-swhi-theme')).toBe('tianyuan');
    expect(container.querySelectorAll('[data-theme-emoji="panda"]').length).toBe(0);
    expect(
      container.querySelector('[data-testid="sidebar-wrap"] [data-theme-emoji="tianyuan"]')
    ).not.toBeNull();
    expect(
      container.querySelectorAll('[data-testid="bubble-wrap"] [data-theme-emoji="tianyuan"]').length
    ).toBeGreaterThanOrEqual(5);
    expect(
      container.querySelector('[data-testid="composer-reply-wrap"] [data-theme-emoji="tianyuan"]')
    ).not.toBeNull();
    expect(
      container.querySelector('[data-testid="composer-edit-wrap"] [data-theme-emoji="tianyuan"]')
    ).not.toBeNull();
    expect(
      container.querySelector('[data-testid="history-wrap"] [data-theme-emoji="tianyuan"]')
    ).not.toBeNull();
  });

  it('preserves standalone theme tokens across React StrictMode mount-cleanup-remount', async () => {
    sdkMocks.getAuthSession.mockImplementation(() => new Promise(() => {}));

    function Harness() {
      useMessageSessionBootstrap({
        onWindowBecameActive: vi.fn(),
        onSessionReady: async () => {},
      });
      return null;
    }

    root = createRoot(container);
    await act(async () => {
      root!.render(
        <StrictMode>
          <Harness />
        </StrictMode>
      );
      await Promise.resolve();
    });

    expect(document.documentElement.getAttribute('data-swhi-theme')).toBe('default');
    expect(
      document.documentElement.style.getPropertyValue('--swhi-color-action-primary')
    ).not.toBe('');
  });

  it('aborts and disposes late-resolving hosted SDK clients when unmounted mid-handshake', async () => {
    const origParent = window.parent;
    const fakeParent = {} as Window;
    Object.defineProperty(window, 'parent', { configurable: true, value: fakeParent });

    let capturedSignal: AbortSignal | undefined;
    let resolveClient!: (client: unknown) => void;
    sdkMocks.createWorkspaceClient.mockImplementation((opts?: { signal?: AbortSignal }) => {
      capturedSignal = opts?.signal;
      return new Promise((resolve) => {
        resolveClient = resolve;
      });
    });

    const lateClient = {
      theme: { get: vi.fn(), subscribe: vi.fn(() => () => {}) },
      lifecycle: { onStateChange: vi.fn() },
      navigation: { onOpenRoute: vi.fn() },
      app: { getBootInfo: vi.fn() },
      session: { onUserUpdated: vi.fn(), getUserSummary: vi.fn(), getLaunchTicket: vi.fn() },
      spotlight: { onExecuteCommand: vi.fn(), setCommands: vi.fn() },
      dispose: vi.fn(),
    };

    function Harness() {
      useMessageSessionBootstrap({
        onWindowBecameActive: vi.fn(),
        onSessionReady: async () => {},
      });
      return null;
    }

    try {
      root = createRoot(container);
      await act(async () => {
        root!.render(<Harness />);
        await Promise.resolve();
      });

      expect(capturedSignal?.aborted).toBe(false);

      // Unmount while handshake is still in flight
      await act(async () => {
        root!.unmount();
        root = null;
      });

      expect(capturedSignal?.aborted).toBe(true);

      // Even if an underlying transport resolves after unmount, bootstrap immediately disposes it
      await act(async () => {
        resolveClient(lateClient);
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(lateClient.dispose).toHaveBeenCalledTimes(1);
      expect(lateClient.theme.subscribe).not.toHaveBeenCalled();
      expect(lateClient.theme.get).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(window, 'parent', { configurable: true, value: origParent });
    }
  });

  it('renders inserted emojis as themed graphics inside RichMessageEditor and updates live on theme switch while keeping Unicode segments', async () => {
    const editorRef = React.createRef<RichMessageEditorHandle>();
    let latestSegments: unknown[] = [];
    document.documentElement.setAttribute('data-theme-id', 'panda');
    document.documentElement.setAttribute('data-swhi-emoji', 'on');

    root = createRoot(container);
    await act(async () => {
      root!.render(
        <SystemUIProvider>
          <MessageComposer
            editorRef={editorRef}
            disabled={false}
            canSend
            currentUserId="11111111-1111-4111-8111-111111111111"
            members={[]}
            attachments={[]}
            fileMetaByKey={{}}
            replyTarget={null}
            unseenBelowCount={0}
            showScrollToLatest={false}
            activePopover={null}
            onSetPopover={vi.fn()}
            onSegmentsChange={(segs) => {
              latestSegments = segs;
            }}
            onRemoveAttachment={vi.fn()}
            onPreviewAttachment={vi.fn()}
            onCancelReply={vi.fn()}
            onOpenResourcePicker={vi.fn()}
            onPickFiles={vi.fn()}
            onSend={vi.fn()}
            onScrollToLatest={vi.fn()}
          />
        </SystemUIProvider>
      );
    });

    await act(async () => {
      editorRef.current?.insertText('👍');
    });

    const themedInEditor = container.querySelector<HTMLElement>('[role="textbox"] [data-slot="themed-emoji"]');
    expect(themedInEditor).not.toBeNull();
    expect(themedInEditor?.dataset.themeEmoji).toBe('panda');
    expect(parseInt(themedInEditor?.style.width ?? '0', 10)).toBeGreaterThanOrEqual(28);
    expect(latestSegments).toEqual([{ kind: 'text', text: '👍' }]);

    // Switching theme dynamically updates the emoji already inside the editor!
    await act(async () => {
      document.documentElement.setAttribute('data-theme-id', 'tianyuan');
      await Promise.resolve();
    });
    expect(
      container.querySelector<HTMLElement>('[role="textbox"] [data-slot="themed-emoji"]')?.dataset.themeEmoji
    ).toBe('tianyuan');
  });
});
