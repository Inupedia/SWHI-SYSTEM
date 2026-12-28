// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ConversationSummary, MessageItem } from '@swhi/system-contracts';
import { SystemUIProvider } from '@swhi/system-ui';
import {
  computeEffectiveUnreadTotal,
  isMessageEditable,
} from '../chat-format';
import {
  ConversationSidebarList,
  filterArchivedConversations,
  filterConversations,
} from '../ConversationSidebar';
import { MessageComposer } from '../MessageComposer';
import { MessageTimeline, type DisplayMessageItem } from '../MessageTimeline';
import type { RichMessageEditorHandle } from '../RichMessageEditor';
import { RightDetailPanel } from '../RightDetailPanel';
import { applyMessageDelta } from '../useMessageStream';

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

describe('Phase 1 conversation pin, mute de-noising & archive filtering', () => {
  const sampleConversations: ConversationSummary[] = [
    {
      id: '11111111-1111-4111-8111-111111111111',
      kind: 'group',
      title: '普通未置顶群',
      memberCount: 5,
      unreadCount: 3,
      hasUnreadMentionMe: false,
      notifyLevel: 'all',
      createdAt: '2026-12-22T08:00:00.000Z',
      updatedAt: '2026-12-22T10:00:00.000Z',
    },
    {
      id: '22222222-2222-4222-8222-222222222222',
      kind: 'project',
      title: '置顶项目主群',
      projectId: 'QX-2026',
      memberCount: 12,
      unreadCount: 0,
      hasUnreadMentionMe: false,
      notifyLevel: 'all',
      pinnedAt: '2026-12-22T09:00:00.000Z',
      createdAt: '2026-12-22T07:00:00.000Z',
      updatedAt: '2026-12-22T08:30:00.000Z',
    },
    {
      id: '33333333-3333-4333-8333-333333333333',
      kind: 'department',
      title: '免打扰部门群',
      memberCount: 20,
      unreadCount: 8,
      hasUnreadMentionMe: false,
      notifyLevel: 'none',
      createdAt: '2026-12-22T07:00:00.000Z',
      updatedAt: '2026-12-22T10:30:00.000Z',
    },
    {
      id: '44444444-4444-4444-8444-444444444444',
      kind: 'group',
      title: '已归档历史群',
      memberCount: 4,
      unreadCount: 2,
      hasUnreadMentionMe: false,
      notifyLevel: 'all',
      archivedAt: '2026-12-22T09:30:00.000Z',
      createdAt: '2026-12-22T06:00:00.000Z',
      updatedAt: '2026-12-22T09:30:00.000Z',
    },
  ];

  it('sorts pinned conversations first, hides archived chats from main tabs, and excludes muted chats from unread totals', () => {
    const allVisible = filterConversations(sampleConversations, {}, 'all', '');
    expect(allVisible.map((c) => c.title)).toEqual([
      '置顶项目主群',
      '免打扰部门群',
      '普通未置顶群',
    ]);

    const unreadVisible = filterConversations(sampleConversations, {}, 'unread', '');
    expect(unreadVisible.map((c) => c.title)).toEqual(['普通未置顶群']);

    const archivedVisible = filterArchivedConversations(sampleConversations, {}, '');
    expect(archivedVisible.map((c) => c.title)).toEqual(['已归档历史群']);

    // Effective unread excludes both muted ('none') and archived chats
    expect(computeEffectiveUnreadTotal(sampleConversations)).toBe(3);

    root = createRoot(container);
    act(() => {
      root!.render(
        <SystemUIProvider>
          <ConversationSidebarList
            conversations={allVisible}
            archivedConversations={archivedVisible}
            totalCount={sampleConversations.length}
            search=""
            activeConvId={allVisible[0]!.id}
            draftPreviewsByConv={{}}
            collapsed={false}
            onSelect={() => {}}
          />
        </SystemUIProvider>
      );
    });
    expect(container.textContent).toContain('置顶');
    expect(container.textContent).toContain('最近');
    expect(container.textContent).toContain('已归档');
  });
});

