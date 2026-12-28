// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppManifestSchema, type GrantedApp } from '@swhi/system-contracts';
import { createSystem } from '@swhi/system-core';
import { SystemUIProvider } from '@swhi/system-ui';
import { WorkspaceProvider } from '../bindings/WorkspaceProvider';
import {
  consumePendingSettingsTab,
  consumePendingSpotlightQuery,
  sendTextToAiWorkbench,
} from '../desktop/shell-surface-actions';
import type {
  WorkspaceController,
  WorkspaceRuntimeSnapshot,
} from '../services/workspace-controller';
import { registerSpotlightWindowExecutor } from '../spotlight/command-dispatcher';
import {
  getWidgetBoardEditMode,
  setWidgetBoardEditMode,
} from '../widgets/useWidgetBoardEditState';
import {
  closeActiveContextMenu,
  getActiveContextMenu,
  openWindowRpcContextMenu,
  registerContextMenuWindowTarget,
  resetContextMenuCoordinator,
} from './context-menu-coordinator';
import {
  buildAppWindowTitlebarContextMenu,
  buildDesktopWallpaperContextMenu,
  buildSettingsTitlebarContextMenu,
} from './host-context-menu-builders';
import { SystemContextMenuHost } from './SystemContextMenuHost';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function makeGrantedApp(id: string, name: string): GrantedApp {
  return {
    enabled: true,
    revision: 1,
    grantedCapabilities: ['window:title', 'window:control', 'theme:read', 'navigation:receive'],
    grantedPermissions: [],
    manifest: AppManifestSchema.parse({
      schemaVersion: 1,
      id,
      version: '1.0.0',
      name,
      description: name,
      aliases: [],
      icon: 'icon:projects',
      category: 'engineering',
      trustMode: 'trusted_internal',
      entry: `https://${id.replace('.', '-')}.example.internal/`,
      allowedOrigins: [`https://${id.replace('.', '-')}.example.internal`],
      defaultRoute: '/',
      window: {
        defaultMode: 'normal',
        defaultWidth: 960,
        defaultHeight: 640,
        minWidth: 480,
        minHeight: 360,
        singleton: true,
        resizable: true,
        maximizable: true,
      },
      sandbox: { allowSameOrigin: true, allowForms: true },
      capabilities: ['window:title', 'window:control', 'theme:read', 'navigation:receive'],
      widgets: [],
      sdkVersion: { min: 1, max: 1 },
    }),
  };
}

function createFakeWorkspace(core: ReturnType<typeof createSystem>, initialStatus: 'authenticated' | 'locked' | 'unauthenticated' = 'authenticated') {
  const listeners = new Set<() => void>();
  const recordedCopies: Array<{ text: string; sourceAppId: string | null; sourceLabel?: string }> = [];
  let status = initialStatus;

  const buildSnapshot = (): WorkspaceRuntimeSnapshot =>
    ({
      booting: false,
      sessionHydrating: false,
      sessionEpoch: 1,
      session:
        status === 'unauthenticated'
          ? null
          : {
              status,
              csrfToken: 'csrf-1',
              timezone: 'Asia/Shanghai',
              user: {
                id: '00000000-0000-4000-8000-000000000001',
                login: 'engineer',
                displayName: '张工',
                roles: ['user'],
              },
            },
      preferences: {
        theme: 'light',
        themeId: 'default',
        accentColor: 'theme',
        customAccentHex: null,
        material: 'liquid-glass',
        density: 'regular',
        fontScale: 'default',
        dock: { position: 'bottom', iconSize: 52, autoHide: false, magnification: true, minimizeEffect: 'scale' },
        windows: { edgeSnap: true },
        immersion: { customCursorEnabled: false, themedEmojiEnabled: false, clickParticlesEnabled: false, frameMascotEnabled: false },
        accessibility: { reduceMotion: true, reduceTransparency: false, highContrast: false },
      },
      preferencesRevision: 1,
      preferencesSync: 'synced',
      preferencesError: null,
      resolvedTheme: 'light',
      themeSnapshot: {} as WorkspaceRuntimeSnapshot['themeSnapshot'],
      bannerMessage: null,
      notifications: [],
      widgetCatalog: [],
    }) as unknown as WorkspaceRuntimeSnapshot;

  let currentSnap = buildSnapshot();

  const controller = {
    core,
    runtime: {
      clipboard: {
        writeText: vi.fn(async () => {}),
      },
    },
    clipboard: {
      recordCopy: vi.fn((entry: { text: string; sourceAppId: string | null; sourceLabel?: string }) => {
        recordedCopies.push(entry);
      }),
    },
    getSnapshot: () => currentSnap,
    subscribe: (fn: () => void) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    boot: vi.fn(async () => {}),
    openDeepLink: vi.fn(() => ({ ok: true })),
  } as unknown as WorkspaceController;

  return {
    controller,
    recordedCopies,
    setSessionStatus(next: 'authenticated' | 'locked' | 'unauthenticated') {
      status = next;
      currentSnap = buildSnapshot();
      listeners.forEach((fn) => fn());
    },
  };
}

