// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FileRef } from '@swhi/system-contracts';
import { SystemUIProvider } from '@swhi/system-ui';
import { resetAutoExecutedAgentMessagesForTest } from '../agent-actions-client';
import { setMessageCsrfToken } from '../api';
import { AgentTurnRow } from '../AgentTurnRow';
import type { DisplayMessageItem } from '../MessageTimeline';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root | null = null;
const originalFetch = globalThis.fetch;

beforeEach(() => {
  resetAutoExecutedAgentMessagesForTest();
  setMessageCsrfToken('csrf-test-token-1234');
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

describe('AgentTurnRow rich tool cards, two-phase plan commit & 1v1 auto Quick Look', () => {
  it('auto-executes Quick Look preview once for fresh 1v1 direct replies and skips stale history', () => {
    const fileId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const previewedRefs: FileRef[] = [];

    const staleMsg: DisplayMessageItem = {
      id: '11111111-1111-4111-8111-111111111111',
      seq: 1,
      conversationId: '22222222-2222-4222-8222-222222222222',
      senderUserId: '33333333-3333-4333-8333-333333333333',
      senderDisplayName: 'SWHI 智能助手',
      senderKind: 'agent',
      status: 'complete',
      body: '历史消息不应自动弹窗',
      metadata: {
        autoExecuteClientActions: true,
        clientActions: [
          {
            type: 'files.preview',
            fileRef: { v: 1, resourceId: fileId, revision: { mode: 'latest' } },
          },
        ],
      },
      mentions: [],
      attachments: [],
      linkedTaskId: null,
      createdAt: new Date(Date.now() - 120_000).toISOString(),
    };

    const freshMsg: DisplayMessageItem = {
      ...staleMsg,
      id: '44444444-4444-4444-8444-444444444444',
      seq: 2,
      body: '已为您打开《大坝渗流计算书.pdf》预览。',
      createdAt: new Date().toISOString(),
    };

    root = createRoot(container);
    act(() => {
      root!.render(
        <SystemUIProvider toaster={false}>
          <div>
            <AgentTurnRow
              msg={staleMsg}
              flashed={false}
              fileMetaByKey={{}}
              onToggleReaction={() => {}}
              onJumpToMessage={() => {}}
              onReply={() => {}}
              onConvertToTask={() => {}}
              onOpenTask={() => {}}
              onPreviewFile={(ref) => previewedRefs.push(ref)}
            />
            <AgentTurnRow
              msg={freshMsg}
              flashed={false}
              fileMetaByKey={{}}
              onToggleReaction={() => {}}
              onJumpToMessage={() => {}}
              onReply={() => {}}
              onConvertToTask={() => {}}
              onOpenTask={() => {}}
              onPreviewFile={(ref) => previewedRefs.push(ref)}
            />
          </div>
        </SystemUIProvider>
      );
    });

    expect(previewedRefs).toHaveLength(1);
    expect(previewedRefs[0]?.resourceId).toBe(fileId);
  });

  it('renders mutation-plan card without duplicate approval card and commits plan via agent-callback', async () => {
    const convId = '22222222-2222-4222-8222-222222222222';
    const msgId = '55555555-5555-4555-8555-555555555555';
    const planToken = 'signed-plan-token-organize-abc123456789';
    const outputFileId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    const previewSpy = vi.fn();

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      expect(String(input)).toContain(`/api/v1/conversations/${convId}/messages/${msgId}/agent-callback`);
      return new Response(
        JSON.stringify({
          item: {
            id: msgId,
            seq: 5,
            conversationId: convId,
            senderUserId: '33333333-3333-4333-8333-333333333333',
            senderDisplayName: 'SWHI 智能助手',
            senderKind: 'agent',
            status: 'complete',
            body: '请确认执行文档转换。',
            mentions: [],
            attachments: [],
            createdAt: new Date().toISOString(),
          },
          commit: {
            ok: true,
            appId: 'files.workspace',
            toolId: 'files.workspace.convert',
            summary: '转换完成',
            output: {
              renderer: 'file-list',
              title: '已生成 PDF 文件',
              totalCount: 1,
              items: [
                {
                  nodeId: outputFileId,
                  name: '水工计算书.pdf',
                  kind: 'file',
                  sizeBytes: 65536,
                  locationId: 'personal',
                  fileRef: { v: 1, resourceId: outputFileId, revision: { mode: 'latest' } },
                },
              ],
            },
            clientActions: [],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as unknown as typeof fetch;

    const mutationMsg: DisplayMessageItem = {
      id: msgId,
      seq: 5,
      conversationId: convId,
      senderUserId: '33333333-3333-4333-8333-333333333333',
      senderDisplayName: 'SWHI 智能助手',
      senderKind: 'agent',
      status: 'complete',
      body: '请确认执行文档转换。',
      card: {
        kind: 'approval_request',
        title: 'Word 转 PDF 预览',
        statusLabel: '待确认执行',
        actions: [
          {
            id: 'confirm-plan',
            label: '确认转换',
            kind: 'agent_callback',
            primary: true,
            callbackPayload: { planToken },
          },
        ],
      },
      metadata: {
        toolSteps: [
          {
            callId: 'step-1',
            toolId: 'files.workspace.convert',
            title: '文档与表格格式转换',
            appId: 'files.workspace',
            appName: '文件管理',
            kind: 'mutation',
            status: 'awaiting_confirmation',
          },
        ],
        toolOutputs: [
          {
            renderer: 'mutation-plan',
            title: 'Word 转 PDF 预览',
            summary: '将 1 个 DOCX 文档转换为 PDF',
            appId: 'files.workspace',
            toolId: 'files.workspace.convert',
            confirmLabel: '确认转换',
            riskTone: 'warning',
            totalAffected: 1,
            changes: [{ action: '转换', sourceLabel: '水工计算书.docx', targetLabel: '水工计算书.pdf' }],
            planToken,
          },
        ],
        committedPlanTokens: [],
      },
      mentions: [],
      attachments: [],
      linkedTaskId: null,
      createdAt: new Date().toISOString(),
    };

    root = createRoot(container);
    act(() => {
      root!.render(
        <SystemUIProvider toaster={false}>
          <AgentTurnRow
            msg={mutationMsg}
            flashed={false}
            fileMetaByKey={{}}
            onToggleReaction={() => {}}
            onJumpToMessage={() => {}}
            onReply={() => {}}
            onConvertToTask={() => {}}
            onOpenTask={() => {}}
            onPreviewFile={previewSpy}
          />
        </SystemUIProvider>
      );
    });

    // No duplicate WorkflowCard when rich mutation-plan card is rendered
    expect(container.querySelector('[data-testid="workflow-card-approval_request"]')).toBeNull();
    expect(container.querySelector('[data-testid="ai-tool-output-mutation-plan"]')).toBeTruthy();

    const confirmBtn = container.querySelector<HTMLButtonElement>(
      '[data-testid="ai-mutation-confirm-btn"]'
    )!;
    expect(confirmBtn).toBeTruthy();

    await act(async () => {
      confirmBtn.click();
    });

    expect(container.textContent).toContain('已完成执行');
    expect(container.textContent).toContain('水工计算书.pdf');

    const previewBtn = container.querySelector<HTMLButtonElement>(
      `[data-testid="ai-file-preview-${outputFileId}"]`
    )!;
    act(() => {
      previewBtn.click();
    });
    expect(previewSpy).toHaveBeenCalledWith({
      v: 1,
      resourceId: outputFileId,
      revision: { mode: 'latest' },
    });
  });
});
