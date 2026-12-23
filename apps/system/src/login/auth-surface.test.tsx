import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PROTECTED_BASE_TOKENS } from '@swhi/system-theme';
import { describe, expect, it } from 'vitest';
import { withMockWorkspace } from '../test-utils/mock-workspace';
import { LaunchpadOverlay } from '../launchpad/LaunchpadOverlay';
import { AccountSettingsTab } from '../settings/AccountSettingsTab';
import { LockScreenOverlay } from './LockScreenOverlay';
import { LoginScreen } from './LoginScreen';

describe('Auth overlay dark-card contrast scoping & reduceTransparency degradation', () => {
  it('scopes dark-mode protected status tokens onto LoginScreen card even in light mode', () => {
    const html = renderToStaticMarkup(
      withMockWorkspace(<LoginScreen />, {
        resolvedTheme: 'light',
        snapshotOverrides: {
          bannerMessage: { kind: 'error', text: '会话已过期，请重新登录' },
        },
      })
    );

    expect(html).toContain('data-testid="login-card"');
    expect(html).toContain('backdrop-blur-2xl');
    expect(html).toContain(`--danger-soft:${PROTECTED_BASE_TOKENS.dark['--swhi-color-status-danger-soft']}`);
    expect(html).toContain(`--warning-soft:${PROTECTED_BASE_TOKENS.dark['--swhi-color-status-warning-soft']}`);
    expect(html).not.toContain('#fff0f2');
    expect(html).not.toContain('#fff5e3');
  });

  it('degrades LoginScreen and LockScreenOverlay glass blur when reduceTransparency is enabled', () => {
    const loginHtml = renderToStaticMarkup(
      withMockWorkspace(<LoginScreen />, {
        resolvedTheme: 'light',
        preferences: {
          accessibility: { reduceMotion: false, reduceTransparency: true, highContrast: false },
        },
      })
    );
    expect(loginHtml).toContain('data-reduce-transparency="true"');
    expect(loginHtml).not.toContain('backdrop-blur-2xl');

    const lockHtml = renderToStaticMarkup(
      withMockWorkspace(<LockScreenOverlay />, {
        resolvedTheme: 'light',
        preferences: {
          accessibility: { reduceMotion: false, reduceTransparency: true, highContrast: false },
        },
      })
    );
    expect(lockHtml).toContain('data-testid="lock-screen-card"');
    expect(lockHtml).toContain('data-reduce-transparency="true"');
    expect(lockHtml).toContain(`--danger-soft:${PROTECTED_BASE_TOKENS.dark['--swhi-color-status-danger-soft']}`);
    expect(lockHtml).not.toContain('backdrop-blur-2xl');
    expect(lockHtml).not.toContain('backdrop-blur-xl');
  });

  it('displays enterpriseLogin on LockScreenOverlay and localized roles in AccountSettingsTab', () => {
    const lockHtml = renderToStaticMarkup(
      withMockWorkspace(<LockScreenOverlay />, {
        snapshotOverrides: {
          session: {
            status: 'locked',
            user: {
              id: 'u-ent-1',
              login: 'enterprise.1919d068a95ba858a2072ed5b5f377de',
              enterpriseLogin: 'admin',
              displayName: '超级管理员',
              roles: ['employee'],
              status: 'active',
            },
            expiresAt: '2027-01-01T00:00:00.000Z',
            lockedAt: '2026-12-14T10:00:00.000Z',
            csrfToken: 'test-csrf-token-123456',
            serverTime: '2026-12-14T10:00:00.000Z',
            timezone: 'Asia/Shanghai',
          },
        },
      })
    );
    expect(lockHtml).toContain('超级管理员');
    expect(lockHtml).toContain('@admin');
    expect(lockHtml).not.toContain('enterprise.1919d068');

    const accountHtml = renderToStaticMarkup(
      <AccountSettingsTab
        session={{
          status: 'authenticated',
          user: {
            id: 'u-ent-1',
            login: 'enterprise.1919d068a95ba858a2072ed5b5f377de',
            enterpriseLogin: 'admin',
            displayName: '超级管理员',
            roles: ['platform_admin', 'employee'],
            status: 'active',
          },
          expiresAt: '2027-01-01T00:00:00.000Z',
          lockedAt: null,
          csrfToken: 'test-csrf-token-123456',
          serverTime: '2026-12-14T10:00:00.000Z',
          timezone: 'Asia/Shanghai',
        }}
        onLock={() => {}}
        onLogout={() => {}}
        onChangePassword={async () => {}}
      />
    );
    expect(accountHtml).toContain('admin');
    expect(accountHtml).toContain('平台管理员、普通员工');
    expect(accountHtml).toContain('请在企业账号系统中修改密码。');
    expect(accountHtml).not.toContain('修改登录密码');
  });

  it('renders refresh-catalog action and error state in LaunchpadOverlay empty view', () => {
    const emptyHtml = renderToStaticMarkup(
      withMockWorkspace(<LaunchpadOverlay />, {
        configureCore: (core) => core.setOverlay('launchpad'),
      })
    );
    expect(emptyHtml).toContain('data-testid="launchpad-empty"');
    expect(emptyHtml).toContain('data-testid="launchpad-refresh-catalog"');
    expect(emptyHtml).toContain('刷新应用目录');

    const errHtml = renderToStaticMarkup(
      withMockWorkspace(<LaunchpadOverlay />, {
        configureCore: (core) => core.setOverlay('launchpad'),
        snapshotOverrides: {
          catalogError: '应用权限目录加载失败，请稍后刷新目录重试',
        },
      })
    );
    expect(errHtml).toContain('应用权限目录加载失败');
    expect(errHtml).toContain('data-testid="launchpad-refresh-catalog"');
  });

  it('renders 2.5D theme bot-avatar mascot on LoginScreen and LockScreenOverlay only for optional themes', () => {
    const defaultLoginHtml = renderToStaticMarkup(
      withMockWorkspace(<LoginScreen />, {
        preferences: { themeId: 'default' },
      })
    );
    expect(defaultLoginHtml).not.toContain('data-testid="auth-theme-mascot"');

    const shibaLoginHtml = renderToStaticMarkup(
      withMockWorkspace(<LoginScreen />, {
        preferences: {
          themeId: 'shiba',
          immersion: { frameMascotEnabled: true, cursorEnabled: true, themedEmojiEnabled: true },
        },
      })
    );
    expect(shibaLoginHtml).toContain('data-testid="auth-theme-mascot"');
    expect(shibaLoginHtml).toContain('data-slot="theme-bot-avatar"');
    expect(shibaLoginHtml).toContain('data-theme-avatar="shiba"');

    const koiLockHtml = renderToStaticMarkup(
      withMockWorkspace(<LockScreenOverlay />, {
        preferences: {
          themeId: 'koi',
          immersion: { frameMascotEnabled: true, cursorEnabled: true, themedEmojiEnabled: true },
        },
      })
    );
    expect(koiLockHtml).toContain('data-testid="auth-theme-mascot"');
    expect(koiLockHtml).toContain('data-theme-avatar="koi"');
  });
});
