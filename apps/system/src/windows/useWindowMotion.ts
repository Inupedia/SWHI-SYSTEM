import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { DockPosition, MinimizeEffect, WindowBounds } from '@swhi/system-contracts';
import {
  EASE_APPLE,
  EASE_GENIE,
  MOTION_SPRINGS,
  animate,
  computeFlipTransform,
  computeGenieKeyframes,
  computeMinimizeTargetTransform,
  resolveDockTargetAnchor,
  useMotionValue,
  type MissionControlWindowTransform,
  type MotionValue,
} from '@swhi/system-ui/motion';

export type WindowMotionMode = 'normal' | 'maximized' | 'minimized';

export interface UseWindowMotionOptions {
  anchorId: string;
  mode: WindowMotionMode;
  bounds: WindowBounds;
  interaction: 'idle' | 'drag' | 'resize';
  dockPosition: DockPosition;
  dockIconSize: number;
  minimizeEffect: MinimizeEffect;
  reduceMotion: boolean;
  overviewTransform: MissionControlWindowTransform | null;
  /**
   * Optional one-shot callback supplying the window's live visual rect on drag-snap drop,
   * so FLIP smoothly glides from under the pointer instead of from the pre-drag store bounds.
   */
  consumeSnapDropOrigin?: () => WindowBounds | null;
}

export interface WindowMotionBindings {
  flipX: MotionValue<number>;
  flipY: MotionValue<number>;
  flipScaleX: MotionValue<number>;
  flipScaleY: MotionValue<number>;
  overviewX: MotionValue<number>;
  overviewY: MotionValue<number>;
  overviewScale: MotionValue<number>;
  minX: MotionValue<number>;
  minY: MotionValue<number>;
  minScaleX: MotionValue<number>;
  minScaleY: MotionValue<number>;
  minOpacity: MotionValue<number>;
  clipPath: MotionValue<string>;
  lastMinimizeTarget: { x: number; y: number } | null;
  /**
   * `'minimize' | 'restore'` while a Dock minimize/restore flight is running, else `null`.
   * The shell uses it to swap the window into an opaque, borderless transition material:
   * an ancestor with `opacity < 1` becomes a Backdrop Root, so `backdrop-filter` silently
   * stops sampling the wallpaper and the 1px light outline would read as a white edge.
   */
  transition: 'minimize' | 'restore' | null;
}

type AnimationControl = { stop: () => void };

function stopAll(controls: AnimationControl[]) {
  for (const c of controls) c.stop();
  controls.length = 0;
}

/**
 * Unified window motion controller shared by WindowFrame and SettingsWindow (UX 2.1).
 *
 * Guarantees:
 * - Zero clip-path at rest (`clipPath === 'none'`) so outer window shadows are never clipped.
 * - Seamless mid-flight interruption on FLIP maximize/restore and Dock minimize/restore.
 * - Live Dock icon coordinate re-measurement on both minimize AND restore (survives Dock
 *   reordering, auto-hide, and position changes).
 * - Independent live Mission Control `overviewTransform` without mutating persisted bounds.
 */
