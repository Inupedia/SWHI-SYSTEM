import React, { useEffect, useMemo, useRef } from 'react';
import {
  AnimatePresence,
  EASE_APPLE,
  MOTION_SPRINGS,
  motion,
  pickTransition,
} from '@swhi/system-ui/motion';
import { selectShowDesktopUiAction } from '@swhi/system-core';
import { AppIcon, Button, CloseButton, resolveSurfaceOpener } from '@swhi/system-ui';
import { Eye, LayoutGrid, Minimize2, Settings, X } from '@swhi/system-ui/icons';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { useMissionControl } from './MissionControlContext';

interface DegradedWindowItem {
  id: string;
  kind: 'app' | 'settings';
  appId: string;
  title: string;
  icon: string;
  accentColor?: string;
  minimized: boolean;
  suspended: boolean;
  zIndex: number;
}

/**
 * Real-window Mission Control stage (UX 2.1):
 * - Live mounted WindowFrames & SettingsWindow scale directly into spatial slots via
 *   independent `overviewTransform` (z-612..616) above this blurred backdrop (z-605).
 * - Only minimized or unloaded/suspended windows (which cannot display live frames)
 *   degrade cleanly into the bottom icon tray.
 * - Persisted Core bounds are never mutated; pressing Esc returns every live window
 *   smoothly to its exact original desktop position.
 */