describe('Safe pure-React Markdown/code rendering & ADR-030 Agent reserved UI slots', () => {
  it('renders fenced code blocks without XSS HTML injection, displays edited/forwarded markers, and renders reserved agent slots', () => {
    const nowIso = new Date().toISOString();
    const userCodeMsg: DisplayMessageItem = {
      id: 'm-code',
      seq: 1,
      conversationId: 'conv-1',
      senderUserId: 'u-self',
      senderDisplayName: '许言',
      senderKind: 'user',
      status: 'complete',
      body: '请核对脚本 <script>window.__xss = true</script>\n```sql\nSELECT * FROM dam_sensors;\n```',
      editedAt: nowIso,
      forwardedFrom: {
        messageId: '44444444-4444-4444-8444-444444444444',
        conversationId: '33333333-3333-4333-8333-333333333333',
        conversationTitle: '水文监测群',
        senderDisplayName: '林知夏',
        createdAt: nowIso,
      },
      mentions: [],
      attachments: [],
      linkedTaskId: null,
      createdAt: nowIso,
    };

    const streamingAgentMsg: DisplayMessageItem = {
      id: 'm-agent-stream',
      seq: 2,
      conversationId: 'conv-1',
      senderUserId: 'a-1',
      senderDisplayName: '水工规范助手',
      senderKind: 'agent',
      status: 'streaming',
      body: '正在检索溢洪道消能防冲条款',
      mentions: [],
      attachments: [],
      linkedTaskId: null,
      createdAt: nowIso,
    };

    const approvalCardMsg: DisplayMessageItem = {
      id: 'm-agent-approval',
      seq: 3,
      conversationId: 'conv-1',
      senderUserId: 'a-1',
      senderDisplayName: '水工规范助手',
      senderKind: 'agent',
      status: 'complete',
      body: '请求执行参数变更',
      card: {
        kind: 'approval_request',
        title: '提交闸门开度校核结果',
        statusLabel: '待确认',
        actions: [
          { id: 'approve', label: '批准执行', kind: 'agent_callback', primary: true },
        ],
      },
      mentions: [],
      attachments: [],
      linkedTaskId: null,
      createdAt: nowIso,
    };

    expect(isMessageEditable(userCodeMsg, 'u-self')).toBe(true);
    expect(isMessageEditable(streamingAgentMsg, 'a-1')).toBe(false);

    // Pure streaming delta merge helper (accumulating both reasoningDelta and deltaText)
    const afterReasoningDelta = applyMessageDelta([streamingAgentMsg as MessageItem], {
      type: 'message.delta',
      conversationId: '33333333-3333-4333-8333-333333333333',
      messageId: 'm-agent-stream',
      seq: 2,
      deltaText: '',
      reasoningDelta: '先检索水利规范章节…',
      status: 'streaming',
    });
    expect(afterReasoningDelta[0]!.metadata).toMatchObject({
      reasoningContent: '先检索水利规范章节…',
    });

    const afterDelta = applyMessageDelta(afterReasoningDelta, {
      type: 'message.delta',
      conversationId: '33333333-3333-4333-8333-333333333333',
      messageId: 'm-agent-stream',
      seq: 2,
      deltaText: '（SL 253-2018）',
      status: 'complete',
    });
    expect(afterDelta[0]!.body).toBe('正在检索溢洪道消能防冲条款（SL 253-2018）');
    expect(afterDelta[0]!.status).toBe('complete');

    root = createRoot(container);
    act(() => {
      root!.render(
        <SystemUIProvider toaster={false}>
          <MessageTimeline
            conversationId="conv-1"
            conversationName="青溪水库设计群"
            currentUserId="u-self"
            messages={[
              userCodeMsg,
              {
                ...streamingAgentMsg,
                metadata: { reasoningContent: '正在校核水力半径与弗劳德数…' },
              },
              approvalCardMsg,
            ]}
            hasMore={false}
            agentStatus={{
              type: 'agent.status',
              conversationId: '33333333-3333-4333-8333-333333333333',
              agentId: 'a-1',
              agentDisplayName: '水工规范助手',
              phase: 'calling_tool',
            }}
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

    // Zero <script> elements injected
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('[data-testid="message-code-block"]')?.textContent).toContain(
      'SELECT * FROM dam_sensors;'
    );
    expect(container.textContent).toContain('(已编辑)');
    expect(container.textContent).toContain('转发自 水文监测群 · 林知夏');
    expect(container.textContent).toContain('智能体');
    expect(container.querySelector('[data-ai-role="assistant"]')).toBeTruthy();
    const reasoningEl = container.querySelector('[data-testid="ai-reasoning"]')!;
    expect(reasoningEl.textContent).toContain('思考过程');
    act(() => {
      reasoningEl.querySelector<HTMLButtonElement>('button')?.click();
    });
    expect(reasoningEl.textContent).toContain('正在校核水力半径与弗劳德数');
    expect(container.querySelector('[data-testid="agent-streaming-indicator"]')).toBeTruthy();
    expect(container.querySelector('[data-testid="agent-status-indicator"]')).toBeTruthy();

    const approveBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('批准执行')
    )!;
    expect(approveBtn.disabled).toBe(true);
  });

  it('exposes @所有人 for group owner, activates live @智能体 autocomplete options & toolbar picker, Stop button, and dynamic Agent companion panel', () => {
    const editorRef = React.createRef<RichMessageEditorHandle>();
    const customAgents = [
      {
        slug: 'swhi-assistant',
        name: 'SWHI 智能助手',
        roleLabel: '通用协同',
        description: '通用协同助手',
        suggestions: ['整理纪要'],
      },
      {
        slug: 'dam-safety-auditor',
        name: '水工安全复核专员',
        roleLabel: '深度推理',
        description: '自定义编排的水工结构安全校审智能体',
        suggestions: ['核查扬压力系数'],
      },
    ];

    root = createRoot(container);
    act(() => {
      root!.render(
        <SystemUIProvider toaster={false}>
          <div>
            <MessageComposer
              editorRef={editorRef}
              disabled={false}
              canSend={false}
              currentUserId="u-owner"
              canMentionAll
              agents={customAgents}
              members={[
                {
                  userId: 'u-lin',
                  displayName: '林知夏',
                  role: 'member',
                  lastReadSeq: 0,
                  joinedAt: '2026-12-22T00:00:00.000Z',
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
              isAgentGenerating
              onStopAgent={() => {}}
            />
            <RightDetailPanel
              pane={{ kind: 'agents' }}
              conversation={{
                id: 'conv-1',
                kind: 'project',
                title: '青溪水库设计群',
                memberCount: 4,
                unreadCount: 0,
                hasUnreadMentionMe: false,
                createdAt: '2026-12-22T08:00:00.000Z',
                updatedAt: '2026-12-22T10:00:00.000Z',
              }}
              messages={[]}
              members={[]}
              agents={customAgents}
              membersLoading={false}
              fileMetaByKey={{}}
              currentUserId="u-owner"
              onClose={() => {}}
              onJumpToMessage={() => {}}
              onPreviewFile={() => {}}
              onReloadMembers={async () => {}}
              onLeftGroup={() => {}}
              onMembersChanged={() => {}}
              onDirectMessageUser={() => {}}
              onOpenAgentConversation={() => {}}
              onMentionAgentInChat={() => {}}
            />
          </div>
        </SystemUIProvider>
      );
    });

    expect(document.body.textContent).toContain('所有人');
    expect(
      document.body.querySelector('[data-testid="mention-candidate-agent-dam-safety-auditor"]')
        ?.textContent
    ).toContain('水工安全复核专员');
    const toolbarAgentBtn = container.querySelector<HTMLButtonElement>(
      '[aria-label="提及智能体"]'
    )!;
    expect(toolbarAgentBtn.disabled).toBe(false);
    expect(container.querySelector('[data-testid="message-stop-agent"]')?.textContent).toContain(
      '停止'
    );
    expect(container.textContent).toContain('水工安全复核专员');
    expect(container.textContent).not.toContain('即将开放');
  });
});
