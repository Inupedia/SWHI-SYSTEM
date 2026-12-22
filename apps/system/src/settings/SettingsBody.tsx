import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, EASE_APPLE, motion, pickTransition } from '@swhi/system-ui/motion';
import { AppShellNavItem, Button, ScrollArea, SidebarContent } from '@swhi/system-ui';
import type { MinimizeEffect } from '@swhi/system-contracts';
import type { RuntimeCapabilities } from '@swhi/system-runtime';
import {
  Accessibility,
  ChevronLeft,
  ChevronRight,
  HardDrive,
  Info,
  LayoutGrid,
  Palette,
  PanelBottom,
  Shield,
} from '@swhi/system-ui/icons';
import { useSystemCore } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { resolveEffectiveWidgetCatalog } from '../widgets/widget-registry';
import { AboutSettingsTab } from './AboutSettingsTab';
import { AccessibilitySettingsTab } from './AccessibilitySettingsTab';
import { AccountSettingsTab } from './AccountSettingsTab';
import { AppearanceSettingsTab } from './AppearanceSettingsTab';
import { DockSettingsTab } from './DockSettingsTab';
import { StorageSettingsTab } from './StorageSettingsTab';
import { WidgetsSettingsTab } from './WidgetsSettingsTab';

export type SettingsTab =
  | 'appearance'
  | 'dock'
  | 'widgets'
  | 'accessibility'
  | 'account'
  | 'storage'
  | 'about';

const SETTINGS_STACKED_NAV_WIDTH = 640;

const SETTINGS_TABS: ReadonlyArray<{
  id: SettingsTab;
  label: string;
  Icon: React.ComponentType<{ size?: number; className?: string }>;
  adminOnly?: boolean;
}> = [
  { id: 'appearance', label: '外观与壁纸', Icon: Palette },
  { id: 'dock', label: '程序坞', Icon: PanelBottom },
  { id: 'widgets', label: '桌面小组件', Icon: LayoutGrid },
  { id: 'accessibility', label: '辅助功能', Icon: Accessibility },
  { id: 'account', label: '账户与会话', Icon: Shield },
  { id: 'storage', label: '存储管理', Icon: HardDrive, adminOnly: true },
  { id: 'about', label: '关于系统', Icon: Info },
];

function useStackedSettingsNav(ref: React.RefObject<HTMLElement | null>) {
  const [stacked, setStacked] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? element.clientWidth;
      setStacked(width < SETTINGS_STACKED_NAV_WIDTH);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return stacked;
}

interface SettingsBodyProps {
  tab: SettingsTab;
  setTab: (tab: SettingsTab) => void;
  capabilities: RuntimeCapabilities | null;
  minimizeEffect: MinimizeEffect;
  onRequestReset: () => void;
}

