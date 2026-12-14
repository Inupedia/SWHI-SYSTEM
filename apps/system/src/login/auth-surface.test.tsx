import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PROTECTED_BASE_TOKENS } from '@swhi/system-theme';
import { describe, expect, it } from 'vitest';
import { withMockWorkspace } from '../test-utils/mock-workspace';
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
});
