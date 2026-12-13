import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AnimatePresence,
  EASE_APPLE,
  SHELL_ANCHOR_IDS,
  SPRING_WINDOW,
  motion,
  pickTransition,
  useMotionValue,
} from '@swhi/system-ui/motion';
import { clampWindowBounds, selectIsSettingsFrontmost } from '@swhi/system-core';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AppIcon,
  AppShellNavItem,
  BrandLogo,
  Button,
  ScrollArea,
  SettingsGroup,
  SettingsRow,
  SidebarContent,
  Slider,
  Switch,
  Tabs,
  TabsList,
  TabsTrigger,
  WALLPAPER_CATALOG,
  WindowResizeHandles,
  WindowTitlebar,
  resolveSurfaceOpener,
  windowSurfaceClassName,
  windowSurfaceStyle,
} from '@swhi/system-ui';
import type {
  AccentColorId,
  DockPosition,
  FontScale,
  MinimizeEffect,
  SurfaceMaterial,
  ThemeMode,
  WindowBounds,
} from '@swhi/system-contracts';
import type { RuntimeCapabilities } from '@swhi/system-runtime';
import {
  ACCENT_COLOR_PRESETS,
  BUILTIN_THEME_PACKAGES,
  BUILTIN_THEME_PRESETS,
  SURFACE_MATERIAL_OPTIONS,
  toLegacySkinId,
} from '@swhi/system-theme';
import {
  Accessibility,
  Check,
  Info,
  LayoutGrid,
  Lock,
  LogOut,
  Palette,
  PanelBottom,
  RotateCcw,
  Shield,
  Sparkles,
  X,
} from '@swhi/system-ui/icons';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { useMissionControl } from '../mission-control/MissionControlContext';
import { resolveEffectiveWidgetCatalog } from '../widgets/widget-registry';
import { useWindowMotion } from '../windows/useWindowMotion';
import { applyPresetPreferences, isPresetMatched } from './appearance-preset';
import { AppearanceLivePreview } from './AppearanceLivePreview';

type SettingsTab = 'appearance' | 'dock' | 'widgets' | 'accessibility' | 'account' | 'about';
type ResizeDir = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

const SETTINGS_MIN_WIDTH = 680;
const SETTINGS_STACKED_NAV_WIDTH = 520;

