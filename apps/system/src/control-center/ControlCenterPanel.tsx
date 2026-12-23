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
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  motionTransitions,
  pickTransition,
  useEffectiveReduceMotion,
} from '@swhi/system-ui';
import { ThemeMenubarEmblemBadge } from '@swhi/system-ui/desktop-themes';
import type { FontScale, ThemeMode } from '@swhi/system-contracts';
import { BUILTIN_THEME_PACKAGES } from '@swhi/system-theme';
import {
  Eye,
  LockAnimatedIcon,
  Monitor,
  MoonAnimatedIcon,
  MousePointer2,
  PanelBottom,
  SettingsAnimatedIcon,
  ShieldCheck,
  SparklesAnimatedIcon,
  SunAnimatedIcon,
} from '@swhi/system-ui/icons';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { useShellPanelDismiss, useShellPanelFocus } from '../desktop/useShellPanelFocus';
import {
  applyThemeBundle,
  isFocusModeActive,
  isReduceTransparencyActive,
  toggleFocusModePreferences,
  toggleReduceTransparencyPreferences,
} from '../settings/appearance-preset';

/**
 * Control Center: genuine workspace preferences (day/night mode, fontScale, quick 5-theme world
 * switcher, one-click Focus Mode, motion/transparency, Dock auto-hide, lock screen).
 */
export const ControlCenterPanel: React.FC = () => {
  const core = useSystemCore();
  const workspace = useWorkspace();
  const open = useSystemSelector((s) => s.activeOverlay === 'control-center');
  const prefs = useWorkspaceSnapshot((s) => s.preferences);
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
          <div className="space-y-3">
            <div>
              <div className="mb-1.5 flex items-center justify-between text-supporting font-semibold text-foreground/80">
                <span>昼夜模式</span>
              </div>
              <SegmentedControl<ThemeMode>
                ariaLabel="昼夜模式"
                fullWidth
                value={prefs.theme}
                onValueChange={(theme) => workspace.updatePreferences((p) => ({ ...p, theme }))}
                options={[
                  { value: 'light', label: '浅色', icon: <SunAnimatedIcon size={14} aria-hidden="true" />, testId: 'cc-theme-light' },
                  { value: 'dark', label: '深色', icon: <MoonAnimatedIcon size={14} aria-hidden="true" />, testId: 'cc-theme-dark' },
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

          {/* Quick 6-Theme Switcher: native macOS 26 default + 5 themed skins */}
          <div>
            <div className="mb-2 text-supporting font-semibold text-foreground/80">系统主题</div>
            <div className="grid grid-cols-6 gap-1.5">
              {BUILTIN_THEME_PACKAGES.map((pkg) => {
                const active = prefs.themeId === pkg.manifest.id;
                const isNative = Boolean(pkg.manifest.world.isNative || pkg.manifest.id === 'default');
                return (
                  <Tooltip key={pkg.manifest.id}>
                    <TooltipTrigger asChild>
                      <motion.button
                        type="button"
                        aria-label={`切换主题：${pkg.manifest.name}`}
                        aria-pressed={active}
                        data-testid={`cc-theme-pack-${pkg.manifest.id}`}
                        whileHover={reduceMotion ? undefined : { scale: 1.06 }}
                        whileTap={reduceMotion ? undefined : { scale: 0.95 }}
                        transition={pickTransition(reduceMotion, SPRING_PRESS)}
                        onClick={() =>
                          workspace.updatePreferences((p) => applyThemeBundle(p, pkg))
                        }
                        className={`touch-target flex h-10 items-center justify-center rounded-lg border border-white/25 shadow-soft outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring ${
                          active ? 'outline-2 outline-primary outline-solid' : ''
                        }`}
                        style={{
                          background: `linear-gradient(135deg, ${pkg.manifest.swatches.primary}, ${pkg.manifest.swatches.secondary})`,
                        }}
                      >
                        {isNative ? (
                          <Monitor size={18} className="text-white" aria-hidden="true" />
                        ) : (
                          <ThemeMenubarEmblemBadge themeId={pkg.manifest.id} enabled size={22} />
                        )}
                      </motion.button>
                    </TooltipTrigger>
                    <TooltipContent>{pkg.manifest.name}</TooltipContent>
                  </Tooltip>
                );
              })}
            </div>
          </div>

          <div className="my-3.5 h-px bg-foreground/[0.08] dark:bg-white/[0.10]" aria-hidden="true" />

          {/* Focus Mode, Theme Cursor, Accessibility & Dock Switches */}
          <div className="space-y-2.5 text-control">
            {prefs.themeId !== 'default' && (
              <>
                <div className="flex items-center justify-between">
                  <label htmlFor="cc-theme-cursor" className="flex cursor-pointer items-center gap-2 font-medium select-none">
                    <MousePointer2 className="size-4 text-foreground/65" />
                    主题自定义指针
                  </label>
                  <Switch
                    id="cc-theme-cursor"
                    aria-label="主题自定义指针"
                    data-testid="cc-theme-cursor-toggle"
                    checked={prefs.immersion.cursorEnabled && !prefs.accessibility.highContrast}
                    disabled={prefs.accessibility.highContrast}
                    onCheckedChange={(cursorEnabled) =>
                      workspace.updatePreferences((p) => ({
                        ...p,
                        immersion: { ...p.immersion, cursorEnabled },
                      }))
                    }
                  />
                </div>
                <div className="flex items-center justify-between">
                  <label htmlFor="cc-focus-mode" className="flex cursor-pointer items-center gap-2 font-medium select-none">
                    <ShieldCheck className="size-4 text-foreground/65" />
                    专注静默模式
                  </label>
                  <Switch
                    id="cc-focus-mode"
                    aria-label="专注静默模式"
                    data-testid="cc-focus-mode-toggle"
                    checked={isFocusModeActive(prefs)}
                    onCheckedChange={(checked) =>
                      workspace.updatePreferences((p) => toggleFocusModePreferences(p, checked))
                    }
                  />
                </div>
              </>
            )}

            <div className="flex items-center justify-between">
              <label htmlFor="cc-reduce-motion" className="flex cursor-pointer items-center gap-2 font-medium select-none">
                <SparklesAnimatedIcon className="size-4 text-foreground/65" />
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
              <SettingsAnimatedIcon size={15} />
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
              <LockAnimatedIcon size={15} />
              锁定屏幕
            </Button>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
};
