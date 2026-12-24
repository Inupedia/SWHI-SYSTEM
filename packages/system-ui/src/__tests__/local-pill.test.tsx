// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { LazyMotion, domMax } from 'motion/react';
import { describe, expect, it } from 'vitest';
import { AppShellNavItem } from '../patterns/app-shell';
import { SegmentedControl } from '../primitives/SegmentedControl';
import { measureOffsetWithin } from '../primitives/local-pill';

function setLayoutMetrics(
  el: HTMLElement,
  metrics: {
    offsetLeft?: number;
    offsetTop?: number;
    offsetWidth?: number;
    offsetHeight?: number;
    offsetParent?: HTMLElement | null;
  }
) {
  if (metrics.offsetLeft !== undefined) {
    Object.defineProperty(el, 'offsetLeft', { configurable: true, value: metrics.offsetLeft });
  }
  if (metrics.offsetTop !== undefined) {
    Object.defineProperty(el, 'offsetTop', { configurable: true, value: metrics.offsetTop });
  }
  if (metrics.offsetWidth !== undefined) {
    Object.defineProperty(el, 'offsetWidth', { configurable: true, value: metrics.offsetWidth });
  }
  if (metrics.offsetHeight !== undefined) {
    Object.defineProperty(el, 'offsetHeight', { configurable: true, value: metrics.offsetHeight });
  }
  if (metrics.offsetParent !== undefined) {
    Object.defineProperty(el, 'offsetParent', { configurable: true, value: metrics.offsetParent });
  }
}

