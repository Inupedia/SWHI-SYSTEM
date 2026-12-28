// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FileRef, MessageSegment } from '@swhi/system-contracts';
import {
  SWHI_CLIPBOARD_DRAG_MIME,
  SWHI_CLIPBOARD_WRITE_EVENT,
  parseClipboardNodesFromText,
  serializeFilesForClipboard,
} from '@swhi/system-contracts';
import type { ActiveClipboardDrag, ClipboardDragStateHandler, WorkspaceClient } from '@swhi/system-sdk';
import { AgentTurnRow } from '../AgentTurnRow';
import { AttachmentButton } from '../AttachmentButton';
import { MessageStageDropZone } from '../MessageStageDropZone';
import { useFileMetadataCache } from '../useFileMetadataCache';
import {
  formatFileSize,
  getAvatarToneClass,
  getDocBadgeMeta,
  getMonogram,
  matchesPinyinQuery,
  shouldGroupWithPrevious,
} from '../chat-format';
import { AppShell, SystemUIProvider } from '@swhi/system-ui';
import {
  ConversationSidebarControls,
  ConversationSidebarList,
  filterConversations,
  type ConversationFilterTab,
} from '../ConversationSidebar';
import { MessageComposer } from '../MessageComposer';
import { MessageTimeline, type DisplayMessageItem } from '../MessageTimeline';
import { computeFloatingCoords, type ActiveMessagePopover } from '../popover-types';
import { RichMessageEditor, type RichMessageEditorHandle } from '../RichMessageEditor';
import { RightDetailPanel } from '../RightDetailPanel';
import { UserProfileHoverCard } from '../UserProfileHoverCard';
import { parseMemberProfileMeta } from '../user-profile-meta';

// Enable React 19 act environment + ResizeObserver polyfill for jsdom ScrollArea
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

let container: HTMLDivElement;
let root: Root | null = null;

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
});

describe('chat-format & popover positioning', () => {
  it('generates single-char non-wrapping monograms and deterministic avatar tones', () => {
    expect(getMonogram('林知夏')).toBe('林');
    expect(getMonogram('许言')).toBe('许');
    expect(getMonogram('Alice Chen')).toBe('AC');
    expect(getAvatarToneClass('user-1')).toBe(getAvatarToneClass('user-1'));
  });

  it('matches Chinese names by substring and pinyin initials', () => {
    expect(matchesPinyinQuery('林知夏 水工结构', 'lzx')).toBe(true);
    expect(matchesPinyinQuery('周远', 'zy')).toBe(true);
    expect(matchesPinyinQuery('何嘉宁', 'hjn')).toBe(true);
    expect(matchesPinyinQuery('许言', 'xy')).toBe(true);
    expect(matchesPinyinQuery('林知夏', 'zy')).toBe(false);
  });

  it('formats file sizes, document badges, and consecutive message grouping', () => {
    expect(formatFileSize(2_516_582)).toBe('2.4 MB');
    expect(getDocBadgeMeta('溢洪道总平面布置图.pdf')).toMatchObject({ ext: 'PDF' });
    expect(getDocBadgeMeta('主坝结构图.dwg')).toMatchObject({ ext: 'DWG' });
    expect(
      shouldGroupWithPrevious(
        { senderUserId: 'u1', createdAt: '2026-12-20T10:00:00.000Z' },
        { senderUserId: 'u1', createdAt: '2026-12-20T10:03:00.000Z' }
      )
    ).toBe(true);
    expect(
      shouldGroupWithPrevious(
        { senderUserId: 'u1', createdAt: '2026-12-20T10:00:00.000Z' },
        { senderUserId: 'u1', createdAt: '2026-12-20T10:09:00.000Z' }
      )
    ).toBe(false);
  });

  it('flips contact cards upward when anchored near bottom edge of viewport', () => {
    const coords = computeFloatingCoords(
      { top: 690, bottom: 726, left: 420, right: 456, width: 36, height: 36 },
      248,
      176,
      { viewportWidth: 1120, viewportHeight: 740 }
    );
    expect(coords.placedAbove).toBe(true);
    expect(coords.top + 176).toBeLessThanOrEqual(730);
    expect(coords.top).toBeGreaterThanOrEqual(10);
  });
});

