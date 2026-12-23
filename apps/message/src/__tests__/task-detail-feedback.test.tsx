// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SystemUIProvider } from '@swhi/system-ui';
import type { CollaborationTaskDetailResponse } from '../api';
import * as api from '../api';
import { SystemMessageNotice } from '../SystemMessageNotice';
import { TaskDetailPane } from '../TaskDetailPane';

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
  vi.restoreAllMocks();
});

function makeDetail(
  status: 'open' | 'in_progress' | 'done' | 'cancelled',
  expired = false
): CollaborationTaskDetailResponse {
  return {
    item: {
      id: '22e9b3be-1111-4111-8111-111111111111',
      title: '核对3号隧洞变更图纸',
      description: '请重点确认衬砌配筋尺寸',
      status,
      priority: 'high',
      projectId: null,
      assigneeUserId: '11111111-1111-4111-8111-111111111111',
      assigneeDisplayName: '林知夏',
      creatorUserId: '22222222-2222-4222-8222-222222222222',
      dueAt: '2026-01-01T10:00:00.000Z',
      sourceRef: null,
      linkedResources: [],
      createdAt: '2026-12-20T09:00:00.000Z',
      updatedAt: '2026-12-23T09:00:00.000Z',
    },
    creatorDisplayName: '许言',
    sourceConversationId: 'conv-1',
    sourceMessageId: 'msg-1',
    expired,
  };
}

describe('TaskDetailPane status lifecycle & creator feedback', () => {
  it('shows expired badge and transitions open -> in_progress -> done via interactive buttons', async () => {
    vi.spyOn(api, 'fetchCollaborationTaskDetail').mockResolvedValue(makeDetail('open', true));
    const updateSpy = vi
      .spyOn(api, 'updateCollaborationTask')
      .mockResolvedValueOnce(makeDetail('in_progress', true))
      .mockResolvedValueOnce(makeDetail('done', false));
    const onJump = vi.fn();

    root = createRoot(container);
    await act(async () => {
      root!.render(
        <SystemUIProvider>
          <TaskDetailPane taskId="22e9b3be-1111-4111-8111-111111111111" onJumpToMessage={onJump} />
        </SystemUIProvider>
      );
      await Promise.resolve();
    });

    expect(container.querySelector('[data-testid="task-status-badge"]')?.textContent).toBe('已逾期');
    expect(container.textContent).toContain('许言');
    expect(container.textContent).toContain('林知夏');

    // Transition to in_progress
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-testid="task-action-in-progress"]')?.click();
      await Promise.resolve();
    });
    expect(updateSpy).toHaveBeenNthCalledWith(1, '22e9b3be-1111-4111-8111-111111111111', {
      status: 'in_progress',
    });

    // Transition to done
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-testid="task-action-done"]')?.click();
      await Promise.resolve();
    });
    expect(updateSpy).toHaveBeenNthCalledWith(2, '22e9b3be-1111-4111-8111-111111111111', {
      status: 'done',
    });
    expect(container.querySelector('[data-testid="task-status-badge"]')?.textContent).toBe('已完成');
    expect(container.querySelector('[data-testid="task-action-reopen"]')).toBeTruthy();
  });

  it('renders centered system feedback notice with clickable task link', () => {
    const onOpenTask = vi.fn();
    root = createRoot(container);
    act(() => {
      root!.render(
        <SystemUIProvider>
          <SystemMessageNotice
            msg={{
              id: 'sys-1',
              seq: 15,
              conversationId: 'conv-1',
              senderUserId: '11111111-1111-4111-8111-111111111111',
              senderDisplayName: '林知夏',
              senderKind: 'system',
              body: '林知夏 已完成待办「核对3号隧洞变更图纸」',
              mentions: [],
              attachments: [],
              linkedTaskId: '22e9b3be-1111-4111-8111-111111111111',
              replyToMessageId: 'msg-1',
              createdAt: '2026-12-23T09:05:00.000Z',
            }}
            flashed={false}
            onOpenTask={onOpenTask}
          />
        </SystemUIProvider>
      );
    });

    const notice = container.querySelector('[data-message-system="true"]');
    expect(notice?.textContent).toContain('林知夏 已完成待办「核对3号隧洞变更图纸」');
    const detailBtn = notice?.querySelector<HTMLButtonElement>('button');
    act(() => {
      detailBtn?.click();
    });
    expect(onOpenTask).toHaveBeenCalledWith('22e9b3be-1111-4111-8111-111111111111', 'msg-1');
  });
});
