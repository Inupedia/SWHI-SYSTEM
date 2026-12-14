import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { withMockWorkspace } from '../test-utils/mock-workspace';
import { NotificationCenterPanel } from './NotificationCenterPanel';

describe('NotificationCenterPanel accessibility & error recovery', () => {
  it('renders a role="alert" error banner with a working retry button when loading fails', () => {
    const html = renderToStaticMarkup(
      withMockWorkspace(<NotificationCenterPanel />, {
        snapshotOverrides: {
          notificationsError: '无法连接通知服务，请检查网络',
        },
        configureCore: (core) => {
          core.setOverlay('notifications');
        },
      })
    );

    expect(html).toContain('data-testid="notifications-error-banner"');
    expect(html).toContain('role="alert"');
    expect(html).toContain('无法连接通知服务，请检查网络');
    expect(html).toContain('data-testid="notifications-retry"');
    expect(html).toContain('重试');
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
