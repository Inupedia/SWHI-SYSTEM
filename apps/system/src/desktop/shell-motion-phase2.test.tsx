// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SystemUIProvider } from '@swhi/system-ui';
import { NotificationCenterPanel } from '../notifications/NotificationCenterPanel';
import { withMockWorkspace } from '../test-utils/mock-workspace';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function readSystemSource(relativeToSrc: string): string {
  return fs.readFileSync(path.resolve(import.meta.dirname, '..', relativeToSrc), 'utf8');
}

describe('Phase 2 Desktop Shell motion & physical interaction contracts', () => {
  it('upgrades WidgetBoard with cross-column LayoutGroup, popLayout, reflow spring, and m.div add tile', () => {
    const board = readSystemSource('widgets/WidgetBoard.tsx');
    expect(board).toContain('<LayoutGroup id="desktop-widgets">');
    expect(board).toContain('mode="popLayout"');
    expect(board).toContain('SPRING_REFLOW');
    expect(board).toContain('<m.div');
    expect(board).toContain('useEffectiveReduceMotion');
    expect(board).toContain('findHysteresisReorderIndex');
    expect(board).toContain('findDrawerInsertIndex');
    expect(board).toContain('motionTransitions.dismiss');
    // Placeholder slot keeps layout animation enabled (not `!isDraggingThis`)
    expect(board).not.toContain('layout={!reduceMotion && !isDraggingThis}');
    // Clicking add keeps drawer open instead of closing on single add
    expect(board).not.toContain('addWidget(widgetId);\n          setDrawerOpen(false);');
  });

  it('upgrades WidgetGalleryDrawer with popLayout, live drop target flight, cancel return spring, and dual reduced motion', () => {
    const drawer = readSystemSource('widgets/WidgetGalleryDrawer.tsx');
    expect(drawer).toContain('mode="popLayout"');
    expect(drawer).toContain('SPRING_REFLOW');
    expect(drawer).toContain('motionTransitions.dismiss');
    expect(drawer).toContain('useEffectiveReduceMotion');
    expect(drawer).toContain("phase: 'returning'");
    expect(drawer).toContain("phase: 'dropping'");
    expect(drawer).toContain('getDropTarget');
  });

  it('wires SDK SortableList DragOverlay in LaunchpadOverlay & Dock and removes dual-FLIP conflict and stagger pollution', () => {
    const launchpad = readSystemSource('launchpad/LaunchpadOverlay.tsx');
    expect(launchpad).toContain('renderOverlay=');
    expect(launchpad).toContain('LaunchpadDragOverlayTile');
    expect(launchpad).toContain('useEffectiveReduceMotion');
    expect(launchpad).toContain('motionTransitions.dismiss');
    // No dual-engine transform conflict or root stagger delay inside LaunchpadAppTile
    expect(launchpad).not.toContain("layout={reduceMotion ? false : 'position'}");
    expect(launchpad).not.toContain('index * 0.018');
    // Phase 1 Row-1 Col-1 anchoring preserved
    expect(launchpad).toContain('content-start justify-items-center');
    expect(launchpad).toContain('computeLaunchpadGridMaxWidth');

    const dock = readSystemSource('dock/Dock.tsx');
    expect(dock).toContain('renderOverlay=');
    expect(dock).toContain('useEffectiveReduceMotion');
    // Preserve O(n) prefix-sum magnification hot path without getBoundingClientRect in pointermove
    expect(dock).toContain('computeDockFrameLayout');
    expect(dock).toContain('cachedDockRectRef');
  });

  it('polishes NotificationCenterPanel, ControlCenterPanel, DesktopShell, LockScreenOverlay, and SpotlightOverlay with SDK tokens', () => {
    const notifications = readSystemSource('notifications/NotificationCenterPanel.tsx');
    expect(notifications).toContain('<AnimatedDisclosure');
    expect(notifications).toContain('mode="popLayout"');
    expect(notifications).toContain('motionTransitions.dismiss');
    expect(notifications).toContain('useEffectiveReduceMotion');
    expect(notifications).not.toContain('index * 0.025');

    const controlCenter = readSystemSource('control-center/ControlCenterPanel.tsx');
    expect(controlCenter).toContain('motionTransitions.dismiss');
    expect(controlCenter).toContain('SPRING_PRESS');
    expect(controlCenter).toContain('useEffectiveReduceMotion');

    const desktopShell = readSystemSource('desktop/DesktopShell.tsx');
    expect(desktopShell).toContain('useEffectiveReduceMotion');
    expect(desktopShell).toContain('key="narrow-viewport-warning"');
    expect(desktopShell).toContain('key="system-banner"');
    expect(desktopShell).toContain('key="lock-screen-overlay"');
    expect(desktopShell).toContain('motionTransitions.dismiss');

    const lockScreen = readSystemSource('login/LockScreenOverlay.tsx');
    expect(lockScreen).toContain('useEffectiveReduceMotion');
    expect(lockScreen).toContain('EASE_APPLE');
    expect(lockScreen).toContain('motionTransitions.dismiss');
    expect(lockScreen).not.toContain('transition={{ duration: 0.35 }}');

    const spotlight = readSystemSource('spotlight/SpotlightOverlay.tsx');
    expect(spotlight).toContain('useEffectiveReduceMotion');
    expect(spotlight).toContain('motionTransitions.dismiss');
    // Must not apply layout="size" on the frosted-glass modal
    expect(spotlight).not.toContain("layout={reduceMotion ? false : 'size'}");
  });
});

describe('NotificationCenterPanel AnimatedDisclosure reminder composer interaction', () => {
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

  it('toggles the self-reminder form via AnimatedDisclosure when clicking 新建提醒', async () => {
    await act(async () => {
      root.render(
        <SystemUIProvider toaster={false} reducedMotion>
          {withMockWorkspace(<NotificationCenterPanel />, {
            configureCore: (core) => {
              core.setOverlay('notifications');
            },
          })}
        </SystemUIProvider>
      );
    });

    expect(container.querySelector('[data-slot="animated-disclosure"]')?.getAttribute('data-state')).toBe('closed');
    expect(container.querySelector('form[aria-label="新建提醒表单"]')).toBeNull();

    const composeBtn = container.querySelector<HTMLButtonElement>('button[aria-label="新建提醒"]');
    expect(composeBtn).not.toBeNull();

    await act(async () => {
      composeBtn?.click();
    });

    expect(container.querySelector('[data-slot="animated-disclosure"]')?.getAttribute('data-state')).toBe('open');
    expect(container.querySelector('form[aria-label="新建提醒表单"]')).not.toBeNull();
  });
});