describe('RichMessageEditor P1 armed-token replacement', () => {
  it('replaces an armed @member token cleanly when the user types replacement text', () => {
    const ref = React.createRef<RichMessageEditorHandle>();
    let latestSegments: MessageSegment[] = [];

    root = createRoot(container);
    act(() => {
      root!.render(
        <RichMessageEditor
          ref={ref}
          disabled={false}
          placeholder="输入消息"
          currentUserId="u-self"
          members={[
            {
              userId: 'u-lin',
              displayName: '林知夏',
              subtitle: '水工结构',
              role: 'member',
              lastReadSeq: 0,
              joinedAt: '2026-12-20T00:00:00.000Z',
            },
          ]}
          activePopover={null}
          onSetPopover={() => {}}
          onSegmentsChange={(segs) => {
            latestSegments = segs;
          }}
          onSubmit={() => {}}
        />
      );
    });

    // Insert @林知夏 token
    act(() => {
      ref.current?.insertResource({
        v: 1,
        type: 'user',
        id: 'u-lin',
        provider: 'system.platform',
        label: '林知夏',
      });
    });

    expect(latestSegments.some((s) => s.kind === 'resource' && s.resource.id === 'u-lin')).toBe(
      true
    );

    const textbox = container.querySelector<HTMLElement>('[role="textbox"]')!;
    expect(textbox).toBeTruthy();

    // Place caret right after the trailing space following the token
    const lastText = textbox.lastChild!;
    const range = document.createRange();
    range.setStart(lastText, lastText.textContent?.length ?? 0);
    range.collapse(true);
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);

    // 1st Backspace arms the @林知夏 token (turns it highlighted)
    act(() => {
      textbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true }));
    });
    const tokenEl = textbox.querySelector('[data-swhi-resource]');
    expect(tokenEl?.classList.contains('msg-token-armed')).toBe(true);

    // Typing 'a' while armed replaces the armed token instead of keeping @林知夏
    act(() => {
      textbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    });

    expect(textbox.querySelector('[data-swhi-resource]')).toBeNull();
    expect(latestSegments.some((s) => s.kind === 'resource')).toBe(false);
    expect(latestSegments.map((s) => (s.kind === 'text' ? s.text : '')).join('')).toContain('a');
  });
});

describe('MessageTimeline P2 loadOlder scroll stability & real file metadata', () => {
  const baseFileRef: FileRef = {
    v: 1,
    resourceId: 'e720d320-1111-4111-8111-111111111111',
    revision: { mode: 'pinned', versionId: 'bf3f6f00-2222-4222-8222-222222222222' },
  };

  const makeMsg = (id: string, seq: number, senderUserId: string, body: string): DisplayMessageItem => ({
    id,
    seq,
    conversationId: 'conv-1',
    senderUserId,
    senderDisplayName: senderUserId === 'u-self' ? '许言' : '周远',
    body,
    segments: [{ kind: 'text', text: body }],
    mentions: [],
    attachments: seq === 2 ? [baseFileRef] : [],
    linkedTaskId: null,
    createdAt: `2026-12-20T10:0${seq}:00.000Z`,
  });

  it('does not jump scroll to bottom when prepending older messages while self is last speaker, and displays resolved file metadata', () => {
    const scrollToSpy = vi.fn();
    const initialMessages = [makeMsg('m2', 2, 'u-other', '总图更新了'), makeMsg('m3', 3, 'u-self', '收到')];
    const olderPrepended = [makeMsg('m1', 1, 'u-other', '更早的消息'), ...initialMessages];
    const fileMeta = {
      [`${baseFileRef.resourceId}:pinned:${baseFileRef.revision.mode === 'pinned' ? baseFileRef.revision.versionId : ''}`]:
        {
          name: '溢洪道总平面布置图.pdf',
          extension: 'pdf',
          sizeBytes: 2_516_582,
          version: 3,
          status: 'available' as const,
        },
    };

    const renderTimeline = (msgs: DisplayMessageItem[]) => (
      <MessageTimeline
        conversationId="conv-1"
        conversationName="青溪水库设计群"
        currentUserId="u-self"
        messages={msgs}
        hasMore
        fileMetaByKey={fileMeta}
        reactionsByMsg={{}}
        onToggleReaction={() => {}}
        onLoadOlder={() => {}}
        onReply={() => {}}
        onConvertToTask={() => {}}
        onOpenTask={() => {}}
        onPreviewFile={() => {}}
        onRetrySend={() => {}}
        onEditFailed={() => {}}
        onDiscardFailed={() => {}}
        onMentionUser={() => {}}
        onDirectMessageUser={() => {}}
        onNearBottomChange={() => {}}
        onReachedBottom={() => {}}
      />
    );

    root = createRoot(container);
    act(() => {
      root!.render(renderTimeline(initialMessages));
    });

    // Real resolved filename + size + version rendered instead of UUID fallback
    expect(container.textContent).toContain('溢洪道总平面布置图.pdf');
    expect(container.textContent).toContain('2.4 MB · 固定 V3');

    const scroller = container.querySelector<HTMLDivElement>('[role="log"]')!;
    scroller.scrollTo = scrollToSpy;
    Object.defineProperty(scroller, 'scrollHeight', { value: 600, configurable: true });
    Object.defineProperty(scroller, 'clientHeight', { value: 300, configurable: true });
    scroller.scrollTop = 40;

    // Click "加载更早消息" to capture scroll snapshot, then prepend older message
    const loadOlderBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('加载更早消息')
    )!;
    act(() => {
      loadOlderBtn.click();
    });

    scrollToSpy.mockClear();
    Object.defineProperty(scroller, 'scrollHeight', { value: 780, configurable: true });

    act(() => {
      root!.render(renderTimeline(olderPrepended));
    });

    // Must NOT auto-scroll to bottom, and scrollTop must advance by height delta (40 + 180 = 220)
    expect(scrollToSpy).not.toHaveBeenCalled();
    expect(scroller.scrollTop).toBe(220);
  });
});

