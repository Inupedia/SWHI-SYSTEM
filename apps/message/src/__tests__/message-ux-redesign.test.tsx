// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConversationSummary, ResolvedBusinessResource } from '@swhi/system-contracts';
import { SystemUIProvider } from '@swhi/system-ui';
import {
  ConversationSidebarControls,
  ConversationSidebarList,
  type ConversationFilterTab,
} from '../ConversationSidebar';
import { NewConversationDialog } from '../MessageDialogs';
import {
  buildConversationSpotlightCommandId,
  buildMessageSpotlightCommands,
  createMessageSpotlightController,
  SPOTLIGHT_CMD_ARCHIVED,
  SPOTLIGHT_CMD_ASSETS_HUB,
  SPOTLIGHT_CMD_NEW_PROJECT_GROUP,
  SPOTLIGHT_CMD_SEARCH_MESSAGES,
  SPOTLIGHT_CMD_SHORTCUTS,
} from '../messageSpotlight';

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

const USER_SELF = '00000000-0000-4000-8000-000000000001';
const USER_LIN = '00000000-0000-4000-8000-000000000002';
const USER_ZHOU = '00000000-0000-4000-8000-000000000003';
const CONV_DIRECT = '11111111-1111-4111-8111-111111111111';
const CONV_ARCHIVED = '22222222-2222-4222-8222-222222222222';

const PEOPLE: ResolvedBusinessResource[] = [
  {
    ref: { v: 1, type: 'user', id: USER_LIN, provider: 'system.platform', label: '林知夏' },
    title: '林知夏',
    subtitle: '水工结构设计二室 · @linzhixia',
    status: 'available',
    actions: [],
  },
  {
    ref: { v: 1, type: 'user', id: USER_ZHOU, provider: 'system.platform', label: '周远' },
    title: '周远',
    subtitle: '地质专业 · @zhouyuan',
    status: 'available',
    actions: [],
  },
];

const CONVS: ConversationSummary[] = [
  {
    id: CONV_DIRECT,
    kind: 'direct',
    title: '林知夏',
    peerUserId: USER_LIN,
    memberCount: 2,
    unreadCount: 1,
    hasUnreadMentionMe: false,
    createdAt: '2026-12-22T08:00:00.000Z',
    updatedAt: '2026-12-22T10:00:00.000Z',
  },
  {
    id: CONV_ARCHIVED,
    kind: 'group',
    title: '已归档历史群',
    memberCount: 4,
    unreadCount: 0,
    hasUnreadMentionMe: false,
    archivedAt: '2026-12-22T09:00:00.000Z',
    createdAt: '2026-12-22T07:00:00.000Z',
    updatedAt: '2026-12-22T09:00:00.000Z',
  },
];

let container: HTMLDivElement;
let root: Root | null = null;
const originalFetch = globalThis.fetch;

beforeEach(() => {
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
  vi.restoreAllMocks();
});

