import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  INSTANT_TRANSITION,
  MOTION_DURATIONS,
  MOTION_EASINGS,
  MOTION_SPRINGS,
  RESTORED_WINDOW_TRANSFORM,
  SHELL_ANCHOR_IDS,
  clearShellAnchors,
  computeDockCapsuleScale,
  computeDockDividerShift,
  computeDockFrameLayout,
  computeDockTileTransform,
  computeFlipTransform,
  computeGenieClipPath,
  computeGenieKeyframes,
  computeMinimizeTargetTransform,
  computeMissionControlLayout,
  dockAppAnchorId,
  getDockFallbackAnchor,
  motionTransitions,
  pickTransition,
  registerShellAnchor,
  resolveDockTargetAnchor,
} from '../motion/index';

describe('Unified Motion Design System (ADR-021 / UX 2.1)', () => {
  afterEach(() => {
    clearShellAnchors();
  });

  it('exposes calibrated tokens and respects reduced motion via pickTransition', () => {
    expect(MOTION_DURATIONS.press).toBeGreaterThanOrEqual(0.08);
    expect(MOTION_DURATIONS.press).toBeLessThanOrEqual(0.12);
    expect(MOTION_DURATIONS.minimize).toBeGreaterThanOrEqual(0.35);
    expect(MOTION_EASINGS.apple).toHaveLength(4);
    expect(MOTION_SPRINGS.window.type).toBe('spring');
    expect(motionTransitions.windowMinimize).toBeDefined();
    expect(RESTORED_WINDOW_TRANSFORM.clipPath).toBe('none');

    expect(pickTransition(true, MOTION_SPRINGS.window)).toEqual(INSTANT_TRANSITION);
    expect(pickTransition(false, MOTION_SPRINGS.window)).toBe(MOTION_SPRINGS.window);

    // Restrained macOS desktop role tokens: exit strictly faster than enter, critically damped springs
    expect(MOTION_DURATIONS.collapse).toBe(0.28);
    expect(MOTION_DURATIONS.collapseLabel).toBe(0.14);
    expect(MOTION_DURATIONS.dismiss).toBeGreaterThanOrEqual(0.14);
    expect(MOTION_DURATIONS.dismiss).toBeLessThanOrEqual(0.16);
    expect(MOTION_DURATIONS.dismiss).toBeLessThan(MOTION_DURATIONS.stage);
    expect(MOTION_DURATIONS.dismiss).toBeLessThan(MOTION_DURATIONS.view);
    expect(MOTION_DURATIONS.dismiss).toBeLessThan(MOTION_DURATIONS.collapse);
    expect(MOTION_SPRINGS.press).toEqual({ type: 'spring', stiffness: 520, damping: 34 });
    expect(MOTION_SPRINGS.drawer).toEqual({ type: 'spring', stiffness: 340, damping: 32, mass: 0.88 });
    expect(MOTION_SPRINGS.reflow).toEqual({ type: 'spring', stiffness: 420, damping: 36, mass: 0.82 });
    expect(MOTION_EASINGS.dismiss).toEqual([0.32, 0.16, 0.68, 0.52]);
    expect(motionTransitions.collapse).toBeDefined();
    expect(motionTransitions.collapseLabel).toBeDefined();
    expect(motionTransitions.dismiss).toBeDefined();
    expect(motionTransitions.drawer).toEqual(MOTION_SPRINGS.drawer);
    expect(motionTransitions.reflow).toEqual(MOTION_SPRINGS.reflow);

    // motion.css defines collapse tokens and does not duplicate Animate UI's tab content transition
    const motionCss = fs.readFileSync(path.resolve(import.meta.dirname, '../styles/motion.css'), 'utf8');
    expect(motionCss).toContain('--motion-collapse: 280ms;');
    expect(motionCss).toContain('--motion-collapse-label: 140ms;');
    expect(motionCss).not.toContain('[data-tabs-content][data-state="active"]');
  });

  it('defaults to aspect-preserving Scale Effect with clipPath none, and generates 14-vertex multi-stage curved Genie keyframes', () => {
    const winBounds = { x: 400, y: 120, width: 800, height: 500 }; // center: (800, 370)

    const scaleTarget = computeMinimizeTargetTransform({
      windowBounds: winBounds,
      targetAnchor: { x: 960, y: 690, width: 56, height: 56, cx: 988, cy: 718 },
      dockPosition: 'bottom',
      style: 'scale',
    });
    expect(scaleTarget.x).toBe(188);
    expect(scaleTarget.y).toBe(348);
    expect(scaleTarget.clipPath).toBe('none');
    expect(scaleTarget.scaleX).toBe(scaleTarget.scaleY);

    for (const pos of ['bottom', 'left', 'right'] as const) {
      const seq = computeGenieKeyframes(pos);
      expect(seq.clipPaths).toHaveLength(5);
      expect(seq.times).toEqual([0, 0.2, 0.65, 0.9, 1]);
      // Late opacity fade: window stays clearly visible through 65% of travel
      expect(seq.opacity[2]).toBeGreaterThan(0.85);
      expect(seq.opacity[4]).toBe(0);
      // Every stage must share the exact same 14 curved vertices (not a 4-vertex trapezoid!)
      for (const poly of seq.clipPaths) {
        expect(poly.startsWith('polygon(')).toBe(true);
        const vertices = poly.slice('polygon('.length, -1).split(',');
        expect(vertices).toHaveLength(14);
      }
      expect(computeGenieClipPath(pos, 'genie')).toBe(seq.clipPaths[4]);
      expect(computeGenieClipPath(pos, 'scale')).toBe('none');
    }

    const leftTarget = computeMinimizeTargetTransform({
      windowBounds: winBounds,
      targetAnchor: { x: 12, y: 310, width: 56, height: 56, cx: 40, cy: 338 },
      dockPosition: 'left',
      style: 'genie',
    });
    expect(leftTarget.x).toBe(-760);
    expect(leftTarget.y).toBe(-32);
  });

  it('computes continuous center-origin FLIP delta including mid-flight interruption state', () => {
    const prev = { x: 200, y: 100, width: 640, height: 420 }; // center (520, 310)
    const next = { x: 0, y: 28, width: 1280, height: 840 }; // center (640, 448)
    const delta = computeFlipTransform(prev, next);

    expect(delta.x).toBe(-120);
    expect(delta.y).toBe(-138);
    expect(delta.scaleX).toBeCloseTo(0.5, 6);
    expect(delta.scaleY).toBeCloseTo(0.5, 6);

    // Mid-flight interruption: if already halfway back, visual origin reflects activeFlip
    const interrupted = computeFlipTransform(next, prev, {
      x: -60,
      y: -69,
      scaleX: 0.75,
      scaleY: 0.75,
    });
    expect(interrupted.x).toBeCloseTo(60, 6);
    expect(interrupted.y).toBeCloseTo(69, 6);
    expect(interrupted.scaleX).toBeCloseTo(1.5, 6);
    expect(interrupted.scaleY).toBeCloseTo(1.5, 6);
  });

  it('computes O(n) prefix-sum Dock magnification with exact invariant gaps across 30 icons', () => {
    const baseSize = 56;
    const gap = 10;
    const count = 30;
    const centers = Array.from({ length: count }, (_, i) => i * (baseSize + gap) + baseSize / 2);
    const restingSpan = count * baseSize + (count - 1) * gap + 24;

    const frame = computeDockFrameLayout({
      cursorPos: centers[14]!,
      centers,
      baseSize,
      maxScale: 1.46,
      effectRadius: 140,
      restingCapsuleSpan: restingSpan,
      dividerBeforeCounts: [2, 29],
    });

    expect(frame.scales).toHaveLength(count);
    expect(frame.shifts).toHaveLength(count);
    expect(frame.scales[14]).toBeCloseTo(1.46, 6);

    // Every single adjacent pair across all 30 icons preserves exact gap with zero overlap
    for (let i = 0; i < count - 1; i += 1) {
      const rightEdgeI = centers[i]! + frame.shifts[i]! + (baseSize * frame.scales[i]!) / 2;
      const leftEdgeNext =
        centers[i + 1]! + frame.shifts[i + 1]! - (baseSize * frame.scales[i + 1]!) / 2;
      expect(leftEdgeNext - rightEdgeI).toBeCloseTo(gap, 6);
    }

    expect(frame.capsuleScale).toBeCloseTo((restingSpan + frame.totalDelta) / restingSpan, 6);
    expect(frame.dividerShifts[0]).toBeLessThan(0);
    expect(frame.dividerShifts[1]).toBeGreaterThan(0);

    // Legacy single-tile helpers stay mathematically consistent with O(n) frame pass
    const single = computeDockTileTransform({
      cursorPos: centers[14]!,
      centers,
      tileIndex: 14,
      baseSize,
      maxScale: 1.46,
      effectRadius: 140,
    });
    expect(single.scale).toBeCloseTo(frame.scales[14]!, 6);
    expect(single.shift).toBeCloseTo(frame.shifts[14]!, 6);
    expect(
      computeDockDividerShift({
        cursorPos: centers[14]!,
        centers,
        beforeTileCount: 2,
        baseSize,
        maxScale: 1.46,
        effectRadius: 140,
      })
    ).toBeCloseTo(frame.dividerShifts[0]!, 6);
    expect(
      computeDockCapsuleScale({
        cursorPos: centers[14]!,
        centers,
        baseSize,
        maxScale: 1.46,
        effectRadius: 140,
        restingCapsuleSpan: restingSpan,
      })
    ).toBeCloseTo(frame.capsuleScale, 6);
  });

  it('computes non-overlapping aspect-preserving Mission Control layouts for up to 10 live windows', () => {
    const viewport = { width: 1366, height: 768 };
    const windows = Array.from({ length: 10 }, (_, i) => ({
      id: `w-${i}`,
      bounds: { x: 40 + i * 24, y: 48 + i * 16, width: i % 2 === 0 ? 840 : 680, height: 520 },
    }));
    const layout = computeMissionControlLayout({ windows, viewport });
    const rects = Object.values(layout).map((t) => t.targetRect);
    expect(rects).toHaveLength(10);

    // Every thumbnail preserves original aspect ratio and stays inside viewport
    for (const win of windows) {
      const item = layout[win.id]!;
      expect(item.scale).toBeGreaterThan(0.15);
      expect(item.scale).toBeLessThanOrEqual(0.72);
      const origRatio = win.bounds.width / win.bounds.height;
      const thumbRatio = item.targetRect.width / item.targetRect.height;
      expect(Math.abs(origRatio - thumbRatio)).toBeLessThan(0.05);
      expect(item.targetRect.x).toBeGreaterThanOrEqual(0);
      expect(item.targetRect.y).toBeGreaterThanOrEqual(0);
      expect(item.targetRect.x + item.targetRect.width).toBeLessThanOrEqual(viewport.width);
      expect(item.targetRect.y + item.targetRect.height).toBeLessThanOrEqual(viewport.height);
    }

    // Zero pairwise overlap among all 10 arranged thumbnails
    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        const a = rects[i]!;
        const b = rects[j]!;
        const overlaps =
          a.x < b.x + b.width &&
          a.x + a.width > b.x &&
          a.y < b.y + b.height &&
          a.y + a.height > b.y;
        expect(overlaps).toBe(false);
      }
    }
  });

  it('resolves Dock edge fallbacks and clamps auto-hidden off-screen anchors', () => {
    const viewport = { width: 1366, height: 768 };

    const leftFallback = getDockFallbackAnchor('left', viewport, 56);
    expect(leftFallback.cx).toBeLessThan(60);
    expect(leftFallback.cy).toBe(384);

    const fakeEl = {
      isConnected: true,
      getBoundingClientRect: () => ({ left: 820, top: 810, width: 56, height: 56 }),
    } as unknown as HTMLElement;
    const id = dockAppAnchorId('example.app');
    registerShellAnchor(id, fakeEl);

    const resolved = resolveDockTargetAnchor(id, 'bottom', viewport, 56);
    expect(resolved.cx).toBe(848);
    expect(resolved.cy).toBeLessThanOrEqual(viewport.height);
    expect(SHELL_ANCHOR_IDS.dockSettings).toBe('dock:settings');
  });
});
