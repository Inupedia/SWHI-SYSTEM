import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { UserPreferencesSchema, type WidgetDefinition } from '@swhi/system-contracts';
import { describe, expect, it } from 'vitest';
import { MissionControlProvider } from '../mission-control/MissionControlContext';
import { withMockWorkspace } from '../test-utils/mock-workspace';
import { AboutSettingsTab } from './AboutSettingsTab';
import { AccessibilitySettingsTab } from './AccessibilitySettingsTab';
import { AppearanceSettingsTab } from './AppearanceSettingsTab';
import { SettingsWindow } from './SettingsWindow';
import { WidgetsSettingsTab } from './WidgetsSettingsTab';

describe('SettingsWindow landmark & widget keyboard reorder', () => {
  it('does not render a nested <main> landmark and renders a single official badge with icon', () => {
    const html = renderToStaticMarkup(
      withMockWorkspace(
        <MissionControlProvider>
          <SettingsWindow />
        </MissionControlProvider>,
        {
          configureCore: (core) => {
            core.setSettingsOpen(true);
          },
        }
      )
    );

    expect(html).toContain('data-testid="settings-window"');
    expect(html).not.toMatch(/<main\b/i);
    expect(html).toContain('aria-label="系统设置：外观与主题"');
    expect(html.match(/data-testid="window-official-badge-settings"/g)?.length).toBe(1);
    expect(html).not.toContain('data-testid="settings-tab-storage"');
    expect(html).not.toContain('data-testid="settings-tab-permissions"');
  });

  it('shows storage management without the retired permissions tab when signed in as platform_admin', () => {
    const html = renderToStaticMarkup(
      withMockWorkspace(
        <MissionControlProvider>
          <SettingsWindow />
        </MissionControlProvider>,
        {
          configureCore: (core) => {
            core.setSettingsOpen(true);
          },
          snapshotOverrides: {
            session: {
              status: 'authenticated',
              user: {
                id: '11111111-1111-4111-8111-111111111111',
                login: 'admin',
                displayName: '平台管理员',
                roles: ['platform_admin', 'employee'],
                status: 'active',
              },
              expiresAt: '2027-01-01T00:00:00.000Z',
              lockedAt: null,
              csrfToken: 'csrf-admin',
              serverTime: '2026-12-15T10:00:00.000Z',
              timezone: 'Asia/Shanghai',
            },
          },
        }
      )
    );

    expect(html).toContain('data-testid="settings-tab-account"');
    expect(html).toContain('data-testid="settings-tab-storage"');
    expect(html).not.toContain('data-testid="settings-tab-permissions"');
  });

  it('renders accessible keyboard move-up / move-down controls for active desktop widgets', () => {
    const catalog: WidgetDefinition[] = [
      {
        id: 'system.clock',
        title: '时钟',
        description: '本地时钟',
        source: 'system',
        rendererKind: 'clock',
        defaultSize: 'sm',
        allowedSizes: ['sm'],
        dataVersion: 1,
      },
      {
        id: 'system.calendar',
        title: '日历',
        description: '日期',
        source: 'system',
        rendererKind: 'calendar',
        defaultSize: 'sm',
        allowedSizes: ['sm'],
        dataVersion: 1,
      },
    ];

    const prefs = UserPreferencesSchema.parse({
      widgets: {
        items: [
          { instanceId: 'w-clock', widgetId: 'system.clock', size: 'sm', order: 0, config: {} },
          { instanceId: 'w-cal', widgetId: 'system.calendar', size: 'sm', order: 1, config: {} },
        ],
      },
    });

    const html = renderToStaticMarkup(
      <WidgetsSettingsTab
        prefs={prefs}
        effectiveWidgets={catalog}
        onUpdatePreferences={() => {}}
      />
    );

    expect(html).toContain('data-testid="settings-widget-move-up-system.clock"');
    expect(html).toContain('data-testid="settings-widget-move-down-system.clock"');
    expect(html).toContain('aria-label="上移 时钟"');
    expect(html).toContain('aria-label="下移 时钟"');
    expect(html).toContain('aria-label="上移 日历"');
    expect(html).toContain('aria-label="下移 日历"');
    // First item's move-up button is disabled; last item's move-down button is disabled
    expect(html).toMatch(/disabled=""[^>]*aria-label="上移 时钟"|aria-label="上移 时钟"[^>]*disabled=""/);
    expect(html).toMatch(/disabled=""[^>]*aria-label="下移 日历"|aria-label="下移 日历"[^>]*disabled=""/);
    // Each widget toggle appears exactly once (zero duplicated rows across active/catalog lists)
    expect(html.match(/data-testid="settings-widget-toggle-system\.clock"/g)?.length).toBe(1);
    expect(html.match(/data-testid="settings-widget-toggle-system\.calendar"/g)?.length).toBe(1);
  });

  it('keeps accessibility controls exclusively in AccessibilitySettingsTab and avoids duplicate theme/about content', () => {
    const prefs = UserPreferencesSchema.parse({});
    const appearanceHtml = renderToStaticMarkup(
      <AppearanceSettingsTab prefs={prefs} resolvedTheme="dark" onUpdatePreferences={() => {}} />
    );

    // No duplicate accessibility section inside Appearance & Wallpaper
    expect(appearanceHtml).not.toContain('data-testid="settings-high-contrast"');
    expect(appearanceHtml).not.toContain('data-testid="settings-reduce-motion"');
    expect(appearanceHtml).not.toContain('data-testid="settings-reduce-transparency"');
    expect(appearanceHtml).not.toContain('辅助功能');

    // Default native macOS 26 theme + 5 optional skins appear once; native default hides skin toggles & character preview
    expect(appearanceHtml.match(/data-testid="settings-skin-default"/g)?.length).toBe(1);
    expect(appearanceHtml.match(/data-testid="settings-skin-panda"/g)?.length).toBe(1);
    expect(appearanceHtml.match(/data-testid="settings-skin-shiba"/g)?.length).toBe(1);
    expect(appearanceHtml.match(/data-testid="settings-skin-jiangtun"/g)?.length).toBe(1);
    expect(appearanceHtml.match(/data-testid="settings-skin-cyber-cat"/g)?.length).toBe(1);
    expect(appearanceHtml.match(/data-testid="settings-skin-koi"/g)?.length).toBe(1);
    expect(appearanceHtml).toContain('data-testid="settings-density-compact"');
    expect(appearanceHtml).not.toContain('data-testid="settings-immersion-pet"');
    expect(appearanceHtml).not.toContain('data-testid="settings-immersion-frame"');
    expect(appearanceHtml).not.toContain('data-testid="appearance-character-preview"');
    expect(appearanceHtml).not.toContain('data-testid="settings-preset-');

    // Optional themed skin exposes the 3 granular immersion switches + interactive 2.5D character preview
    const pandaAppearanceHtml = renderToStaticMarkup(
      <AppearanceSettingsTab
        prefs={UserPreferencesSchema.parse({ themeId: 'panda' })}
        resolvedTheme="light"
        onUpdatePreferences={() => {}}
      />
    );
    expect(pandaAppearanceHtml).toContain('data-testid="settings-immersion-frame"');
    expect(pandaAppearanceHtml).toContain('data-testid="settings-immersion-cursor"');
    expect(pandaAppearanceHtml).toContain('使用主题自定义指针');
    expect(pandaAppearanceHtml).toContain('关闭后全桌面与所有应用恢复使用系统原生鼠标指针');
    expect(pandaAppearanceHtml).toContain('data-testid="settings-immersion-emoji"');
    expect(pandaAppearanceHtml).toContain('data-testid="appearance-character-preview"');
    expect(pandaAppearanceHtml).toContain('data-testid="preview-theme-mascot"');
    expect(pandaAppearanceHtml).toContain('data-testid="appearance-mascot-blink"');
    expect(pandaAppearanceHtml).toContain('data-testid="appearance-mascot-nod"');
    expect(pandaAppearanceHtml).toContain('data-testid="appearance-mascot-happy"');
    expect(pandaAppearanceHtml).not.toContain('data-testid="settings-immersion-pet"');

    // Disabling frameMascotEnabled or enabling highContrast suppresses the preview character
    const mutedPandaHtml = renderToStaticMarkup(
      <AppearanceSettingsTab
        prefs={UserPreferencesSchema.parse({
          themeId: 'panda',
          immersion: { frameMascotEnabled: false, cursorEnabled: true, themedEmojiEnabled: true },
        })}
        resolvedTheme="light"
        onUpdatePreferences={() => {}}
      />
    );
    expect(mutedPandaHtml).not.toContain('data-testid="appearance-character-preview"');

    const a11yHtml = renderToStaticMarkup(
      <AccessibilitySettingsTab
        prefs={prefs}
        onUpdatePreferences={() => {}}
        onRequestReset={() => {}}
      />
    );
    expect(a11yHtml).toContain('data-testid="settings-high-contrast"');
    expect(a11yHtml).toContain('data-testid="settings-reduce-motion"');
    expect(a11yHtml).toContain('data-testid="settings-reduce-transparency"');

    const aboutHtml = renderToStaticMarkup(
      <AboutSettingsTab
        runtimeKind="web"
        capabilities={{
          localFilesystem: false,
          localProcess: false,
          localSandbox: false,
          clipboard: true,
          systemNotifications: false,
        }}
      />
    );
    expect(aboutHtml).not.toContain('系统名称');
    expect(aboutHtml).not.toContain('作者');
    expect(aboutHtml).toContain('Web 浏览器沙箱');
  });
});