describe('Message UX simplification, Spotlight integration & PeoplePicker dialog', () => {
  it('renders canonical SegmentedControl (全部 / 未读) without extra sidebar icon buttons and collapses archived chats', () => {
    function SidebarHarness() {
      const [tab, setTab] = React.useState<ConversationFilterTab>('all');
      const [archivedOpen, setArchivedOpen] = React.useState(false);
      return (
        <SystemUIProvider>
          <ConversationSidebarControls
            collapsed={false}
            search=""
            filterTab={tab}
            unreadTotal={3}
            onSearchChange={() => {}}
            onFilterTabChange={setTab}
            onCreateNew={() => {}}
          />
          <ConversationSidebarList
            conversations={[CONVS[0]!]}
            archivedConversations={[CONVS[1]!]}
            archivedOpen={archivedOpen}
            onArchivedOpenChange={setArchivedOpen}
            totalCount={CONVS.length}
            filterTab={tab}
            search=""
            activeConvId={CONV_DIRECT}
            draftPreviewsByConv={{}}
            collapsed={false}
            onSelect={() => {}}
          />
        </SystemUIProvider>
      );
    }

    root = createRoot(container);
    act(() => {
      root!.render(<SidebarHarness />);
    });

    const radiogroup = container.querySelector('[role="radiogroup"][aria-label="会话筛选"]');
    expect(radiogroup).toBeTruthy();
    const radios = Array.from(container.querySelectorAll('[role="radio"]'));
    expect(radios.map((r) => r.textContent)).toEqual(['全部', '未读 (3)']);

    // Old top-row icon buttons migrated to Spotlight must not appear in sidebar
    expect(container.querySelector('[aria-label*="全局消息搜索"]')).toBeNull();
    expect(container.querySelector('[aria-label*="快捷键速查"]')).toBeNull();
    expect(container.querySelector('[aria-label*="聚合"]')).toBeNull();

    const archiveToggle = container.querySelector<HTMLButtonElement>(
      '[data-testid="archived-conversations-toggle"]'
    )!;
    expect(archiveToggle).toBeTruthy();
    act(() => {
      archiveToggle.click();
    });
    expect(container.textContent).toContain('已归档历史群');
  });

  it('registers core + dynamic Spotlight commands and dispatches draft search, project group, archived, shortcuts & jump', () => {
    const commands = buildMessageSpotlightCommands(CONVS);
    const ids = commands.map((c) => c.id);
    expect(ids).toContain(SPOTLIGHT_CMD_SEARCH_MESSAGES);
    expect(ids).toContain(SPOTLIGHT_CMD_NEW_PROJECT_GROUP);
    expect(ids).toContain(SPOTLIGHT_CMD_ASSETS_HUB);
    expect(ids).toContain(SPOTLIGHT_CMD_ARCHIVED);
    expect(ids).toContain(SPOTLIGHT_CMD_SHORTCUTS);
    expect(ids).toContain(buildConversationSpotlightCommandId(CONV_DIRECT));

    const onSelectConversation = vi.fn();
    const onOpenGlobalSearch = vi.fn();
    const onOpenNewConversation = vi.fn();
    const onOpenAssetsHub = vi.fn();
    const onOpenArchived = vi.fn();
    const onOpenShortcuts = vi.fn();

    const ctrl = createMessageSpotlightController({
      isAuthenticated: () => true,
      getConversations: () => CONVS,
      onSelectConversation,
      onOpenGlobalSearch,
      onOpenNewConversation,
      onOpenAssetsHub,
      onOpenArchived,
      onOpenShortcuts,
    });

    const searchRes = ctrl.executeCommand({
      invocationId: 'inv-1',
      commandId: SPOTLIGHT_CMD_SEARCH_MESSAGES,
      mode: 'draft',
      input: { text: '溢洪道' },
    });
    expect(searchRes.status).toBe('draft_ready');
    expect(onOpenGlobalSearch).toHaveBeenCalledWith('溢洪道');

    ctrl.executeCommand({
      invocationId: 'inv-2',
      commandId: SPOTLIGHT_CMD_NEW_PROJECT_GROUP,
      mode: 'navigate',
    });
    expect(onOpenNewConversation).toHaveBeenCalledWith('project');

    ctrl.executeCommand({
      invocationId: 'inv-3',
      commandId: SPOTLIGHT_CMD_ARCHIVED,
      mode: 'navigate',
    });
    expect(onOpenArchived).toHaveBeenCalledTimes(1);

    ctrl.executeCommand({
      invocationId: 'inv-4',
      commandId: SPOTLIGHT_CMD_SHORTCUTS,
      mode: 'navigate',
    });
    expect(onOpenShortcuts).toHaveBeenCalledTimes(1);

    ctrl.executeCommand({
      invocationId: 'inv-5',
      commandId: buildConversationSpotlightCommandId(CONV_DIRECT),
      mode: 'navigate',
    });
    expect(onSelectConversation).toHaveBeenCalledWith(CONV_DIRECT);
  });

  it('uses people-first NewConversationDialog: jumps to existing direct chat for 1 person and auto-creates group for 2+ people', async () => {
    globalThis.fetch = vi.fn(async () => {
      return new Response(JSON.stringify({ items: PEOPLE, total: 2 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const onOpenExistingDirect = vi.fn();
    const onConfirm = vi.fn(async () => true);

    root = createRoot(container);
    await act(async () => {
      root!.render(
        <SystemUIProvider>
          <NewConversationDialog
            open
            onOpenChange={() => {}}
            currentUserId={USER_SELF}
            conversations={CONVS}
            onOpenExistingDirect={onOpenExistingDirect}
            onConfirm={onConfirm}
          />
        </SystemUIProvider>
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    // Must not render the old 4-way conversation kind switcher
    expect(document.body.querySelector('[role="radiogroup"][aria-label="会话类型"]')).toBeNull();

    const options = Array.from(document.body.querySelectorAll<HTMLButtonElement>('[role="option"]'));
    expect(options).toHaveLength(2);

    // Select 林知夏 (already has direct chat CONV_DIRECT) -> CTA says "进入私聊" and jumps directly
    act(() => {
      options[0]!.click();
    });
    const enterBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('进入私聊')
    )!;
    expect(enterBtn).toBeTruthy();

    // Now also select 周远 (2 people) -> reveals optional group title and switches CTA to "创建群聊 (2)"
    act(() => {
      options[1]!.click();
    });
    expect(document.body.querySelector('input[aria-label="群聊名称"]')).toBeTruthy();

    const createGroupBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('创建群聊 (2)')
    )!;
    expect(createGroupBtn).toBeTruthy();

    await act(async () => {
      createGroupBtn.click();
      await Promise.resolve();
    });

    expect(onConfirm).toHaveBeenCalledWith({
      kind: 'group',
      title: '林知夏、周远',
      memberUserIds: [USER_LIN, USER_ZHOU],
    });
  });

  it('surfaces load errors with retry button in NewConversationDialog instead of swallowing them silently', async () => {
    globalThis.fetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({ error: { code: 'COLLABORATION_UNAVAILABLE', message: '目录服务暂不可用' } }),
        { status: 502, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    root = createRoot(container);
    await act(async () => {
      root!.render(
        <SystemUIProvider>
          <NewConversationDialog
            open
            onOpenChange={() => {}}
            currentUserId={USER_SELF}
            onConfirm={async () => true}
          />
        </SystemUIProvider>
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(document.body.querySelector('[data-slot="people-picker-error"]')).toBeTruthy();
    expect(document.body.textContent).toContain('目录服务暂不可用');
  });
});