export const MissionControlOverlay: React.FC = () => {
  const core = useSystemCore();
  const missionControl = useMissionControl();
  const open = useSystemSelector((s) => s.activeOverlay === 'mission-control');
  const windows = useSystemSelector((s) => s.windows);
  const catalog = useSystemSelector((s) => s.catalog);
  const transientApps = useSystemSelector((s) => s.transientApps);
  const settingsOpen = useSystemSelector((s) => s.settingsOpen);
  const settingsMinimized = useSystemSelector((s) => s.settingsMinimized);
  const settingsZIndex = useSystemSelector((s) => s.settingsZIndex ?? 0);
  const showDesktopAction = useSystemSelector(selectShowDesktopUiAction);

  const reduceMotion = useWorkspaceSnapshot((s) => s.preferences.accessibility.reduceMotion);
  const reduceTransparency = useWorkspaceSnapshot(
    (s) => s.preferences.accessibility.reduceTransparency || s.preferences.material === 'solid'
  );

  const rootRef = useRef<HTMLDivElement>(null);
  const activatedWindowRef = useRef(false);

  const liveCount = Object.keys(missionControl.transforms).length;

  const degradedItems = useMemo<DegradedWindowItem[]>(() => {
    const list: DegradedWindowItem[] = [];
    for (const win of Object.values(windows)) {
      if (win.mode !== 'minimized' && win.runtimeState !== 'unloaded') continue;
      const granted = catalog[win.appId] ?? transientApps?.[win.appId];
      list.push({
        id: win.id,
        kind: 'app',
        appId: win.appId,
        title: win.title,
        icon: granted?.manifest.icon ?? 'icon:default',
        accentColor: granted?.manifest.accentColor,
        minimized: win.mode === 'minimized',
        suspended: win.runtimeState === 'unloaded',
        zIndex: win.zIndex,
      });
    }
    if (settingsOpen && settingsMinimized) {
      list.push({
        id: '__settings',
        kind: 'settings',
        appId: '__settings',
        title: '系统设置',
        icon: 'icon:settings',
        minimized: true,
        suspended: false,
        zIndex: settingsZIndex,
      });
    }
    return list.sort((a, b) => b.zIndex - a.zIndex);
  }, [windows, catalog, transientApps, settingsOpen, settingsMinimized, settingsZIndex]);

  const totalCount = liveCount + degradedItems.length;

  useEffect(() => {
    if (!open) return;
    activatedWindowRef.current = false;
    const opener = resolveSurfaceOpener(
      rootRef.current,
      '[aria-controls="mission-control-overlay"]'
    );
    const focusTimer = window.setTimeout(() => {
      rootRef.current?.focus({ preventScroll: true });
    }, 20);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'F3') {
        e.preventDefault();
        core.setOverlay('none');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKey);
      if (!activatedWindowRef.current && opener?.isConnected) {
        opener.focus({ preventScroll: true });
      }
    };
  }, [open, core]);

  const restoreDegraded = (item: DegradedWindowItem) => {
    activatedWindowRef.current = true;
    core.setOverlay('none');
    if (item.kind === 'settings') {
      core.focusSettings();
      return;
    }
    if (item.minimized) {
      core.restoreWindow(item.id);
    } else {
      core.focusWindow(item.id);
    }
  };

  const closeDegraded = (e: React.MouseEvent, item: DegradedWindowItem) => {
    e.stopPropagation();
    if (item.kind === 'settings') {
      core.setSettingsOpen(false);
      return;
    }
    window.dispatchEvent(
      new CustomEvent('swhi-window-action', { detail: { id: item.id, action: 'close' } })
    );
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="mission-control-root"
          ref={rootRef}
          id="mission-control-overlay"
          role="dialog"
          aria-modal="false"
          aria-label="调度中心"
          tabIndex={-1}
          data-testid="mission-control-overlay"
          data-live-window-count={String(liveCount)}
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{
            opacity: 1,
            pointerEvents: 'none',
            transition: { duration: reduceMotion ? 0.01 : 0.22 },
          }}
          className="pointer-events-none fixed inset-0 z-[var(--z-mission-control)] flex flex-col justify-between overflow-hidden text-white outline-none"
        >
          {/* Layer 1: Desktop overview backdrop (live WindowFrames float above at z-612..616) */}
          <motion.div
            aria-hidden="true"
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0 }}
            transition={pickTransition(reduceMotion, { duration: 0.24, ease: EASE_APPLE })}
            onClick={() => core.setOverlay('none')}
            className="pointer-events-auto absolute inset-0"
            style={{
              background: reduceTransparency ? 'rgba(10, 14, 24, 0.88)' : 'rgba(10, 14, 24, 0.56)',
              WebkitBackdropFilter: reduceTransparency ? 'none' : 'blur(10px)',
              backdropFilter: reduceTransparency ? 'none' : 'blur(10px)',
              willChange: 'opacity',
            }}
          />

          {/* Top Floating Header (sits above live scaled windows at z-618) */}
          <motion.div
            initial={reduceMotion ? false : { opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? undefined : { opacity: 0, y: -8 }}
            transition={pickTransition(reduceMotion, MOTION_SPRINGS.missionControl)}
            className="pointer-events-auto fixed left-0 right-0 top-0 z-[var(--z-mission-hud)] mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-6 pt-10"
          >
            <div className="flex items-center gap-3">
              <div className="flex size-8 items-center justify-center rounded-xl bg-white/14">
                <LayoutGrid className="size-4 text-white" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-section-title font-semibold text-white">调度中心</h2>
                <p className="text-caption text-white/75">
                  {liveCount} 个实时窗口{degradedItems.length > 0 ? ` · ${degradedItems.length} 个已最小化/挂起` : ''} · 点击窗口直接切换，按 Esc 返回
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {totalCount > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  data-testid="mission-control-show-desktop"
                  disabled={showDesktopAction === 'disabled'}
                  onClick={() => {
                    core.toggleShowDesktop();
                    core.setOverlay('none');
                  }}
                >
                  {showDesktopAction === 'restore' ? (
                    <Eye className="size-3.5" aria-hidden="true" />
                  ) : (
                    <Minimize2 className="size-3.5" aria-hidden="true" />
                  )}
                  {showDesktopAction === 'restore' ? '恢复桌面窗口' : '显示桌面'}
                </Button>
              )}
              <CloseButton
                size="sm"
                tone="on-dark"
                aria-label="关闭调度中心"
                onClick={() => core.setOverlay('none')}
              />
            </div>
          </motion.div>

          {/* Empty state only when zero windows exist anywhere */}
          {totalCount === 0 && (
            <motion.div
              data-testid="mission-control-empty"
              initial={reduceMotion ? false : { opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={reduceMotion ? undefined : { opacity: 0, scale: 0.96 }}
              transition={pickTransition(reduceMotion, MOTION_SPRINGS.missionControl)}
              className="pointer-events-auto relative z-20 flex flex-1 flex-col items-center justify-center px-6 text-center text-white/80"
            >
              <div className="flex size-16 items-center justify-center rounded-2xl bg-white/10">
                <LayoutGrid className="size-8 text-white/60" aria-hidden="true" />
              </div>
              <p className="mt-4 text-section-title font-medium text-white">当前没有已打开的窗口</p>
              <p className="mt-1.5 text-supporting text-white/65">
                可以从启动台打开业务应用，或进入系统设置调整工作空间偏好。
              </p>
              <div className="mt-5 flex items-center gap-2">
                <Button type="button" size="sm" onClick={() => core.setOverlay('launchpad')}>
                  打开启动台
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    core.setOverlay('none');
                    core.setSettingsOpen(true);
                  }}
                >
                  <Settings className="size-3.5" aria-hidden="true" />
                  系统设置
                </Button>
              </div>
            </motion.div>
          )}

          {/* Bottom Degraded Tray for Minimized / Suspended Windows (sits above live windows at z-618) */}
          {degradedItems.length > 0 ? (
            <motion.div
              initial={reduceMotion ? false : { opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? undefined : { opacity: 0, y: 14 }}
              transition={pickTransition(reduceMotion, MOTION_SPRINGS.missionControl)}
              data-testid="mission-control-minimized-tray"
              className="pointer-events-auto fixed bottom-24 left-1/2 z-[var(--z-mission-hud)] flex max-w-[92vw] -translate-x-1/2 items-center gap-3 overflow-x-auto rounded-xl border border-white/18 bg-black/65 px-4 py-3 shadow-float backdrop-blur-xl"
            >
              <span className="shrink-0 text-caption font-medium text-white/70">已最小化 / 挂起</span>
              <div className="h-6 w-px shrink-0 bg-white/15" aria-hidden="true" />
              {degradedItems.map((item) => (
                <div
                  key={item.id}
                  data-mission-card="true"
                  data-testid={`mission-control-card-${item.appId}`}
                  className="group relative flex shrink-0 items-center gap-2.5 rounded-xl border border-white/15 bg-white/10 pr-2 transition-colors hover:bg-white/18"
                >
                  <button
                    type="button"
                    aria-label={`切换到窗口 ${item.title}`}
                    onClick={() => restoreDegraded(item)}
                    className="flex items-center gap-2.5 rounded-xl py-2 pl-2.5 pr-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <AppIcon
                      icon={item.icon}
                      name={item.title}
                      size={30}
                      accentColor={item.accentColor}
                    />
                    <div className="max-w-[140px]">
                      <div className="truncate text-supporting font-medium text-white">
                        {item.title}
                      </div>
                      <div className="text-caption text-white/65">
                        {item.suspended ? '已挂起' : '已最小化'}
                      </div>
                    </div>
                  </button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`关闭窗口 ${item.title}`}
                    tooltip={`关闭 ${item.title}`}
                    data-testid={`mission-control-close-${item.appId}`}
                    onClick={(e) => closeDegraded(e, item)}
                    className="ml-1 rounded-full text-white/75 hover:bg-destructive hover:text-destructive-foreground"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </Button>
                </div>
              ))}
            </motion.div>
          ) : (
            <div className="h-4" aria-hidden="true" />
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
};
