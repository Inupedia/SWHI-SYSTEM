import { afterEach, describe, expect, it } from 'vitest';
import {
  FULL_RECT_CLIP_PATH,
  INSTANT_TRANSITION,
  MOTION_DURATIONS,
  MOTION_EASINGS,
  MOTION_SPRINGS,
  SHELL_ANCHOR_IDS,
  clearShellAnchors,
  computeDockCapsuleScale,
  computeDockDividerShift,
  computeDockTileTransform,
  computeFlipTransform,
  computeGenieClipPath,
  computeMinimizeTargetTransform,
  dockAppAnchorId,
  getDockFallbackAnchor,
  motionTransitions,
  pickTransition,
  registerShellAnchor,
  resolveDockTargetAnchor,
} from '../motion/index';

describe('Unified Motion Design System (ADR-021)', () => {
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

    expect(pickTransition(true, MOTION_SPRINGS.window)).toEqual(INSTANT_TRANSITION);
    expect(pickTransition(false, MOTION_SPRINGS.window)).toBe(MOTION_SPRINGS.window);
  });

  it('computes exact Dock-targeted minimize trajectories across bottom, left, and right Dock positions', () => {
    const winBounds = { x: 400, y: 120, width: 800, height: 500 }; // center: (800, 370)

    const bottomTarget = computeMinimizeTargetTransform({
      windowBounds: winBounds,
      targetAnchor: { x: 960, y: 690, width: 56, height: 56, cx: 988, cy: 718 },
      dockPosition: 'bottom',
      style: 'genie',
    });
    expect(bottomTarget.x).toBe(188);
    expect(bottomTarget.y).toBe(348);
    expect(bottomTarget.opacity).toBe(0);
    expect(bottomTarget.scaleX).toBeLessThan(0.2);
    expect(bottomTarget.clipPath).toBe(computeGenieClipPath('bottom', 'genie'));

    const leftTarget = computeMinimizeTargetTransform({
      windowBounds: winBounds,
      targetAnchor: { x: 12, y: 310, width: 56, height: 56, cx: 40, cy: 338 },
      dockPosition: 'left',
      style: 'genie',
    });
    expect(leftTarget.x).toBe(-760);
    expect(leftTarget.y).toBe(-32);
    expect(leftTarget.clipPath).toBe(computeGenieClipPath('left', 'genie'));

    const rightTarget = computeMinimizeTargetTransform({
      windowBounds: winBounds,
      targetAnchor: { x: 1300, y: 310, width: 56, height: 56, cx: 1328, cy: 338 },
      dockPosition: 'right',
      style: 'scale',
    });
    expect(rightTarget.x).toBe(528);
    expect(rightTarget.clipPath).toBe(FULL_RECT_CLIP_PATH);
  });

  it('computes exact center-origin FLIP inverse delta for maximize/restore', () => {
    const prev = { x: 200, y: 100, width: 640, height: 420 }; // center (520, 310)
    const next = { x: 0, y: 28, width: 1280, height: 840 }; // center (640, 448)
    const delta = computeFlipTransform(prev, next);

    expect(delta.x).toBe(-120);
    expect(delta.y).toBe(-138);
    expect(delta.scaleX).toBeCloseTo(0.5, 6);
    expect(delta.scaleY).toBeCloseTo(0.5, 6);
  });

  it('preserves mathematically invariant gaps in GPU-transform Dock magnification', () => {
    const baseSize = 56;
    const gap = 10;
    const centers = [0, 1, 2, 3, 4].map((i) => i * (baseSize + gap) + baseSize / 2);
    const params = {
      cursorPos: centers[2]!,
      centers,
      baseSize,
      maxScale: 1.46,
      effectRadius: 140,
    };

    const transforms = centers.map((_, tileIndex) => computeDockTileTransform({ ...params, tileIndex }));
    // Center icon gets maximum scale and zero shift (symmetric)
    expect(transforms[2]!.scale).toBeCloseTo(1.46, 6);
    expect(transforms[2]!.shift).toBeCloseTo(0, 6);

    // Every adjacent icon pair keeps exact resting gap without overlapping
    for (let i = 0; i < centers.length - 1; i += 1) {
      const rightEdgeI = centers[i]! + transforms[i]!.shift + (baseSize * transforms[i]!.scale) / 2;
      const leftEdgeNext =
        centers[i + 1]! + transforms[i + 1]!.shift - (baseSize * transforms[i + 1]!.scale) / 2;
      expect(leftEdgeNext - rightEdgeI).toBeCloseTo(gap, 6);
    }

    const dividerShift = computeDockDividerShift({ ...params, beforeTileCount: 2 });
    expect(dividerShift).toBeLessThan(0);

    const restingSpan = 5 * baseSize + 4 * gap + 24;
    const capsuleScale = computeDockCapsuleScale({ ...params, restingCapsuleSpan: restingSpan });
    expect(capsuleScale).toBeGreaterThan(1);
    expect(capsuleScale).toBeCloseTo((restingSpan + transforms[0]!.totalDelta) / restingSpan, 6);
  });

  it('resolves Dock edge fallbacks and clamps auto-hidden off-screen anchors', () => {
    const viewport = { width: 1366, height: 768 };

    const leftFallback = getDockFallbackAnchor('left', viewport, 56);
    expect(leftFallback.cx).toBeLessThan(60);
    expect(leftFallback.cy).toBe(384);

    // Mock a connected element positioned off-screen below viewport (auto-hidden bottom Dock)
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
