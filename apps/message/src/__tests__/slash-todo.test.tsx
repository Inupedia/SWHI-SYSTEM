// @vitest-environment jsdom
import React, { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MENTION_ALL_USER_ID,
  parseFilesFromClipboardText,
  serializeFilesForClipboard,
  type BusinessResourceType,
  type FileRef,
  type MessageSegment,
} from '@swhi/system-contracts';
import { SystemUIProvider } from '@swhi/system-ui';
import type { ConversationMemberItem } from '../api';
import { CreateTaskDialog, type CreateChatTaskPayload } from '../CreateTaskDialog';
import type { ActiveMessagePopover } from '../popover-types';
import { RichMessageEditor } from '../RichMessageEditor';
import {
  buildTodoMessageSegments,
  extractDraftTodoDefaults,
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
  it('filters all slash commands (code, file, task, app, project, todo) by name, English, and Chinese pinyin', () => {
    expect(filterSlashCommands('')).toHaveLength(7);
    expect(filterSlashCommands('todo').map((c) => c.id)).toEqual(['todo', 'todo-dialog']);
    expect(filterSlashCommands('code').map((c) => c.id)).toEqual(['code']);
    expect(filterSlashCommands('代码块').map((c) => c.id)).toEqual(['code']);
    expect(filterSlashCommands('file').map((c) => c.id)).toEqual(['file']);
    expect(filterSlashCommands('文件').map((c) => c.id)).toEqual(['file']);
    expect(filterSlashCommands('app').map((c) => c.id)).toEqual(['app']);
    expect(filterSlashCommands('应用').map((c) => c.id)).toEqual(['app']);
    expect(filterSlashCommands('待办').length).toBeGreaterThanOrEqual(1);
    expect(filterSlashCommands('db').length).toBeGreaterThanOrEqual(1);
    expect(filterSlashCommands('unknown-cmd')).toHaveLength(0);
  });

  it('serializes and parses copied SWHI file payloads and ResourceRef JSON for cross-app paste', () => {
    const fileUuid = '11111111-1111-4111-8111-111111111111';
    const serialized = serializeFilesForClipboard([
      { id: fileUuid, kind: 'file', name: '设计方案.pdf', locationId: 'space.personal' },
    ]);
    expect(serialized).toBeTruthy();
    expect(parseFilesFromClipboardText(serialized!)).toEqual([
      {
        fileRef: { v: 1, resourceId: fileUuid, revision: { mode: 'latest' } },
        name: '设计方案.pdf',
      },
    ]);
    expect(
      parseFilesFromClipboardText(
        JSON.stringify({ resourceId: `swhi:file:${fileUuid}`, kind: 'file', name: '图纸.dwg' })
      )
    ).toEqual([
      {
        fileRef: { v: 1, resourceId: fileUuid, revision: { mode: 'latest' } },
        name: '图纸.dwg',
      },
    ]);
    expect(parseFilesFromClipboardText('普通文本消息')).toBeNull();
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

  it('supports composable trailing and post-mention /todo commands with @assignee and file tokens', () => {
    const aliceRef = {
      v: 1 as const,
      type: 'user' as const,
      id: ALICE.userId,
      provider: 'system.platform',
      label: '林知夏',
    };
    const fileRef = {
      v: 1 as const,
      type: 'file' as const,
      id: 'f-1',
      provider: 'files',
      label: '施工总平面.pdf',
    };

    // Pattern 1: @林知夏 把某某文档看了，/todo
    const trailing = parseTodoSlashSegments([
      { kind: 'resource', resource: aliceRef },
      { kind: 'text', text: ' 把 ' },
      { kind: 'resource', resource: fileRef },
      { kind: 'text', text: ' 看了，/todo' },
    ]);
    expect(trailing).toEqual({
      mode: 'inline',
      title: '把 施工总平面.pdf 看了',
      assigneeUserId: ALICE.userId,
      displaySegments: [
        { kind: 'text', text: '[待办] ' },
        { kind: 'resource', resource: aliceRef },
        { kind: 'text', text: ' 把 ' },
        { kind: 'resource', resource: fileRef },
        { kind: 'text', text: ' 看了' },
      ],
    });

    // Pattern 2: @林知夏 /todo 复核图纸
    const postMention = parseTodoSlashSegments([
      { kind: 'resource', resource: aliceRef },
      { kind: 'text', text: ' /todo 复核图纸' },
    ]);
    expect(postMention?.mode).toBe('inline');
    if (postMention?.mode === 'inline') {
      expect(postMention.title).toBe('复核图纸');
      expect(postMention.assigneeUserId).toBe(ALICE.userId);
    }

    // Pattern 3: Draft defaults for /todo dialog composition
    expect(
      extractDraftTodoDefaults([
        { kind: 'resource', resource: aliceRef },
        { kind: 'text', text: ' 把某某文档看了' },
      ])
    ).toEqual({
      initialTitle: '把某某文档看了',
      initialAssigneeUserId: ALICE.userId,
    });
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
  it('opens slash menu on leading / and dispatches code, file, resource picker, and todo commands', () => {
    const onOpenSlashTodoDialog = vi.fn();
    const onPickFiles = vi.fn();
    const onOpenResourcePicker = vi.fn<(t?: BusinessResourceType | 'all') => void>();
    const onPasteFileRefs = vi.fn<(refs: FileRef[], names: string[]) => void>();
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
            onPickFiles={onPickFiles}
            onOpenResourcePicker={onOpenResourcePicker}
            onPasteFileRefs={onPasteFileRefs}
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

    // POSIX paths must NOT open slash popover
    act(() => {
      setCaretText('参考路径 src/todo');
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

    // /code inserts a fenced code block
    act(() => {
      setCaretText('/code');
    });
    const codeBtn = document.querySelector<HTMLButtonElement>('[data-testid="slash-command-code"]')!;
    act(() => {
      codeBtn.click();
    });
    expect(latestSegments).toEqual([{ kind: 'text', text: '```\n\n```' }]);

    // /file opens unified file picker
    act(() => {
      setCaretText('/file');
    });
    const fileBtn = document.querySelector<HTMLButtonElement>('[data-testid="slash-command-file"]')!;
    act(() => {
      fileBtn.click();
    });
    expect(onPickFiles).toHaveBeenCalledTimes(1);

    // /app opens resource picker focused on app tab
    act(() => {
      setCaretText('/app');
    });
    const appBtn = document.querySelector<HTMLButtonElement>('[data-testid="slash-command-app"]')!;
    act(() => {
      appBtn.click();
    });
    expect(onOpenResourcePicker).toHaveBeenCalledWith('app');
    // Composable mid-sentence `/` trigger after text/punctuation (e.g. `@林知夏 把某某文档看了，/todo`)
    act(() => {
      setCaretText('把某某文档看了，/file');
    });
    expect(document.querySelector('[data-testid="slash-command-file"]')).toBeTruthy();

    // URLs / POSIX paths must NOT trigger slash menu
    act(() => {
      setCaretText('参考 https://example.com/todo');
    });
    expect(document.querySelector('[data-testid="slash-command-todo"]')).toBeNull();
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