describe('apps/system SystemContextMenuHost & cross-origin coordinator', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    resetContextMenuCoordinator();
    setWidgetBoardEditMode(false);
    consumePendingSpotlightQuery();
    consumePendingSettingsTab();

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
    if (typeof Element.prototype.getAnimations !== 'function') {
      Element.prototype.getAnimations = () => [];
    }
    if (typeof Element.prototype.animate !== 'function') {
      Element.prototype.animate = () =>
        ({ cancel: () => {}, finish: () => {}, finished: Promise.resolve() }) as unknown as Animation;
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
    resetContextMenuCoordinator();
    document.body.innerHTML = '';
  });

  it('opens Desktop Wallpaper menu on wallpaper right-click, toggles widget edit mode, and blocks all menus when locked', async () => {
    const core = createSystem({ initialWorkArea: { x: 0, y: 28, width: 1440, height: 872 } });
    const fakeWs = createFakeWorkspace(core, 'authenticated');

    await act(async () => {
      root.render(
        <SystemUIProvider toaster={false} reducedMotion standaloneContextMenu={false}>
          <WorkspaceProvider controller={fakeWs.controller}>
            <div data-testid="desktop-shell">
              <div data-testid="wallpaper-layer">
                <canvas data-testid="wallpaper-canvas" />
              </div>
            </div>
            <SystemContextMenuHost />
          </WorkspaceProvider>
        </SystemUIProvider>
      );
    });

    const wallpaperCanvas = document.querySelector<HTMLElement>('[data-testid="wallpaper-canvas"]')!;
    let evt!: MouseEvent;
    await act(async () => {
      evt = new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: 320,
        clientY: 260,
      });
      wallpaperCanvas.dispatchEvent(evt);
    });

    expect(evt.defaultPrevented).toBe(true);
    const menu = document.querySelector('[data-testid="system-context-menu"][data-state="open"]');
    expect(menu).not.toBeNull();

    const editWidgetsBtn = document.querySelector<HTMLElement>(
      '[data-menu-item-id="desktop:toggle-widgets-edit"]'
    )!;
    expect(editWidgetsBtn.textContent).toContain('编辑桌面小组件');
    await act(async () => {
      editWidgetsBtn.click();
    });
    expect(getWidgetBoardEditMode()).toBe(true);

    // Re-open and pick Appearance Settings -> opens Settings to 'appearance'
    await act(async () => {
      wallpaperCanvas.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 320, clientY: 260 })
      );
    });
    const appearanceBtn = document.querySelector<HTMLElement>(
      '[data-menu-item-id="desktop:appearance-settings"]'
    )!;
    await act(async () => {
      appearanceBtn.click();
    });
    expect(core.getState().settingsOpen).toBe(true);
    expect(consumePendingSettingsTab()).toBe('appearance');

    // Lock screen: must suppress native browser menu AND refuse to open any system menu
    await act(async () => {
      fakeWs.setSessionStatus('locked');
    });
    let lockedEvt!: MouseEvent;
    await act(async () => {
      lockedEvt = new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: 320,
        clientY: 260,
      });
      wallpaperCanvas.dispatchEvent(lockedEvt);
    });
    expect(lockedEvt.defaultPrevented).toBe(true);
    expect(getActiveContextMenu()).toBeNull();
  });

  it('focuses the right-clicked unfocused window FIRST before toggling Focus Current Window, and handles Settings titlebar cleanly', () => {
    const core = createSystem({ initialWorkArea: { x: 0, y: 28, width: 1440, height: 872 } });
    const pmApp = makeGrantedApp('production.management', '生产项目');
    const filesApp = makeGrantedApp('files.workspace', '文件中心');
    core.registerCatalog([pmApp, filesApp]);

    const openPm = core.launchApp('production.management');
    const openFiles = core.launchApp('files.workspace');
    expect(openPm.ok && openFiles.ok).toBe(true);
    const pmWinId = openPm.ok ? openPm.value.window.id : '';
    const filesWinId = openFiles.ok ? openFiles.value.window.id : '';

    // Currently filesWinId is frontmost/focused; user right-clicks unfocused pmWinId titlebar
    expect(core.getState().focusedWindowId).toBe(filesWinId);
    const pmWin = core.getState().windows[pmWinId]!;
    const menu = buildAppWindowTitlebarContextMenu({
      core,
      win: pmWin,
      edgeSnapEnabled: true,
      onRequestClose: vi.fn(),
    });

    expect(menu.items.some((i) => i.kind === 'item' && i.id === 'win:snap-left')).toBe(true);
    menu.handlers.get('win:focus-current')?.();

    // pmWin must remain visible & focused while filesWin is minimized by focus mode!
    expect(core.getState().focusedWindowId).toBe(pmWinId);
    expect(core.getState().windows[pmWinId]?.mode).not.toBe('minimized');
    expect(core.getState().windows[filesWinId]?.mode).toBe('minimized');

    // MF-2 regression guard: once other windows are hidden (visibleCount === 1),
    // re-opening pmWin's titlebar menu MUST still expose "恢复其他窗口"!
    const restoreFocusMenu = buildAppWindowTitlebarContextMenu({
      core,
      win: core.getState().windows[pmWinId]!,
      edgeSnapEnabled: true,
      onRequestClose: vi.fn(),
    });
    const restoreItem = restoreFocusMenu.items.find(
      (i) => i.kind === 'item' && i.id === 'win:focus-current'
    );
    expect(restoreItem && 'label' in restoreItem ? restoreItem.label : '').toBe('恢复其他窗口');

    // Desktop wallpaper menu MUST expose "显示桌面" when windows are visible
    const desktopMenu = buildDesktopWallpaperContextMenu(core);
    expect(
      desktopMenu.items.some((i) => i.kind === 'item' && i.id === 'desktop:show-desktop')
    ).toBe(true);

    // SettingsWindow titlebar menu never emits Core-only snap actions
    core.setSettingsOpen(true);
    const settingsMenu = buildSettingsTitlebarContextMenu({
      core,
      maximized: false,
      onToggleMaximize: vi.fn(),
    });
    expect(settingsMenu.items.some((i) => i.kind === 'item' && i.id.includes('snap'))).toBe(false);
  });

  it('translates iframe coordinates, enforces focused-window & elementFromPoint anti-clickjacking, and seeds Spotlight from selected text', async () => {
    const core = createSystem({ initialWorkArea: { x: 0, y: 28, width: 1440, height: 872 } });
    const pmApp = makeGrantedApp('production.management', '生产项目');
    const filesApp = makeGrantedApp('files.workspace', '文件中心');
    core.registerCatalog([pmApp, filesApp]);

    const openPm = core.launchApp('production.management');
    const openFiles = core.launchApp('files.workspace');
    const pmWinId = openPm.ok ? openPm.value.window.id : '';
    const filesWinId = openFiles.ok ? openFiles.value.window.id : '';

    const fakeWs = createFakeWorkspace(core, 'authenticated');

    const pmIframe = document.createElement('iframe');
    Object.defineProperty(pmIframe, 'clientWidth', { value: 800 });
    Object.defineProperty(pmIframe, 'clientHeight', { value: 500 });
    pmIframe.getBoundingClientRect = () =>
      ({
        left: 120,
        top: 80,
        right: 920,
        bottom: 580,
        width: 800,
        height: 500,
        x: 120,
        y: 80,
        toJSON: () => ({}),
      }) as DOMRect;
    document.body.appendChild(pmIframe);

    const actionsReceived: unknown[] = [];
    registerContextMenuWindowTarget(pmWinId, {
      token: 'tok-pm',
      grantedApp: pmApp,
      getIframeElement: () => pmIframe,
      focusIframe: vi.fn(),
      sendAction: (payload) => {
        actionsReceived.push(payload);
        return true;
      },
      sendDismissLocal: () => true,
    });

    // 1. Background window (filesWinId is focused, pmWinId is NOT focused) -> MUST reject 'inactive'
    const unfocusedRes = openWindowRpcContextMenu({
      windowId: pmWinId,
      core,
      workspace: fakeWs.controller,
      payload: {
        menuId: 'm-bg',
        anchor: { clientX: 100, clientY: 100 },
        items: [{ kind: 'item', id: 'act', label: '操作' }],
        includeSystemItems: false,
      },
    });
    expect(unfocusedRes).toEqual({ opened: false, reason: 'inactive' });

    // 2. Focus pmWinId, but mock elementFromPoint returning an occluding element -> MUST reject 'occluded'
    core.focusWindow(pmWinId);
    expect(core.getState().focusedWindowId).toBe(pmWinId);
    expect(filesWinId).not.toBe(pmWinId);

    const occluder = document.createElement('div');
    document.body.appendChild(occluder);
    const origElementFromPoint = document.elementFromPoint;
    document.elementFromPoint = vi.fn(() => occluder);

    const occludedRes = openWindowRpcContextMenu({
      windowId: pmWinId,
      core,
      workspace: fakeWs.controller,
      payload: {
        menuId: 'm-occ',
        anchor: { clientX: 100, clientY: 100 },
        items: [{ kind: 'item', id: 'act', label: '操作' }],
        includeSystemItems: false,
      },
    });
    expect(occludedRes).toEqual({ opened: false, reason: 'occluded' });

    // 3. Unoccluded frontmost iframe -> opens at translated desktop coordinates (120+150=270, 80+90=170)
    document.elementFromPoint = vi.fn(() => pmIframe);

    await act(async () => {
      root.render(
        <SystemUIProvider toaster={false} reducedMotion standaloneContextMenu={false}>
          <WorkspaceProvider controller={fakeWs.controller}>
            <SystemContextMenuHost />
          </WorkspaceProvider>
        </SystemUIProvider>
      );
    });

    let openedRes!: ReturnType<typeof openWindowRpcContextMenu>;
    await act(async () => {
      openedRes = openWindowRpcContextMenu({
        windowId: pmWinId,
        core,
        workspace: fakeWs.controller,
        payload: {
          menuId: 'm-ok',
          anchor: { clientX: 150, clientY: 90 },
          items: [],
          includeSystemItems: true,
          targetContext: {
            selectedText: '淠史杭灌区现代化改造',
          },
        },
      });
    });

    expect(openedRes).toEqual({ opened: true, reason: 'opened' });
    expect(getActiveContextMenu()?.anchor).toEqual({ x: 270, y: 170 });

    const spotlightItem = document.querySelector<HTMLElement>(
      '[data-menu-item-id="__swhi_builtin_spotlight_search"]'
    )!;
    expect(spotlightItem.textContent).toContain('淠史杭灌区现代化改造');

    await act(async () => {
      spotlightItem.click();
    });

    expect(core.getState().activeOverlay).toBe('spotlight');
    expect(consumePendingSpotlightQuery()).toBe('淠史杭灌区现代化改造');

    // Cold-start AI draft delivery via core.store.subscribe
    const aiApp = makeGrantedApp('ai.workspace', 'AI 中心');
    core.registerCatalog([pmApp, filesApp, aiApp]);
    let deliveredPrompt = '';
    const deliveryPromise = sendTextToAiWorkbench(
      core,
      {
        ...fakeWs.controller,
        openDeepLink: () => {
          core.launchApp('ai.workspace', { route: '/workbench' });
          return { ok: true };
        },
      } as unknown as WorkspaceController,
      '请校审水闸渗流稳定计算书'
    );
    const aiWin = Object.values(core.getState().windows).find((w) => w.appId === 'ai.workspace')!;
    const unregAi = registerSpotlightWindowExecutor(
      aiWin.id,
      aiWin.instanceId,
      1,
      async (inv) => {
        deliveredPrompt = String(inv.params?.prompt ?? '');
        return { invocationId: inv.invocationId, status: 'draft_ready' };
      }
    );
    const setCmdRes = core.setWindowCommands(aiWin.id, [
      {
        id: 'ai.quick-playground',
        title: 'AI 工作台',
        mode: 'draft',
        route: '/workbench',
      },
    ]);
    expect(setCmdRes.ok).toBe(true);
    expect(await deliveryPromise).toBe(true);
    expect(deliveredPrompt).toBe('请校审水闸渗流稳定计算书');
    unregAi();

    document.elementFromPoint = origElementFromPoint;
    closeActiveContextMenu();
  });
});
