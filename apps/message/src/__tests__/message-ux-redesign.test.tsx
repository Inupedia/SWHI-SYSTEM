// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConversationSummary, ResolvedBusinessResource } from '@swhi/system-contracts';
import { SystemUIProvider } from '@swhi/system-ui';
import { ConversationHeaderActions } from '../ConversationHeaderSlots';
import { ConversationSettingsDialog } from '../ConversationSettingsDialog';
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
  SPOTLIGHT_CMD_CONVERSATION_SETTINGS,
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
if (typeof HTMLElement !== 'undefined' && typeof HTMLElement.prototype.animate !== 'function') {
  HTMLElement.prototype.animate = (() => ({
    cancel() {},
    finish() {},
    pause() {},
    play() {},
    addEventListener() {},
    removeEventListener() {},
    finished: Promise.resolve(),
  })) as unknown as typeof HTMLElement.prototype.animate;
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
    expect(ids).toContain(SPOTLIGHT_CMD_CONVERSATION_SETTINGS);
    expect(ids).toContain(SPOTLIGHT_CMD_SHORTCUTS);
    expect(ids).toContain(buildConversationSpotlightCommandId(CONV_DIRECT));

    const onSelectConversation = vi.fn();
    const onOpenGlobalSearch = vi.fn();
    const onOpenNewConversation = vi.fn();
    const onOpenAssetsHub = vi.fn();
    const onOpenArchived = vi.fn();
    const onOpenCurrentSettings = vi.fn(() => true);
    const onOpenShortcuts = vi.fn();

    const ctrl = createMessageSpotlightController({
      isAuthenticated: () => true,
      getConversations: () => CONVS,
      onSelectConversation,
      onOpenGlobalSearch,
      onOpenNewConversation,
      onOpenAssetsHub,
      onOpenArchived,
      onOpenCurrentSettings,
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

    const settingsRes = ctrl.executeCommand({
      invocationId: 'inv-settings',
      commandId: SPOTLIGHT_CMD_CONVERSATION_SETTINGS,
      mode: 'navigate',
    });
    expect(settingsRes.status).toBe('accepted');
    expect(onOpenCurrentSettings).toHaveBeenCalledTimes(1);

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

  it('removes settings button from right header and exposes quick actions + settings modal via sidebar right-click menu', () => {
    const onUpdateSettings = vi.fn();
    const onOpenSettings = vi.fn();

    root = createRoot(container);
    act(() => {
      root!.render(
        <SystemUIProvider>
          <ConversationHeaderActions
            conversation={CONVS[0]!}
            members={[]}
            rightPane={null}
            onTogglePane={() => {}}
          />
          <ConversationSidebarList
            conversations={[CONVS[0]!]}
            totalCount={1}
            search=""
            activeConvId={CONV_DIRECT}
            draftPreviewsByConv={{}}
            collapsed={false}
            onSelect={() => {}}
            onUpdateSettings={onUpdateSettings}
            onOpenSettings={onOpenSettings}
          />
        </SystemUIProvider>
      );
    });

    // Right header must not contain the old 会话设置 button
    expect(container.querySelector('[aria-label="会话设置"]')).toBeNull();

    // Right-click conversation row in left sidebar to open context menu
    const convButton = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('林知夏')
    )!;
    expect(convButton).toBeTruthy();

    act(() => {
      convButton.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 80, clientY: 120 })
      );
    });

    const menu = document.body.querySelector(
      `[data-testid="conversation-context-menu-${CONV_DIRECT}"]`
    );
    expect(menu).toBeTruthy();
    expect(menu?.textContent).toContain('置顶会话');
    expect(menu?.textContent).toContain('消息提醒');
    expect(menu?.textContent).toContain('归档会话');
    expect(menu?.textContent).toContain('会话设置…');

    const pinItem = Array.from(menu!.querySelectorAll<HTMLElement>('[role="menuitem"]')).find((el) =>
      el.textContent?.includes('置顶会话')
    )!;
    act(() => {
      pinItem.click();
    });
    expect(onUpdateSettings).toHaveBeenCalledWith(CONV_DIRECT, { pinned: true });

    // Re-open menu and trigger full settings dialog
    act(() => {
      convButton.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 80, clientY: 120 })
      );
    });
    const reopenedMenu = document.body.querySelector(
      `[data-testid="conversation-context-menu-${CONV_DIRECT}"]`
    )!;
    const settingsItem = Array.from(
      reopenedMenu.querySelectorAll<HTMLElement>('[role="menuitem"]')
    ).find((el) => el.textContent?.includes('会话设置…'))!;
    act(() => {
      settingsItem.click();
    });
    expect(onOpenSettings).toHaveBeenCalledWith(CONV_DIRECT);
  });

  it('renders ConversationSettingsDialog modal with preferences and group owner editing', async () => {
    const groupConv: ConversationSummary = {
      id: '33333333-3333-4333-8333-333333333333',
      kind: 'project',
      title: '青溪水库施工图群',
      projectId: 'QX-2026',
      announcement: '本周五前提交闸室复核稿',
      memberCount: 6,
      unreadCount: 0,
      hasUnreadMentionMe: false,
      notifyLevel: 'all',
      createdAt: '2026-12-22T08:00:00.000Z',
      updatedAt: '2026-12-22T10:00:00.000Z',
    };
    const onUpdateSettings = vi.fn();
    const onUpdateInfo = vi.fn(async () => true);
    const onOpenChange = vi.fn();

    root = createRoot(container);
    act(() => {
      root!.render(
        <SystemUIProvider>
          <ConversationSettingsDialog
            open
            onOpenChange={onOpenChange}
            conversation={groupConv}
            isOwner
            membersLoaded
            onUpdateSettings={onUpdateSettings}
            onUpdateInfo={onUpdateInfo}
          />
        </SystemUIProvider>
      );
    });

    const dialog = document.body.querySelector('[data-testid="conversation-settings-dialog"]')!;
    expect(dialog).toBeTruthy();
    expect(dialog.textContent).toContain('青溪水库施工图群');
    expect(dialog.textContent).toContain('会话偏好');
    expect(dialog.textContent).toContain('群聊信息');

    // Toggle pin switch immediately
    const pinSwitch = dialog.querySelector<HTMLButtonElement>('button[aria-label="置顶会话"]')!;
    act(() => {
      pinSwitch.click();
    });
    expect(onUpdateSettings).toHaveBeenCalledWith(groupConv.id, { pinned: true });

    // Edit group title & save
    const titleInput = dialog.querySelector<HTMLInputElement>('#conv-settings-group-title')!;
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(titleInput, '青溪水库终版施工图群');
      titleInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const saveBtn = Array.from(dialog.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('保存修改')
    )!;
    await act(async () => {
      saveBtn.click();
      await Promise.resolve();
    });
    expect(onUpdateInfo).toHaveBeenCalledWith(groupConv.id, {
      title: '青溪水库终版施工图群',
      announcement: '本周五前提交闸室复核稿',
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('resolves direct conversation peer avatar from avatarByUserId and membersByConv in left sidebar', () => {
    const directWithoutPeerAvatar: ConversationSummary = {
      id: CONV_DIRECT,
      kind: 'direct',
      title: '林知夏',
      memberCount: 2,
      unreadCount: 0,
      hasUnreadMentionMe: false,
      createdAt: '2026-12-22T08:00:00.000Z',
      updatedAt: '2026-12-22T10:00:00.000Z',
    };

    root = createRoot(container);
    act(() => {
      root!.render(
        <SystemUIProvider>
          <ConversationSidebarList
            conversations={[directWithoutPeerAvatar]}
            totalCount={1}
            search=""
            activeConvId={CONV_DIRECT}
            draftPreviewsByConv={{}}
            avatarByUserId={{
              [USER_LIN]: { kind: 'waterline', version: 1, portrait: 'spring' },
            }}
            membersByConv={{
              [CONV_DIRECT]: [
                {
                  userId: USER_SELF,
                  displayName: '许言',
                  role: 'owner',
                  lastReadSeq: 0,
                  joinedAt: '2026-12-22T08:00:00.000Z',
                },
                {
                  userId: USER_LIN,
                  displayName: '林知夏',
                  avatar: { kind: 'waterline', version: 1, portrait: 'spring' },
                  role: 'member',
                  lastReadSeq: 0,
                  joinedAt: '2026-12-22T08:00:00.000Z',
                },
              ],
            }}
            currentUserId={USER_SELF}
            collapsed={false}
            onSelect={() => {}}
          />
        </SystemUIProvider>
      );
    });

    const avatarEl = container.querySelector('[data-slot="user-avatar"]');
    expect(avatarEl?.getAttribute('data-avatar-kind')).toBe('waterline');
  });
});
