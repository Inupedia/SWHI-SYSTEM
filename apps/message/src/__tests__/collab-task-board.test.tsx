// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SystemUIProvider } from '@swhi/system-ui';
import { setMessageCsrfToken } from '../api';
import { AgentTurnRow } from '../AgentTurnRow';
import type { DisplayMessageItem } from '../MessageTimeline';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root | null = null;
const originalFetch = globalThis.fetch;

beforeEach(() => {
  setMessageCsrfToken('csrf-collab-test-token');
  container = document.createElement('div');
  document.body.appendChild(container);
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (root) {
    act(() => {
      root?.unmount();
    });
    root = null;
  }
  container.remove();
});

describe('CollabTaskBoardCard single collapsible multi-agent task card', () => {
  it('renders DAG tasks, toggles collapse state, and submits human clarification answers', async () => {
    const CONV_ID = '11111111-1111-4111-8111-111111111111';
    const MSG_ID = '22222222-2222-4222-8222-222222222222';
    const TEAM_ID = '33333333-3333-4333-8333-333333333333';

    const msg: DisplayMessageItem = {
      id: MSG_ID,
      seq: 8,
      conversationId: CONV_ID,
      senderUserId: '44444444-4444-4444-8444-444444444444',
      senderDisplayName: '水利校审与提资助手',
      senderKind: 'agent',
      status: 'complete',
      body: '需要您补充正常蓄水位高程参数后继续执行。',
      mentions: [],
      attachments: [],
      card: {
        kind: 'collab_task_board',
        title: '协同核查初设渗流报告并排定节点',
        statusLabel: '待补充说明',
        statusTone: 'warning',
        collabBoard: {
          teamRunId: TEAM_ID,
          coordinatorAgentSlug: 'hydro-review-specialist',
          coordinatorAgentName: '水利校审与提资助手',
          goal: '协同核查初设渗流报告并排定节点',
          status: 'awaiting_human',
          tasks: [
            {
              taskKey: 'T1',
              title: '水工渗流复核',
              assignedAgentSlug: 'hydro-review-specialist',
              assignedAgentName: '水利校审与提资助手',
              dependsOnKeys: [],
              status: 'awaiting_human',
              summary: '待补充：正常蓄水位高程',
            },
            {
              taskKey: 'T2',
              title: '里程碑整改排期',
              assignedAgentSlug: 'project-pmo-copilot',
              assignedAgentName: '项目进度协同助理',
              dependsOnKeys: ['T1'],
              status: 'pending',
            },
          ],
          pendingQuestion: {
            taskKey: 'T1',
            agentName: '水利校审与提资助手',
            prompt: '请确认本阶段复核采用的正常蓄水位高程（m）？',
          },
        },
      },
      createdAt: new Date().toISOString(),
    };

    const resumePayloads: Array<Record<string, unknown>> = [];
    globalThis.fetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      resumePayloads.push(JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>);
      return new Response(JSON.stringify({ item: msg }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as unknown as typeof fetch;

    root = createRoot(container);
    act(() => {
      root!.render(
        <SystemUIProvider toaster={false}>
          <AgentTurnRow
            msg={msg}
            flashed={false}
            fileMetaByKey={{}}
            onToggleReaction={() => {}}
            onJumpToMessage={() => {}}
            onReply={() => {}}
            onConvertToTask={() => {}}
            onOpenTask={() => {}}
            onPreviewFile={() => {}}
          />
        </SystemUIProvider>
      );
    });

    expect(container.querySelector('[data-testid="collab-task-board-card"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="collab-task-item-T1"]')?.textContent).toContain(
      '水工渗流复核'
    );
    expect(container.querySelector('[data-testid="collab-task-item-T2"]')?.textContent).toContain(
      '前置依赖：T1'
    );

    // Toggle collapse and re-expand
    const toggleBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('收起任务图')
    );
    expect(toggleBtn).toBeDefined();
    act(() => {
      toggleBtn!.click();
    });
    expect(container.querySelector('[data-testid="collab-task-dag-list"]')).toBeNull();

    // Submit human clarification answer
    const input = container.querySelector(
      'input[aria-label="补充任务边界参数"]'
    ) as HTMLInputElement;
    expect(input).not.toBeNull();
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(input, '185.0m');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });

    const submitBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('继续执行')
    );
    expect(submitBtn).toBeDefined();
    await act(async () => {
      submitBtn!.click();
    });

    expect(resumePayloads).toEqual([{ humanAnswer: '185.0m' }]);
  });
});
