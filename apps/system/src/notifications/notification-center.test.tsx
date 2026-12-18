// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SystemUIProvider } from '@swhi/system-ui';
import { withMockWorkspace } from '../test-utils/mock-workspace';
import { NotificationCenterPanel } from './NotificationCenterPanel';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('NotificationCenterPanel accessibility & error recovery', () => {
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

  it('presents notification load errors as a Portal AlertDialog with retry and zero inline shift', async () => {
    await act(async () => {
      root.render(
        <SystemUIProvider toaster={false} reducedMotion>
          {withMockWorkspace(<NotificationCenterPanel />, {
            snapshotOverrides: {
              notificationsError: '无法连接通知服务，请检查网络',
            },
            configureCore: (core) => {
              core.setOverlay('notifications');
            },
          })}
        </SystemUIProvider>
      );
    });

    // Zero inline error banner injected inside the NotificationCenter panel
    expect(container.querySelector('[data-testid="notifications-error-banner"]')).toBeNull();

    // Error presented in Portal AlertDialog with retry button
    const dialog = document.body.querySelector('[data-testid="notifications-error-banner"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.getAttribute('role')).toBe('alertdialog');
    expect(dialog?.textContent).toContain('无法连接通知服务，请检查网络');
    expect(
      document.body.querySelector('[data-testid="notifications-error-banner-retry"]')?.textContent
    ).toContain('重试');
  });

  it('wires explicit <label> and aria-label on the reminder compose inputs', () => {
    const source = fs.readFileSync(
      path.resolve(import.meta.dirname, 'NotificationCenterPanel.tsx'),
      'utf8'
    );
    expect(source).toContain('htmlFor="notification-reminder-title"');
    expect(source).toContain('id="notification-reminder-title"');
    expect(source).toContain('aria-label="提醒标题"');
    expect(source).toContain('htmlFor="notification-reminder-body"');
    expect(source).toContain('id="notification-reminder-body"');
    expect(source).toContain('aria-label="提醒内容"');
  });
});