describe('RightDetailPanel confirmed-only shared files', () => {
  it('renders resolved filenames for confirmed attachments only', () => {
    const fileRef: FileRef = {
      v: 1,
      resourceId: '11111111-1111-4111-8111-111111111111',
      revision: { mode: 'latest' },
    };

    root = createRoot(container);
    act(() => {
      root!.render(
        <RightDetailPanel
          pane={{ kind: 'files' }}
          conversation={{
            id: 'conv-1',
            kind: 'project',
            title: '青溪水库设计群',
            projectId: 'QX-2026',
            memberCount: 4,
            unreadCount: 0,
            hasUnreadMentionMe: false,
            createdAt: '2026-12-20T08:00:00.000Z',
            updatedAt: '2026-12-20T10:00:00.000Z',
          }}
          messages={[
            {
              id: 'm1',
              seq: 1,
              conversationId: 'conv-1',
              senderUserId: 'u1',
              senderDisplayName: '周远',
              body: '',
              mentions: [],
              attachments: [fileRef],
              linkedTaskId: null,
              createdAt: '2026-12-20T10:00:00.000Z',
            },
          ]}
          members={[]}
          membersLoading={false}
          fileMetaByKey={{
            [`${fileRef.resourceId}:latest`]: {
              name: '纵剖面计算书.docx',
              extension: 'docx',
              sizeBytes: 512_000,
              version: 2,
              status: 'available',
            },
          }}
          currentUserId="u-self"
          onClose={() => {}}
          onJumpToMessage={() => {}}
          onPreviewFile={() => {}}
          onReloadMembers={async () => {}}
          onLeftGroup={() => {}}
          onMembersChanged={() => {}}
          onDirectMessageUser={() => {}}
        />
      );
    });

    expect(container.textContent).toContain('纵剖面计算书.docx');
    expect(container.textContent).toContain('500 KB');
  });
});

