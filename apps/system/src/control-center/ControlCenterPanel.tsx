import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  AnimatePresence,
  SHELL_ANCHOR_IDS,
  SPRING_POPOVER,
  measureShellAnchor,
  motion,
  pickTransition,
} from '@swhi/system-ui/motion';
import {
  Button,
  Switch,
  Tabs,
  TabsList,
  TabsTrigger,
  WALLPAPER_CATALOG,
} from '@swhi/system-ui';
import type { FontScale, ThemeMode } from '@swhi/system-contracts';
import { Eye, Lock, Monitor, Moon, Settings, Sparkles, Sun } from '@swhi/system-ui/icons';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { useShellPanelFocus } from '../desktop/useShellPanelFocus';

/**
 * Real Control Center: strictly genuine workspace preferences (theme, fontScale, motion,
 * transparency, Dock auto-hide, quick wallpaper, lock screen).
 */
export const ControlCenterPanel: React.FC = () => {
  const core = useSystemCore();
  const workspace = useWorkspace();
  const open = useSystemSelector((s) => s.activeOverlay === 'control-center');
  const prefs = useWorkspaceSnapshot((s) => s.preferences);
  const panelRef = useRef<HTMLDivElement>(null);
  const [anchorRight, setAnchorRight] = useState(12);
  useShellPanelFocus(open, panelRef);

  useLayoutEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const anchor = measureShellAnchor(SHELL_ANCHOR_IDS.menubarControlCenter);
    if (!anchor) {
      setAnchorRight(12);
      return;
    }
    const panelWidth = Math.min(348, window.innerWidth - 24);
    const idealRight = Math.round(window.innerWidth - (anchor.x + anchor.width));
    const maxRight = Math.max(12, window.innerWidth - panelWidth - 12);
    setAnchorRight(Math.min(maxRight, Math.max(12, idealRight)));
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest('[data-overlay-trigger]')) return;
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
          id="control-center-panel"
          role="dialog"
          aria-modal="false"
          aria-label="控制中心"
          tabIndex={-1}
          data-testid="control-center-panel"
          className="swhi-glass-strong fixed top-9 z-[680] w-[348px] max-w-[calc(100vw-24px)] rounded-3xl p-3.5 text-foreground outline-none"
          initial={prefs.accessibility.reduceMotion ? false : { opacity: 0, y: -10, scale: 0.92 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={prefs.accessibility.reduceMotion ? undefined : { opacity: 0, y: -8, scale: 0.94 }}
          transition={pickTransition(prefs.accessibility.reduceMotion, SPRING_POPOVER)}
          style={{ right: anchorRight, transformOrigin: 'top right' }}
        >
          {/* Theme selector */}
          <div className="rounded-2xl bg-secondary/55 p-2.5">
            <div className="mb-2 text-supporting font-semibold text-muted-foreground">外观主题</div>
            <Tabs
              value={prefs.theme}
              onValueChange={(v) =>
                workspace.updatePreferences((p) => ({ ...p, theme: v as ThemeMode }))
              }
            >
              <TabsList size="sm" className="grid w-full grid-cols-3" aria-label="外观主题">
                <TabsTrigger value="light" data-testid="cc-theme-light" className="gap-1.5">
                  <Sun size={14} aria-hidden="true" />
                  浅色
                </TabsTrigger>
                <TabsTrigger value="dark" data-testid="cc-theme-dark" className="gap-1.5">
                  <Moon size={14} aria-hidden="true" />
                  深色
                </TabsTrigger>
                <TabsTrigger value="system" data-testid="cc-theme-system" className="gap-1.5">
                  <Monitor size={14} aria-hidden="true" />
                  系统
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          {/* Font Scale selector */}
          <div className="mt-2.5 rounded-2xl bg-secondary/55 p-2.5">
            <div className="mb-2 text-supporting font-semibold text-muted-foreground">字体大小</div>
            <Tabs
              value={prefs.fontScale}
              onValueChange={(v) =>
                workspace.updatePreferences((p) => ({ ...p, fontScale: v as FontScale }))
              }
            >
              <TabsList size="sm" className="grid w-full grid-cols-3" aria-label="字体大小">
                <TabsTrigger value="compact" data-testid="cc-font-scale-compact">
                  紧凑
                </TabsTrigger>
                <TabsTrigger value="default" data-testid="cc-font-scale-default">
                  标准
                </TabsTrigger>
                <TabsTrigger value="large" data-testid="cc-font-scale-large">
                  大号
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          {/* Quick Wallpapers (decoupled from active theme) */}
          <div className="mt-2.5 rounded-2xl bg-secondary/55 p-2.5">
            <div className="mb-2 text-supporting font-semibold text-muted-foreground">桌面壁纸</div>
            <div className="grid grid-cols-5 gap-2">
              {WALLPAPER_CATALOG.slice(0, 5).map((wp) => {
                const active = prefs.wallpaperId === wp.id;
                return (
                  <button
                    key={wp.id}
                    type="button"
                    title={wp.name}
                    aria-label={`切换壁纸：${wp.name}`}
                    aria-pressed={active}
                    data-testid={`cc-wallpaper-${wp.id}`}
                    onClick={() =>
                      workspace.updatePreferences((p) => ({
                        ...p,
                        wallpaperId: wp.id,
                      }))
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

          {/* Accessibility & Dock Switches */}
          <div className="mt-2.5 space-y-2.5 rounded-2xl bg-secondary/55 p-3 text-control">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 font-medium">
                <Sparkles className="size-4 text-muted-foreground" />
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
                <Eye className="size-4 text-muted-foreground" />
                降低毛玻璃透明度
              </span>
              <Switch
                aria-label="降低毛玻璃透明度"
                checked={prefs.accessibility.reduceTransparency || prefs.material === 'solid'}
                onCheckedChange={(checked) =>
                  workspace.updatePreferences((p) => ({
                    ...p,
                    material: checked ? 'solid' : p.material === 'solid' ? 'liquid-glass' : p.material,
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
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                core.setOverlay('none');
                core.setSettingsOpen(true);
              }}
            >
              <Settings size={15} />
              系统设置
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                core.setOverlay('none');
                void workspace.lock();
              }}
            >
              <Lock size={15} />
              锁定屏幕
            </Button>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
};
