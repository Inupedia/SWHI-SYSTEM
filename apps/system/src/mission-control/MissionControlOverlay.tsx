import React, { useEffect, useMemo, useRef } from 'react';
import {
  AnimatePresence,
  EASE_APPLE,
  MOTION_SPRINGS,
  motion,
  pickTransition,
} from '@swhi/system-ui/motion';
import { selectIsSettingsFrontmost } from '@swhi/system-core';
import { AppIcon, Button, CloseButton, ScrollArea, resolveSurfaceOpener } from '@swhi/system-ui';
import { LayoutGrid, Minimize2, Settings, X } from '@swhi/system-ui/icons';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { useModalFocusTrap } from '../desktop/useModalFocusTrap';

interface OverviewWindowItem {
  id: string;
  kind: 'app' | 'settings';
  appId: string;
  title: string;
  subtitle: string;
  icon: string;
  accentColor?: string;
  focused: boolean;
  minimized: boolean;
  dirty: boolean;
  suspended: boolean;
  zIndex: number;
}

export const MissionControlOverlay: React.FC = () => {
  const core = useSystemCore();
  const open = useSystemSelector((s) => s.activeOverlay === 'mission-control');
  const windows = useSystemSelector((s) => s.windows);
  const catalog = useSystemSelector((s) => s.catalog);
  const transientApps = useSystemSelector((s) => s.transientApps);
  const focusedWindowId = useSystemSelector((s) => s.focusedWindowId);
  const settingsOpen = useSystemSelector((s) => s.settingsOpen);
  const settingsMinimized = useSystemSelector((s) => s.settingsMinimized);
  const settingsZIndex = useSystemSelector((s) => s.settingsZIndex ?? 0);
  const settingsFrontmost = useSystemSelector(selectIsSettingsFrontmost);

  const reduceMotion = useWorkspaceSnapshot((s) => s.preferences.accessibility.reduceMotion);
  const reduceTransparency = useWorkspaceSnapshot(
    (s) => s.preferences.accessibility.reduceTransparency || s.preferences.material === 'solid'
  );

  const rootRef = useRef<HTMLDivElement>(null);
  const selectedWindowRef = useRef(false);
  useModalFocusTrap(open, rootRef);

  const items = useMemo<OverviewWindowItem[]>(() => {
    const list: OverviewWindowItem[] = Object.values(windows).map((win) => {
      const granted = catalog[win.appId] ?? transientApps?.[win.appId];
      return {
        id: win.id,
        kind: 'app',
        appId: win.appId,
        title: win.title,
        subtitle: granted?.manifest.name ?? win.appId,
        icon: granted?.manifest.icon ?? 'icon:default',
        accentColor: granted?.manifest.accentColor,
        focused: focusedWindowId === win.id && win.mode !== 'minimized',
        minimized: win.mode === 'minimized',
        dirty: win.dirty,
        suspended: win.runtimeState === 'unloaded',
        zIndex: win.zIndex,
      };
    });

    if (settingsOpen) {
      list.push({
        id: '__settings',
        kind: 'settings',
        appId: '__settings',
        title: '系统设置',
        subtitle: '外观、程序坞与账户配置',
        icon: 'icon:settings',
        focused: settingsFrontmost && !settingsMinimized,
        minimized: settingsMinimized,
        dirty: false,
        suspended: false,
        zIndex: settingsZIndex,
      });
    }

    return list.sort((a, b) => b.zIndex - a.zIndex);
  }, [
    windows,
    catalog,
    transientApps,
    focusedWindowId,
    settingsOpen,
    settingsMinimized,
    settingsZIndex,
    settingsFrontmost,
  ]);

  useEffect(() => {
    if (!open) return;
    selectedWindowRef.current = false;
    const opener = resolveSurfaceOpener(rootRef.current, '[aria-controls="mission-control-overlay"]');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'F3') {
        e.preventDefault();
        core.setOverlay('none');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (!selectedWindowRef.current && opener?.isConnected) {
        opener.focus({ preventScroll: true });
      }
    };
  }, [open, core]);

  const activateItem = (item: OverviewWindowItem) => {
    selectedWindowRef.current = true;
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

  const closeItem = (e: React.MouseEvent, item: OverviewWindowItem) => {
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
          aria-modal="true"
          aria-label="调度中心"
          tabIndex={-1}
          data-testid="mission-control-overlay"
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 1, pointerEvents: 'none', transition: { duration: reduceMotion ? 0.01 : 0.24 } }}
          className="fixed inset-0 z-[605] flex flex-col overflow-hidden text-white"
        >
          {/* Backdrop */}
          <motion.div
            aria-hidden="true"
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0 }}
            transition={pickTransition(reduceMotion, { duration: 0.24, ease: EASE_APPLE })}
            onClick={() => core.setOverlay('none')}
            className="absolute inset-0"
            style={{
              background: reduceTransparency ? 'rgba(10, 14, 24, 0.9)' : 'rgba(10, 14, 24, 0.56)',
              WebkitBackdropFilter: reduceTransparency ? 'none' : 'blur(28px) saturate(160%)',
              backdropFilter: reduceTransparency ? 'none' : 'blur(28px) saturate(160%)',
            }}
          />

          {/* Content stage */}
          <motion.div
            initial={reduceMotion ? false : { opacity: 0, scale: 1.04 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0, scale: 1.03 }}
            transition={pickTransition(reduceMotion, MOTION_SPRINGS.missionControl)}
            onClick={(e) => {
              const target = e.target instanceof Element ? e.target : null;
              if (!target?.closest('button, [data-mission-card="true"]')) {
                core.setOverlay('none');
              }
            }}
            className="relative z-10 flex h-full w-full flex-col px-6 pb-24 pt-12"
          >
            {/* Header bar */}
            <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 pb-6">
              <div className="flex items-center gap-3">
                <div className="flex size-9 items-center justify-center rounded-xl bg-white/12">
                  <LayoutGrid className="size-4 text-white" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-section-title font-semibold text-white">调度中心</h2>
                  <p className="text-caption text-white/70">
                    共 {items.length} 个活动窗口 · 点击卡片切换或恢复，按 Esc 返回桌面
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {items.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    data-testid="mission-control-show-desktop"
                    onClick={() => {
                      core.minimizeAllWindows();
                      if (settingsOpen && !settingsMinimized) core.setSettingsMinimized(true);
                      core.setOverlay('none');
                    }}
                  >
                    <Minimize2 className="size-3.5" aria-hidden="true" />
                    显示桌面
                  </Button>
                )}
                <CloseButton
                  size="sm"
                  tone="on-dark"
                  aria-label="关闭调度中心"
                  onClick={() => core.setOverlay('none')}
                />
              </div>
            </div>

            <ScrollArea className="mx-auto min-h-0 w-full max-w-6xl flex-1">
              {items.length === 0 ? (
                <div
                  data-testid="mission-control-empty"
                  className="flex flex-col items-center justify-center py-20 text-center text-white/80"
                >
                  <div className="flex size-16 items-center justify-center rounded-2xl bg-white/10">
                    <LayoutGrid className="size-8 text-white/60" aria-hidden="true" />
                  </div>
                  <p className="mt-4 text-section-title font-medium text-white">当前没有已打开的窗口</p>
                  <p className="mt-1.5 text-supporting text-white/65">
                    可以从启动台打开业务应用，或进入系统设置调整工作空间偏好。
                  </p>
                  <div className="mt-5 flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => core.setOverlay('launchpad')}
                    >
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
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-5 p-2 sm:grid-cols-2 lg:grid-cols-3">
                  <AnimatePresence initial={false}>
                    {items.map((item, idx) => (
                      <motion.div
                        key={item.id}
                        layout={reduceMotion ? false : 'position'}
                        data-mission-card="true"
                        data-testid={`mission-control-card-${item.appId}`}
                        initial={reduceMotion ? false : { opacity: 0, scale: 0.88, y: 18 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={reduceMotion ? undefined : { opacity: 0, scale: 0.86 }}
                        whileHover={reduceMotion ? undefined : { scale: 1.025, y: -3 }}
                        transition={pickTransition(reduceMotion, {
                          ...MOTION_SPRINGS.missionControl,
                          delay: Math.min(idx * 0.03, 0.18),
                        })}
                        className={`group relative flex flex-col overflow-hidden rounded-2xl border bg-card/90 text-foreground shadow-float backdrop-blur-xl transition-colors ${
                          item.focused
                            ? 'border-primary ring-2 ring-primary/60'
                            : 'border-white/20 hover:border-white/45'
                        }`}
                      >
                        <button
                          type="button"
                          aria-label={`切换到窗口 ${item.title}`}
                          onClick={() => activateItem(item)}
                          className="flex flex-1 flex-col text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {/* Miniature macOS titlebar preview */}
                          <div className="flex h-9 items-center justify-between border-b border-border bg-secondary/60 px-3">
                            <div className="flex items-center gap-1.5" aria-hidden="true">
                              <span className="size-2.5 rounded-full bg-destructive/75" />
                              <span className="size-2.5 rounded-full bg-warning/75" />
                              <span className="size-2.5 rounded-full bg-success/75" />
                            </div>
                            <span className="max-w-[65%] truncate text-caption font-semibold text-foreground">
                              {item.dirty ? '● ' : ''}
                              {item.title}
                            </span>
                            <span className="w-8" aria-hidden="true" />
                          </div>

                          {/* Miniature window stage */}
                          <div className="flex min-h-[144px] flex-1 flex-col items-center justify-center gap-2.5 p-5">
                            <AppIcon
                              icon={item.icon}
                              name={item.title}
                              size={52}
                              accentColor={item.accentColor}
                            />
                            <div className="max-w-full truncate text-control font-semibold text-foreground">
                              {item.title}
                            </div>
                            <div className="flex flex-wrap items-center justify-center gap-1.5">
                              <span className="rounded-full bg-secondary px-2 py-0.5 text-caption text-muted-foreground">
                                {item.subtitle}
                              </span>
                              {item.focused && (
                                <span className="rounded-full bg-primary/15 px-2 py-0.5 text-caption font-medium text-primary">
                                  当前聚焦
                                </span>
                              )}
                              {item.minimized && (
                                <span className="rounded-full bg-warning-soft px-2 py-0.5 text-caption font-medium text-warning">
                                  已最小化
                                </span>
                              )}
                              {item.suspended && (
                                <span className="rounded-full bg-warning-soft px-2 py-0.5 text-caption font-medium text-warning">
                                  已挂起
                                </span>
                              )}
                            </div>
                          </div>
                        </button>

                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          aria-label={`关闭窗口 ${item.title}`}
                          data-testid={`mission-control-close-${item.appId}`}
                          onClick={(e) => closeItem(e, item)}
                          className="absolute right-2 top-1.5 size-6 rounded-full text-muted-foreground opacity-80 hover:bg-destructive hover:text-destructive-foreground group-hover:opacity-100"
                        >
                          <X className="size-3.5" aria-hidden="true" />
                        </Button>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>
              )}
            </ScrollArea>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