function useStackedSettingsNav(open: boolean, ref: React.RefObject<HTMLElement | null>) {
  const [stacked, setStacked] = useState(false);
  useEffect(() => {
    if (!open) return;
    const element = ref.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? element.clientWidth;
      setStacked(width < SETTINGS_STACKED_NAV_WIDTH);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [open, ref]);
  return stacked;
}
const SETTINGS_MIN_HEIGHT = 480;

function computeDefaultSettingsBounds(workArea: {
  x: number;
  y: number;
  width: number;
  height: number;
}): WindowBounds {
  const width = Math.min(900, Math.max(SETTINGS_MIN_WIDTH, workArea.width - 32));
  const height = Math.min(660, Math.max(SETTINGS_MIN_HEIGHT, workArea.height - 40));
  const x = Math.round(workArea.x + Math.max(16, (workArea.width - width) / 2));
  const y = Math.round(workArea.y + Math.max(12, (workArea.height - height) / 2));
  return clampWindowBounds({ x, y, width, height }, workArea, {
    minWidth: Math.min(SETTINGS_MIN_WIDTH, workArea.width),
    minHeight: Math.min(SETTINGS_MIN_HEIGHT, workArea.height),
  });
}

export const SettingsWindow: React.FC = () => {
  const core = useSystemCore();
  const workspace = useWorkspace();
  const open = useSystemSelector((s) => s.settingsOpen);
  const minimized = useSystemSelector((s) => s.settingsMinimized);
  const activeOverlay = useSystemSelector((s) => s.activeOverlay);
  const isFrontmost = useSystemSelector(selectIsSettingsFrontmost);
  const workArea = useSystemSelector((s) => s.workArea);
  const prefs = useWorkspaceSnapshot((s) => s.preferences);
  const resolvedTheme = useWorkspaceSnapshot((s) => s.resolvedTheme);
  const revision = useWorkspaceSnapshot((s) => s.preferencesRevision);
  const prefSync = useWorkspaceSnapshot((s) => s.preferencesSync);
  const prefError = useWorkspaceSnapshot((s) => s.preferencesError);
  const serverWidgetCatalog = useWorkspaceSnapshot((s) => s.widgetCatalog);
  const session = useWorkspaceSnapshot((s) => s.session);

  const effectiveWidgets = resolveEffectiveWidgetCatalog(serverWidgetCatalog);

  const [tab, setTab] = useState<SettingsTab>('appearance');
  const [capabilities, setCapabilities] = useState<RuntimeCapabilities | null>(null);
  const [maximized, setMaximized] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [normalBounds, setNormalBounds] = useState<WindowBounds>(() =>
    computeDefaultSettingsBounds(workArea)
  );
  const [draftBounds, setDraftBounds] = useState<WindowBounds | null>(null);
  const [interaction, setInteraction] = useState<'idle' | 'drag' | 'resize'>('idle');

  const dragX = useMotionValue(0);
  const dragY = useMotionValue(0);
  const dragMetaRef = useRef<{
    kind: 'drag' | 'resize' | 'pending-unmax-drag';
    dir?: ResizeDir;
    startX: number;
    startY: number;
    orig: WindowBounds;
  } | null>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const latestBoundsRef = useRef<WindowBounds>(normalBounds);
  const rafRef = useRef<number | null>(null);
  const prevOpenRef = useRef(open);
  const settingsOpenerRef = useRef<HTMLElement | null>(null);
  const settingsBodyRef = useRef<HTMLDivElement>(null);
  const stackedNav = useStackedSettingsNav(open, settingsBodyRef);

  const reduceMotion = prefs.accessibility.reduceMotion;
  const minimizeEffect: MinimizeEffect = prefs.dock.minimizeEffect ?? 'scale';
  const missionControl = useMissionControl();

  // Re-center on fresh open (not when un-minimizing)
  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;
    if (open && !wasOpen) {
      setMaximized(false);
      const next = computeDefaultSettingsBounds(core.getState().workArea);
      setNormalBounds(next);
      latestBoundsRef.current = next;
    }
  }, [open, core]);

  // Return keyboard focus to whatever opened Settings, matching the shell overlays.
  useEffect(() => {
    if (open) {
      const current = settingsOpenerRef.current;
      if (current?.isConnected) return;
      settingsOpenerRef.current = resolveSurfaceOpener(
        document.getElementById('settings-window'),
        '[aria-controls="settings-window"]'
      );
      return;
    }
    const opener = settingsOpenerRef.current;
    settingsOpenerRef.current = null;
    if (opener?.isConnected) opener.focus({ preventScroll: true });
  }, [open]);

  // Re-clamp settings bounds whenever viewport or Dock changes
  useEffect(() => {
    if (!open || interaction !== 'idle') return;
    setNormalBounds((prev) => {
      const clamped = clampWindowBounds(prev, workArea, {
        minWidth: Math.min(SETTINGS_MIN_WIDTH, workArea.width),
        minHeight: Math.min(SETTINGS_MIN_HEIGHT, workArea.height),
      });
      if (
        clamped.x === prev.x &&
        clamped.y === prev.y &&
        clamped.width === prev.width &&
        clamped.height === prev.height
      ) {
        return prev;
      }
      latestBoundsRef.current = clamped;
      return clamped;
    });
  }, [open, workArea, interaction]);

  // Release focus inside Settings when minimized (aria-hidden="true")
  useEffect(() => {
    if (!minimized) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && sectionRef.current?.contains(active)) {
      active.blur();
    }
  }, [minimized]);

  const committedBounds = useMemo<WindowBounds>(
    () =>
      maximized
        ? { x: workArea.x, y: workArea.y, width: workArea.width, height: workArea.height }
        : normalBounds,
    [maximized, workArea.x, workArea.y, workArea.width, workArea.height, normalBounds]
  );

  // Report live settings bounds to Mission Control so Settings joins the real-window overview
  useEffect(() => {
    missionControl.reportSettingsBounds(open ? committedBounds : null);
    return () => missionControl.reportSettingsBounds(null);
  }, [open, committedBounds, missionControl]);

  const overviewTransform =
    missionControl.active && open && !minimized
      ? (missionControl.transforms.__settings ?? null)
      : null;
  const inLiveOverview = overviewTransform !== null;
  const overviewHovered = inLiveOverview && missionControl.hoveredId === '__settings';

  const motionState = useWindowMotion({
    anchorId: SHELL_ANCHOR_IDS.dockSettings,
    mode: minimized ? 'minimized' : maximized ? 'maximized' : 'normal',
    bounds: committedBounds,
    interaction,
    dockPosition: prefs.dock.position,
    dockIconSize: prefs.dock.iconSize,
    minimizeEffect,
    reduceMotion,
    overviewTransform,
  });

  // Reset GPU drag offset in lockstep with committed bounds
  useLayoutEffect(() => {
    if (interaction === 'idle') {
      dragX.set(0);
      dragY.set(0);
    }
  }, [normalBounds.x, normalBounds.y, interaction, dragX, dragY]);

  useEffect(() => {
    if (!open || minimized) return;
    void workspace.runtime.getCapabilities().then(setCapabilities);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Never close Settings when a shell overlay or nested modal/menu is active above it
      if (activeOverlay !== 'none' || !isFrontmost || resetConfirmOpen) return;
      if (
        document.querySelector(
          '[role="alertdialog"][data-state="open"], [data-slot="dialog-content"][data-state="open"], [role="listbox"][data-state="open"], [role="menu"][data-state="open"]'
        )
      ) {
        return;
      }
      e.preventDefault();
      core.setSettingsOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, minimized, activeOverlay, isFrontmost, resetConfirmOpen, workspace, core]);

  useEffect(() => {
    if (interaction === 'idle') return;
    document.documentElement.dataset.swhiWindowDragging = 'true';

    const handlePointerMove = (e: PointerEvent) => {
      const meta = dragMetaRef.current;
      if (!meta) return;
      const dx = e.clientX - meta.startX;
      const dy = e.clientY - meta.startY;
      const currentWorkArea = core.getState().workArea;
      const minW = Math.min(SETTINGS_MIN_WIDTH, currentWorkArea.width);
      const minH = Math.min(SETTINGS_MIN_HEIGHT, currentWorkArea.height);

      if (meta.kind === 'pending-unmax-drag') {
        if (Math.hypot(dx, dy) < 6) return;
        const ratio =
          meta.orig.width > 0
            ? Math.min(0.85, Math.max(0.15, (meta.startX - meta.orig.x) / meta.orig.width))
            : 0.5;
        const nextBounds = clampWindowBounds(
          {
            x: Math.round(e.clientX - normalBounds.width * ratio),
            y: Math.round(Math.max(currentWorkArea.y, e.clientY - 20)),
            width: normalBounds.width,
            height: normalBounds.height,
          },
          currentWorkArea,
          { minWidth: minW, minHeight: minH }
        );
        setMaximized(false);
        setNormalBounds(nextBounds);
        meta.kind = 'drag';
        meta.startX = e.clientX;
        meta.startY = e.clientY;
        meta.orig = nextBounds;
        latestBoundsRef.current = nextBounds;
        dragX.set(0);
        dragY.set(0);
        return;
      }

      if (meta.kind === 'drag') {
        const clamped = clampWindowBounds(
          {
            ...meta.orig,
            x: meta.orig.x + dx,
            y: meta.orig.y + dy,
          },
          currentWorkArea,
          { minWidth: minW, minHeight: minH }
        );
        latestBoundsRef.current = clamped;
        dragX.set(clamped.x - meta.orig.x);
        dragY.set(clamped.y - meta.orig.y);
        return;
      }

      const dir = meta.dir!;
      let { x, y, width, height } = meta.orig;
      if (dir.includes('e')) {
        const maxW = Math.max(minW, currentWorkArea.x + currentWorkArea.width - meta.orig.x);
        width = Math.min(maxW, Math.max(minW, meta.orig.width + dx));
      }
      if (dir.includes('s')) {
        const maxH = Math.max(minH, currentWorkArea.y + currentWorkArea.height - meta.orig.y);
        height = Math.min(maxH, Math.max(minH, meta.orig.height + dy));
      }
      if (dir.includes('w')) {
        const rightEdge = meta.orig.x + meta.orig.width;
        const maxW = Math.min(currentWorkArea.width, Math.max(minW, rightEdge - currentWorkArea.x));
        const proposedW = Math.min(maxW, Math.max(minW, meta.orig.width - dx));
        x = rightEdge - proposedW;
        width = proposedW;
      }
      if (dir.includes('n')) {
        const bottomEdge = meta.orig.y + meta.orig.height;
        const maxH = Math.min(currentWorkArea.height, Math.max(minH, bottomEdge - currentWorkArea.y));
        const proposedH = Math.min(maxH, Math.max(minH, meta.orig.height - dy));
        y = Math.max(currentWorkArea.y, bottomEdge - proposedH);
        height = bottomEdge - y;
      }
      const clampedResize = clampWindowBounds({ x, y, width, height }, currentWorkArea, {
        minWidth: minW,
        minHeight: minH,
      });
      latestBoundsRef.current = clampedResize;
      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(() => {
          rafRef.current = null;
          setDraftBounds({ ...latestBoundsRef.current });
        });
      }
    };

    const handlePointerUp = () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (dragMetaRef.current && dragMetaRef.current.kind !== 'pending-unmax-drag') {
        const currentWorkArea = core.getState().workArea;
        setNormalBounds(
          clampWindowBounds(latestBoundsRef.current, currentWorkArea, {
            minWidth: Math.min(SETTINGS_MIN_WIDTH, currentWorkArea.width),
            minHeight: Math.min(SETTINGS_MIN_HEIGHT, currentWorkArea.height),
          })
        );
      }
      dragMetaRef.current = null;
      setDraftBounds(null);
      setInteraction('idle');
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      delete document.documentElement.dataset.swhiWindowDragging;
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [interaction, core, dragX, dragY, normalBounds.width, normalBounds.height]);

  const activeBounds: WindowBounds = maximized
    ? {
        x: workArea.x,
        y: workArea.y,
        width: workArea.width,
        height: workArea.height,
      }
    : (draftBounds ?? normalBounds);

  const startDrag = (e: React.PointerEvent) => {
    if (inLiveOverview || e.button !== 0) return;
    e.preventDefault();
    core.focusSettings();
    latestBoundsRef.current = activeBounds;
    dragMetaRef.current = {
      kind: maximized ? 'pending-unmax-drag' : 'drag',
      startX: e.clientX,
      startY: e.clientY,
      orig: { ...activeBounds },
    };
    setInteraction('drag');
  };

  const startResize = (dir: ResizeDir) => (e: React.PointerEvent) => {
    if (inLiveOverview || e.button !== 0 || maximized) return;
    e.stopPropagation();
    e.preventDefault();
    core.focusSettings();
    latestBoundsRef.current = normalBounds;
    dragMetaRef.current = {
      kind: 'resize',
      dir,
      startX: e.clientX,
      startY: e.clientY,
      orig: { ...normalBounds },
    };
    setInteraction('resize');
  };

  const toggleWidget = (widgetId: string) => {
    workspace.updatePreferences((prev) => {
      const exists = prev.widgets.items.some((w) => w.widgetId === widgetId);
      if (exists) {
        return {
          ...prev,
          widgets: {
            items: prev.widgets.items
              .filter((w) => w.widgetId !== widgetId)
              .map((w, idx) => ({ ...w, order: idx })),
          },
        };
      }
      const def = effectiveWidgets.find((d) => d.id === widgetId);
      if (!def) return prev;
      return {
        ...prev,
        widgets: {
          items: [
            ...prev.widgets.items,
            {
              instanceId: `w-${widgetId.replace(/[^a-z0-9]/gi, '-')}-${Date.now().toString(36)}`,
              widgetId: def.id,
              size: def.defaultSize,
              order: prev.widgets.items.length,
              config: {},
            },
          ],
        },
      };
    });
  };

  const tabs: Array<{ id: SettingsTab; label: string; Icon: React.ComponentType<{ size?: number; className?: string }> }> = [
    { id: 'appearance', label: '外观与壁纸', Icon: Palette },
    { id: 'dock', label: '程序坞', Icon: PanelBottom },
    { id: 'widgets', label: '桌面小组件', Icon: LayoutGrid },
    { id: 'accessibility', label: '辅助功能', Icon: Accessibility },
    { id: 'account', label: '账户与会话', Icon: Shield },
    { id: 'about', label: '关于系统', Icon: Info },
  ];

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="settings-root"
          inert={minimized || undefined}
          className={maximized && !inLiveOverview ? 'p-1.5' : undefined}
          style={{
            position: 'fixed',
            left: activeBounds.x,
            top: activeBounds.y,
            width: activeBounds.width,
            height: activeBounds.height,
            zIndex: inLiveOverview ? (overviewHovered ? 616 : 612) : isFrontmost ? 490 : 95,
            x: dragX,
            y: dragY,
            pointerEvents: minimized || inLiveOverview ? 'none' : 'auto',
            willChange: interaction === 'drag' || inLiveOverview ? 'transform' : undefined,
          }}
        >
          {/* Layer 2A: GPU FLIP maximize/restore */}
          <motion.div
            className="h-full w-full"
            style={{
              x: motionState.flipX,
              y: motionState.flipY,
              scaleX: motionState.flipScaleX,
              scaleY: motionState.flipScaleY,
              transformOrigin: '50% 50%',
            }}
          >
          {/* Layer 2B: Live Mission Control overview transform */}
          <motion.div
            className="h-full w-full"
            style={{
              x: motionState.overviewX,
              y: motionState.overviewY,
              scale: motionState.overviewScale,
              transformOrigin: '50% 50%',
            }}
          >
          {/* Layer 2C: Dock-targeted minimize/restore transform */}
          <motion.div
            className="h-full w-full"
            style={{
              x: motionState.minX,
              y: motionState.minY,
              scaleX: motionState.minScaleX,
              scaleY: motionState.minScaleY,
              opacity: motionState.minOpacity,
              transformOrigin: '50% 50%',
            }}
          >
          {/* Layer 3: Open/Close lifecycle + Unclipped Shadow */}
          <motion.section
            ref={sectionRef}
            id="settings-window"
            role="dialog"
            aria-modal="false"
            aria-label="系统设置"
            aria-hidden={minimized ? 'true' : undefined}
            data-testid="settings-window"
            data-window-mode={minimized ? 'minimized' : maximized ? 'maximized' : 'normal'}
            data-focused={String(isFrontmost)}
            data-minimize-effect={minimizeEffect}
            data-mission-live={inLiveOverview ? 'true' : undefined}
            data-minimize-target-x={
              minimized && motionState.lastMinimizeTarget
                ? String(motionState.lastMinimizeTarget.x)
                : undefined
            }
            data-minimize-target-y={
              minimized && motionState.lastMinimizeTarget
                ? String(motionState.lastMinimizeTarget.y)
                : undefined
            }
            onMouseDown={() => {
              if (!minimized && !inLiveOverview && !isFrontmost) core.focusSettings();
            }}
            initial={reduceMotion ? false : { opacity: 0, scale: 0.92, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={
              reduceMotion
                ? undefined
                : {
                    opacity: 0,
                    scale: 0.92,
                    y: 12,
                    transition: { duration: 0.16, ease: EASE_APPLE },
                  }
            }
            transition={pickTransition(reduceMotion, SPRING_WINDOW)}
            style={{
              transformOrigin: '50% 50%',
              pointerEvents: minimized ? 'none' : 'auto',
              ...windowSurfaceStyle(isFrontmost || overviewHovered),
            }}
            className={`relative h-full w-full rounded-2xl text-foreground ${
              overviewHovered ? 'ring-4 ring-primary/80' : inLiveOverview ? 'ring-2 ring-white/25' : ''
            }`}
          >
          {/* Layer 4: Glass Material + Clip Layer (clip-path strictly none at rest!) */}
          <motion.div
            data-testid="window-clip-settings"
            className={windowSurfaceClassName('border-0 shadow-none text-foreground')}
            style={{
              clipPath: motionState.clipPath,
            }}
          >
            <WindowTitlebar
              title="系统设置"
              focused={isFrontmost}
              maximized={maximized}
              titlebarTestId="settings-window-titlebar"
              closeLabel="关闭系统设置"
              minimizeLabel="最小化系统设置"
              maximizeLabel="最大化系统设置"
              restoreLabel="还原系统设置"
              closeTestId="settings-window-close"
              minimizeTestId="settings-window-minimize"
              maximizeTestId="settings-window-maximize"
              officialTestId="window-official-badge-settings"
              official
              onPointerDown={startDrag}
              onDoubleClick={() => setMaximized((current) => !current)}
              onClose={() => core.setSettingsOpen(false)}
              onMinimize={() => core.setSettingsMinimized(true)}
              onMaximize={() => setMaximized((current) => !current)}
              trailing={
                <div
                  className="z-10 flex items-center gap-2 text-caption text-muted-foreground"
                  onPointerDown={(event) => event.stopPropagation()}
                >
                  <span className="hidden tabular sm:inline">
                    v{revision} ·{' '}
                    {prefSync === 'saving'
                      ? '保存中…'
                      : prefSync === 'unsynced'
                        ? '未同步'
                        : prefSync === 'conflict'
                          ? '存在冲突'
                          : '已同步'}
                  </span>
                  <span
                    data-testid="window-official-badge-settings"
                    title="InupediaOS 官方系统组件"
                    className="inline-flex h-5 shrink-0 items-center gap-1 rounded-full border border-primary/20 bg-primary/10 px-2 text-caption font-medium leading-none text-primary"
                  >
                    <span>官方</span>
                  </span>
                </div>
              }
            />

            {prefError && (
              <div className="flex items-center justify-between border-b border-warning/25 bg-warning-soft px-4 py-2 text-supporting text-warning">
                <span>{prefError}</span>
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() =>
                    prefSync === 'conflict'
                      ? void workspace.reloadPreferencesFromServer()
                      : void workspace.flushPreferences()
                  }
                >
                  {prefSync === 'conflict' ? '拉取最新' : '重试'}
                </Button>
              </div>
            )}

            {/* Canonical macOS 26 Sidebar (with MagicUI ProgressiveBlur) + ScrollArea Stage */}
            <div ref={settingsBodyRef} className={`flex min-h-0 flex-1 overflow-hidden ${stackedNav ? 'flex-col' : ''}`}>
              <aside
                aria-label="设置分类"
                className={
                  stackedNav
                    ? 'macos-sidebar-glass shrink-0 overflow-x-auto border-b border-sidebar-border'
                    : 'macos-sidebar-glass flex w-56 shrink-0 flex-col overflow-hidden border-r border-sidebar-border'
                }
              >
                {stackedNav ? (
                  <div className="flex w-max gap-1 px-2.5 py-2">
                    {tabs.map(({ id, label, Icon }) => (
                      <div key={id} className="w-36 shrink-0">
                        <AppShellNavItem
                          testId={`settings-tab-${id}`}
                          active={tab === id}
                          indicatorGroup="settings-nav"
                          icon={<Icon size={17} />}
                          label={label}
                          onClick={() => setTab(id)}
                        />
                      </div>
                    ))}
                  </div>
                ) : (
                  <SidebarContent className="px-2.5 py-3">
                    <div className="space-y-0.5">
                      {tabs.map(({ id, label, Icon }) => (
                        <AppShellNavItem
                          key={id}
                          testId={`settings-tab-${id}`}
                          active={tab === id}
                          indicatorGroup="settings-nav"
                          icon={<Icon size={17} />}
                          label={label}
                          onClick={() => setTab(id)}
                        />
                      ))}
                    </div>
                  </SidebarContent>
                )}
              </aside>

              <ScrollArea
                className="macos-stage-surface min-h-0 flex-1 [--scroll-fade-color:var(--background)]"
                contentClassName={stackedNav ? 'p-4' : 'p-6'}
              >
                <main>
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.div
                      key={tab}
                      initial={prefs.accessibility.reduceMotion ? false : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={prefs.accessibility.reduceMotion ? undefined : { opacity: 0, y: -4 }}
                      transition={pickTransition(prefs.accessibility.reduceMotion, {
                        duration: 0.14,
                        ease: EASE_APPLE,
                      })}
                    >
                      {tab === 'appearance' && (
                        <div className="space-y-6">
                          {/* Live real-component preview stage */}
                          <AppearanceLivePreview prefs={prefs} resolvedTheme={resolvedTheme} />

                          {(() => {
                            const source = BUILTIN_THEME_PRESETS.find((preset) => preset.id === prefs.presetId);
                            if (!source || isPresetMatched(prefs, source)) return null;
                            return (
                              <div
                                data-testid="appearance-custom-state"
                                className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3"
                              >
                                <div className="min-w-0">
                                  <p className="text-control font-medium text-foreground">自定义</p>
                                  <p className="truncate text-caption text-muted-foreground">{source.name}</p>
                                </div>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  data-testid="appearance-restore-preset"
                                  onClick={() =>
                                    workspace.updatePreferences((current) => applyPresetPreferences(current, source))
                                  }
                                >
                                  <RotateCcw size={14} />
                                  恢复预设
                                </Button>
                              </div>
                            );
                          })()}

                          <SettingsGroup title="推荐外观">
                            <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3">
                              {BUILTIN_THEME_PRESETS.map((preset) => {
                                const matched = isPresetMatched(prefs, preset);
                                const customized = prefs.presetId === preset.id && !matched;
                                const pkg = BUILTIN_THEME_PACKAGES.find(
                                  (item) => item.manifest.id === preset.themeId
                                );
                                const wallpaper = WALLPAPER_CATALOG.find(
                                  (item) => item.id === preset.recommendedWallpaperId
                                );
                                return (
                                  <button
                                    key={preset.id}
                                    type="button"
                                    data-testid={`settings-preset-${preset.id}`}
                                    aria-pressed={matched}
                                    onClick={() =>
                                      workspace.updatePreferences((current) =>
                                        applyPresetPreferences(current, preset)
                                      )
                                    }
                                    className={`app-press overflow-hidden rounded-xl border text-left transition-colors ${
                                      matched
                                        ? 'border-primary ring-2 ring-primary'
                                        : 'border-border hover:border-foreground/35'
                                    }`}
                                  >
                                    <div
                                      className="relative h-[92px]"
                                      style={{ background: wallpaper?.previewGradient }}
                                    >
                                      <div className="absolute inset-x-2 top-2 h-4 rounded-md bg-card/85 shadow-soft" />
                                      <div className="absolute inset-x-5 top-8 bottom-5 rounded-md border border-border bg-card/80 shadow-soft">
                                        <span
                                          className="absolute top-2 left-2 size-2 rounded-full"
                                          style={{
                                            backgroundColor: pkg?.manifest.swatches.primary ?? '#0a5fd6',
                                          }}
                                        />
                                      </div>
                                      <div className="absolute inset-x-0 bottom-1.5 flex justify-center gap-1">
                                        <span className="size-2 rounded-[3px] bg-card" />
                                        <span className="size-2 rounded-[3px] bg-card" />
                                        <span className="size-2 rounded-[3px] bg-card" />
                                      </div>
                                    </div>
                                    <div className="flex items-center justify-between gap-2 bg-card px-3 py-2">
                                      <span className="truncate text-control font-medium text-foreground">
                                        {preset.name}
                                      </span>
                                      {matched ? (
                                        <Check size={14} className="shrink-0 text-primary" aria-hidden="true" />
                                      ) : customized ? (
                                        <span className="shrink-0 text-caption text-muted-foreground">自定义</span>
                                      ) : (
                                        <span className="shrink-0 text-caption text-muted-foreground">
                                          {preset.badge}
                                        </span>
                                      )}
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          </SettingsGroup>

                          <SettingsGroup title="颜色模式">
                            <SettingsRow
                              label="颜色模式"
                              control={
                                <Tabs
                                  value={prefs.theme}
                                  onValueChange={(v) =>
                                    workspace.updatePreferences((p) => ({ ...p, theme: v as ThemeMode }))
                                  }
                                >
                                  <TabsList size="sm" aria-label="颜色模式">
                                    <TabsTrigger value="light" data-testid="settings-theme-light">
                                      浅色
                                    </TabsTrigger>
                                    <TabsTrigger value="dark" data-testid="settings-theme-dark">
                                      深色
                                    </TabsTrigger>
                                    <TabsTrigger value="system" data-testid="settings-theme-system">
                                      系统
                                    </TabsTrigger>
                                  </TabsList>
                                </Tabs>
                              }
                            />
                          </SettingsGroup>

                          {/* Decoupled Theme Schemes chunked into Workspace (4) and Seasonal (5) */}
                          <SettingsGroup title="主题方案">
                            <div className="divide-y divide-border">
                              {(
                                [
                                  ['workspace', '工作台主题'],
                                  ['seasonal', '节日与仪式主题'],
                                ] as const
                              ).map(([category, groupLabel]) => {
                                const items = BUILTIN_THEME_PACKAGES.filter(
                                  (p) => p.manifest.category === category
                                );
                                return (
                                  <div key={category} className="space-y-3 p-4">
                                    <div className="flex items-center justify-between text-supporting font-medium text-muted-foreground">
                                      <span>{groupLabel}</span>
                                      <span className="tabular">{items.length}</span>
                                    </div>
                                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                                      {items.map((pkg) => {
                                        const active = prefs.themeId === pkg.manifest.id;
                                        const previewCanvas =
                                          resolvedTheme === 'dark'
                                            ? pkg.manifest.swatches.canvasDark
                                            : pkg.manifest.swatches.canvasLight;
                                        return (
                                          <button
                                            key={pkg.manifest.id}
                                            type="button"
                                            data-testid={`settings-skin-${pkg.manifest.id}`}
                                            aria-pressed={active}
                                            onClick={() =>
                                              workspace.updatePreferences((p) => ({
                                                ...p,
                                                themeId: pkg.manifest.id,
                                                skinId: toLegacySkinId(pkg.manifest.id),
                                              }))
                                            }
                                            className={`app-press overflow-hidden rounded-xl border text-left transition-all ${
                                              active
                                                ? 'border-primary ring-2 ring-primary'
                                                : 'border-border hover:border-foreground/35'
                                            }`}
                                          >
                                            <div
                                              className="relative flex h-14 items-end justify-between p-2.5"
                                              style={{ backgroundColor: previewCanvas }}
                                            >
                                              <div className="flex items-center gap-1.5">
                                                <span
                                                  className="h-5 w-10 rounded-md shadow-soft"
                                                  style={{ backgroundColor: pkg.manifest.swatches.primary }}
                                                />
                                                <span
                                                  className="size-5 rounded-md ring-1 ring-black/10"
                                                  style={{ backgroundColor: pkg.manifest.swatches.secondary }}
                                                />
                                              </div>
                                              <span className="rounded-full bg-black/50 px-2 py-0.5 text-supporting font-medium leading-none text-white backdrop-blur-sm">
                                                {pkg.manifest.badge}
                                              </span>
                                            </div>
                                            <div className="flex items-center justify-between gap-2 bg-card px-3 py-2">
                                              <span className="truncate text-control font-medium text-foreground">
                                                {pkg.manifest.name}
                                              </span>
                                              {active && (
                                                <Check size={14} className="shrink-0 text-primary" aria-hidden="true" />
                                              )}
                                            </div>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </SettingsGroup>

                          <SettingsGroup title="强调色">
                            <SettingsRow
                              label="强调色"
                              control={
                                <div className="flex flex-wrap items-center justify-end gap-2">
                                  {ACCENT_COLOR_PRESETS.map((opt) => {
                                    const active = prefs.accentColor === opt.id;
                                    return (
                                      <button
                                        key={opt.id}
                                        type="button"
                                        title={opt.name}
                                        aria-label={`强调色：${opt.name}`}
                                        aria-pressed={active}
                                        data-testid={`settings-accent-${opt.id}`}
                                        onClick={() =>
                                          workspace.updatePreferences((p) => ({
                                            ...p,
                                            accentColor: opt.id as AccentColorId,
                                          }))
                                        }
                                        className={`inline-flex h-7 items-center justify-center rounded-full border transition-all ${
                                          opt.swatch ? 'w-7' : 'gap-1 px-2.5 text-supporting font-medium'
                                        } ${
                                          active
                                            ? 'border-primary ring-2 ring-primary ring-offset-2 ring-offset-card'
                                            : 'border-border hover:border-foreground/40'
                                        }`}
                                        style={opt.swatch ? { backgroundColor: opt.swatch } : undefined}
                                      >
                                        {opt.swatch ? (
                                          active && <Check size={13} className="text-white" aria-hidden="true" />
                                        ) : (
                                          <>
                                            <Sparkles size={12} aria-hidden="true" />
                                            <span>{opt.name}</span>
                                          </>
                                        )}
                                      </button>
                                    );
                                  })}
                                  <label
                                    title="自定义强调色"
                                    className={`relative inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-supporting font-medium transition-all focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-card ${
                                      prefs.accentColor === 'custom'
                                        ? 'border-primary ring-2 ring-primary ring-offset-2 ring-offset-card'
                                        : 'border-border hover:border-foreground/40'
                                    }`}
                                  >
                                    <span
                                      className="size-3.5 rounded-full ring-1 ring-black/15"
                                      style={{
                                        backgroundColor: prefs.customAccentHex ?? '#0a5fd6',
                                      }}
                                    />
                                    <span className={prefs.accentColor === 'custom' ? 'tabular font-mono' : undefined}>
                                      {prefs.accentColor === 'custom' && prefs.customAccentHex
                                        ? prefs.customAccentHex.toUpperCase()
                                        : '自定义'}
                                    </span>
                                    <input
                                      type="color"
                                      aria-label="自定义强调色"
                                      data-testid="settings-accent-custom"
                                      value={prefs.customAccentHex ?? '#0a5fd6'}
                                      onChange={(e) => {
                                        const hex = e.target.value.toLowerCase();
                                        workspace.updatePreferences((p) => ({
                                          ...p,
                                          accentColor: 'custom',
                                          customAccentHex: hex,
                                        }));
                                      }}
                                      className="sr-only"
                                    />
                                  </label>
                                </div>
                              }
                            />
                          </SettingsGroup>

                          <SettingsGroup title="材质">
                            <SettingsRow
                              label="窗口材质"
                              control={
                                <Tabs
                                  value={prefs.accessibility.reduceTransparency ? 'solid' : prefs.material}
                                  onValueChange={(v) => {
                                    const nextMat = v as SurfaceMaterial;
                                    workspace.updatePreferences((p) => ({
                                      ...p,
                                      material: nextMat,
                                      accessibility: {
                                        ...p.accessibility,
                                        reduceTransparency: nextMat === 'solid',
                                      },
                                    }));
                                  }}
                                >
                                  <TabsList size="sm" aria-label="窗口材质">
                                    {SURFACE_MATERIAL_OPTIONS.map((m) => (
                                      <TabsTrigger
                                        key={m.id}
                                        value={m.id}
                                        data-testid={`settings-material-${m.id}`}
                                      >
                                        {m.name}
                                      </TabsTrigger>
                                    ))}
                                  </TabsList>
                                </Tabs>
                              }
                            />
                          </SettingsGroup>

                          {/* Decoupled Desktop Wallpapers chunked into Landscape (5) & Festive (5) */}
                          <SettingsGroup title="桌面壁纸">
                            <div className="divide-y divide-border">
                              {(
                                [
                                  ['landscape', '自然山岚'],
                                  ['festive', '节日限定'],
                                ] as const
                              ).map(([category, groupLabel]) => {
                                const items = WALLPAPER_CATALOG.filter((w) => w.category === category);
                                return (
                                  <div key={category} className="space-y-3 p-4">
                                    <div className="flex items-center justify-between text-supporting font-medium text-muted-foreground">
                                      <span>{groupLabel}</span>
                                      <span className="tabular">{items.length}</span>
                                    </div>
                                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                                      {items.map((wp) => {
                                        const active = prefs.wallpaperId === wp.id;
                                        return (
                                          <button
                                            key={wp.id}
                                            type="button"
                                            data-testid={`settings-wallpaper-${wp.id}`}
                                            aria-pressed={active}
                                            onClick={() =>
                                              workspace.updatePreferences((p) => ({
                                                ...p,
                                                wallpaperId: wp.id,
                                              }))
                                            }
                                            className={`app-press overflow-hidden rounded-xl border text-left transition-all ${
                                              active
                                                ? 'border-primary ring-2 ring-primary'
                                                : 'border-border hover:border-foreground/35'
                                            }`}
                                          >
                                            <div className="h-16 w-full" style={{ background: wp.previewGradient }} />
                                            <div className="flex items-center justify-between gap-2 bg-card px-3 py-2">
                                              <span className="truncate text-control font-medium text-foreground">
                                                {wp.name}
                                              </span>
                                              {active && (
                                                <Check size={14} className="shrink-0 text-primary" aria-hidden="true" />
                                              )}
                                            </div>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </SettingsGroup>

                          <SettingsGroup title="排印">
                            <SettingsRow
                              label="字体大小"
                              control={
                                <Tabs
                                  value={prefs.fontScale}
                                  onValueChange={(v) =>
                                    workspace.updatePreferences((p) => ({
                                      ...p,
                                      fontScale: v as FontScale,
                                    }))
                                  }
                                >
                                  <TabsList size="sm" aria-label="字体大小">
                                    <TabsTrigger value="compact" data-testid="settings-font-scale-compact">
                                      紧凑
                                    </TabsTrigger>
                                    <TabsTrigger value="default" data-testid="settings-font-scale-default">
                                      标准
                                    </TabsTrigger>
                                    <TabsTrigger value="large" data-testid="settings-font-scale-large">
                                      大号
                                    </TabsTrigger>
                                  </TabsList>
                                </Tabs>
                              }
                            />
                          </SettingsGroup>

                          <SettingsGroup title="辅助功能">
                            <SettingsRow
                              label="高对比度"
                              control={
                                <Switch
                                  aria-label="高对比度"
                                  data-testid="settings-high-contrast"
                                  checked={prefs.accessibility.highContrast}
                                  onCheckedChange={(checked) =>
                                    workspace.updatePreferences((p) => ({
                                      ...p,
                                      accessibility: { ...p.accessibility, highContrast: checked },
                                    }))
                                  }
                                />
                              }
                            />
                            <SettingsRow
                              label="减弱动态效果"
                              control={
                                <Switch
                                  aria-label="减弱动态效果"
                                  data-testid="settings-reduce-motion"
                                  checked={prefs.accessibility.reduceMotion}
                                  onCheckedChange={(checked) =>
                                    workspace.updatePreferences((p) => ({
                                      ...p,
                                      accessibility: { ...p.accessibility, reduceMotion: checked },
                                    }))
                                  }
                                />
                              }
                            />
                            <SettingsRow
                              label="降低毛玻璃透明度"
                              control={
                                <Switch
                                  aria-label="降低毛玻璃透明度"
                                  data-testid="settings-reduce-transparency"
                                  checked={prefs.accessibility.reduceTransparency || prefs.material === 'solid'}
                                  onCheckedChange={(checked) =>
                                    workspace.updatePreferences((p) => ({
                                      ...p,
                                      material: checked
                                        ? 'solid'
                                        : p.material === 'solid'
                                          ? 'liquid-glass'
                                          : p.material,
                                      accessibility: { ...p.accessibility, reduceTransparency: checked },
                                    }))
                                  }
                                />
                              }
                            />
                          </SettingsGroup>
                        </div>
                      )}

                      {tab === 'dock' && (
                        <SettingsGroup title="程序坞">
                          <SettingsRow
                            label="位置"
                            control={
                              <Tabs
                                value={prefs.dock.position}
                                onValueChange={(v) =>
                                  workspace.updatePreferences((p) => ({
                                    ...p,
                                    dock: { ...p.dock, position: v as DockPosition },
                                  }))
                                }
                              >
                                <TabsList size="sm" aria-label="程序坞位置">
                                  <TabsTrigger value="bottom" data-testid="settings-dock-pos-bottom">
                                    底部
                                  </TabsTrigger>
                                  <TabsTrigger value="left" data-testid="settings-dock-pos-left">
                                    左侧
                                  </TabsTrigger>
                                  <TabsTrigger value="right" data-testid="settings-dock-pos-right">
                                    右侧
                                  </TabsTrigger>
                                </TabsList>
                              </Tabs>
                            }
                          />
                          <SettingsRow
                            label="图标尺寸"
                            control={
                              <div className="flex items-center gap-3">
                                <Slider
                                  aria-label="程序坞图标尺寸"
                                  min={44}
                                  max={72}
                                  step={2}
                                  value={[prefs.dock.iconSize]}
                                  onValueChange={(vals) => {
                                    const next = vals[0];
                                    if (typeof next === 'number') {
                                      workspace.updatePreferences((p) => ({
                                        ...p,
                                        dock: { ...p.dock, iconSize: next },
                                      }));
                                    }
                                  }}
                                  className="w-36"
                                />
                                <span className="tabular w-10 text-right font-mono text-supporting text-muted-foreground">
                                  {prefs.dock.iconSize}px
                                </span>
                              </div>
                            }
                          />
                          <SettingsRow
                            label="悬停放大"
                            control={
                              <Switch
                                aria-label="悬停放大"
                                checked={prefs.dock.magnification}
                                onCheckedChange={(checked) =>
                                  workspace.updatePreferences((p) => ({
                                    ...p,
                                    dock: { ...p.dock, magnification: checked },
                                  }))
                                }
                              />
                            }
                          />
                          <SettingsRow
                            label="自动隐藏"
                            control={
                              <Switch
                                aria-label="自动隐藏"
                                data-testid="settings-dock-autohide"
                                checked={prefs.dock.autoHide}
                                onCheckedChange={(checked) =>
                                  workspace.updatePreferences((p) => ({
                                    ...p,
                                    dock: { ...p.dock, autoHide: checked },
                                  }))
                                }
                              />
                            }
                          />
                          <SettingsRow
                            label="最小化效果"
                            control={
                              <Tabs
                                value={minimizeEffect}
                                onValueChange={(v) =>
                                  workspace.updatePreferences((p) => ({
                                    ...p,
                                    dock: { ...p.dock, minimizeEffect: v as MinimizeEffect },
                                  }))
                                }
                              >
                                <TabsList size="sm" aria-label="窗口最小化效果">
                                  <TabsTrigger value="scale" data-testid="settings-dock-effect-scale">
                                    缩放效果
                                  </TabsTrigger>
                                  <TabsTrigger value="genie" data-testid="settings-dock-effect-genie">
                                    神奇效果
                                  </TabsTrigger>
                                </TabsList>
                              </Tabs>
                            }
                          />
                        </SettingsGroup>
                      )}

                      {tab === 'widgets' && (
                        <SettingsGroup title="桌面小组件">
                          {effectiveWidgets.map((def) => {
                            const enabled = prefs.widgets.items.some((w) => w.widgetId === def.id);
                            return (
                              <SettingsRow
                                key={def.id}
                                label={def.title}
                                control={
                                  <Switch
                                    aria-label={`启用小组件：${def.title}`}
                                    data-testid={`settings-widget-toggle-${def.id}`}
                                    checked={enabled}
                                    onCheckedChange={() => toggleWidget(def.id)}
                                  />
                                }
                              />
                            );
                          })}
                        </SettingsGroup>
                      )}

                      {tab === 'accessibility' && (
                        <SettingsGroup title="辅助功能">
                          <SettingsRow
                            label="减弱动态效果"
                            control={
                              <Switch
                                aria-label="减弱动态效果"
                                checked={prefs.accessibility.reduceMotion}
                                onCheckedChange={(checked) =>
                                  workspace.updatePreferences((p) => ({
                                    ...p,
                                    accessibility: { ...p.accessibility, reduceMotion: checked },
                                  }))
                                }
                              />
                            }
                          />
                          <SettingsRow
                            label="降低毛玻璃透明度"
                            control={
                              <Switch
                                aria-label="降低毛玻璃透明度"
                                checked={prefs.accessibility.reduceTransparency || prefs.material === 'solid'}
                                onCheckedChange={(checked) =>
                                  workspace.updatePreferences((p) => ({
                                    ...p,
                                    material: checked
                                      ? 'solid'
                                      : p.material === 'solid'
                                        ? 'liquid-glass'
                                        : p.material,
                                    accessibility: { ...p.accessibility, reduceTransparency: checked },
                                  }))
                                }
                              />
                            }
                          />
                          <SettingsRow
                            label="高对比度"
                            control={
                              <Switch
                                aria-label="高对比度"
                                checked={prefs.accessibility.highContrast}
                                onCheckedChange={(checked) =>
                                  workspace.updatePreferences((p) => ({
                                    ...p,
                                    accessibility: { ...p.accessibility, highContrast: checked },
                                  }))
                                }
                              />
                            }
                          />
                          <SettingsRow
                            label="恢复默认偏好"
                            control={
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => setResetConfirmOpen(true)}
                              >
                                <RotateCcw size={15} />
                                恢复默认
                              </Button>
                            }
                          />
                        </SettingsGroup>
                      )}

                      {tab === 'account' && (
                        <SettingsGroup title="账户与会话">
                          <SettingsRow
                            label="姓名"
                            control={
                              <span className="text-control font-medium text-foreground">
                                {session?.user?.displayName}
                              </span>
                            }
                          />
                          <SettingsRow
                            label="账号"
                            control={
                              <span className="font-mono text-control text-muted-foreground">
                                {session?.user?.login}
                              </span>
                            }
                          />
                          <SettingsRow
                            label="角色"
                            control={
                              <span className="text-control text-muted-foreground">
                                {session?.user?.roles.join(', ') || 'employee'}
                              </span>
                            }
                          />
                          <SettingsRow
                            label="会话到期"
                            control={
                              <span className="tabular font-mono text-supporting text-muted-foreground">
                                {session?.expiresAt
                                  ? new Date(session.expiresAt).toLocaleString('zh-CN')
                                  : '-'}
                              </span>
                            }
                          />
                          <SettingsRow
                            label="会话操作"
                            control={
                              <div className="flex gap-2">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    core.setSettingsOpen(false);
                                    void workspace.lock();
                                  }}
                                >
                                  <Lock size={15} />
                                  锁定屏幕
                                </Button>
                                <Button
                                  size="sm"
                                  variant="destructive"
                                  onClick={() => {
                                    core.setSettingsOpen(false);
                                    void workspace.logout();
                                  }}
                                >
                                  <LogOut size={15} />
                                  退出登录
                                </Button>
                              </div>
                            }
                          />
                        </SettingsGroup>
                      )}

                      {tab === 'about' && (
                        <div className="space-y-4">
                          <div className="surface-frame flex items-center gap-4 p-5">
                            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-card p-2 shadow-soft ring-1 ring-border">
                              <BrandLogo className="h-full w-full" aria-label="InupediaOS" />
                            </div>
                            <div>
                              <h2 className="text-detail-title font-semibold tracking-tight text-foreground">
                                InupediaOS
                              </h2>
                              <p className="text-supporting text-muted-foreground">
                                Designed &amp; Developed by Inupedia
                              </p>
                            </div>
                          </div>
                          <SettingsGroup title="系统信息">
                            <SettingsRow
                              label="系统名称"
                              control={<span className="text-control font-semibold text-foreground">InupediaOS</span>}
                            />
                            <SettingsRow
                              label="作者"
                              control={<span className="text-control font-medium text-primary">Inupedia</span>}
                            />
                            <SettingsRow
                              label="版本"
                              control={<span className="font-mono text-control text-muted-foreground">v0.2.0</span>}
                            />
                            <SettingsRow
                              label="运行环境"
                              control={
                                <span className="font-mono text-control text-muted-foreground">
                                  {workspace.runtime.kind}
                                </span>
                              }
                            />
                            <SettingsRow
                              label="本地能力"
                              control={
                                <span className="font-mono text-supporting text-muted-foreground">
                                  {capabilities
                                    ? `FS:${String(capabilities.localFilesystem)} · Proc:${String(capabilities.localProcess)} · Sandbox:${String(capabilities.localSandbox)}`
                                    : '检测中…'}
                                </span>
                              }
                            />
                          </SettingsGroup>
                        </div>
                      )}
                    </motion.div>
                  </AnimatePresence>
                </main>
              </ScrollArea>
            </div>

            {/* 8-Edge & Corner Resize Handles (matching WindowFrame) */}
            {!maximized && !inLiveOverview && (
              <WindowResizeHandles onResizeStart={(dir, event) => startResize(dir)(event)} />
            )}
          </motion.div>
          {inLiveOverview && (
            <div
              data-mission-card="true"
              data-testid="mission-control-live-__settings"
              onMouseEnter={() => missionControl.setHoveredId('__settings')}
              onMouseLeave={() =>
                missionControl.setHoveredId(
                  missionControl.hoveredId === '__settings' ? null : missionControl.hoveredId
                )
              }
              className="absolute inset-0 z-50 flex flex-col justify-between rounded-2xl"
            >
              <button
                type="button"
                aria-label="切换到窗口 系统设置"
                data-testid="mission-control-select-__settings"
                onClick={() => {
                  core.setOverlay('none');
                  core.focusSettings();
                }}
                className="h-full w-full cursor-pointer rounded-2xl bg-transparent focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary"
              />
              <Button
                type="button"
                variant="secondary"
                size="icon-sm"
                aria-label="关闭窗口 系统设置"
                data-testid="mission-control-close-__settings"
                onClick={(e) => {
                  e.stopPropagation();
                  core.setSettingsOpen(false);
                }}
                className="absolute -right-3 -top-3 z-10 size-9 rounded-full border border-border bg-card/95 text-foreground shadow-float hover:bg-destructive hover:text-destructive-foreground"
              >
                <X className="size-4" aria-hidden="true" />
              </Button>
              <div className="pointer-events-none absolute -bottom-11 left-1/2 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full border border-white/20 bg-black/75 px-3.5 py-1.5 text-supporting font-medium text-white shadow-float backdrop-blur-md">
                <AppIcon icon="icon:settings" name="系统设置" size={20} />
                <span>系统设置</span>
              </div>
            </div>
          )}
          </motion.section>
          </motion.div>
          </motion.div>
          </motion.div>

          <AlertDialog open={resetConfirmOpen} onOpenChange={setResetConfirmOpen}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>恢复全部默认偏好？</AlertDialogTitle>
                <AlertDialogDescription>
                  这将重置当前账号的外观主题、壁纸、强调色、程序坞固定项与桌面小组件布局，并同步至服务器。
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>取消</AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  onClick={() => {
                    setResetConfirmOpen(false);
                    void workspace.resetPreferencesToDefault();
                  }}
                >
                  确认恢复默认
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
