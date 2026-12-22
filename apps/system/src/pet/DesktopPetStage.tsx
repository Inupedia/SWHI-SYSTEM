import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { selectFocusedWindow, selectIsSettingsFrontmost } from '@swhi/system-core';
import {
  ThemeMascotActor,
  getThemeSceneAnchors,
  useEffectiveReduceMotion,
  type MascotActionState,
} from '@swhi/system-ui';
import { useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspaceSnapshot } from '../bindings/useWorkspace';
import {
  clampPetPosition,
  computeWidgetPerchPoint,
  pickNextAutonomousPlan,
  resolvePetDropTarget,
  type PetEnvironmentSample,
  type PetHabitatKind,
  type PetTargetPlan,
} from './pet-brain';
import { desktopPetStageBus, type StageRect } from './pet-stage-bus';

const PET_SIZE = 74;
const PET_CHEER_LINES = ['好舒服~', '摸摸头！', '一起加油！', '精神满满！'] as const;

function readElementRect(selector: string): StageRect | null {
  if (typeof document === 'undefined') return null;
  const el = document.querySelector<HTMLElement>(selector);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return null;
  return { left: r.left, top: r.top, width: r.width, height: r.height };
}

/**
 * Intelligent dual-habitat Desktop Pet Stage (Theme System v3).
 * - Strolls between interactive wallpaper anchors and desktop widgets when the desktop is visible.
 * - Automatically hops onto the focused window's titlebar shoulder or Dock rim when windows cover the desktop.
 * - Supports pointer drag-and-drop pickup, petting interaction, widget drag reactions, and alert walk-overs.
 */
