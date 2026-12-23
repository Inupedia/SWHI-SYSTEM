// @vitest-environment jsdom
import React, { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MENTION_ALL_USER_ID, type MessageSegment } from '@swhi/system-contracts';
import { SystemUIProvider } from '@swhi/system-ui';
import type { ConversationMemberItem } from '../api';
import { CreateTaskDialog, type CreateChatTaskPayload } from '../CreateTaskDialog';
import type { ActiveMessagePopover } from '../popover-types';
import { RichMessageEditor } from '../RichMessageEditor';
import {
  buildTodoMessageSegments,
  filterSlashCommands,
  parseTodoSlashSegments,
} from '../slash-commands';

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

const ALICE: ConversationMemberItem = {
  userId: '11111111-1111-4111-8111-111111111111',
  displayName: '林知夏',
  subtitle: '水工结构',
  role: 'member',
  lastReadSeq: 0,
  joinedAt: '2026-12-20T09:00:00.000Z',
};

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

describe('slash-commands parser & filtering', () => {
  it('filters /todo commands by command name, English, and Chinese pinyin', () => {
    expect(filterSlashCommands('')).toHaveLength(2);
    expect(filterSlashCommands('todo').map((c) => c.id)).toEqual(['todo', 'todo-dialog']);
    expect(filterSlashCommands('待办').length).toBeGreaterThanOrEqual(1);
    expect(filterSlashCommands('db').length).toBeGreaterThanOrEqual(1);
    expect(filterSlashCommands('unknown-cmd')).toHaveLength(0);
  });

  it('parses empty /todo and /todo @user into modal mode', () => {
    expect(parseTodoSlashSegments([{ kind: 'text', text: '/todo' }])).toEqual({ mode: 'empty' });
    expect(parseTodoSlashSegments([{ kind: 'text', text: '  /TODO   ' }])).toEqual({
      mode: 'empty',
    });
    expect(
      parseTodoSlashSegments([
        { kind: 'text', text: '/todo ' },
        {
          kind: 'resource',
          resource: { v: 1, type: 'user', id: ALICE.userId, provider: 'system.platform', label: '林知夏' },
        },
      ])
    ).toEqual({ mode: 'empty', assigneeUserId: ALICE.userId });
  });

  it('parses inline /todo with title and @assignee while ignoring @all as assignee', () => {
    const parsed = parseTodoSlashSegments([
      { kind: 'text', text: '/todo 核对3号隧洞变更图纸 ' },
      {
        kind: 'resource',
        resource: { v: 1, type: 'user', id: ALICE.userId, provider: 'system.platform', label: '林知夏' },
      },
    ]);
    expect(parsed).toEqual({
      mode: 'inline',
      title: '核对3号隧洞变更图纸',
      assigneeUserId: ALICE.userId,
      displaySegments: [
        { kind: 'text', text: '[待办] 核对3号隧洞变更图纸 ' },
        {
          kind: 'resource',
          resource: { v: 1, type: 'user', id: ALICE.userId, provider: 'system.platform', label: '林知夏' },
        },
      ],
    });

    const withAll = parseTodoSlashSegments([
      { kind: 'text', text: '/todo 全员确认节点 ' },
      {
        kind: 'resource',
        resource: {
          v: 1,
          type: 'user',
          id: MENTION_ALL_USER_ID,
          provider: 'system.message',
          label: '所有人',
        },
      },
    ]);
    expect(withAll?.mode).toBe('inline');
    if (withAll?.mode === 'inline') {
      expect(withAll.assigneeUserId).toBeUndefined();
      expect(withAll.title).toBe('全员确认节点');
    }
  });

  it('does not trigger on normal messages or mid-sentence /todo', () => {
    expect(parseTodoSlashSegments([{ kind: 'text', text: '今天讨论一下 /todo 功能' }])).toBeNull();
    expect(parseTodoSlashSegments([{ kind: 'text', text: '/todolater 不会触发' }])).toBeNull();
  });

  it('builds todo message segments with optional assignee mention token', () => {
    const segs = buildTodoMessageSegments('复核配筋图', ALICE.userId, ALICE.displayName);
    expect(segs).toEqual([
      { kind: 'text', text: '[待办] 复核配筋图' },
      { kind: 'text', text: ' ' },
      {
        kind: 'resource',
        resource: {
          v: 1,
          type: 'user',
          id: ALICE.userId,
          provider: 'system.platform',
          label: '林知夏',
        },
      },
    ]);
  });
});

