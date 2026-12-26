// @vitest-environment jsdom
import React, { act, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WindowBounds } from '@swhi/system-contracts';
import { computeResizedWindowBounds, useWindowInteraction } from './useWindowInteraction';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const WORK_AREA = { x: 0, y: 28, width: 1280, height: 720 };

function createPointerEvent(type: string, coords: { clientX: number; clientY: number; button?: number }) {
  const Ctor = typeof PointerEvent !== 'undefined' ? PointerEvent : MouseEvent;
  return new Ctor(type, {
    bubbles: true,
    cancelable: true,
    clientX: coords.clientX,
    clientY: coords.clientY,
    button: coords.button ?? 0,
  });
}

describe('computeResizedWindowBounds', () => {
  const orig = { x: 100, y: 80, width: 600, height: 420 };

  it('resizes southeast and enforces minimum dimensions', () => {
    const shrunk = computeResizedWindowBounds({
      orig,
      dir: 'se',
      dx: -500,
      dy: -400,
      workArea: WORK_AREA,
      minWidth: 400,
      minHeight: 300,
    });
    expect(shrunk).toEqual({ x: 100, y: 80, width: 400, height: 300 });
  });

  it('anchors the opposite edge when resizing northwest and clamps inside workArea', () => {
    const expanded = computeResizedWindowBounds({
      orig,
      dir: 'nw',
      dx: -300,
      dy: -200,
      workArea: WORK_AREA,
      minWidth: 400,
      minHeight: 300,
    });
    expect(expanded.x).toBe(WORK_AREA.x);
    expect(expanded.y).toBe(WORK_AREA.y);
    expect(expanded.x + expanded.width).toBe(orig.x + orig.width);
    expect(expanded.y + expanded.height).toBe(orig.y + orig.height);
  });
});

