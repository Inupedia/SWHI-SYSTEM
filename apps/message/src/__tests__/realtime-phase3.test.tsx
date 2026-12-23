// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ConversationSummary, MessageItem } from '@swhi/system-contracts';
import { SystemUIProvider } from '@swhi/system-ui';
import type { ConversationMemberItem } from '../api';
import { MessageComposer } from '../MessageComposer';
import { MessageTimeline, type DisplayMessageItem } from '../MessageTimeline';
import type { ActiveMessagePopover } from '../popover-types';
import type { RichMessageEditorHandle } from '../RichMessageEditor';
import { patchConversationListOnMessage } from '../useMessageStream';
import { computeMessageReadReceipt } from '../useRealtimePresence';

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

const USER_SELF = '11111111-1111-4111-8111-111111111111';
const USER_LIN = '22222222-2222-4222-8222-222222222222';
const USER_ZHOU = '33333333-3333-4333-8333-333333333333';
const AGENT_SLOT = '99999999-9999-4999-8999-999999999999';

const CONV_PINNED = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CONV_OLDER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CONV_TARGET = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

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

describe('Phase 3 O(1) patchConversationListOnMessage', () => {
  const initialList: ConversationSummary[] = [
    {
      id: CONV_PINNED,
      kind: 'project',
      title: '置顶主群',
      memberCount: 8,
      unreadCount: 0,
      hasUnreadMentionMe: false,
      pinnedAt: '2026-12-22T07:00:00.000Z',
      createdAt: '2026-12-22T07:00:00.000Z',
      updatedAt: '2026-12-22T08:00:00.000Z',
    },
    {
      id: CONV_OLDER,
      kind: 'group',
      title: '水文校核组',
      memberCount: 5,
      unreadCount: 1,
      hasUnreadMentionMe: false,
      createdAt: '2026-12-22T07:00:00.000Z',
      updatedAt: '2026-12-22T09:00:00.000Z',
    },
    {
      id: CONV_TARGET,
      kind: 'project',
      title: '泄洪洞专项群',
      memberCount: 6,
      unreadCount: 0,
      hasUnreadMentionMe: false,
      createdAt: '2026-12-22T07:00:00.000Z',
      updatedAt: '2026-12-22T08:30:00.000Z',
    },
  ];

  const incomingMsg: MessageItem = {
    id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
    seq: 12,
    conversationId: CONV_TARGET,
    senderUserId: USER_LIN,
    senderDisplayName: '林知夏',
    body: '@所有人 请核对底板配筋图',
    mentions: [{ v: 1, type: 'user', id: 'all', provider: 'system.message', label: '所有人' }],
    attachments: [],
    linkedTaskId: null,
    createdAt: '2026-12-22T10:15:00.000Z',
  };

  it('patches unread count, @mention flag, preview, and sort order locally without HTTP refetch', () => {
    const patched = patchConversationListOnMessage(initialList, {
      eventType: 'message.created',
      conversationId: CONV_TARGET,
      message: incomingMsg,
      summary: {
        lastMessagePreview: '@所有人 请核对底板配筋图',
        lastMessageSeq: 12,
        lastMessageAt: '2026-12-22T10:15:00.000Z',
        updatedAt: '2026-12-22T10:15:00.000Z',
        senderUserId: USER_LIN,
        mentionedUserIds: [],
        hasMentionAll: true,
      },
      currentUserId: USER_SELF,
      isActivelyReading: false,
    });

    expect(patched.matched).toBe(true);
    // Pinned stays #1; CONV_TARGET jumps above CONV_OLDER to #2
    expect(patched.next.map((c) => c.id)).toEqual([CONV_PINNED, CONV_TARGET, CONV_OLDER]);
    expect(patched.next[1]).toMatchObject({
      id: CONV_TARGET,
      unreadCount: 1,
      hasUnreadMentionMe: true,
      lastMessagePreview: '@所有人 请核对底板配筋图',
    });

    // Reaction update on an older message (no summary) keeps preview & sort order untouched
    const afterReaction = patchConversationListOnMessage(patched.next, {
      eventType: 'message.updated',
      conversationId: CONV_OLDER,
      message: { ...incomingMsg, conversationId: CONV_OLDER, seq: 2, body: '旧消息点赞' },
      currentUserId: USER_SELF,
      isActivelyReading: false,
    });
    expect(afterReaction.matched).toBe(true);
    expect(afterReaction.next.map((c) => c.id)).toEqual([CONV_PINNED, CONV_TARGET, CONV_OLDER]);

    // Unknown conversation signals fallback refresh
    const unknown = patchConversationListOnMessage(initialList, {
      eventType: 'message.created',
      conversationId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
      message: { ...incomingMsg, conversationId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee' },
      currentUserId: USER_SELF,
      isActivelyReading: false,
    });
    expect(unknown.matched).toBe(false);
  });
});

describe('Phase 3 Typing indicator & group/direct Read Receipts popover', () => {
  const members: ConversationMemberItem[] = [
    {
      userId: USER_SELF,
      displayName: '许言',
      role: 'owner',
      memberKind: 'user',
      lastReadSeq: 10,
      joinedAt: '2026-12-22T08:00:00.000Z',
    },
    {
      userId: USER_LIN,
      displayName: '林知夏',
      role: 'member',
      memberKind: 'user',
      lastReadSeq: 10,
      joinedAt: '2026-12-22T08:00:00.000Z',
    },
    {
      userId: USER_ZHOU,
      displayName: '周远',
      role: 'member',
      memberKind: 'user',
      lastReadSeq: 5,
      joinedAt: '2026-12-22T08:00:00.000Z',
    },
    {
      userId: AGENT_SLOT,
      displayName: '水工规范助手',
      role: 'member',
      memberKind: 'agent',
      lastReadSeq: 0,
      joinedAt: '2026-12-22T08:00:00.000Z',
    },
  ];

  it('excludes agent slots from read receipt denominator and opens read/unread member popover on click', () => {
    const partial = computeMessageReadReceipt({
      messageSeq: 10,
      senderUserId: USER_SELF,
      conversationKind: 'project',
      members,
    });
    expect(partial).toMatchObject({
      label: '1 人已读',
      allRead: false,
      readCount: 1,
      totalPeers: 2, // excludes self and agent slot!
      interactive: true,
    });

    const allRead = computeMessageReadReceipt({
      messageSeq: 5,
      senderUserId: USER_SELF,
      conversationKind: 'project',
      members,
    });
    expect(allRead?.label).toBe('全部已读');

    const directRead = computeMessageReadReceipt({
      messageSeq: 10,
      senderUserId: USER_SELF,
      conversationKind: 'direct',
      members: members.slice(0, 2),
    });
    expect(directRead).toMatchObject({ label: '已读', interactive: false });

    const ownMsg: DisplayMessageItem = {
      id: 'msg-own-10',
      seq: 10,
      conversationId: CONV_TARGET,
      senderUserId: USER_SELF,
      senderDisplayName: '许言',
      body: '已上传泄洪洞最新断面校核表',
      mentions: [],
      attachments: [],
      linkedTaskId: null,
      createdAt: '2026-12-22T10:20:00.000Z',
    };

    const editorRef = React.createRef<RichMessageEditorHandle>();

    function InteractiveHarness() {
      const [popover, setPopover] = React.useState<ActiveMessagePopover>(null);
      return (
        <SystemUIProvider>
          <div>
            <MessageTimeline
              conversationId={CONV_TARGET}
              conversationName="泄洪洞专项群"
              conversationKind="project"
              members={members}
              currentUserId={USER_SELF}
              messages={[ownMsg]}
              hasMore={false}
              fileMetaByKey={{}}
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
            <MessageComposer
              editorRef={editorRef}
              disabled={false}
              canSend={false}
              currentUserId={USER_SELF}
              members={members}
              typingUsers={[
                { userId: USER_LIN, displayName: '林知夏' },
                { userId: USER_ZHOU, displayName: '周远' },
              ]}
              attachments={[]}
              fileMetaByKey={{}}
              replyTarget={null}
              unseenBelowCount={0}
              showScrollToLatest={false}
              activePopover={popover}
              onSetPopover={setPopover}
              onSegmentsChange={() => {}}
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
    }

    root = createRoot(container);
    act(() => {
      root!.render(<InteractiveHarness />);
    });

    // Typing indicator rendered above composer
    const typingEl = container.querySelector('[data-testid="typing-indicator"]');
    expect(typingEl?.textContent).toContain('林知夏、周远 正在输入...');

    // Group read receipt pill rendered on own message
    const receiptBtn = container.querySelector<HTMLButtonElement>(
      '[data-testid="message-read-receipt"]'
    )!;
    expect(receiptBtn.textContent).toContain('1 人已读');

    // Clicking opens floating read/unread member breakdown popover
    act(() => {
      receiptBtn.click();
    });
    const popoverEl = document.querySelector('[data-message-popover="readReceipts"]');
    expect(popoverEl).toBeTruthy();
    expect(popoverEl?.textContent).toContain('1 / 2 已读');
    expect(popoverEl?.textContent).toContain('已读 (1)');
    expect(popoverEl?.textContent).toContain('林知夏');
    expect(popoverEl?.textContent).toContain('未读 (1)');
    expect(popoverEl?.textContent).toContain('周远');
  });

  it('keeps unread/read receipt visibly shown on every consecutive grouped own message (not only the last one)', () => {
    const members: ConversationMemberItem[] = [
      {
        userId: USER_SELF,
        displayName: '许言',
        role: 'owner',
        memberKind: 'user',
        lastReadSeq: 12,
        joinedAt: '2026-12-20T09:00:00.000Z',
      },
      {
        userId: USER_LIN,
        displayName: '林知夏',
        role: 'member',
        memberKind: 'user',
        lastReadSeq: 10,
        joinedAt: '2026-12-20T09:00:00.000Z',
      },
    ];
    const burst: MessageItem[] = [
      {
        id: 'msg-10',
        seq: 10,
        conversationId: CONV_TARGET,
        senderUserId: USER_SELF,
        senderDisplayName: '许言',
        body: '第一条消息',
        mentions: [],
        attachments: [],
        linkedTaskId: null,
        createdAt: '2026-12-22T10:20:00.000Z',
      },
      {
        id: 'msg-11',
        seq: 11,
        conversationId: CONV_TARGET,
        senderUserId: USER_SELF,
        senderDisplayName: '许言',
        body: '第二条消息',
        mentions: [],
        attachments: [],
        linkedTaskId: null,
        createdAt: '2026-12-22T10:20:15.000Z',
      },
      {
        id: 'msg-12',
        seq: 12,
        conversationId: CONV_TARGET,
        senderUserId: USER_SELF,
        senderDisplayName: '许言',
        body: '第三条消息',
        mentions: [],
        attachments: [],
        linkedTaskId: null,
        createdAt: '2026-12-22T10:20:30.000Z',
      },
    ];

    root = createRoot(container);
    act(() => {
      root!.render(
        <SystemUIProvider>
          <MessageTimeline
            conversationId={CONV_TARGET}
            conversationName="林知夏"
            conversationKind="direct"
            members={members}
            currentUserId={USER_SELF}
            messages={burst}
            hasMore={false}
            fileMetaByKey={{}}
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
        </SystemUIProvider>
      );
    });

    const receipts = Array.from(
      container.querySelectorAll<HTMLElement>('[data-testid="message-read-receipt"]')
    );
    expect(receipts.map((el) => el.textContent)).toEqual(['已读', '未读', '未读']);
    for (const el of receipts) {
      expect(el.className).not.toContain('opacity-0');
    }
  });
});
