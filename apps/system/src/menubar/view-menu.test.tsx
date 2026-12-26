import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { GrantedAppSchema, UserPreferencesSchema } from '@swhi/system-contracts';
import { createSystem } from '@swhi/system-core';
import { describe, expect, it } from 'vitest';
import { MenuBar } from './MenuBar';
import { DockSettingsTab } from '../settings/DockSettingsTab';
import { buildBuiltinSpotlightCommands } from '../spotlight/builtin-commands';
import { withMockWorkspace } from '../test-utils/mock-workspace';
import type { WorkspaceController } from '../services/workspace-controller';

const DEMO_APP_A = GrantedAppSchema.parse({
  enabled: true,
  revision: 1,
  grantedCapabilities: ['navigation:receive'],
  manifest: {
    schemaVersion: 1,
    id: 'production.management',
    name: '生产项目管理',
    description: '生产项目计划与进度管理',
    version: '1.0.0',
    entry: 'http://localhost:5177',
    allowedOrigins: ['http://localhost:5177'],
    defaultRoute: '/',
    icon: 'icon:briefcase',
    category: 'engineering',
    trustMode: 'trusted_internal',
    sandbox: { allowSameOrigin: true, allowForms: true },
    capabilities: ['navigation:receive'],
    sdkVersion: { min: 1, max: 1 },
    window: {
      defaultWidth: 960,
      defaultHeight: 640,
      minWidth: 640,
      minHeight: 480,
      defaultMode: 'normal',
      resizable: true,
      maximizable: true,
      singleton: true,
    },
  },
});

const DEMO_APP_B = GrantedAppSchema.parse({
  enabled: true,
  revision: 1,
  grantedCapabilities: ['navigation:receive'],
  manifest: {
    ...DEMO_APP_A.manifest,
    id: 'files.workspace',
    name: '文件中心',
    description: '统一工程文件管理',
    entry: 'http://localhost:5175',
    allowedOrigins: ['http://localhost:5175'],
  },
});

describe('View menu, Dock & Window settings, and Spotlight view commands', () => {
  it('renders upgraded View menu trigger in MenuBar and window switches in DockSettingsTab', () => {
    const menubarHtml = renderToStaticMarkup(withMockWorkspace(<MenuBar />));
    expect(menubarHtml).toContain('data-testid="menubar-window-menu"');
    expect(menubarHtml).toContain('aria-label="视图菜单"');
    expect(menubarHtml).toContain('>视图<');

    const prefs = UserPreferencesSchema.parse({});
    const settingsHtml = renderToStaticMarkup(
      <DockSettingsTab
        prefs={prefs}
        minimizeEffect="scale"
        onUpdatePreferences={() => {}}
      />
    );
    expect(settingsHtml).toContain('窗口与视图');
    expect(settingsHtml).toContain('data-testid="settings-window-edgesnap"');
    expect(settingsHtml).toContain('data-testid="settings-window-tilegap"');
  });

  it('exposes context-aware split, tile, and reversible declutter commands in Spotlight', () => {
    const core = createSystem();
    core.registerCatalog([DEMO_APP_A, DEMO_APP_B]);
    const workspaceStub = {
      updatePreferences: () => {},
      refreshCatalog: async () => {},
      lock: async () => {},
      logout: async () => {},
    } as unknown as WorkspaceController;

    // With 0 open windows, window-specific tiling commands stay hidden
    const idleCmds = buildBuiltinSpotlightCommands({
      core,
      workspace: workspaceStub,
      resolvedTheme: 'dark',
      systemState: core.getState(),
    });
    expect(idleCmds.some((c) => c.id === 'cmd:tile-two-windows')).toBe(false);
    expect(idleCmds.find((c) => c.id === 'cmd:show-desktop')?.title).toBe('显示桌面');

    // Launch two windows -> snap, focus-current, and side-by-side tile commands become active
    core.launchApp('production.management');
    core.launchApp('files.workspace');

    const multiWinCmds = buildBuiltinSpotlightCommands({
      core,
      workspace: workspaceStub,
      resolvedTheme: 'dark',
      systemState: core.getState(),
    });
    expect(multiWinCmds.some((c) => c.id === 'cmd:snap-left')).toBe(true);
    expect(multiWinCmds.some((c) => c.id === 'cmd:snap-right')).toBe(true);
    expect(multiWinCmds.some((c) => c.id === 'cmd:focus-current-window')).toBe(true);
    const tileCmd = multiWinCmds.find((c) => c.id === 'cmd:tile-two-windows');
    expect(tileCmd).toBeDefined();
    tileCmd?.execute();

    const tiledWindows = Object.values(core.getState().windows);
    expect(tiledWindows.map((w) => w.snapZone).sort()).toEqual(['left', 'right']);

    // Show desktop flips command title to reversible "恢复桌面窗口"
    core.toggleShowDesktop();
    const afterHideCmds = buildBuiltinSpotlightCommands({
      core,
      workspace: workspaceStub,
      resolvedTheme: 'dark',
      systemState: core.getState(),
    });
    expect(afterHideCmds.find((c) => c.id === 'cmd:show-desktop')?.title).toBe('恢复桌面窗口');
  });
});