describe('RichMessageEditor /todo popover & CreateTaskDialog', () => {
  it('opens slash menu on leading / and handles both /todo insert and /todo-dialog open', () => {
    const onOpenSlashTodoDialog = vi.fn();
    let latestSegments: MessageSegment[] = [];

    function Harness() {
      const [popover, setPopover] = useState<ActiveMessagePopover>(null);
      return (
        <SystemUIProvider>
          <RichMessageEditor
            disabled={false}
            placeholder="输入消息"
            currentUserId="22222222-2222-4222-8222-222222222222"
            members={[ALICE]}
            activePopover={popover}
            onSetPopover={setPopover}
            onSegmentsChange={(s) => {
              latestSegments = s;
            }}
            onSubmit={vi.fn()}
            onOpenSlashTodoDialog={onOpenSlashTodoDialog}
          />
        </SystemUIProvider>
      );
    }

    root = createRoot(container);
    act(() => {
      root!.render(<Harness />);
    });

    const textbox = container.querySelector<HTMLDivElement>('[role="textbox"]')!;
    const setCaretText = (text: string) => {
      textbox.textContent = text;
      const textNode = textbox.firstChild!;
      const range = document.createRange();
      range.setStart(textNode, text.length);
      range.collapse(true);
      const sel = window.getSelection()!;
      sel.removeAllRanges();
      sel.addRange(range);
      textbox.dispatchEvent(new Event('input', { bubbles: true }));
    };

    // Mid-sentence slash should NOT open slash popover
    act(() => {
      setCaretText('参考路径 /todo');
    });
    expect(document.querySelector('[data-message-popover="slash"]')).toBeNull();

    // Leading / opens slash popover
    act(() => {
      setCaretText('/to');
    });
    const slashPopover = document.querySelector('[data-message-popover="slash"]');
    expect(slashPopover).not.toBeNull();

    // Clicking /todo inserts "/todo "
    const todoBtn = document.querySelector<HTMLButtonElement>('[data-testid="slash-command-todo"]')!;
    act(() => {
      todoBtn.click();
    });
    expect(document.querySelector('[data-message-popover="slash"]')).toBeNull();
    expect(latestSegments).toEqual([{ kind: 'text', text: '/todo ' }]);

    // Triggering / again and clicking /todo-dialog opens modal and clears slash text
    act(() => {
      setCaretText('/to');
    });
    const dialogBtn = document.querySelector<HTMLButtonElement>(
      '[data-testid="slash-command-todo-dialog"]'
    )!;
    act(() => {
      dialogBtn.click();
    });
    expect(onOpenSlashTodoDialog).toHaveBeenCalledTimes(1);
    expect(latestSegments).toEqual([]);
  });

  it('submits structured payload from CreateTaskDialog in slash-todo mode', async () => {
    const submitted: CreateChatTaskPayload[] = [];
    const onOpenChange = vi.fn();

    root = createRoot(container);
    act(() => {
      root!.render(
        <SystemUIProvider>
          <CreateTaskDialog
            open
            mode="slash-todo"
            initialTitle="复核围岩分类报告"
            initialAssigneeUserId={ALICE.userId}
            members={[ALICE]}
            onOpenChange={onOpenChange}
            onConfirm={(payload) => {
              submitted.push(payload);
              return true;
            }}
          />
        </SystemUIProvider>
      );
    });

    const submitBtn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('发送并创建待办')
    )!;
    expect(submitBtn).toBeDefined();

    await act(async () => {
      submitBtn.click();
    });

    expect(submitted).toEqual([
      {
        title: '复核围岩分类报告',
        priority: 'normal',
        assigneeUserId: ALICE.userId,
      },
    ]);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