export function useWindowMotion(opts: UseWindowMotionOptions): WindowMotionBindings {
  const {
    anchorId,
    mode,
    bounds,
    interaction,
    dockPosition,
    dockIconSize,
    minimizeEffect,
    reduceMotion,
    overviewTransform,
    consumeSnapDropOrigin,
  } = opts;

  // Layer: FLIP maximize / restore
  const flipX = useMotionValue(0);
  const flipY = useMotionValue(0);
  const flipScaleX = useMotionValue(1);
  const flipScaleY = useMotionValue(1);

  // Layer: Mission Control overview transform
  const overviewX = useMotionValue(0);
  const overviewY = useMotionValue(0);
  const overviewScale = useMotionValue(1);

  // Layer: Minimize / Restore (Scale or multi-stage Genie)
  const minX = useMotionValue(0);
  const minY = useMotionValue(0);
  const minScaleX = useMotionValue(1);
  const minScaleY = useMotionValue(1);
  const minOpacity = useMotionValue(mode === 'minimized' ? 0 : 1);
  const clipPath = useMotionValue<string>('none');

  const [lastMinimizeTarget, setLastMinimizeTarget] = useState<{ x: number; y: number } | null>(
    null
  );
  const [transition, setTransition] = useState<'minimize' | 'restore' | null>(null);

  const flipControlsRef = useRef<AnimationControl[]>([]);
  const minControlsRef = useRef<AnimationControl[]>([]);
  const overviewControlsRef = useRef<AnimationControl[]>([]);

  const prevModeRef = useRef<WindowMotionMode>(mode);
  const prevBoundsRef = useRef<WindowBounds>(bounds);
  const prevInteractionRef = useRef<'idle' | 'drag' | 'resize'>(interaction);
  const minAnimatingRef = useRef(false);
  const mountedRef = useRef(false);

  const resetFlip = () => {
    stopAll(flipControlsRef.current);
    flipX.jump(0);
    flipY.jump(0);
    flipScaleX.jump(1);
    flipScaleY.jump(1);
  };

  // Cleanup all running animations on unmount
  useEffect(() => {
    return () => {
      stopAll(flipControlsRef.current);
      stopAll(minControlsRef.current);
      stopAll(overviewControlsRef.current);
    };
  }, []);

  // Immediately clear FLIP on any interrupting interaction, minimize, reduceMotion, or Mission Control
  useLayoutEffect(() => {
    if (interaction !== 'idle' || mode === 'minimized' || reduceMotion || overviewTransform !== null) {
      resetFlip();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interaction, mode, reduceMotion, overviewTransform]);

  // FLIP GPU maximize / restore / split-screen snap / programmatic view layout
  useLayoutEffect(() => {
    const prevMode = prevModeRef.current;
    const prevBounds = prevBoundsRef.current;
    const prevInteraction = prevInteractionRef.current;
    prevBoundsRef.current = bounds;
    prevInteractionRef.current = interaction;

    const dropOrigin = interaction === 'idle' ? (consumeSnapDropOrigin?.() ?? null) : null;
    const originBounds = dropOrigin ?? prevBounds;

    const boundsChanged =
      originBounds.x !== bounds.x ||
      originBounds.y !== bounds.y ||
      originBounds.width !== bounds.width ||
      originBounds.height !== bounds.height;

    const isMaxToggle =
      (prevMode === 'normal' && mode === 'maximized') ||
      (prevMode === 'maximized' && mode === 'normal');
    const isSnapDrop = dropOrigin !== null && boundsChanged;
    const isProgrammaticLayoutChange =
      prevInteraction === 'idle' &&
      interaction === 'idle' &&
      prevMode !== 'minimized' &&
      mode !== 'minimized' &&
      boundsChanged;

    if (
      !mountedRef.current ||
      (!isMaxToggle && !isSnapDrop && !isProgrammaticLayoutChange) ||
      reduceMotion ||
      interaction !== 'idle' ||
      overviewTransform !== null
    ) {
      return;
    }

    // Read active visual offset BEFORE stopping so rapid double-clicks / layout switches continue seamlessly
    const activeFlip = {
      x: flipX.get(),
      y: flipY.get(),
      scaleX: flipScaleX.get(),
      scaleY: flipScaleY.get(),
    };
    stopAll(flipControlsRef.current);

    const delta = computeFlipTransform(originBounds, bounds, activeFlip);
    // Use `.jump()` so the inverse FLIP start frame has ZERO synthetic velocity;
    // `.set()` injects a huge opposite-direction velocity that whips the window backwards first.
    flipX.jump(delta.x);
    flipY.jump(delta.y);
    flipScaleX.jump(delta.scaleX);
    flipScaleY.jump(delta.scaleY);

    const spring = MOTION_SPRINGS.maximize;
    flipControlsRef.current = [
      animate(flipX, 0, spring),
      animate(flipY, 0, spring),
      animate(flipScaleX, 1, spring),
      animate(flipScaleY, 1, spring),
    ];
  }, [
    mode,
    bounds,
    reduceMotion,
    interaction,
    overviewTransform,
    consumeSnapDropOrigin,
    flipX,
    flipY,
    flipScaleX,
    flipScaleY,
  ]);

  // Minimize & Restore toward real live Dock icon center (Scale default + multi-stage Genie)
  useLayoutEffect(() => {
    const prevMode = prevModeRef.current;
    prevModeRef.current = mode;

    if (!mountedRef.current) {
      mountedRef.current = true;
      if (mode === 'minimized') {
        minOpacity.set(0);
        clipPath.set('none');
      }
      return;
    }

    if (prevMode === mode) return;

    const viewport = {
      width: typeof window === 'undefined' ? 1366 : window.innerWidth,
      height: typeof window === 'undefined' ? 768 : window.innerHeight,
    };

    const measureTarget = () => {
      const anchor = resolveDockTargetAnchor(anchorId, dockPosition, viewport, dockIconSize);
      return computeMinimizeTargetTransform({
        windowBounds: bounds,
        targetAnchor: anchor,
        dockPosition,
        style: minimizeEffect,
      });
    };

    // Entering minimized
    if (mode === 'minimized') {
      // Absorb any in-flight FLIP visual offset into the minimize start frame so interruption is seamless
      const startX = minX.get() + flipX.get();
      const startY = minY.get() + flipY.get();
      const startScaleX = minScaleX.get() * flipScaleX.get();
      const startScaleY = minScaleY.get() * flipScaleY.get();
      resetFlip();
      stopAll(minControlsRef.current);

      const target = measureTarget();
      setLastMinimizeTarget({ x: target.x, y: target.y });

      if (reduceMotion) {
        minAnimatingRef.current = false;
        setTransition(null);
        minX.jump(0);
        minY.jump(0);
        minScaleX.jump(1);
        minScaleY.jump(1);
        minOpacity.jump(0);
        clipPath.set('none');
        return;
      }

      minX.jump(startX);
      minY.jump(startY);
      minScaleX.jump(startScaleX);
      minScaleY.jump(startScaleY);
      minAnimatingRef.current = true;
      setTransition('minimize');
      const finishMinimize = () => {
        minAnimatingRef.current = false;
        setTransition(null);
      };

      if (minimizeEffect === 'genie') {
        const seq = computeGenieKeyframes(dockPosition);
        const duration = 0.42;
        const travel = { duration, ease: EASE_GENIE };
        const xCtrl = animate(minX, target.x, { ...travel, onComplete: finishMinimize });
        minControlsRef.current = [
          xCtrl,
          animate(minY, target.y, travel),
          animate(minScaleX, target.scaleX, travel),
          animate(minScaleY, target.scaleY, travel),
          animate(minOpacity, seq.opacity, { duration, times: seq.opacityTimes, ease: 'linear' }),
          animate(clipPath, seq.clipPaths, { duration, times: seq.times, ease: 'easeInOut' }),
        ];
      } else {
        // High-craft Scale Effect: smooth uniform travel, ZERO clip-path, late opacity fade
        clipPath.set('none');
        const duration = 0.34;
        const travel = { duration, ease: EASE_APPLE };
        const xCtrl = animate(minX, target.x, { ...travel, onComplete: finishMinimize });
        minControlsRef.current = [
          xCtrl,
          animate(minY, target.y, travel),
          animate(minScaleX, target.scaleX, travel),
          animate(minScaleY, target.scaleY, travel),
          // Fully opaque for the first half of the flight; fade only once it reaches the icon
          animate(minOpacity, [minOpacity.get(), 1, 1, 0.6, 0], {
            duration,
            times: [0, 0.5, 0.75, 0.92, 1],
            ease: 'linear',
          }),
        ];
      }
      return;
    }

    // Restoring from minimized -> normal / maximized
    if (prevMode === 'minimized') {
      const wasInFlight = minAnimatingRef.current && minOpacity.get() > 0.04;
      stopAll(minControlsRef.current);
      minAnimatingRef.current = false;

      if (reduceMotion) {
        setTransition(null);
        minX.jump(0);
        minY.jump(0);
        minScaleX.jump(1);
        minScaleY.jump(1);
        minOpacity.jump(1);
        clipPath.set('none');
        return;
      }
      setTransition('restore');

      // If already settled minimized, re-measure CURRENT Dock icon position (handles Dock reorder / move!)
      if (!wasInFlight) {
        const freshOrigin = measureTarget();
        setLastMinimizeTarget({ x: freshOrigin.x, y: freshOrigin.y });
        minX.jump(freshOrigin.x);
        minY.jump(freshOrigin.y);
        minScaleX.jump(freshOrigin.scaleX);
        minScaleY.jump(freshOrigin.scaleY);
        minOpacity.jump(0);
      }

      const spring = MOTION_SPRINGS.window;
      const controls: AnimationControl[] = [
        animate(minX, 0, { ...spring, onComplete: () => setTransition(null) }),
        animate(minY, 0, spring),
        animate(minScaleX, 1, spring),
        animate(minScaleY, 1, spring),
        animate(minOpacity, 1, { duration: 0.2, ease: EASE_APPLE }),
      ];

      if (minimizeEffect === 'genie' && clipPath.get() !== 'none') {
        const seq = computeGenieKeyframes(dockPosition);
        const reversePaths = [...seq.clipPaths].reverse();
        controls.push(
          animate(clipPath, reversePaths, {
            duration: 0.34,
            ease: EASE_APPLE,
            onComplete: () => {
              // Strictly clear clip-path at rest so outer window shadows are never clipped
              clipPath.set('none');
            },
          })
        );
      } else {
        clipPath.set('none');
      }

      minControlsRef.current = controls;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, anchorId, dockPosition, dockIconSize, minimizeEffect, reduceMotion]);

  // Independent live Mission Control spatial scaling
  useLayoutEffect(() => {
    stopAll(overviewControlsRef.current);

    if (!overviewTransform || mode === 'minimized') {
      if (reduceMotion) {
        overviewX.set(0);
        overviewY.set(0);
        overviewScale.set(1);
        return;
      }
      const spring = MOTION_SPRINGS.missionControl;
      overviewControlsRef.current = [
        animate(overviewX, 0, spring),
        animate(overviewY, 0, spring),
        animate(overviewScale, 1, spring),
      ];
      return;
    }

    if (reduceMotion) {
      overviewX.set(overviewTransform.x);
      overviewY.set(overviewTransform.y);
      overviewScale.set(overviewTransform.scale);
      return;
    }

    const spring = MOTION_SPRINGS.missionControl;
    overviewControlsRef.current = [
      animate(overviewX, overviewTransform.x, spring),
      animate(overviewY, overviewTransform.y, spring),
      animate(overviewScale, overviewTransform.scale, spring),
    ];
  }, [overviewTransform, mode, reduceMotion, overviewX, overviewY, overviewScale]);

  return {
    flipX,
    flipY,
    flipScaleX,
    flipScaleY,
    overviewX,
    overviewY,
    overviewScale,
    minX,
    minY,
    minScaleX,
    minScaleY,
    minOpacity,
    clipPath,
    lastMinimizeTarget,
    transition,
  };
}