describe('local-coordinate selection indicators (window-drag teleport regression)', () => {
  it('never uses viewport-projected layoutId in SegmentedControl or AppShellNavItem', () => {
    const segmentedSrc = fs.readFileSync(
      path.resolve(__dirname, '../primitives/SegmentedControl.tsx'),
      'utf8'
    );
    const appShellSrc = fs.readFileSync(
      path.resolve(__dirname, '../patterns/app-shell.tsx'),
      'utf8'
    );

    expect(segmentedSrc).not.toContain('layoutId=');
    expect(appShellSrc).not.toContain('layoutId=');
  });

  it('measureOffsetWithin cancels outer fixed window coordinates completely', () => {
    const windowFrame = document.createElement('div');
    const sidebar = document.createElement('aside');
    const item = document.createElement('button');
    windowFrame.appendChild(sidebar);
    sidebar.appendChild(item);

    // Window initially at (100, 80); sidebar is static inside windowFrame
    setLayoutMetrics(windowFrame, { offsetLeft: 100, offsetTop: 80, offsetParent: null });
    setLayoutMetrics(sidebar, { offsetLeft: 100, offsetTop: 80, offsetParent: windowFrame });
    setLayoutMetrics(item, {
      offsetLeft: 112,
      offsetTop: 144,
      offsetWidth: 196,
      offsetHeight: 40,
      offsetParent: windowFrame,
    });

    const beforeDrag = measureOffsetWithin(item, sidebar);
    expect(beforeDrag).toEqual({ left: 12, top: 64, width: 196, height: 40 });

    // Window dragged to (540, 320): outer offsetLeft/Top shift by (+440, +240)
    setLayoutMetrics(windowFrame, { offsetLeft: 540, offsetTop: 320, offsetParent: null });
    setLayoutMetrics(sidebar, { offsetLeft: 540, offsetTop: 320, offsetParent: windowFrame });
    setLayoutMetrics(item, {
      offsetLeft: 552,
      offsetTop: 384,
      offsetWidth: 196,
      offsetHeight: 40,
      offsetParent: windowFrame,
    });

    const afterDrag = measureOffsetWithin(item, sidebar);
    expect(afterDrag).toEqual(beforeDrag);
  });

  it('positions SegmentedControl pill in local track coordinates and ignores ancestor window drag', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    const options = [
      { value: 'light', label: '浅色' },
      { value: 'dark', label: '深色' },
      { value: 'system', label: '跟随系统' },
    ] as const;

    const renderControl = (value: 'light' | 'dark' | 'system', windowLeft: number) => (
      <LazyMotion features={domMax}>
        <div data-testid="window-shell" style={{ position: 'fixed', left: windowLeft, top: 40 }}>
          <SegmentedControl
            ariaLabel="外观模式"
            value={value}
            onValueChange={() => {}}
            options={options}
          />
        </div>
      </LazyMotion>
    );

    await act(async () => {
      root.render(renderControl('light', 120));
    });

    const track = host.querySelector<HTMLElement>('[data-slot="segmented-control"]')!;
    const buttons = Array.from(host.querySelectorAll<HTMLButtonElement>('[role="radio"]'));
    expect(buttons).toHaveLength(3);

    // Assign local layout metrics relative to the track
    setLayoutMetrics(buttons[0]!, {
      offsetLeft: 4,
      offsetTop: 4,
      offsetWidth: 64,
      offsetHeight: 32,
      offsetParent: track,
    });
    setLayoutMetrics(buttons[1]!, {
      offsetLeft: 70,
      offsetTop: 4,
      offsetWidth: 64,
      offsetHeight: 32,
      offsetParent: track,
    });
    setLayoutMetrics(buttons[2]!, {
      offsetLeft: 136,
      offsetTop: 4,
      offsetWidth: 88,
      offsetHeight: 32,
      offsetParent: track,
    });

    // Re-render to pick up measured local geometry
    await act(async () => {
      root.render(renderControl('dark', 120));
    });

    const pillsAfterSelect = host.querySelectorAll('[data-slot="segmented-control-pill"]');
    expect(pillsAfterSelect).toHaveLength(1);
    expect(pillsAfterSelect[0]!.parentElement).toBe(buttons[1]);
    expect(pillsAfterSelect[0]!.hasAttribute('data-glass-highlight')).toBe(true);

    // Simulate dragging the parent window to a new x coordinate without changing selection
    await act(async () => {
      root.render(renderControl('dark', 680));
    });

    const pillsAfterDrag = host.querySelectorAll('[data-slot="segmented-control-pill"]');
    expect(pillsAfterDrag).toHaveLength(1);
    expect(pillsAfterDrag[0]!.parentElement).toBe(buttons[1]);

    await act(async () => {
      root.unmount();
    });
    host.remove();
  });

  it('renders AppShellNavItem active pill cleanly across window re-renders without teleporting', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    const renderSidebar = (activeTab: 'a' | 'b', windowLeft: number) => (
      <div style={{ position: 'fixed', left: windowLeft, top: 60 }}>
        <aside>
          <AppShellNavItem
            active={activeTab === 'a'}
            indicatorGroup="test-settings-nav"
            icon={<span />}
            label="外观与主题"
          />
          <AppShellNavItem
            active={activeTab === 'b'}
            indicatorGroup="test-settings-nav"
            icon={<span />}
            label="程序坞"
          />
        </aside>
      </div>
    );

    await act(async () => {
      root.render(renderSidebar('a', 100));
    });

    const items = host.querySelectorAll('[data-slot="app-shell-nav-item"]');
    expect(items).toHaveLength(2);
    expect(items[0]!.getAttribute('data-active')).toBe('true');
    expect(items[1]!.getAttribute('data-active')).toBeNull();

    // Dragging the parent window keeps the active item unchanged with zero errors
    await act(async () => {
      root.render(renderSidebar('a', 520));
    });
    expect(items[0]!.getAttribute('data-active')).toBe('true');

    // Switching active tab transfers active state cleanly
    await act(async () => {
      root.render(renderSidebar('b', 520));
    });
    expect(items[0]!.getAttribute('data-active')).toBeNull();
    expect(items[1]!.getAttribute('data-active')).toBe('true');

    await act(async () => {
      root.unmount();
    });
    host.remove();
  });
});