export function SettingsBody({
  tab, setTab, capabilities, minimizeEffect, onRequestReset,
}: SettingsBodyProps) {
  const core = useSystemCore();
  const workspace = useWorkspace();
  const prefs = useWorkspaceSnapshot((s) => s.preferences);
  const resolvedTheme = useWorkspaceSnapshot((s) => s.resolvedTheme);
  const festiveId = useWorkspaceSnapshot((s) => s.themeSnapshot.festiveId);
  const serverWidgetCatalog = useWorkspaceSnapshot((s) => s.widgetCatalog);
  const session = useWorkspaceSnapshot((s) => s.session);

  const effectiveWidgets = useMemo(
    () => resolveEffectiveWidgetCatalog(serverWidgetCatalog),
    [serverWidgetCatalog]
  );

  const [navScrollAffordance, setNavScrollAffordance] = useState({ left: false, right: false });

  const settingsBodyRef = useRef<HTMLDivElement>(null);
  const stackedNavTrackRef = useRef<HTMLDivElement>(null);
  const stackedNav = useStackedSettingsNav(settingsBodyRef);

  const reduceMotion = prefs.accessibility.reduceMotion;
  const updateNavScrollAffordance = useCallback(() => {
    const track = stackedNavTrackRef.current;
    if (!track) {
      setNavScrollAffordance({ left: false, right: false });
      return;
    }
    const left = track.scrollLeft > 2;
    const right = track.scrollLeft + track.clientWidth < track.scrollWidth - 2;
    setNavScrollAffordance((prev) =>
      prev.left === left && prev.right === right ? prev : { left, right }
    );
  }, []);

  useEffect(() => {
    if (!stackedNav) {
      setNavScrollAffordance({ left: false, right: false });
      return;
    }
    const track = stackedNavTrackRef.current;
    if (!track) return;
    updateNavScrollAffordance();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateNavScrollAffordance);
    observer.observe(track);
    return () => observer.disconnect();
  }, [stackedNav, updateNavScrollAffordance]);

  const scrollStackedNav = (delta: number) => {
    stackedNavTrackRef.current?.scrollBy({
      left: delta,
      behavior: reduceMotion ? 'auto' : 'smooth',
    });
  };

  const isPlatformAdmin = Boolean(session?.user?.roles?.includes('platform_admin'));
  const visibleTabs = useMemo(
    () => SETTINGS_TABS.filter((item) => !item.adminOnly || isPlatformAdmin),
    [isPlatformAdmin]
  );

  useEffect(() => {
    if (!isPlatformAdmin && tab === 'storage') {
      setTab('appearance');
    }
  }, [isPlatformAdmin, tab]);

  const activeTabMeta = visibleTabs.find((item) => item.id === tab) ?? visibleTabs[0]!;

  const handleSettingsNavKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    const prevKey = stackedNav ? 'ArrowLeft' : 'ArrowUp';
    const nextKey = stackedNav ? 'ArrowRight' : 'ArrowDown';
    if (
      event.key !== prevKey &&
      event.key !== nextKey &&
      event.key !== 'Home' &&
      event.key !== 'End'
    ) {
      return;
    }
    const buttons = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[data-slot="app-shell-nav-item"]')
    );
    const currentIndex = buttons.findIndex((btn) => btn === document.activeElement);
    if (currentIndex < 0 || buttons.length === 0) return;
    event.preventDefault();
    const targetIndex =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? buttons.length - 1
          : event.key === nextKey
            ? (currentIndex + 1) % buttons.length
            : (currentIndex - 1 + buttons.length) % buttons.length;
    const nextTab = visibleTabs[targetIndex];
    if (nextTab) setTab(nextTab.id);
    buttons[targetIndex]?.focus();
  };

  return (
    <div
      ref={settingsBodyRef}
      className={`flex min-h-0 flex-1 ${stackedNav ? 'flex-col' : ''}`}
    >
      <aside
        aria-label="设置分类"
        onKeyDown={handleSettingsNavKeyDown}
        className={
          stackedNav
            ? 'macos-sidebar-glass relative shrink-0 border-b border-sidebar-border'
            : 'macos-sidebar-glass flex w-56 shrink-0 flex-col overflow-hidden rounded-bl-[calc(var(--swhi-radius-window,16px)-1px)] border-r border-sidebar-border'
        }
      >
        {stackedNav ? (
          <div className="relative flex items-center">
            {navScrollAffordance.left && (
              <div className="absolute inset-y-0 left-0 z-10 flex items-center bg-gradient-to-r from-sidebar via-sidebar/90 to-transparent pl-1 pr-3">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label="向左滚动设置分类"
                  onClick={() => scrollStackedNav(-160)}
                >
                  <ChevronLeft size={14} aria-hidden="true" />
                </Button>
              </div>
            )}
            <div
              ref={stackedNavTrackRef}
              onScroll={updateNavScrollAffordance}
              data-testid="settings-stacked-nav-track"
              data-can-scroll-left={String(navScrollAffordance.left)}
              data-can-scroll-right={String(navScrollAffordance.right)}
              className="no-scrollbar flex w-full gap-1 overflow-x-auto px-2.5 py-2"
            >
              {visibleTabs.map(({ id, label, Icon }) => (
                <div key={id} className="shrink-0">
                  <AppShellNavItem
                    testId={`settings-tab-${id}`}
                    active={tab === id}
                    indicatorGroup="settings-nav"
                    icon={<Icon size={17} />}
                    label={label}
                    onClick={(e) => {
                      setTab(id);
                      e.currentTarget.scrollIntoView({
                        inline: 'nearest',
                        block: 'nearest',
                        behavior: reduceMotion ? 'auto' : 'smooth',
                      });
                    }}
                  />
                </div>
              ))}
            </div>
            {navScrollAffordance.right && (
              <div className="absolute inset-y-0 right-0 z-10 flex items-center bg-gradient-to-l from-sidebar via-sidebar/90 to-transparent pl-3 pr-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label="向右滚动设置分类"
                  onClick={() => scrollStackedNav(160)}
                >
                  <ChevronRight size={14} aria-hidden="true" />
                </Button>
              </div>
            )}
          </div>
        ) : (
          <SidebarContent className="px-2.5 py-3">
            <div className="space-y-0.5">
              {visibleTabs.map(({ id, label, Icon }) => (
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
        className={`macos-stage-surface min-h-0 min-w-0 flex-1 overflow-hidden ${
          stackedNav
            ? 'rounded-b-[calc(var(--swhi-radius-window,16px)-1px)]'
            : 'rounded-br-[calc(var(--swhi-radius-window,16px)-1px)]'
        }`}
        contentClassName={stackedNav ? 'p-4' : 'p-6'}
      >
        <section className="@container/settings min-w-0" aria-label={`系统设置：${activeTabMeta.label}`}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={tab}
              initial={reduceMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? undefined : { opacity: 0, y: -4 }}
              transition={pickTransition(reduceMotion, {
                duration: 0.14,
                ease: EASE_APPLE,
              })}
            >
              {tab === 'appearance' && (
                <AppearanceSettingsTab
                  prefs={prefs}
                  resolvedTheme={resolvedTheme}
                  festiveId={festiveId}
                  onUpdatePreferences={(updater) =>
                    workspace.updatePreferences(updater)
                  }
                />
              )}

              {tab === 'dock' && (
                <DockSettingsTab
                  prefs={prefs}
                  minimizeEffect={minimizeEffect}
                  onUpdatePreferences={(updater) =>
                    workspace.updatePreferences(updater)
                  }
                />
              )}

              {tab === 'widgets' && (
                <WidgetsSettingsTab
                  prefs={prefs}
                  effectiveWidgets={effectiveWidgets}
                  onUpdatePreferences={(updater) =>
                    workspace.updatePreferences(updater)
                  }
                />
              )}

              {tab === 'accessibility' && (
                <AccessibilitySettingsTab
                  prefs={prefs}
                  onUpdatePreferences={(updater) =>
                    workspace.updatePreferences(updater)
                  }
                  onRequestReset={onRequestReset}
                />
              )}

              {tab === 'account' && (
                <AccountSettingsTab
                  session={session}
                  onLock={() => {
                    core.setSettingsOpen(false);
                    void workspace.lock();
                  }}
                  onLogout={() => {
                    core.setSettingsOpen(false);
                    void workspace.logout();
                  }}
                  onChangePassword={(currentPassword, newPassword) =>
                    workspace.changePassword(currentPassword, newPassword)
                  }
                  onUpdateAvatar={async (avatar) => {
                    await workspace.updateAvatar(avatar);
                  }}
                />
              )}

              {tab === 'storage' && isPlatformAdmin && (
                <StorageSettingsTab sdk={workspace.api.sdk} />
              )}

              {tab === 'about' && (
                <AboutSettingsTab
                  runtimeKind={workspace.runtime.kind}
                  capabilities={capabilities}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </section>
      </ScrollArea>
    </div>
  );
}