export const DesktopPetStage: React.FC = () => {
  const themeId = useWorkspaceSnapshot((s) => s.preferences.themeId);
  const petEnabled = useWorkspaceSnapshot((s) => s.preferences.immersion.petEnabled);
  const highContrast = useWorkspaceSnapshot((s) => s.preferences.accessibility.highContrast);
  const prefReduceMotion = useWorkspaceSnapshot((s) => s.preferences.accessibility.reduceMotion);
  const locked = useWorkspaceSnapshot((s) => s.session?.status === 'locked');
  const systemReduceMotion = useEffectiveReduceMotion();
  const reduceMotion = systemReduceMotion || prefReduceMotion;

  const activeOverlay = useSystemSelector((s) => s.activeOverlay);
  const windows = useSystemSelector((s) => s.windows);
  const focusedWin = useSystemSelector(selectFocusedWindow);
  const settingsFrontmost = useSystemSelector(selectIsSettingsFrontmost);

  const stageBus = useSyncExternalStore(
    desktopPetStageBus.subscribe,
    desktopPetStageBus.getSnapshot,
    desktopPetStageBus.getSnapshot
  );

  const [pos, setPos] = useState<{ x: number; y: number }>(() => ({
    x: typeof window !== 'undefined' ? Math.round(window.innerWidth * 0.72) : 840,
    y: typeof window !== 'undefined' ? Math.round(window.innerHeight * 0.74) : 520,
  }));
  const [facing, setFacing] = useState<'left' | 'right'>('left');
  const [actionState, setActionState] = useState<MascotActionState>('idle');
  const [habitat, setHabitat] = useState<PetHabitatKind>('desktop');
  const [gaze, setGaze] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [blinking, setBlinking] = useState(false);
  const [bubble, setBubble] = useState<string | null>(null);

  const posRef = useRef(pos);
  posRef.current = pos;
  const planRef = useRef<PetTargetPlan | null>(null);
  const draggingRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const stepCounterRef = useRef(0);
  const holdUntilRef = useRef(0);
  const lastHandledAnchorSeqRef = useRef(0);
  const lastHandledAlertSeqRef = useRef(0);
  const bubbleTimerRef = useRef<number | null>(null);

  const visible = petEnabled && !highContrast && !locked && activeOverlay !== 'launchpad' && activeOverlay !== 'mission-control';

  const showBubble = useCallback((text: string | undefined, ms = 2400) => {
    if (!text) return;
    setBubble(text);
    if (bubbleTimerRef.current !== null) window.clearTimeout(bubbleTimerRef.current);
    bubbleTimerRef.current = window.setTimeout(() => {
      bubbleTimerRef.current = null;
      setBubble(null);
    }, ms);
  }, []);

  const sampleEnvironment = useCallback((): PetEnvironmentSample => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
    const openWindows = Object.values(windows).filter((w) => w.mode !== 'minimized');
    const hasMaximized = openWindows.some((w) => w.mode === 'maximized');
    const hasLargeWindow = openWindows.some((w) => w.bounds.width * w.bounds.height > vw * vh * 0.42);
    const titlebarSelector = settingsFrontmost
      ? '[data-testid="settings-window-titlebar"]'
      : focusedWin && focusedWin.mode !== 'minimized'
        ? `[data-testid="window-titlebar-${focusedWin.appId}"]`
        : null;

    return {
      viewportWidth: vw,
      viewportHeight: vh,
      petSize: PET_SIZE,
      anchors: getThemeSceneAnchors(themeId),
      widgets: desktopPetStageBus.getWidgetSurfaces(),
      focusedWindowTitlebar: titlebarSelector ? readElementRect(titlebarSelector) : null,
      hasObstructingWindow: hasMaximized || hasLargeWindow || settingsFrontmost,
      dockRect: readElementRect('[data-testid="system-dock"]'),
    };
  }, [themeId, windows, focusedWin, settingsFrontmost]);

  // Periodic natural blink timer
  useEffect(() => {
    if (!visible || reduceMotion) return;
    let blinkOff: number | null = null;
    const interval = window.setInterval(() => {
      setBlinking(true);
      blinkOff = window.setTimeout(() => setBlinking(false), 145);
    }, 4200);
    return () => {
      window.clearInterval(interval);
      if (blinkOff !== null) window.clearTimeout(blinkOff);
    };
  }, [visible, reduceMotion]);

  // Ambient pointer eye tracking
  useEffect(() => {
    if (!visible || reduceMotion) return;
    const onMove = (e: PointerEvent) => {
      const dx = e.clientX - posRef.current.x;
      const dy = e.clientY - posRef.current.y;
      setGaze({
        x: Math.max(-1, Math.min(1, dx / 220)),
        y: Math.max(-1, Math.min(1, dy / 180)),
      });
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [visible, reduceMotion]);

  // React to user clicking an interactive wallpaper anchor
  useEffect(() => {
    const sig = stageBus.lastAnchorSignal;
    if (!visible || !sig || sig.source !== 'user' || sig.seq <= lastHandledAnchorSeqRef.current) return;
    lastHandledAnchorSeqRef.current = sig.seq;
    const env = sampleEnvironment();
    const clamped = clampPetPosition(sig.x, sig.y, env.viewportWidth, env.viewportHeight, PET_SIZE);
    planRef.current = {
      x: clamped.x,
      y: clamped.y,
      habitat: 'anchor',
      targetId: sig.anchorId,
      arrivalState: 'interact',
      arrivalBubble: sig.actionLabel,
      holdMs: 5200,
    };
    desktopPetStageBus.setPerchedWidget(null);
    setActionState('walk');
  }, [stageBus.lastAnchorSignal, visible, sampleEnvironment]);

  // React to widget drag (startled hop if perched on that widget!)
  useEffect(() => {
    if (!visible || !stageBus.draggingWidgetId) return;
    if (habitat === 'widget') {
      setHabitat('desktop');
      setActionState('alert');
      showBubble('呀，小组件飞走啦！', 1800);
      planRef.current = null;
      holdUntilRef.current = Date.now() + 900;
    }
  }, [stageBus.draggingWidgetId, visible, habitat, showBubble]);

  // React to live widget alert (unread messages or hourly clock chime)
  useEffect(() => {
    const alert = stageBus.lastWidgetAlert;
    if (!visible || !alert || alert.seq <= lastHandledAlertSeqRef.current) return;
    lastHandledAlertSeqRef.current = alert.seq;
    const target = desktopPetStageBus
      .getWidgetSurfaces()
      .find((w) => w.instanceId === alert.instanceId);
    if (!target) return;
    const pt = computeWidgetPerchPoint(target, PET_SIZE);
    planRef.current = {
      x: pt.x,
      y: pt.y,
      habitat: 'widget',
      targetId: target.instanceId,
      arrivalState: 'alert',
      arrivalBubble: alert.label,
      holdMs: 5600,
    };
    setActionState('walk');
  }, [stageBus.lastWidgetAlert, visible]);

  // Autonomous smooth 60fps walk/climb/perch loop
  useEffect(() => {
    if (!visible) {
      desktopPetStageBus.setPerchedWidget(null);
      return;
    }
    if (reduceMotion) {
      setActionState('idle');
      return;
    }

    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.008, (now - lastTs) / 1000));
      lastTs = now;

      if (!draggingRef.current) {
        const currentPlan = planRef.current;
        if (currentPlan) {
          const dx = currentPlan.x - posRef.current.x;
          const dy = currentPlan.y - posRef.current.y;
          const dist = Math.hypot(dx, dy);

          if (dist > 4) {
            const speed = currentPlan.habitat === 'window-edge' || currentPlan.habitat === 'widget' ? 190 : 135;
            const step = Math.min(dist, speed * dt);
            const nx = posRef.current.x + (dx / dist) * step;
            const ny = posRef.current.y + (dy / dist) * step;
            posRef.current = { x: nx, y: ny };
            setPos({ x: nx, y: ny });
            if (Math.abs(dx) > 2) setFacing(dx >= 0 ? 'right' : 'left');
            setActionState(dy < -24 ? 'climb' : 'walk');
          } else {
            // Arrived at target!
            posRef.current = { x: currentPlan.x, y: currentPlan.y };
            setPos({ x: currentPlan.x, y: currentPlan.y });
            setHabitat(currentPlan.habitat);
            setActionState(currentPlan.arrivalState);
            holdUntilRef.current = Date.now() + currentPlan.holdMs;

            if (currentPlan.habitat === 'widget' && currentPlan.targetId) {
              desktopPetStageBus.setPerchedWidget(currentPlan.targetId);
            } else {
              desktopPetStageBus.setPerchedWidget(null);
            }

            if (currentPlan.habitat === 'anchor' && currentPlan.targetId) {
              const anchor = getThemeSceneAnchors(themeId).find((a) => a.id === currentPlan.targetId);
              if (anchor) {
                desktopPetStageBus.triggerWallpaperAnchor({
                  anchorId: anchor.id,
                  label: anchor.label,
                  actionLabel: anchor.actionLabel,
                  x: currentPlan.x,
                  y: currentPlan.y,
                  source: 'pet',
                });
              }
            }
            if (currentPlan.arrivalBubble) showBubble(currentPlan.arrivalBubble, 2600);
            planRef.current = null;
          }
        } else if (Date.now() > holdUntilRef.current) {
          stepCounterRef.current += 1;
          const nextPlan = pickNextAutonomousPlan(sampleEnvironment(), stepCounterRef.current);
          planRef.current = nextPlan;
          if (nextPlan.habitat !== 'widget') {
            desktopPetStageBus.setPerchedWidget(null);
          }
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [visible, reduceMotion, themeId, sampleEnvironment, showBubble]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
    };
    planRef.current = null;
    desktopPetStageBus.setPerchedWidget(null);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = draggingRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) >= 6) {
      drag.moved = true;
      setActionState('dragged');
      setHabitat('window-edge');
    }
    if (drag.moved) {
      const clamped = clampPetPosition(
        e.clientX,
        e.clientY,
        window.innerWidth,
        window.innerHeight,
        PET_SIZE
      );
      posRef.current = clamped;
      setPos(clamped);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = draggingRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    draggingRef.current = null;

    if (!drag.moved) {
      // Gentle pet / tap interaction
      setActionState('interact');
      holdUntilRef.current = Date.now() + 3400;
      const msg = PET_CHEER_LINES[stepCounterRef.current % PET_CHEER_LINES.length]!;
      stepCounterRef.current += 1;
      showBubble(msg, 2200);
      return;
    }

    const landed = resolvePetDropTarget(posRef.current.x, posRef.current.y, sampleEnvironment());
    planRef.current = landed;
    setActionState('walk');
  };

  if (!visible) return null;

  const isElevated = habitat === 'window-edge' || habitat === 'dock-edge' || actionState === 'dragged';

  return (
    <div
      data-testid="desktop-pet-stage"
      data-pet-theme={themeId}
      data-pet-state={actionState}
      data-pet-habitat={habitat}
      className={`pointer-events-none fixed inset-0 overflow-hidden ${
        isElevated ? 'z-[var(--z-pet-stage)]' : 'z-[var(--z-pet-desktop)]'
      }`}
    >
      <div
        role="button"
        tabIndex={0}
        aria-label="桌面灵宠，点击抚摸或拖拽放置"
        data-testid="desktop-pet-actor"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setActionState('interact');
            holdUntilRef.current = Date.now() + 3000;
            showBubble('元气满满！', 2000);
          }
        }}
        className={`pointer-events-auto absolute select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-full ${
          actionState === 'dragged' ? 'cursor-grabbing swhi-pet-drag-sway' : 'cursor-grab'
        } ${actionState === 'idle' || actionState === 'perch' ? 'swhi-pet-float' : ''}`}
        style={{
          left: 0,
          top: 0,
          width: PET_SIZE,
          height: PET_SIZE,
          transform: `translate3d(${Math.round(pos.x - PET_SIZE / 2)}px, ${Math.round(pos.y - PET_SIZE / 2)}px, 0)`,
          willChange: 'transform',
        }}
      >
        {bubble && (
          <div
            data-testid="desktop-pet-bubble"
            className="pointer-events-none absolute -top-8 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-border bg-popover/95 px-2.5 py-0.5 text-caption font-medium text-popover-foreground shadow-float backdrop-blur-md"
          >
            {bubble}
          </div>
        )}
        <ThemeMascotActor
          themeId={themeId}
          state={actionState}
          facing={facing}
          gazeX={gaze.x}
          gazeY={gaze.y}
          blinking={blinking}
          happy={actionState === 'interact' || actionState === 'perch'}
          size={PET_SIZE}
          reduceMotion={reduceMotion}
        />
      </div>
    </div>
  );
};