describe('useWindowInteraction drag threshold and synchronous post-drop transform flush', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  afterEach(async () => {
    if (root) {
      await act(async () => root!.unmount());
      root = null;
    }
    container?.remove();
    container = null;
    delete document.documentElement.dataset.swhiWindowDragging;
  });

  it('ignores sub-threshold titlebar clicks and flushes frame transform synchronously on drop', async () => {
    const onFocus = vi.fn();
    const onCommitMove = vi.fn();
    let latestInteraction = 'idle';
    let frameEl: HTMLDivElement | null = null;

    function Harness() {
      const [bounds, setBounds] = useState<WindowBounds>({ x: 100, y: 80, width: 600, height: 420 });
      const frameRef = useRef<HTMLDivElement>(null);
      const sectionRef = useRef<HTMLElement>(null);
      const ctrl = useWindowInteraction({
        bounds,
        maximized: false,
        minimized: false,
        resizable: true,
        inLiveOverview: false,
        minWidth: 320,
        minHeight: 240,
        getWorkArea: () => WORK_AREA,
        getRestoreBounds: () => bounds,
        frameRef,
        sectionRef,
        onFocus,
        onUnmaximizeDrag: () => {},
        onCommitMove: (next) => {
          onCommitMove(next);
          setBounds(next);
        },
        onCommitResize: () => {},
      });
      latestInteraction = ctrl.interaction;
      return React.createElement(
        'div',
        {
          ref: (el: HTMLDivElement | null) => {
            frameRef.current = el;
            frameEl = el;
          },
          style: { left: ctrl.activeBounds.x, top: ctrl.activeBounds.y },
        },
        React.createElement(
          'section',
          { ref: sectionRef },
          React.createElement('div', {
            'data-testid': 'drag-handle',
            onPointerDown: ctrl.startDrag,
          })
        )
      );
    }

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    await act(async () => {
      root!.render(React.createElement(Harness));
    });
    const handle = container.querySelector('[data-testid="drag-handle"]')!;

    // Plain click (< 3px movement) focuses without entering drag mode or committing move
    await act(async () => {
      handle.dispatchEvent(createPointerEvent('pointerdown', { clientX: 200, clientY: 95 }));
      window.dispatchEvent(createPointerEvent('pointermove', { clientX: 201, clientY: 96 }));
    });
    expect(onFocus).toHaveBeenCalledTimes(1);
    expect(latestInteraction).toBe('idle');

    await act(async () => {
      window.dispatchEvent(createPointerEvent('pointerup', { clientX: 201, clientY: 96 }));
    });
    expect(onCommitMove).not.toHaveBeenCalled();

    // Real drag (>= 3px) enters drag mode, updates position, and synchronously resets frame transform on drop
    await act(async () => {
      handle.dispatchEvent(createPointerEvent('pointerdown', { clientX: 200, clientY: 95 }));
      window.dispatchEvent(createPointerEvent('pointermove', { clientX: 280, clientY: 145 }));
    });
    expect(latestInteraction).toBe('drag');

    // Simulate Motion having painted a non-zero transform before pointerup
    frameEl!.style.transform = 'translate3d(80px, 50px, 0px)';

    await act(async () => {
      window.dispatchEvent(createPointerEvent('pointerup', { clientX: 280, clientY: 145 }));
    });
    expect(latestInteraction).toBe('idle');
    expect(onCommitMove).toHaveBeenCalledWith({ x: 180, y: 130, width: 600, height: 420 });
    expect(frameEl!.style.left).toBe('180px');
    expect(frameEl!.style.top).toBe('130px');
    expect(frameEl!.style.transform).toBe('none');
  });

  it('commits edge snap on drop, cancels preview on Escape, and unsnaps on >= 6px drag', async () => {
    const onSnapPreviewChange = vi.fn();
    const onCommitSnap = vi.fn();
    const onCommitMove = vi.fn();
    const onUnmaximizeDrag = vi.fn();

    function SnapHarness({ initialSnapped }: { initialSnapped: boolean }) {
      const [bounds, setBounds] = useState<WindowBounds>(
        initialSnapped
          ? { x: 8, y: 36, width: 628, height: 704 }
          : { x: 240, y: 100, width: 600, height: 420 }
      );
      const [snapped, setSnapped] = useState(initialSnapped);
      const frameRef = useRef<HTMLDivElement>(null);
      const sectionRef = useRef<HTMLElement>(null);
      const ctrl = useWindowInteraction({
        bounds,
        maximized: false,
        snapped,
        minimized: false,
        resizable: true,
        maximizable: true,
        enableEdgeSnap: true,
        inLiveOverview: false,
        minWidth: 320,
        minHeight: 240,
        getWorkArea: () => WORK_AREA,
        getRestoreBounds: () => ({ x: 240, y: 100, width: 800, height: 520 }),
        frameRef,
        sectionRef,
        onFocus: () => {},
        onUnmaximizeDrag: (next) => {
          onUnmaximizeDrag(next);
          setSnapped(false);
          setBounds(next);
        },
        onCommitMove: (next) => {
          onCommitMove(next);
          setBounds(next);
        },
        onCommitResize: () => {},
        onSnapPreviewChange,
        onCommitSnap,
      });
      return React.createElement(
        'div',
        { ref: frameRef },
        React.createElement(
          'section',
          { ref: sectionRef },
          React.createElement('div', {
            'data-testid': 'drag-handle',
            onPointerDown: ctrl.startDrag,
          })
        )
      );
    }

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    await act(async () => {
      root!.render(React.createElement(SnapHarness, { initialSnapped: false }));
    });
    const handle = container.querySelector('[data-testid="drag-handle"]')!;

    // 1. Drag to left edge -> preview 'left', then press Escape -> cancels preview & commits normal move
    await act(async () => {
      handle.dispatchEvent(createPointerEvent('pointerdown', { clientX: 320, clientY: 120 }));
      window.dispatchEvent(createPointerEvent('pointermove', { clientX: 6, clientY: 320 }));
    });
    expect(onSnapPreviewChange).toHaveBeenLastCalledWith('left');

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(onSnapPreviewChange).toHaveBeenLastCalledWith(null);

    await act(async () => {
      window.dispatchEvent(createPointerEvent('pointerup', { clientX: 6, clientY: 320 }));
    });
    expect(onCommitSnap).not.toHaveBeenCalled();
    expect(onCommitMove).toHaveBeenCalledTimes(1);

    // 2. Drag to right edge & release -> commits snap 'right'
    await act(async () => {
      handle.dispatchEvent(createPointerEvent('pointerdown', { clientX: 120, clientY: 320 }));
      window.dispatchEvent(createPointerEvent('pointermove', { clientX: 1274, clientY: 320 }));
    });
    expect(onSnapPreviewChange).toHaveBeenLastCalledWith('right');

    await act(async () => {
      window.dispatchEvent(createPointerEvent('pointerup', { clientX: 1274, clientY: 320 }));
    });
    expect(onCommitSnap).toHaveBeenCalledTimes(1);
    expect(onCommitSnap.mock.calls[0]?.[0]).toBe('right');

    // 3. Dragging an already-snapped window >= 6px restores its free dimensions first
    await act(async () => {
      root!.render(React.createElement(SnapHarness, { key: 'snapped', initialSnapped: true }));
    });
    const snappedHandle = container.querySelector('[data-testid="drag-handle"]')!;
    await act(async () => {
      snappedHandle.dispatchEvent(createPointerEvent('pointerdown', { clientX: 200, clientY: 48 }));
      window.dispatchEvent(createPointerEvent('pointermove', { clientX: 240, clientY: 90 }));
      window.dispatchEvent(createPointerEvent('pointerup', { clientX: 240, clientY: 90 }));
    });
    expect(onUnmaximizeDrag).toHaveBeenCalledTimes(1);
    expect(onUnmaximizeDrag.mock.calls[0]?.[0]?.width).toBe(800);
  });
});
