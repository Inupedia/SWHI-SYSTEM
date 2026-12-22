import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AnimatePresence,
  EASE_APPLE,
  MOTION_SPRINGS,
  SPRING_POPOVER,
  motion,
  pickTransition,
} from '@swhi/system-ui/motion';
import { AppIcon } from '@swhi/system-ui';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspaceSnapshot } from '../bindings/useWorkspace';

interface SwitcherItem {
  id: string;
  kind: 'app' | 'settings';
  appId: string;
  title: string;
  icon: string;
  accentColor?: string;
  minimized: boolean;
  zIndex: number;
}

/**
 * macOS-style App Switcher HUD (UX 2.1):
 * - Web-safe primary shortcut: `Alt+\`` (Alt+Backquote) / `Alt+Shift+\`` (never hijacked by Windows/macOS OS)
 * - Secondary shortcut: `Alt+Tab` when delivered to browser
 * - Direct UI entry: MenuBar `窗口 → 应用切换器` & Spotlight command via `swhi-open-app-switcher` event
 */
export const AppSwitcherOverlay: React.FC = () => {
  const core = useSystemCore();
  const windows = useSystemSelector((s) => s.windows);
  const catalog = useSystemSelector((s) => s.catalog);
  const transientApps = useSystemSelector((s) => s.transientApps);
  const settingsOpen = useSystemSelector((s) => s.settingsOpen);
  const settingsMinimized = useSystemSelector((s) => s.settingsMinimized);
  const settingsZIndex = useSystemSelector((s) => s.settingsZIndex ?? 0);
  const activeOverlay = useSystemSelector((s) => s.activeOverlay);
  const locked = useWorkspaceSnapshot((s) => s.session?.status === 'locked');
  const reduceMotion = useWorkspaceSnapshot((s) => s.preferences.accessibility.reduceMotion);

  const [open, setOpen] = useState(false);
  const [holdAltMode, setHoldAltMode] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const items = useMemo<SwitcherItem[]>(() => {
    const list: SwitcherItem[] = Object.values(windows).map((win) => {
      const granted = catalog[win.appId] ?? transientApps?.[win.appId];
      return {
        id: win.id,
        kind: 'app',
        appId: win.appId,
        title: granted?.manifest.name ?? win.title,
        icon: granted?.manifest.icon ?? 'icon:default',
        accentColor: granted?.manifest.accentColor,
        minimized: win.mode === 'minimized',
        zIndex: win.zIndex,
      };
    });

    if (settingsOpen) {
      list.push({
        id: '__settings',
        kind: 'settings',
        appId: '__settings',
        title: '系统设置',
        icon: 'icon:settings',
        minimized: settingsMinimized,
        zIndex: settingsZIndex,
      });
    }

    return list.sort((a, b) => b.zIndex - a.zIndex);
  }, [windows, catalog, transientApps, settingsOpen, settingsMinimized, settingsZIndex]);

  const commitSelection = useCallback(
    (index: number) => {
      setOpen(false);
      setHoldAltMode(false);
      const item = items[index];
      if (!item) return;
      if (item.kind === 'settings') {
        core.focusSettings();
        return;
      }
      if (item.minimized) {
        core.restoreWindow(item.id);
      } else {
        core.focusWindow(item.id);
      }
    },
    [items, core]
  );

  // Allow MenuBar & Spotlight to reliably invoke App Switcher without OS shortcut conflicts
  useEffect(() => {
    const onOpenEvent = () => {
      if (locked || items.length === 0) return;
      core.setOverlay('none');
      setHoldAltMode(false);
      setOpen(true);
      setSelectedIndex(items.length > 1 ? 1 : 0);
    };
    window.addEventListener('swhi-open-app-switcher', onOpenEvent);
    return () => window.removeEventListener('swhi-open-app-switcher', onOpenEvent);
  }, [locked, items.length, core]);

  useEffect(() => {
    if (locked || items.length === 0) {
      setOpen(false);
      setHoldAltMode(false);
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (locked) return;
      const isWebSafeCycle = e.altKey && (e.code === 'Backquote' || e.key === '`');
      const isAltTab = e.altKey && e.key === 'Tab';

      if (isWebSafeCycle || isAltTab) {
        if (activeOverlay !== 'none') return;
        e.preventDefault();
        if (!open) {
          setOpen(true);
          setHoldAltMode(true);
          setSelectedIndex(items.length > 1 ? (e.shiftKey ? items.length - 1 : 1) : 0);
        } else {
          const step = e.shiftKey ? -1 : 1;
          setSelectedIndex((prev) => (prev + step + items.length) % items.length);
        }
        return;
      }

      if (!open) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        setHoldAltMode(false);
      } else if (e.key === 'ArrowRight' || e.key === 'Tab') {
        e.preventDefault();
        const step = e.shiftKey ? -1 : 1;
        setSelectedIndex((prev) => (prev + step + items.length) % items.length);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev - 1 + items.length) % items.length);
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        commitSelection(selectedIndex);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (open && holdAltMode && e.key === 'Alt') {
        commitSelection(selectedIndex);
      }
    };

    const onBlur = () => {
      if (open) {
        setOpen(false);
        setHoldAltMode(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [locked, items, activeOverlay, open, holdAltMode, selectedIndex, commitSelection]);

  const safeIndex = Math.min(selectedIndex, Math.max(0, items.length - 1));
  const activeItem = items[safeIndex] ?? null;

  return (
    <AnimatePresence>
      {open && items.length > 0 && (
        <motion.div
          key="app-switcher-hud"
          role="dialog"
          aria-modal="false"
          aria-label="应用切换器"
          data-testid="app-switcher-overlay"
          initial={reduceMotion ? false : { opacity: 0, scale: 0.92, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={
            reduceMotion
              ? undefined
              : { opacity: 0, scale: 0.94, transition: { duration: 0.14, ease: EASE_APPLE } }
          }
          transition={pickTransition(reduceMotion, SPRING_POPOVER)}
          onClick={() => {
            setOpen(false);
            setHoldAltMode(false);
          }}
          className="fixed inset-0 z-[var(--z-switcher)] flex items-center justify-center px-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="swhi-glass-clear pointer-events-auto flex max-w-[90vw] flex-col items-center gap-3 rounded-2xl px-5 py-4 text-foreground"
          >
            <div className="flex items-center gap-2 overflow-x-auto py-1">
              {items.map((item, idx) => {
                const selected = idx === safeIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`app-switcher-item-${item.appId}`}
                    aria-label={item.title}
                    aria-current={selected ? 'true' : undefined}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => commitSelection(idx)}
                    className="relative flex size-20 shrink-0 flex-col items-center justify-center rounded-2xl p-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {selected && (
                      <motion.span
                        aria-hidden="true"
                        layoutId="app-switcher-highlight"
                        transition={pickTransition(reduceMotion, MOTION_SPRINGS.selection)}
                        className="pointer-events-none absolute inset-0 rounded-2xl border border-primary/50 bg-primary/15 shadow-soft"
                      />
                    )}
                    <span className="relative z-10 flex flex-col items-center">
                      <AppIcon
                        icon={item.icon}
                        name={item.title}
                        size={54}
                        accentColor={item.accentColor}
                      />
                    </span>
                  </button>
                );
              })}
            </div>
            {activeItem && (
              <div className="flex flex-col items-center gap-1">
                <div className="flex items-center gap-2 text-control font-semibold text-foreground">
                  <span className="max-w-xs truncate">{activeItem.title}</span>
                  {activeItem.minimized && (
                    <span className="rounded-full bg-warning-soft px-2 py-0.5 text-caption font-medium text-warning">
                      已最小化
                    </span>
                  )}
                </div>
                <span className="text-caption text-muted-foreground">
                  Alt+` 或左右方向键切换 · Enter 确认 · Esc 取消
                </span>
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
