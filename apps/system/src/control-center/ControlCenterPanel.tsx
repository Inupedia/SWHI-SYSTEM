import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import {
  AnimatePresence,
  SHELL_ANCHOR_IDS,
  measureShellAnchor,
  motion,
} from '@swhi/system-ui/motion';
import {
  Button,
  REDUCED_OPACITY_TRANSITION,
  SPRING_POPOVER,
  SPRING_PRESS,
  SegmentedControl,
  Switch,
  ToneBadge,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  WALLPAPER_CATALOG,
  getWallpaperPreviewBackground,
  motionTransitions,
  pickTransition,
  useEffectiveReduceMotion,
} from '@swhi/system-ui';
import type { FontScale, ThemeMode } from '@swhi/system-contracts';
import { defaultThemeRegistry } from '@swhi/system-theme';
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
import { useShellPanelDismiss, useShellPanelFocus } from '../desktop/useShellPanelFocus';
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
  const resolvedTheme = useWorkspaceSnapshot((s) => s.resolvedTheme);
  const activePkg = defaultThemeRegistry.get(prefs.themeId);
  const darkOnly =
    activePkg.manifest.constraints.supportedModes.length === 1 &&
    activePkg.manifest.constraints.supportedModes[0] === 'dark';
  const systemReduceMotion = useEffectiveReduceMotion();
  const reduceMotion = systemReduceMotion || prefs.accessibility.reduceMotion;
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

  const closePanel = useCallback(() => core.setOverlay('none'), [core]);
  useShellPanelDismiss(open, panelRef, closePanel);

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
          className="swhi-glass-regular fixed top-9 z-[var(--z-panel)] w-[348px] max-w-[calc(100vw-24px)] rounded-2xl p-4 text-foreground outline-none"
          initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -10, scale: 0.94 }}
          animate={{
            opacity: 1,
            y: 0,
            scale: 1,
            transition: reduceMotion ? REDUCED_OPACITY_TRANSITION : SPRING_POPOVER,
          }}
          exit={
            reduceMotion
              ? { opacity: 0, transition: REDUCED_OPACITY_TRANSITION }
              : { opacity: 0, y: -8, scale: 0.95, transition: motionTransitions.dismiss }
          }
          style={{ right: anchorRight, transformOrigin: 'top right' }}
        >
          {/* Theme & Typography controls (unified floating panel rhythm without redundant nested cards) */}
          <div className="space-y-3">
            <div>
              <div className="mb-1.5 flex items-center justify-between text-supporting font-semibold text-foreground/80">
                <span>外观主题</span>
                {darkOnly && <ToneBadge tone="info">深色专属</ToneBadge>}
              </div>
              <SegmentedControl<ThemeMode>
                ariaLabel="外观主题"
                fullWidth
                value={darkOnly ? 'dark' : prefs.theme}
                onValueChange={(theme) => {
                  if (darkOnly && theme !== 'dark') return;
                  workspace.updatePreferences((p) => ({ ...p, theme }));
                }}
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

          <div className="my-3.5 h-px bg-foreground/[0.08] dark:bg-white/[0.10]" aria-hidden="true" />

          {/* Quick Wallpapers (decoupled from active theme) */}
          <div>
            <div className="mb-2 text-supporting font-semibold text-foreground/80">桌面壁纸</div>
            <div className="grid grid-cols-5 gap-2">
              {WALLPAPER_CATALOG.slice(0, 5).map((wp) => {
                const active = prefs.wallpaperId === wp.id;
                return (
                  <Tooltip key={wp.id}>
                    <TooltipTrigger asChild>
                      <motion.button
                        type="button"
                        aria-label={`切换壁纸：${wp.name}`}
                        aria-pressed={active}
                        data-testid={`cc-wallpaper-${wp.id}`}
                        whileHover={reduceMotion ? undefined : { scale: 1.05 }}
                        whileTap={reduceMotion ? undefined : { scale: 0.96 }}
                        transition={pickTransition(reduceMotion, SPRING_PRESS)}
                        onClick={() =>
                          workspace.updatePreferences((p) => ({
                            ...p,
                            wallpaperId: wp.id,
                          }))
                        }
                        className={`touch-target h-9 rounded-md outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring ${
                          // `outline` keeps a transparent gap on glass; ring-offset would paint an opaque page-color halo
                          active ? 'outline-2 outline-primary outline-solid' : ''
                        }`}
                        style={getWallpaperPreviewBackground(wp, resolvedTheme)}
                      />
                    </TooltipTrigger>
                    <TooltipContent>{wp.name}</TooltipContent>
                  </Tooltip>
                );
              })}
            </div>
          </div>

          <div className="my-3.5 h-px bg-foreground/[0.08] dark:bg-white/[0.10]" aria-hidden="true" />

          {/* Accessibility & Dock Switches */}
          <div className="space-y-2.5 text-control">
            <div className="flex items-center justify-between">
              <label htmlFor="cc-reduce-motion" className="flex cursor-pointer items-center gap-2 font-medium select-none">
                <Sparkles className="size-4 text-foreground/65" />
                减弱动态效果
              </label>
              <Switch
                id="cc-reduce-motion"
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
              <label htmlFor="cc-reduce-transparency" className="flex cursor-pointer items-center gap-2 font-medium select-none">
                <Eye className="size-4 text-foreground/65" />
                降低毛玻璃透明度
              </label>
              <Switch
                id="cc-reduce-transparency"
                aria-label="降低毛玻璃透明度"
                checked={isReduceTransparencyActive(prefs)}
                onCheckedChange={(checked) =>
                  workspace.updatePreferences((p) => toggleReduceTransparencyPreferences(p, checked))
                }
              />
            </div>

            <div className="flex items-center justify-between">
              <label htmlFor="cc-festive-toggle" className="flex cursor-pointer items-center gap-2 font-medium select-none">
                <Sparkles className="size-4 text-foreground/65" />
                节日氛围
              </label>
              <Switch
                id="cc-festive-toggle"
                aria-label="节日氛围"
                data-testid="cc-festive-toggle"
                checked={prefs.festiveOverlay.mode !== 'off'}
                onCheckedChange={(checked) =>
                  workspace.updatePreferences((p) => ({
                    ...p,
                    festiveOverlay: checked
                      ? { mode: 'auto', festivalId: null }
                      : { mode: 'off', festivalId: null },
                  }))
                }
              />
            </div>

            <div className="flex items-center justify-between">
              <label htmlFor="cc-dock-autohide" className="flex cursor-pointer items-center gap-2 font-medium select-none">
                <PanelBottom className="size-4 text-foreground/65" />
                自动隐藏程序坞
              </label>
              <Switch
                id="cc-dock-autohide"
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

          <div className="my-3.5 h-px bg-foreground/[0.08] dark:bg-white/[0.10]" aria-hidden="true" />

          {/* Quick System Actions */}
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="border border-foreground/[0.08] bg-white/65 shadow-[0_1px_2px_rgb(0_0_0/0.05),inset_0_0.5px_0_rgb(255_255_255/0.7)] hover:bg-white/85 dark:border-white/[0.10] dark:bg-white/[0.09] dark:shadow-[inset_0_0.5px_0_rgb(255_255_255/0.08)] dark:hover:bg-white/[0.15]"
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
              className="border border-foreground/[0.08] bg-white/65 shadow-[0_1px_2px_rgb(0_0_0/0.05),inset_0_0.5px_0_rgb(255_255_255/0.7)] hover:bg-white/85 dark:border-white/[0.10] dark:bg-white/[0.09] dark:shadow-[inset_0_0.5px_0_rgb(255_255_255/0.08)] dark:hover:bg-white/[0.15]"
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
