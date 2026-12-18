// @vitest-environment jsdom
import React, { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  Failure,
  FeedbackModal,
  LogDialog,
  SystemUIProvider,
  useFeedbackDialog,
} from '../index';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('Unified Modal Feedback System (FeedbackDialogProvider, Failure, LogDialog)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: vi.fn().mockReturnValue({
        matches: false,
        media: '(prefers-reduced-motion: reduce)',
        addEventListener: () => {},
        removeEventListener: () => {},
      }),
    });
    if (typeof globalThis.ResizeObserver === 'undefined') {
      class MockResizeObserver {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
      globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;
    }
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('renders <Failure> exclusively as a Portal AlertDialog with zero inline DOM inside the layout slot', async () => {
    const retry = vi.fn();

    await act(async () => {
      root.render(
        <SystemUIProvider toaster={false} reducedMotion>
          <div data-testid="layout-slot">
            <Failure
              testId="workbench-directory-error"
              error={{ code: 'SERVICE_ERROR', message: '服务器内部错误，请联系管理员。' }}
              retry={retry}
            />
          </div>
        </SystemUIProvider>,
      );
    });

    // Zero inline DOM inserted into the page layout flow (prevents layout deformation)
    const slot = container.querySelector('[data-testid="layout-slot"]');
    expect(slot?.innerHTML).toBe('');

    // Modal rendered in document.body Portal
    const dialog = document.body.querySelector('[data-testid="workbench-directory-error"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.getAttribute('role')).toBe('alertdialog');
    expect(dialog?.textContent).toContain('数据暂时无法加载');
    expect(dialog?.textContent).toContain('服务器内部错误，请联系管理员。');

    // Clicking retry invokes callback and closes modal
    const retryBtn = document.body.querySelector<HTMLButtonElement>(
      '[data-testid="workbench-directory-error-retry"]',
    );
    expect(retryBtn).not.toBeNull();
    await act(async () => {
      retryBtn?.click();
    });
    expect(retry).toHaveBeenCalledOnce();
    expect(
      document.body.querySelector('[data-testid="workbench-directory-error"][data-state="open"]'),
    ).toBeNull();
  });

  it('deduplicates identical simultaneous errors and invokes all merged retry callbacks once', async () => {
    const retryWorkbench = vi.fn();
    const retryCalendar = vi.fn();

    await act(async () => {
      root.render(
        <SystemUIProvider toaster={false} reducedMotion>
          <Failure
            testId="err-1"
            error={{ code: 'SERVICE_ERROR', message: '服务器内部错误，请联系管理员。' }}
            retry={retryWorkbench}
          />
          <Failure
            testId="err-2"
            error={{ code: 'SERVICE_ERROR', message: '服务器内部错误，请联系管理员。' }}
            retry={retryCalendar}
          />
        </SystemUIProvider>,
      );
    });

    // Only one modal is open, no queue counter since identical errors merged
    expect(document.body.querySelectorAll('[role="alertdialog"]')).toHaveLength(1);
    expect(document.body.querySelector('[data-testid="feedback-dialog-queue-count"]')).toBeNull();

    const retryBtn = document.body.querySelector<HTMLButtonElement>('[data-testid="err-1-retry"]');
    await act(async () => {
      retryBtn?.click();
    });
    expect(retryWorkbench).toHaveBeenCalledOnce();
    expect(retryCalendar).toHaveBeenCalledOnce();
  });

  it('queues distinct errors and re-opens when a fresh error instance arrives after dismiss', async () => {
    function Harness() {
      const [err, setErr] = useState<{ code: string; message: string } | null>({
        code: 'SERVICE_ERROR',
        message: '第一次接口异常',
      });
      return (
        <>
          <button
            type="button"
            data-testid="trigger-again"
            onClick={() => setErr({ code: 'SERVICE_ERROR', message: '第一次接口异常' })}
          >
            再次触发
          </button>
          {err ? <Failure testId="reopen-error" error={err} /> : null}
          <FeedbackModal
            open
            tone="warning"
            title="第二条提示"
            message="请检查企业网关配置"
            testId="second-warning"
          />
        </>
      );
    }

    await act(async () => {
      root.render(
        <SystemUIProvider toaster={false} reducedMotion>
          <Harness />
        </SystemUIProvider>,
      );
    });

    // Shows first error with 1 / 2 badge
    expect(document.body.querySelector('[data-testid="reopen-error"]')).not.toBeNull();
    expect(
      document.body.querySelector('[data-testid="feedback-dialog-queue-count"]')?.textContent,
    ).toContain('1 / 2');

    // Dismiss first -> advances to second warning
    const buttons1 = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button'));
    const nextBtn = buttons1.find((b) => b.textContent?.includes('下一条'));
    await act(async () => {
      nextBtn?.click();
    });
    expect(document.body.querySelector('[data-testid="second-warning"]')).not.toBeNull();

    // Dismiss second -> closes all
    const buttons2 = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button'));
    const closeBtn = buttons2.find((b) => b.textContent === '关闭');
    await act(async () => {
      closeBtn?.click();
    });
    expect(document.body.querySelector('[role="alertdialog"][data-state="open"]')).toBeNull();

    // Triggering a fresh error object re-opens the popup
    const triggerBtn = container.querySelector<HTMLButtonElement>('[data-testid="trigger-again"]');
    await act(async () => {
      triggerBtn?.click();
    });
    expect(
      document.body.querySelector('[data-testid="reopen-error"][data-state="open"]'),
    ).not.toBeNull();
  });

  it('supports imperative useFeedbackDialog() calls and LogDialog modal display', async () => {
    function ImperativeHarness() {
      const dialog = useFeedbackDialog();
      const [logOpen, setLogOpen] = useState(false);
      return (
        <>
          <button
            type="button"
            data-testid="open-imperative"
            onClick={() =>
              dialog.error({
                title: '提交失败',
                message: '远端服务返回 502',
                code: 'UPSTREAM_502',
                testId: 'imp-error',
              })
            }
          >
            报错
          </button>
          <button type="button" data-testid="open-logs" onClick={() => setLogOpen(true)}>
            日志
          </button>
          <LogDialog
            open={logOpen}
            onOpenChange={setLogOpen}
            title="执行日志"
            entries={[
              {
                id: '1',
                timestamp: '10:00:01',
                level: 'info',
                levelLabel: '运行',
                message: '已启动构建任务',
              },
            ]}
            testId="test-log-dialog"
          />
        </>
      );
    }

    await act(async () => {
      root.render(
        <SystemUIProvider toaster={false} reducedMotion>
          <ImperativeHarness />
        </SystemUIProvider>,
      );
    });

    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-testid="open-imperative"]')?.click();
    });
    const imp = document.body.querySelector('[data-testid="imp-error"]');
    expect(imp).not.toBeNull();
    expect(imp?.textContent).toContain('提交失败');
    expect(imp?.textContent).toContain('UPSTREAM_502');

    // Close error modal first, then open LogDialog
    const closeErr = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent === '关闭',
    );
    await act(async () => {
      closeErr?.click();
    });

    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-testid="open-logs"]')?.click();
    });
    const logDialog = document.body.querySelector('[data-testid="test-log-dialog"]');
    expect(logDialog).not.toBeNull();
    expect(logDialog?.textContent).toContain('执行日志');
    expect(logDialog?.textContent).toContain('已启动构建任务');
  });
});
