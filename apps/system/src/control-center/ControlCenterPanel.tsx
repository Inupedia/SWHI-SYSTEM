import React, { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from '@swhi/system-ui/motion';
import { Switch, WALLPAPER_CATALOG } from '@swhi/system-ui';
import { Eye, Lock, Monitor, Moon, Settings, Sparkles, Sun } from '@swhi/system-ui/icons';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { SPRING_POPOVER, pickTransition } from '../motion/tokens';

/**
 * Real Control Center: strictly genuine workspace preferences (theme, motion, transparency,
 * Dock toggles, quick wallpaper, lock screen). Zero fake Wi-Fi/Bluetooth/Battery/AirDrop.
 */
export const ControlCenterPanel: React.FC = () => {
  const core = useSystemCore();
  const workspace = useWorkspace();
  const open = useSystemSelector((s) => s.activeOverlay === 'control-center');
  const prefs = useWorkspaceSnapshot((s) => s.preferences);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        core.setOverlay('none');
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') core.setOverlay('none');
    };
    const t = window.setTimeout(() => document.addEventListener('mousedown', onDown), 0);
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, core]);

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          ref={panelRef}
          role="dialog"
          aria-label="控制中心"
          data-testid="control-center-panel"
          initial={prefs.accessibility.reduceMotion ? false : { opacity: 0, y: -10, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={prefs.accessibility.reduceMotion ? undefined : { opacity: 0, y: -8, scale: 0.95 }}
          transition={pickTransition(prefs.accessibility.reduceMotion, SPRING_POPOVER)}
          className="swhi-glass-strong fixed right-3 top-9 z-[680] w-[340px] max-w-[calc(100vw-24px)] rounded-3xl p-3.5 text-foreground"
          style={{ transformOrigin: 'top right', willChange: 'transform, opacity' }}
        >
          {/* Theme selector tiles */}
          <div className="rounded-2xl bg-secondary/60 p-2.5">
            <div className="mb-2 text-xs font-semibold text-muted-foreground">外观主题</div>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'light', label: '浅色', Icon: Sun },
                  { id: 'dark', label: '深色', Icon: Moon },
                  { id: 'system', label: '跟随系统', Icon: Monitor },
                ] as const
              ).map(({ id, label, Icon }) => {
                const active = prefs.theme === id;
                return (
                  <button
                    key={id}
                    type="button"
                    data-testid={`cc-theme-${id}`}
                    onClick={() => workspace.updatePreferences((p) => ({ ...p, theme: id }))}
                    className={`flex flex-col items-center gap-1 rounded-xl py-2 text-xs font-medium transition-colors ${
                      active
                        ? 'bg-primary text-primary-foreground shadow-sm'
                        : 'hover:bg-background/60'
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Font Scale selector */}
          <div className="mt-2.5 rounded-2xl bg-secondary/60 p-2.5">
            <div className="mb-2 text-xs font-semibold text-muted-foreground">全局字体大小</div>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'compact', label: '紧凑' },
                  { id: 'default', label: '标准' },
                  { id: 'large', label: '大号' },
                ] as const
              ).map(({ id, label }) => {
                const active = prefs.fontScale === id;
                return (
                  <button
                    key={id}
                    type="button"
                    data-testid={`cc-font-scale-${id}`}
                    onClick={() => workspace.updatePreferences((p) => ({ ...p, fontScale: id }))}
                    className={`rounded-xl py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? 'bg-primary text-primary-foreground shadow-sm'
                        : 'hover:bg-background/60'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick Wallpapers */}
          <div className="mt-2.5 rounded-2xl bg-secondary/60 p-2.5">
            <div className="mb-2 text-xs font-semibold text-muted-foreground">快捷壁纸</div>
            <div className="grid grid-cols-5 gap-2">
              {WALLPAPER_CATALOG.map((wp) => {
                const active = prefs.wallpaperId === wp.id;
                return (
                  <button
                    key={wp.id}
                    type="button"
                    title={wp.name}
                    aria-label={`切换壁纸：${wp.name}`}
                    data-testid={`cc-wallpaper-${wp.id}`}
                    onClick={() =>
                      workspace.updatePreferences((p) => ({ ...p, wallpaperId: wp.id }))
                    }
                    className={`h-9 rounded-lg transition-transform hover:scale-105 ${
                      active ? 'ring-2 ring-primary ring-offset-2 ring-offset-background' : ''
                    }`}
                    style={{ background: wp.previewGradient }}
                  />
                );
              })}
            </div>
          </div>

          {/* Real Accessibility & Dock Switches */}
          <div className="mt-2.5 space-y-2 rounded-2xl bg-secondary/60 p-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 font-medium">
                <Sparkles className="h-3.5 w-3.5 text-muted-foreground" />
                减弱动态效果
              </span>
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
            </div>

            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 font-medium">
                <Eye className="h-3.5 w-3.5 text-muted-foreground" />
                降低毛玻璃透明度
              </span>
              <Switch
                aria-label="降低毛玻璃透明度"
                checked={prefs.accessibility.reduceTransparency}
                onCheckedChange={(checked) =>
                  workspace.updatePreferences((p) => ({
                    ...p,
                    accessibility: { ...p.accessibility, reduceTransparency: checked },
                  }))
                }
              />
            </div>

            <div className="flex items-center justify-between">
              <span className="font-medium">自动隐藏程序坞</span>
              <Switch
                aria-label="自动隐藏程序坞"
                checked={prefs.dock.autoHide}
                onCheckedChange={(checked) =>
                  workspace.updatePreferences((p) => ({
                    ...p,
                    dock: { ...p.dock, autoHide: checked },
                  }))
                }
              />
            </div>
          </div>

          {/* Quick System Actions */}
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                core.setOverlay('none');
                core.setSettingsOpen(true);
              }}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-secondary/70 py-2 text-xs font-medium hover:bg-secondary"
            >
              <Settings className="h-3.5 w-3.5" />
              全部设置
            </button>
            <button
              type="button"
              onClick={() => {
                core.setOverlay('none');
                void workspace.lock();
              }}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-secondary/70 py-2 text-xs font-medium hover:bg-secondary"
            >
              <Lock className="h-3.5 w-3.5" />
              锁定屏幕
            </button>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
};
