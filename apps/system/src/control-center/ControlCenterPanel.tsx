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
  SegmentedControl,
  Switch,
  WALLPAPER_CATALOG,
} from '@swhi/system-ui';
import type { FontScale, ThemeMode } from '@swhi/system-contracts';
import {
  Eye,
  Lock,
  Monitor,
  Moon,
  PanelBottom,
  Settings,
  Sparkles,
  Sun,
} from '@swhi/system-ui/icons';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { useShellPanelFocus } from '../desktop/useShellPanelFocus';
import {
  isReduceTransparencyActive,
  toggleReduceTransparencyPreferences,
} from '../settings/appearance-preset';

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
    const place = () => {
      const anchor = measureShellAnchor(SHELL_ANCHOR_IDS.menubarControlCenter);
      if (!anchor) {
        setAnchorRight(12);
        return;
      }
      const panelWidth = Math.min(348, window.innerWidth - 24);
      const idealRight = Math.round(window.innerWidth - (anchor.x + anchor.width));
      const maxRight = Math.max(12, window.innerWidth - panelWidth - 12);
      setAnchorRight(Math.min(maxRight, Math.max(12, idealRight)));
    };
    place();
    // Keep the panel pinned under its menubar trigger when the viewport changes
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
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
          className="swhi-glass-regular fixed top-9 z-[680] w-[348px] max-w-[calc(100vw-24px)] rounded-3xl p-4 text-foreground outline-none"
          initial={prefs.accessibility.reduceMotion ? false : { opacity: 0, y: -10, scale: 0.92 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={prefs.accessibility.reduceMotion ? undefined : { opacity: 0, y: -8, scale: 0.94 }}
          transition={pickTransition(prefs.accessibility.reduceMotion, SPRING_POPOVER)}
          style={{ right: anchorRight, transformOrigin: 'top right' }}
        >
          {/* Theme & Typography controls (unified floating panel rhythm without redundant nested cards) */}
          <div className="space-y-3">
            <div>
              <div className="mb-1.5 text-supporting font-semibold text-foreground/80">外观主题</div>
              <SegmentedControl<ThemeMode>
                ariaLabel="外观主题"
                fullWidth
                value={prefs.theme}
                onValueChange={(theme) => workspace.updatePreferences((p) => ({ ...p, theme }))}
                options={[
                  { value: 'light', label: '浅色', icon: <Sun size={14} aria-hidden="true" />, testId: 'cc-theme-light' },
                  { value: 'dark', label: '深色', icon: <Moon size={14} aria-hidden="true" />, testId: 'cc-theme-dark' },
                  { value: 'system', label: '系统', icon: <Monitor size={14} aria-hidden="true" />, testId: 'cc-theme-system' },
                ]}
              />
            </div>

            <div>
              <div className="mb-1.5 text-supporting font-semibold text-foreground/80">字体大小</div>
              <SegmentedControl<FontScale>
                ariaLabel="字体大小"
                fullWidth
                value={prefs.fontScale}
                onValueChange={(fontScale) => workspace.updatePreferences((p) => ({ ...p, fontScale }))}
                options={[
                  { value: 'compact', label: '紧凑', testId: 'cc-font-scale-compact' },
                  { value: 'default', label: '标准', testId: 'cc-font-scale-default' },
                  { value: 'large', label: '大号', testId: 'cc-font-scale-large' },
                ]}
              />
            </div>
          </div>

          <div className="my-3.5 h-px bg-foreground/10" aria-hidden="true" />

          {/* Quick Wallpapers (decoupled from active theme) */}
          <div>
            <div className="mb-2 text-supporting font-semibold text-foreground/80">桌面壁纸</div>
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
                    className={`touch-target h-9 rounded-lg outline-offset-2 transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-ring ${
                      // `outline` keeps a transparent gap on glass; ring-offset would paint an opaque page-color halo
                      active ? 'outline-2 outline-primary outline-solid' : ''
                    }`}
                    style={{ background: wp.previewGradient }}
                  />
                );
              })}
            </div>
          </div>

          <div className="my-3.5 h-px bg-foreground/10" aria-hidden="true" />

          {/* Accessibility & Dock Switches */}
          <div className="space-y-2.5 text-control">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 font-medium">
                <Sparkles className="size-4 text-foreground/65" />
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
                <Eye className="size-4 text-foreground/65" />
                降低毛玻璃透明度
              </span>
              <Switch
                aria-label="降低毛玻璃透明度"
                checked={isReduceTransparencyActive(prefs)}
                onCheckedChange={(checked) =>
                  workspace.updatePreferences((p) => toggleReduceTransparencyPreferences(p, checked))
                }
              />
            </div>

            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 font-medium">
                <PanelBottom className="size-4 text-foreground/65" />
                自动隐藏程序坞
              </span>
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

          <div className="my-3.5 h-px bg-foreground/10" aria-hidden="true" />

          {/* Quick System Actions */}
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="border border-foreground/8 bg-card/65 hover:bg-card/90 dark:bg-white/8 dark:hover:bg-white/14"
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
              className="border border-foreground/8 bg-card/65 hover:bg-card/90 dark:bg-white/8 dark:hover:bg-white/14"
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
