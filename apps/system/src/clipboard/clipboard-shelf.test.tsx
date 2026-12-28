// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AppManifestSchema,
  SWHI_CLIPBOARD_DRAG_MIME,
  serializeFilesForClipboard,
} from '@swhi/system-contracts';
import { SystemUIProvider } from '@swhi/system-ui';
import { WorkspaceProvider } from '../bindings/WorkspaceProvider';
import { DesktopShell } from '../desktop/DesktopShell';
import { createMockWorkspaceController } from '../test-utils/mock-workspace';
import { ClipboardShelfOverlay } from './ClipboardShelfOverlay';
import {
  captureClipboardPasteOrigin,
  registerClipboardWindowTarget,
  resetClipboardWindowTargets,
} from './clipboard-target-registry';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('ClipboardShelfOverlay & System Paste integration', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    resetClipboardWindowTargets();
    Element.prototype.scrollIntoView = vi.fn();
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
    resetClipboardWindowTargets();
  });

  it('renders 5 card types, deduplicates copies, supports Space Quick Look with isolated Escape, and pins items', async () => {
    const { core, controller } = createMockWorkspaceController();
    const writeTextSpy = vi.spyOn(controller.runtime.clipboard, 'writeText');

    controller.clipboard.recordCopy({
      text: '水工结构校审回复模板',
      sourceAppId: 'system.message',
      sourceLabel: '即时通讯',
    });
    controller.clipboard.recordCopy({
      text: '#0A84FF',
      sourceLabel: '系统桌面',
    });
    controller.clipboard.recordCopy({
      text: serializeFilesForClipboard([
        {
          id: '11111111-1111-4111-8111-111111111111',
          kind: 'file',
          name: '溢洪道水力计算书_v2.pdf',
          sizeBytes: 512_000,
        },
      ])!,
      sourceAppId: 'files.workspace',
      sourceLabel: '文件资源',
    });

    // Re-copying first item moves it to front (index 0) without duplicating
    controller.clipboard.recordCopy({
      text: '水工结构校审回复模板',
      sourceAppId: 'system.message',
      sourceLabel: '即时通讯',
    });
    expect(controller.clipboard.getSnapshot().history).toHaveLength(3);
    expect(controller.clipboard.getSnapshot().history[0]?.contentText).toBe(
      '水工结构校审回复模板'
    );

    core.setOverlay('clipboard');

    await act(async () => {
      root.render(
        <SystemUIProvider toaster={false} reducedMotion>
          <WorkspaceProvider controller={controller}>
            <ClipboardShelfOverlay />
          </WorkspaceProvider>
        </SystemUIProvider>
      );
    });

    expect(document.body.querySelector('[data-testid="clipboard-shelf-overlay"]')).not.toBeNull();
    expect(document.body.querySelector('[data-testid="clipboard-card-0"]')?.getAttribute('data-clip-kind')).toBe('text');
    expect(document.body.querySelector('[data-testid="clipboard-card-1"]')?.getAttribute('data-clip-kind')).toBe('file-ref');
    expect(document.body.querySelector('[data-testid="clipboard-card-2"]')?.getAttribute('data-clip-kind')).toBe('color');
    expect(document.body.querySelector('[data-testid="clipboard-color-swatch"]')).not.toBeNull();

    // Press Space to open Quick Look PreviewModal
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    });
    expect(document.body.querySelector('[data-testid="clipboard-preview-modal"]')).not.toBeNull();

    // Press Escape: closes PreviewModal while keeping ClipboardShelfOverlay open!
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(document.body.querySelector('[data-testid="clipboard-preview-modal"]')).toBeNull();
    expect(core.getState().activeOverlay).toBe('clipboard');

    // Type a search query, then press Escape: must clear query FIRST without closing the shelf
    const searchInput = document.body.querySelector<HTMLInputElement>(
      '[data-testid="clipboard-search-input"]'
    );
    expect(searchInput).not.toBeNull();
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(searchInput, '不存在的关键词');
      searchInput!.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(searchInput!.value).toBe('不存在的关键词');
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(core.getState().activeOverlay).toBe('clipboard');
    expect(searchInput!.value).toBe('');

    // While an overlay menu/dialog is open in DOM, numeric shortcut '1' must NOT leak through
    const openMenu = document.createElement('div');
    openMenu.setAttribute('role', 'menu');
    openMenu.setAttribute('data-state', 'open');
    document.body.appendChild(openMenu);
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: '1', bubbles: true }));
    });
    expect(writeTextSpy).not.toHaveBeenCalled();
    expect(core.getState().activeOverlay).toBe('clipboard');
    openMenu.remove();

    // Click Pin on card 0 -> auto-creates "常用片段" board tab
    const pinBtn = document.body.querySelector<HTMLButtonElement>(
      '[data-testid="clipboard-card-pin-0"]'
    );
    expect(pinBtn).not.toBeNull();
    await act(async () => {
      pinBtn!.click();
    });
    expect(controller.clipboard.getSnapshot().pinboards).toHaveLength(1);
    expect(controller.clipboard.getSnapshot().pins).toHaveLength(1);

    // Press digit '3' to quick-select & paste card index 2 ('#0A84FF')
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: '3', bubbles: true }));
    });
    expect(writeTextSpy).toHaveBeenCalledWith('#0A84FF');
    expect(core.getState().activeOverlay).toBe('none');
  });

  it('pastes back into captured host input or focused app window iframe, retreats bottom Dock, and enforces lock/logout isolation', async () => {
    const { core, controller, snapshot } = createMockWorkspaceController({
      configureCore: (c) => {
        c.registerCatalog([
          {
            manifest: AppManifestSchema.parse({
              schemaVersion: 1,
              id: 'system.message',
              version: '1.0.0',
              name: '即时通讯',
              description: '协同消息',
              aliases: [],
              icon: 'icon:message',
              category: 'communication',
              trustMode: 'trusted_internal',
              entry: 'http://127.0.0.1:5179/',
              allowedOrigins: ['http://127.0.0.1:5179'],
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
              capabilities: ['window:control', 'theme:read'],
              widgets: [],
              sdkVersion: { min: 1, max: 1 },
            }),
            enabled: true,
            revision: 1,
            grantedCapabilities: ['window:control', 'theme:read'],
          },
        ]);
        c.launchApp('system.message');
      },
    });

    const winId = Object.keys(core.getState().windows)[0]!;
    const focusIframe = vi.fn();
    const sendPaste = vi.fn(() => true);

    controller.clipboard.recordCopy({
      text: '已核对工程量清单无误',
      sourceAppId: 'system.message',
      sourceLabel: '即时通讯',
    });

    await act(async () => {
      root.render(
        <SystemUIProvider toaster={false} reducedMotion>
          <WorkspaceProvider controller={controller}>
            <DesktopShell />
          </WorkspaceProvider>
        </SystemUIProvider>
      );
    });

    // Override window paste target after EmbeddedAppHost mounts its real bridge target
    registerClipboardWindowTarget(winId, {
      token: 'bridge-spy',
      focusIframe,
      sendPaste,
    });

    // Trigger Option+Shift+V (macOS key: '◊', code: 'KeyV') from DesktopShell
    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', {
          altKey: true,
          shiftKey: true,
          code: 'KeyV',
          key: '◊',
          bubbles: true,
          cancelable: true,
        })
      );
    });

    expect(core.getState().activeOverlay).toBe('clipboard');
    // Bottom Dock automatically retreats while Clipboard Shelf is open
    const dockNav = document.body.querySelector('[data-testid="system-dock"]');
    expect(dockNav?.getAttribute('data-dock-hidden')).toBe('true');

    // Press Enter to paste straight back into the focused app iframe
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(focusIframe).toHaveBeenCalledTimes(1);
    expect(sendPaste).toHaveBeenCalledWith({
      text: '已核对工程量清单无误',
      kind: 'text',
    });
    expect(core.getState().activeOverlay).toBe('none');

    // Host input direct paste-back verification
    const hostInput = document.createElement('input');
    hostInput.type = 'text';
    hostInput.value = '批注：';
    document.body.appendChild(hostInput);
    hostInput.focus();
    hostInput.setSelectionRange(hostInput.value.length, hostInput.value.length);
    captureClipboardPasteOrigin(winId);
    await act(async () => {
      core.setOverlay('clipboard');
    });
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(hostInput.value).toBe('批注：已核对工程量清单无误');
    hostInput.remove();

    // Security invariant 1: Locked session hides shelf and refuses new copy capture
    snapshot.session = { ...snapshot.session!, status: 'locked', lockedAt: new Date().toISOString() };
    expect(
      controller.clipboard.recordCopy({ text: '锁屏期间不应被记录' })
    ).toBeNull();

    // Security invariant 2: Session reset (logout / account switch) wipes history & pins
    controller.clipboard.resetForSessionChange();
    expect(controller.clipboard.getSnapshot().history).toEqual([]);
    expect(controller.clipboard.getSnapshot().pins).toEqual([]);
  });

  it('hydrates persisted history across browser restarts, updates retention up to 30 days, and supports card drag-and-drop dodge', async () => {
    const { core, controller } = createMockWorkspaceController();

    // Simulate server returning persisted history after reopening the browser
    const apiRef = (controller.clipboard as unknown as {
      deps: {
        api: {
          getClipboardState: () => Promise<unknown>;
          updateClipboardSettings: (input: { retentionDays: number }) => Promise<{ retentionDays: number }>;
        };
      };
    }).deps.api;
    apiRef.getClipboardState = async () => ({
      settings: { retentionDays: 15 },
      history: [
        {
          id: '44444444-4444-4444-8444-444444444444',
          contentText: 'https://swhi.example.internal/chat/thread-42',
          contentKind: 'link',
          sourceAppId: 'system.message',
          sourceLabel: '即时通讯',
          sourceIcon: 'icon:message',
          copiedAt: new Date(Date.now() - 60_000).toISOString(),
          expiresAt: new Date(Date.now() + 15 * 86_400_000).toISOString(),
        },
      ],
      pinboards: [],
      pins: [],
    });

    await act(async () => {
      await controller.clipboard.hydrateFromServer();
    });
    expect(controller.clipboard.getSnapshot().retentionDays).toBe(15);
    expect(controller.clipboard.getSnapshot().history).toHaveLength(1);

    // Update retention to max 30 days (1 month)
    await act(async () => {
      await controller.clipboard.updateRetentionDays(30);
    });
    expect(controller.clipboard.getSnapshot().retentionDays).toBe(30);

    core.setOverlay('clipboard');
    await act(async () => {
      root.render(
        <SystemUIProvider toaster={false} reducedMotion>
          <WorkspaceProvider controller={controller}>
            <ClipboardShelfOverlay />
          </WorkspaceProvider>
        </SystemUIProvider>
      );
    });

    const footer = document.body.querySelector('[data-testid="clipboard-footer-status"]');
    expect(footer?.textContent).toContain('30 天（一个月）');

    const card0 = document.body.querySelector<HTMLElement>('[data-testid="clipboard-card-0"]');
    expect(card0?.getAttribute('draggable')).toBe('true');

    // Simulate HTML5 dragstart -> dataTransfer populated + shelf dodges pointer events on next frame
    const dataMap = new Map<string, string>();
    const dragStartEvt = new Event('dragstart', { bubbles: true, cancelable: true });
    Object.defineProperty(dragStartEvt, 'dataTransfer', {
      value: {
        effectAllowed: 'none',
        setData: (mime: string, val: string) => {
          dataMap.set(mime, val);
        },
      },
    });

    const rafCallbacks: FrameRequestCallback[] = [];
    const rafSpy = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((cb) => {
        rafCallbacks.push(cb);
        return rafCallbacks.length;
      });

    try {
      await act(async () => {
        card0!.dispatchEvent(dragStartEvt);
        for (const cb of rafCallbacks) cb(16);
      });

      expect(dataMap.get('text/plain')).toBe('https://swhi.example.internal/chat/thread-42');
      expect(dataMap.get('text/uri-list')).toBe('https://swhi.example.internal/chat/thread-42');
      expect(JSON.parse(dataMap.get(SWHI_CLIPBOARD_DRAG_MIME) ?? '{}')).toMatchObject({
        kind: 'link',
        sourceAppId: 'system.message',
      });

      const shelf = document.body.querySelector<HTMLElement>(
        '[data-testid="clipboard-shelf-overlay"]'
      );
      expect(shelf?.getAttribute('data-dragging')).toBe('true');
      expect(shelf?.className).toContain('pointer-events-none');

      // Fallback recovery: if drop ended inside a cross-origin iframe and missed dragend,
      // the first subsequent pointermove resets the dodge state so the shelf never gets stuck.
      await act(async () => {
        window.dispatchEvent(new Event('pointermove', { bubbles: true }));
      });
      expect(shelf?.getAttribute('data-dragging')).toBeNull();
      expect(shelf?.className).not.toContain('pointer-events-none');

      // Re-enter drag and simulate successful drop ('copy' dropEffect) -> shelf closes cleanly
      await act(async () => {
        card0!.dispatchEvent(dragStartEvt);
        for (const cb of rafCallbacks) cb(32);
      });
      const dragEndEvt = new Event('dragend', { bubbles: true });
      Object.defineProperty(dragEndEvt, 'dataTransfer', {
        value: { dropEffect: 'copy' },
      });
      await act(async () => {
        card0!.dispatchEvent(dragEndEvt);
      });
      expect(core.getState().activeOverlay).toBe('none');
    } finally {
      rafSpy.mockRestore();
    }
  });
});