describe('AppShell canonical sidebar collapse & member search + unified popover exclusion', () => {
  it('filters conversations by member displayName & pinyin initials and toggles canonical AppShell edge pill', () => {
    const conversations = [
      {
        id: 'c1',
        kind: 'project' as const,
        title: '青溪水库设计群',
        projectId: 'QX-2026',
        memberCount: 4,
        unreadCount: 2,
        hasUnreadMentionMe: false,
        createdAt: '2026-12-20T08:00:00.000Z',
        updatedAt: '2026-12-20T10:00:00.000Z',
      },
      {
        id: 'c2',
        kind: 'group' as const,
        title: '综合讨论',
        memberCount: 2,
        unreadCount: 0,
        hasUnreadMentionMe: false,
        createdAt: '2026-12-20T08:00:00.000Z',
        updatedAt: '2026-12-20T09:00:00.000Z',
      },
    ];
    const membersByConv = {
      c1: [
        {
          userId: 'u-lin',
          displayName: '林知夏',
          subtitle: '水工结构',
          role: 'member' as const,
          lastReadSeq: 0,
          joinedAt: '2026-12-20T00:00:00.000Z',
        },
      ],
      c2: [],
    };

    function Harness() {
      const [search, setSearch] = React.useState('');
      const [tab, setTab] = React.useState<ConversationFilterTab>('all');
      const visible = filterConversations(conversations, membersByConv, tab, search);
      return (
        <SystemUIProvider>
          <AppShell
            appTitle="即时通讯"
            appIcon={<span>M</span>}
            sidebarWidth="wide"
            sidebarToggleLabel={{ expand: '展开会话列表', collapse: '收起会话列表' }}
            breadcrumb={<span>青溪水库设计群</span>}
            user={{ displayName: '许言', login: 'xuyan' }}
            renderSidebarTop={(collapsed) => (
              <ConversationSidebarControls
                collapsed={collapsed}
                search={search}
                filterTab={tab}
                onSearchChange={setSearch}
                onFilterTabChange={setTab}
                onCreateNew={() => {}}
              />
            )}
            renderNavigation={(collapsed) => (
              <ConversationSidebarList
                conversations={visible}
                totalCount={conversations.length}
                search={search}
                activeConvId="c1"
                draftPreviewsByConv={{}}
                collapsed={collapsed}
                onSelect={() => {}}
              />
            )}
          >
            <div>stage</div>
          </AppShell>
        </SystemUIProvider>
      );
    }

    root = createRoot(container);
    act(() => {
      root!.render(<Harness />);
    });

    // Search by member pinyin initial 'lzx' -> matches 青溪水库设计群 (via 林知夏), hides 综合讨论
    const searchInput = container.querySelector<HTMLInputElement>('input[type="search"], input')!;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    act(() => {
      setter.call(searchInput, 'lzx');
      searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(container.textContent).toContain('青溪水库设计群');
    expect(container.textContent).not.toContain('综合讨论');
    // Confirm ⌘K badge is gone (Cmd+K belongs to unified System Spotlight)
    expect(container.textContent).not.toContain('⌘K');

    // Click canonical AppShell centered right-edge collapse pill
    const sidebar = container.querySelector<HTMLElement>('[data-slot="sidebar"]')!;
    const toggleBtn = container.querySelector<HTMLButtonElement>(
      '[data-slot="app-shell-sidebar-toggle"]'
    )!;
    expect(sidebar.dataset.width).toBe('wide');
    expect(sidebar.dataset.state).toBe('expanded');
    act(() => {
      toggleBtn.click();
    });
    expect(sidebar.dataset.state).toBe('collapsed');
  });

  it('enforces single-popover mutual exclusion between @ mention and emoji picker', () => {
    const editorRef = React.createRef<RichMessageEditorHandle>();
    let currentPopover: ActiveMessagePopover = {
      kind: 'mention',
      anchor: { top: 500, bottom: 520, left: 320, right: 360, width: 40, height: 20 },
    };

    const renderComposer = () => (
      <MessageComposer
        editorRef={editorRef}
        disabled={false}
        canSend={false}
        currentUserId="u-self"
        members={[
          {
            userId: 'u-lin',
            displayName: '林知夏',
            role: 'member',
            lastReadSeq: 0,
            joinedAt: '2026-12-20T00:00:00.000Z',
          },
        ]}
        attachments={[]}
        fileMetaByKey={{}}
        replyTarget={null}
        unseenBelowCount={0}
        showScrollToLatest={false}
        activePopover={currentPopover}
        onSetPopover={(next) => {
          currentPopover = next;
        }}
        onSegmentsChange={() => {}}
        onRemoveAttachment={() => {}}
        onPreviewAttachment={() => {}}
        onCancelReply={() => {}}
        onOpenResourcePicker={() => {}}
        onPickFiles={() => {}}
        onSend={() => {}}
        onScrollToLatest={() => {}}
      />
    );

    root = createRoot(container);
    act(() => {
      root!.render(renderComposer());
    });
    expect(document.body.querySelector('[data-message-popover="mention"]')).toBeTruthy();
    expect(document.body.querySelector('[data-message-popover="emoji"]')).toBeNull();

    // Clicking emoji replaces mention popover cleanly (never both visible)
    const emojiBtn = container.querySelector<HTMLButtonElement>('[aria-label="表情"]')!;
    act(() => {
      emojiBtn.click();
    });
    act(() => {
      root!.render(renderComposer());
    });
    expect(document.body.querySelector('[data-message-popover="mention"]')).toBeNull();
    expect(document.body.querySelector('[data-message-popover="emoji"]')).toBeTruthy();
  });

  it('keeps @ candidate person name shrink-0 (never squeezed) with leaf department only, and displays full profile in UserProfileHoverCard', () => {
    const parsed = parseMemberProfileMeta({
      subtitle: '水利水电规划设计总院 / 水工结构设计二室 · @linzhixia',
    });
    expect(parsed).toEqual({
      leafDept: '水工结构设计二室',
      fullDeptPath: '水利水电规划设计总院 / 水工结构设计二室',
      username: 'linzhixia',
    });

    const editorRef = React.createRef<RichMessageEditorHandle>();
    root = createRoot(container);
    act(() => {
      root!.render(
        <div>
          <MessageComposer
            editorRef={editorRef}
            disabled={false}
            canSend={false}
            currentUserId="u-self"
            members={[
              {
                userId: 'u-lin',
                displayName: '林知夏',
                subtitle: '水利水电规划设计总院 / 水工结构设计二室 · @linzhixia',
                role: 'owner',
                lastReadSeq: 0,
                joinedAt: '2026-12-20T00:00:00.000Z',
              },
            ]}
            attachments={[]}
            fileMetaByKey={{}}
            replyTarget={null}
            unseenBelowCount={0}
            showScrollToLatest={false}
            activePopover={{
              kind: 'mention',
              anchor: { top: 420, bottom: 440, left: 240, right: 280, width: 40, height: 20 },
            }}
            onSetPopover={() => {}}
            onSegmentsChange={() => {}}
            onRemoveAttachment={() => {}}
            onPreviewAttachment={() => {}}
            onCancelReply={() => {}}
            onOpenResourcePicker={() => {}}
            onPickFiles={() => {}}
            onSend={() => {}}
            onScrollToLatest={() => {}}
          />
          <UserProfileHoverCard
            open
            userId="u-lin"
            displayName="林知夏"
            subtitle="水利水电规划设计总院 / 水工结构设计二室 · @linzhixia"
            role="owner"
            onDirectMessage={() => {}}
            onMention={() => {}}
          >
            <span>trigger</span>
          </UserProfileHoverCard>
        </div>
      );
    });

    const nameEl = document.body.querySelector<HTMLElement>('[data-testid="mention-candidate-name-u-lin"]')!;
    const deptEl = document.body.querySelector<HTMLElement>('[data-testid="mention-candidate-dept-u-lin"]')!;
    expect(nameEl.textContent).toBe('林知夏');
    expect(nameEl.className).toContain('shrink-0');
    expect(deptEl.textContent).toBe('水工结构设计二室');
    expect(deptEl.textContent).not.toContain('@linzhixia');

    const hoverCardEl = document.body.querySelector<HTMLElement>(
      '[data-testid="user-profile-hover-card-u-lin"]'
    )!;
    expect(hoverCardEl).toBeTruthy();
    expect(hoverCardEl.textContent).toContain('林知夏');
    expect(hoverCardEl.textContent).toContain('水利水电规划设计总院 / 水工结构设计二室');
    expect(hoverCardEl.textContent).toContain('@linzhixia');
    expect(hoverCardEl.textContent).toContain('发私信');
    expect(hoverCardEl.textContent).toContain('@TA');
  });

  it('syncs AI agent reply copy over HTTP LAN (navigator.clipboard undefined) and accepts dragged text & file-ref clipboard cards in MessageComposer', async () => {
    const originalClipboard = navigator.clipboard;
    const originalExecCommand = document.execCommand;
    const execCommandSpy = vi.fn(() => true);
    Object.defineProperty(navigator, 'clipboard', {
      value: undefined,
      configurable: true,
    });
    Object.defineProperty(document, 'execCommand', {
      value: execCommandSpy,
      configurable: true,
      writable: true,
    });

    const recordedTexts: string[] = [];
    const onClipboardWrite = (e: Event) => {
      const detail = (e as CustomEvent<{ text?: string }>).detail;
      if (detail?.text) recordedTexts.push(detail.text);
    };
    window.addEventListener(SWHI_CLIPBOARD_WRITE_EVENT, onClipboardWrite);

    try {
      const editorRef = React.createRef<RichMessageEditorHandle>();
      const segmentsHistory: MessageSegment[][] = [];
      const attachedRefs: FileRef[][] = [];

      const agentMsg: DisplayMessageItem = {
        id: 'msg-agent-1',
        conversationId: 'conv-1',
        seq: 1,
        senderUserId: 'agent-bot',
        senderDisplayName: '水工校审助手',
        senderKind: 'agent',
        body: '校审通过：溢洪道消力池底板抗浮稳定系数满足规范要求。',
        attachments: [],
        mentions: [],
        createdAt: '2026-12-28T08:00:00.000Z',
      };

      root = createRoot(container);
      await act(async () => {
        root!.render(
          <SystemUIProvider toaster={false} reducedMotion>
            <div>
              <AgentTurnRow
                msg={agentMsg}
                flashed={false}
                fileMetaByKey={{}}
                onToggleReaction={() => {}}
                onJumpToMessage={() => {}}
                onReply={() => {}}
                onConvertToTask={() => {}}
                onOpenTask={() => {}}
                onPreviewFile={() => {}}
              />
              <MessageComposer
                editorRef={editorRef}
                disabled={false}
                canSend={false}
                currentUserId="u-self"
                members={[]}
                attachments={[]}
                fileMetaByKey={{}}
                replyTarget={null}
                unseenBelowCount={0}
                showScrollToLatest={false}
                activePopover={null}
                onSetPopover={() => {}}
                onSegmentsChange={(segs) => segmentsHistory.push(segs)}
                onPasteFileRefs={(refs) => attachedRefs.push(refs)}
                onRemoveAttachment={() => {}}
                onPreviewAttachment={() => {}}
                onCancelReply={() => {}}
                onOpenResourcePicker={() => {}}
                onPickFiles={() => {}}
                onSend={() => {}}
                onScrollToLatest={() => {}}
              />
            </div>
          </SystemUIProvider>
        );
      });

      // 1. Click AI Agent "复制回复" button with navigator.clipboard === undefined (HTTP LAN)
      const copyReplyBtn = container.querySelector<HTMLButtonElement>(
        '[aria-label="复制回复"]'
      );
      expect(copyReplyBtn).not.toBeNull();
      await act(async () => {
        copyReplyBtn!.click();
      });
      expect(execCommandSpy).toHaveBeenCalledWith('copy');
      expect(recordedTexts).toContain(
        '校审通过：溢洪道消力池底板抗浮稳定系数满足规范要求。'
      );
      expect(container.querySelector('[aria-label="已复制"]')).not.toBeNull();

      // 2. Drag & drop a text clipboard card onto MessageComposer
      const editorEl = container.querySelector<HTMLElement>('.msg-editor')!;
      const textDrop = new Event('drop', { bubbles: true, cancelable: true });
      Object.defineProperty(textDrop, 'dataTransfer', {
        value: {
          files: [],
          types: ['text/plain', SWHI_CLIPBOARD_DRAG_MIME],
          getData: (mime: string) =>
            mime === 'text/plain' ? '拖拽进来的工程编号 SWHI-2026' : '',
        },
      });
      await act(async () => {
        editorEl.dispatchEvent(textDrop);
      });
      expect(textDrop.defaultPrevented).toBe(true);
      expect(segmentsHistory.at(-1)).toEqual([
        { kind: 'text', text: '拖拽进来的工程编号 SWHI-2026' },
      ]);

      // 3. Drag & drop a SWHI file-ref clipboard card onto MessageComposer -> attaches FileRef without raw JSON
      const filePayload = serializeFilesForClipboard([
        {
          id: '11111111-1111-4111-8111-111111111111',
          kind: 'file',
          name: '消力池结构图_v4.pdf',
        },
      ])!;
      const fileDrop = new Event('drop', { bubbles: true, cancelable: true });
      Object.defineProperty(fileDrop, 'dataTransfer', {
        value: {
          files: [],
          types: ['text/plain', SWHI_CLIPBOARD_DRAG_MIME],
          getData: (mime: string) => (mime === 'text/plain' ? filePayload : ''),
        },
      });
      await act(async () => {
        editorEl.dispatchEvent(fileDrop);
      });
      expect(fileDrop.defaultPrevented).toBe(true);
      expect(attachedRefs).toHaveLength(1);
      expect(attachedRefs[0]?.[0]?.resourceId).toBe(
        '11111111-1111-4111-8111-111111111111'
      );

      // 4. In Edit Message mode (editingTarget set), pasting a file-ref card must NOT leak raw JSON into plain text
      const beforeEditCount = segmentsHistory.length;
      await act(async () => {
        root!.render(
          <SystemUIProvider toaster={false} reducedMotion>
            <MessageComposer
              editorRef={editorRef}
              disabled={false}
              canSend={false}
              currentUserId="u-self"
              members={[]}
              attachments={[]}
              fileMetaByKey={{}}
              replyTarget={null}
              editingTarget={{ ...agentMsg, senderUserId: 'u-self', senderKind: 'user' }}
              unseenBelowCount={0}
              showScrollToLatest={false}
              activePopover={null}
              onSetPopover={() => {}}
              onSegmentsChange={(segs) => segmentsHistory.push(segs)}
              onPasteFileRefs={(refs) => attachedRefs.push(refs)}
              onRemoveAttachment={() => {}}
              onPreviewAttachment={() => {}}
              onCancelReply={() => {}}
              onOpenResourcePicker={() => {}}
              onPickFiles={() => {}}
              onSend={() => {}}
              onScrollToLatest={() => {}}
            />
          </SystemUIProvider>
        );
      });
      const editEditorEl = container.querySelector<HTMLElement>('.msg-editor')!;
      const pasteEvt = new Event('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(pasteEvt, 'clipboardData', {
        value: {
          files: [],
          getData: (mime: string) => (mime === 'text/plain' ? filePayload : ''),
        },
      });
      await act(async () => {
        editEditorEl.dispatchEvent(pasteEvt);
      });
      expect(pasteEvt.defaultPrevented).toBe(true);
      expect(attachedRefs).toHaveLength(1);
      expect(segmentsHistory.length).toBe(beforeEditCount);

      // 5. Full chat window stage drop (Safari cross-origin simulation where custom MIME is stripped)
      //    + 0ms optimistic attachment card preview + copying attachment from chat to clipboard
      let dragStateListener: ClipboardDragStateHandler | null = null;
      const completeDropSpy = vi.fn().mockResolvedValue(undefined);
      const stageFilePayload = serializeFilesForClipboard([
        {
          id: '22222222-2222-4222-8222-222222222222',
          kind: 'file',
          name: '水轮机选型报告.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 307_200,
        },
      ])!;
      let activeDrag: ActiveClipboardDrag | null = {
        active: true,
        kind: 'file-ref',
        previewText: '水轮机选型报告.pdf',
        text: stageFilePayload,
      };
      const pasteHook: {
        current: ((payload: { text: string; kind: 'file-ref' | 'text' }) => boolean | void) | null;
      } = { current: null };
      const fakeSdkRef = {
        current: {
          clipboard: {
            getActiveDrag: () => activeDrag,
            onDragStateChange: (fn: ClipboardDragStateHandler) => {
              dragStateListener = fn;
              return () => {
                dragStateListener = null;
              };
            },
            onPasteText: (fn: (payload: { text: string; kind: 'file-ref' | 'text' }) => boolean | void) => {
              pasteHook.current = fn;
              return () => {
                pasteHook.current = null;
              };
            },
            completeDrop: async () => {
              activeDrag = null;
              await completeDropSpy();
            },
          },
        } as unknown as WorkspaceClient,
      };

      function StageHarness() {
        const [draftAtts, setDraftAtts] = React.useState<FileRef[]>([]);
        const metaByKey = useFileMetadataCache(false, [], draftAtts);
        return (
          <SystemUIProvider toaster={false} reducedMotion>
            <MessageStageDropZone
              sdkRef={fakeSdkRef}
              sdkConnected
              disabled={false}
              conversationTitle="机电专业校审群"
              allowAttachments
              onUploadFiles={() => {}}
              onPasteFileRefs={(refs) => setDraftAtts(refs)}
              onInsertText={() => {}}
            >
              <MessageComposer
                editorRef={editorRef}
                disabled={false}
                canSend={draftAtts.length > 0}
                currentUserId="u-self"
                members={[]}
                attachments={draftAtts}
                fileMetaByKey={metaByKey}
                replyTarget={null}
                unseenBelowCount={0}
                showScrollToLatest={false}
                activePopover={null}
                onSetPopover={() => {}}
                onSegmentsChange={() => {}}
                onPasteFileRefs={(refs) => setDraftAtts(refs)}
                onRemoveAttachment={() => {}}
                onPreviewAttachment={() => {}}
                onCancelReply={() => {}}
                onOpenResourcePicker={() => {}}
                onPickFiles={() => {}}
                onSend={() => {}}
                onScrollToLatest={() => {}}
              />
              <AttachmentButton
                file={{
                  v: 1,
                  resourceId: '55555555-5555-4555-8555-555555555555',
                  revision: { mode: 'latest' },
                }}
                meta={{
                  name: '导流洞施工图.dwg',
                  extension: 'dwg',
                  mimeType: 'image/vnd.dwg',
                  sizeBytes: 512_000,
                  status: 'available',
                }}
                onPreview={() => {}}
              />
            </MessageStageDropZone>
          </SystemUIProvider>
        );
      }

      await act(async () => {
        root!.render(<StageHarness />);
      });

      // Host pointer-drag entering Message window lights up <DropOverlay> immediately without needing cross-origin HTML5 dragover
      expect(container.querySelector('[data-testid="message-drop-overlay"]')?.textContent).toContain(
        '水轮机选型报告.pdf'
      );

      // Releasing pointer over Message window delivers onPasteText -> attaches FileRef at 0ms even without focused editor!
      await act(async () => {
        const handled = pasteHook.current?.({ text: stageFilePayload, kind: 'file-ref' });
        expect(handled).toBe(true);
      });
      expect(
        container.querySelector('[aria-label*="水轮机选型报告.pdf"]')
      ).not.toBeNull();
      expect(container.textContent).toContain('水轮机选型报告.pdf');
      expect(container.textContent).not.toContain('正在读取附件…');
      expect(dragStateListener).not.toBeNull();

      // Click "复制文件 ... 到粘贴板" on a chat message attachment -> emits valid swhi-files-clipboard:v1
      const copyAttBtn = container.querySelector<HTMLButtonElement>(
        '[aria-label="复制文件 导流洞施工图.dwg 到粘贴板"]'
      )!;
      await act(async () => {
        copyAttBtn.click();
      });
      const lastCopied = recordedTexts.at(-1) ?? '';
      expect(parseClipboardNodesFromText(lastCopied)?.[0]?.name).toBe('导流洞施工图.dwg');

      // Dropping directly onto inner `.msg-editor` also calls completeDrop via MessageStageDragContext!
      activeDrag = {
        active: true,
        kind: 'file-ref',
        previewText: '导流洞施工图.dwg',
        text: lastCopied,
      };
      await act(async () => {
        dragStateListener?.(activeDrag!);
      });
      const innerEditor = container.querySelector<HTMLElement>('.msg-editor')!;
      const innerDrop = new Event('drop', { bubbles: true, cancelable: true });
      Object.defineProperty(innerDrop, 'dataTransfer', {
        value: {
          types: ['text/plain'],
          files: [],
          getData: (mime: string) => (mime === 'text/plain' ? lastCopied : ''),
        },
      });
      await act(async () => {
        innerEditor.dispatchEvent(innerDrop);
      });
      expect(completeDropSpy).toHaveBeenCalledTimes(1);
      expect(container.textContent).toContain('导流洞施工图.dwg');

      // MF-1 regression: when a non-composer <input> (e.g. sidebar search or dialog input) has focus,
      // onPasteText returns `false` so @swhi/system-sdk pastes into that focused input instead of hijacking chat draft!
      const sidebarSearch = document.createElement('input');
      sidebarSearch.type = 'search';
      container.appendChild(sidebarSearch);
      sidebarSearch.focus();
      expect(document.activeElement).toBe(sidebarSearch);
      await act(async () => {
        expect(pasteHook.current?.({ text: '搜索关键词', kind: 'text' })).toBe(false);
      });
    } finally {
      window.removeEventListener(SWHI_CLIPBOARD_WRITE_EVENT, onClipboardWrite);
      Object.defineProperty(navigator, 'clipboard', {
        value: originalClipboard,
        configurable: true,
      });
      Object.defineProperty(document, 'execCommand', {
        value: originalExecCommand,
        configurable: true,
        writable: true,
      });
    }
  });
});
