import React, { useCallback, useState } from 'react';
import {
  AnimatePresence,
  MOTION_SPRINGS,
  SHELL_ANCHOR_IDS,
  dockAppAnchorId,
  motion,
  pickTransition,
} from '@swhi/system-ui/motion';
import { useDockBounce } from './useDockBounce';
import { useDockAppBadges } from './useDockAppBadges';
import { useDockEntries } from './useDockEntries';
import {
  AppIcon,
  ContextMenuContent,
  ContextMenuItem,
  SortableItem,
  SortableList,
  ThemeFrameEffect,
  TooltipProvider,
  useEffectiveReduceMotion,
} from '@swhi/system-ui';
import { PauseCircle, Pin, PinOff, X } from '@swhi/system-ui/icons';
import { useSystemCore } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { isDockHiddenByAutoHide } from './dock-autohide';
import { DockDivider, DockTile } from './DockTile';
import { DOCK_GAP, DOCK_PAD, useDockMagnification } from './useDockMagnification';

export const Dock: React.FC = () => {
  const core = useSystemCore();
  const workspace = useWorkspace();

  const dockPrefs = useWorkspaceSnapshot((s) => s.preferences.dock);
  const themeId = useWorkspaceSnapshot((s) => s.preferences.themeId);
  const festiveId = useWorkspaceSnapshot((s) => s.themeSnapshot.festiveId);
  const highContrast = useWorkspaceSnapshot((s) => s.preferences.accessibility.highContrast);
  const prefReduceMotion = useWorkspaceSnapshot((s) => s.preferences.accessibility.reduceMotion);
  const systemReduceMotion = useEffectiveReduceMotion();
  const reduceMotion = systemReduceMotion || prefReduceMotion;
  const {
    windows, focusedWindowId, activeOverlay, settingsOpen, settingsMinimized,
    settingsFrontmost, dockEntries, pinnedEntryIds, dockEntryById,
  } = useDockEntries(dockPrefs.pinnedAppIds);
  const appBadges = useDockAppBadges();

  const [hovered, setHovered] = useState(false);
  const [focusWithin, setFocusWithin] = useState(false);
  const [dockMenuAppId, setDockMenuAppId] = useState<string | null>(null);
  const { bouncingIds, triggerBounce } = useDockBounce(reduceMotion);
  const [draggingAppId, setDraggingAppId] = useState<string | null>(null);
  const baseSize = dockPrefs.iconSize;
  const magnificationEnabled = dockPrefs.magnification && !reduceMotion && draggingAppId === null;
  const {
    isVertical, layoutGeometry, slotPool, smoothCapsuleScale, resetMagnification,
    measureRestingDockRect, applyPointerCoordinate, setDockNavRef, cachedDockRectRef, fitScale,
  } = useDockMagnification(dockEntries.length, dockPrefs.position, baseSize, magnificationEnabled);

  const handleDockAppClick = (appId: string, windowId: string | null, minimized: boolean) => {
    if (!windowId) {
      triggerBounce(appId);
    }
    if (windowId && minimized) {
      core.restoreWindow(windowId);
      return;
    }
    // Only toggle minimize if the app is truly frontmost with no overlay or Settings covering it
    if (
      windowId &&
      focusedWindowId === windowId &&
      activeOverlay === 'none' &&
      !settingsFrontmost
    ) {
      core.minimizeWindow(windowId);
      return;
    }
    core.launchApp(appId);
  };

  const handleReorderPinned = useCallback(
    (nextIds: string[]) => {
      setDraggingAppId(null);
      cachedDockRectRef.current = null;
      workspace.updatePreferences((prev) => {
        const present = new Set(nextIds);
        const hiddenPinned = prev.dock.pinnedAppIds.filter((id) => !present.has(id));
        return {
          ...prev,
          dock: {
            ...prev.dock,
            pinnedAppIds: [...nextIds, ...hiddenPinned],
          },
        };
      });
    },
    [workspace]
  );

  const hiddenByAutoHide = isDockHiddenByAutoHide({
    autoHide: dockPrefs.autoHide,
    hovered,
    focusWithin,
    menuOpen: Boolean(dockMenuAppId),
    dragging: Boolean(draggingAppId),
  });

  const anchorPositionClass =
    dockPrefs.position === 'left'
      ? 'fixed left-3 top-1/2 z-[620] -translate-y-1/2'
      : dockPrefs.position === 'right'
        ? 'fixed right-3 top-1/2 z-[620] -translate-y-1/2'
        : 'fixed bottom-2.5 left-1/2 z-[620] -translate-x-1/2';

  const navFlexClass =
    dockPrefs.position === 'left'
      ? 'flex-col items-start'
      : dockPrefs.position === 'right'
        ? 'flex-col items-end'
        : 'flex-row items-end';

  const autoHideAnimate = hiddenByAutoHide
    ? dockPrefs.position === 'left'
      ? { x: -(baseSize + 44), y: 0, opacity: 0 }
      : dockPrefs.position === 'right'
        ? { x: baseSize + 44, y: 0, opacity: 0 }
        : { x: 0, y: baseSize + 44, opacity: 0 }
    : { x: 0, y: 0, opacity: 1 };

  return (
    <TooltipProvider delayDuration={150} disableHoverableContent>
      <>
        {dockPrefs.autoHide && (
          <div
            aria-hidden="true"
            data-testid="dock-autohide-sensor"
            onMouseEnter={() => {
              setHovered(true);
              cachedDockRectRef.current = null;
            }}
            className={
              dockPrefs.position === 'left'
                ? 'fixed bottom-0 left-0 top-7 z-[610] w-4'
                : dockPrefs.position === 'right'
                  ? 'fixed bottom-0 right-0 top-7 z-[610] w-4'
                  : 'fixed bottom-0 left-0 right-0 z-[610] h-4'
            }
          />
        )}

        <div className={`${anchorPositionClass} pointer-events-none`}>
          <motion.nav
            ref={setDockNavRef}
            aria-label="程序坞"
            data-testid="system-dock"
            data-dock-position={dockPrefs.position}
            data-dock-autohide={String(dockPrefs.autoHide)}
            data-dock-hidden={String(hiddenByAutoHide)}
            animate={autoHideAnimate}
            transition={pickTransition(reduceMotion, MOTION_SPRINGS.dockAutoHide)}
            onAnimationComplete={() => {
              // Auto-hide reveal / hide finished: the resting rect is final now
              cachedDockRectRef.current = null;
            }}
            onMouseEnter={() => {
              setHovered(true);
              // While auto-hide is sliding in, the rect is mid-flight; measure lazily instead
              if (hiddenByAutoHide) cachedDockRectRef.current = null;
              else measureRestingDockRect();
            }}
            onMouseMove={(e) => {
              applyPointerCoordinate(isVertical ? e.clientY : e.clientX);
            }}
            onMouseLeave={() => {
              setHovered(false);
              resetMagnification();
            }}
            onFocus={() => {
              setFocusWithin(true);
              cachedDockRectRef.current = null;
            }}
            onBlur={(e) => {
              const nextTarget = e.relatedTarget as Node | null;
              if (!nextTarget || !e.currentTarget.contains(nextTarget)) {
                setFocusWithin(false);
              }
            }}
            className={`relative flex overflow-visible rounded-[22px] ${navFlexClass} ${
              hiddenByAutoHide ? 'pointer-events-none focus-within:pointer-events-auto' : 'pointer-events-auto'
            }`}
            style={{
              gap: `${DOCK_GAP}px`,
              padding: isVertical
                ? `${DOCK_PAD}px 10px`
                : `8px ${DOCK_PAD}px 11px ${DOCK_PAD}px`,
              height: isVertical ? undefined : `${baseSize + 19}px`,
              width: isVertical ? `${baseSize + 20}px` : undefined,
              zoom: fitScale,
              willChange: 'transform, opacity',
            }}
          >
            {/* GPU-composited Liquid Glass capsule backdrop (O(n) prefix-sum driven, 100% Theme Engine tokenized) */}
            <motion.div
              aria-hidden="true"
              className="swhi-dock-glass pointer-events-none absolute inset-0 rounded-[var(--swhi-radius-dock,22px)]"
              style={{
                scaleX: isVertical ? 1 : smoothCapsuleScale,
                scaleY: isVertical ? smoothCapsuleScale : 1,
                transformOrigin: '50% 50%',
              }}
            >
              <ThemeFrameEffect
                themeId={themeId}
                festiveId={festiveId}
                variant="dock"
                focused
                reduceMotion={reduceMotion}
                highContrast={highContrast}
              />
            </motion.div>

            {/* Built-in Launchpad */}
            <DockTile
              anchorId={SHELL_ANCHOR_IDS.dockLaunchpad}
              label="启动台"
              icon="icon:launchpad"
              size={baseSize}
              targetScale={slotPool.scales[0]!}
              targetShift={slotPool.shifts[0]!}
              dockPosition={dockPrefs.position}
              reduceMotion={reduceMotion}
              running={activeOverlay === 'launchpad'}
              bouncing={bouncingIds.has('__launchpad')}
              testId="dock-launchpad"
              expanded={activeOverlay === 'launchpad'}
              controls="launchpad-overlay"
              onClick={() => core.toggleOverlay('launchpad')}
            />

            {/* Built-in Spotlight Search */}
            <DockTile
              anchorId={SHELL_ANCHOR_IDS.dockSpotlight}
              label="全局搜索"
              icon="icon:spotlight"
              size={baseSize}
              targetScale={slotPool.scales[1]!}
              targetShift={slotPool.shifts[1]!}
              dockPosition={dockPrefs.position}
              reduceMotion={reduceMotion}
              running={activeOverlay === 'spotlight'}
              bouncing={bouncingIds.has('__spotlight')}
              testId="dock-spotlight"
              expanded={activeOverlay === 'spotlight'}
              controls="spotlight-overlay"
              onClick={() => core.toggleOverlay('spotlight')}
            />

            {dockEntries.length > 0 && (
              <DockDivider
                isVertical={isVertical}
                baseSize={baseSize}
                targetShift={slotPool.dividers[0]}
              />
            )}

            {/* Authorized Pinned (dnd-kit sortable) & Running Business Apps */}
            <SortableList
              items={pinnedEntryIds}
              orientation={isVertical ? 'vertical' : 'horizontal'}
              disabled={pinnedEntryIds.length < 2}
              reduceMotion={reduceMotion}
              overlayClassName="rounded-[22.5%]"
              renderOverlay={(activeId) => {
                const entry = dockEntryById.get(activeId);
                if (!entry) return null;
                const overlaySize = Math.max(28, Math.round(baseSize * fitScale));
                return (
                  <div style={{ width: overlaySize, height: overlaySize }}>
                    <AppIcon
                      icon={entry.app.manifest.icon}
                      name={entry.app.manifest.name}
                      size={overlaySize}
                      fluid
                      accentColor={entry.app.manifest.accentColor}
                    />
                  </div>
                );
              }}
              onDragStart={(id) => {
                setDraggingAppId(id);
                resetMagnification();
              }}
              onDragCancel={() => setDraggingAppId(null)}
              onReorder={handleReorderPinned}
            >
              <AnimatePresence initial={false}>
                {dockEntries.map((entry, idx) => {
                  const appId = entry.app.manifest.id;
                  const windowId = entry.windowId;
                  const appWindow = windowId ? windows[windowId] : undefined;
                  const slotIdx = 2 + idx;
                  const tileNode = (
                    <DockTile
                      anchorId={dockAppAnchorId(appId)}
                      label={entry.app.manifest.name}
                      icon={entry.app.manifest.icon}
                      accentColor={entry.app.manifest.accentColor}
                      size={baseSize}
                      targetScale={slotPool.scales[slotIdx]!}
                      targetShift={slotPool.shifts[slotIdx]!}
                      dockPosition={dockPrefs.position}
                      reduceMotion={reduceMotion}
                      running={entry.running}
                      minimized={entry.minimized}
                      suspended={appWindow?.runtimeState === 'unloaded'}
                      bouncing={bouncingIds.has(appId)}
                      launching={appWindow?.status === 'loading'}
                      badgeCount={appBadges[appId] ?? 0}
                      testId={`dock-app-${appId}`}
                      onClick={() => handleDockAppClick(appId, windowId, entry.minimized)}
                      onMenuOpenChange={(open) =>
                        setDockMenuAppId((current) =>
                          open ? appId : current === appId ? null : current
                        )
                      }
                      menu={
                        <ContextMenuContent className="w-44">
                          <ContextMenuItem
                            className="gap-2"
                            onSelect={() => workspace.togglePinApp(appId)}
                          >
                            {entry.pinned ? (
                              <PinOff className="size-3.5" />
                            ) : (
                              <Pin className="size-3.5" />
                            )}
                            <span>{entry.pinned ? '从程序坞移除' : '固定到程序坞'}</span>
                          </ContextMenuItem>
                          {windowId &&
                            appWindow &&
                            appWindow.runtimeState !== 'unloaded' &&
                            !appWindow.dirty && (
                              <ContextMenuItem
                                className="gap-2 text-warning focus:bg-warning-soft focus:text-warning"
                                data-testid={`dock-suspend-${entry.app.manifest.id}`}
                                title="卸载后台 iframe 释放内存（再次点击图标将按当前路由恢复，页面内未提交草稿将被重置）"
                                onSelect={() => core.unloadWindow(windowId)}
                              >
                                <PauseCircle className="size-3.5" />
                                <span>挂起并重置草稿</span>
                              </ContextMenuItem>
                            )}
                          {windowId && (
                            <ContextMenuItem
                              className="gap-2 text-destructive focus:bg-destructive focus:text-destructive-foreground"
                              onSelect={() =>
                                window.dispatchEvent(
                                  new CustomEvent('swhi-window-action', {
                                    detail: { id: windowId, action: 'close' },
                                  })
                                )
                              }
                            >
                              <X className="size-3.5" />
                              <span>关闭应用窗口</span>
                            </ContextMenuItem>
                          )}
                        </ContextMenuContent>
                      }
                    />
                  );

                  if (!entry.pinned) {
                    return (
                      <motion.div
                        key={appId}
                        initial={reduceMotion ? false : { scale: 0.4, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        exit={reduceMotion ? undefined : { scale: 0.4, opacity: 0 }}
                        transition={pickTransition(reduceMotion, MOTION_SPRINGS.popover)}
                        className="relative z-10 flex shrink-0"
                      >
                        {tileNode}
                      </motion.div>
                    );
                  }

                  return (
                    <SortableItem key={appId} id={appId} disabled={pinnedEntryIds.length < 2}>
                      {({ setNodeRef, attributes, listeners, style, isDragging }) => (
                        <div
                          ref={setNodeRef}
                          style={style}
                          data-dock-dragging={isDragging ? 'true' : undefined}
                          className="relative z-10 flex shrink-0"
                          {...attributes}
                          {...listeners}
                        >
                          {tileNode}
                        </div>
                      )}
                    </SortableItem>
                  );
                })}
              </AnimatePresence>
            </SortableList>

            <DockDivider
              isVertical={isVertical}
              baseSize={baseSize}
              targetShift={slotPool.dividers[1]}
            />

            {/* Built-in System Settings */}
            <DockTile
              anchorId={SHELL_ANCHOR_IDS.dockSettings}
              label="系统设置"
              icon="icon:settings"
              size={baseSize}
              targetScale={slotPool.scales[layoutGeometry.settingsIndex]!}
              targetShift={slotPool.shifts[layoutGeometry.settingsIndex]!}
              dockPosition={dockPrefs.position}
              reduceMotion={reduceMotion}
              running={settingsOpen}
              minimized={settingsMinimized}
              bouncing={bouncingIds.has('__settings')}
              testId="dock-settings"
              expanded={settingsOpen && !settingsMinimized}
              controls="settings-window"
              onClick={() => {
                if (!settingsOpen) {
                  triggerBounce('__settings');
                  core.setSettingsOpen(true);
                } else if (settingsMinimized || !settingsFrontmost || activeOverlay !== 'none') {
                  core.focusSettings();
                } else {
                  core.setSettingsMinimized(true);
                }
              }}
              onMenuOpenChange={(open) =>
                setDockMenuAppId((current) =>
                  open ? '__settings' : current === '__settings' ? null : current
                )
              }
              menu={
                <ContextMenuContent className="w-44">
                  {!settingsOpen ? (
                    <ContextMenuItem onSelect={() => core.setSettingsOpen(true)}>
                      <span>打开系统设置</span>
                    </ContextMenuItem>
                  ) : (
                    <>
                      <ContextMenuItem
                        onSelect={() =>
                          settingsMinimized || !settingsFrontmost
                            ? core.focusSettings()
                            : core.setSettingsMinimized(true)
                        }
                      >
                        <span>
                          {settingsMinimized || !settingsFrontmost
                            ? '显示系统设置'
                            : '最小化系统设置'}
                        </span>
                      </ContextMenuItem>
                      <ContextMenuItem
                        className="gap-2 text-destructive focus:bg-destructive focus:text-destructive-foreground"
                        onSelect={() => core.setSettingsOpen(false)}
                      >
                        <X className="size-3.5" />
                        <span>关闭系统设置</span>
                      </ContextMenuItem>
                    </>
                  )}
                </ContextMenuContent>
              }
            />
          </motion.nav>
        </div>
      </>
    </TooltipProvider>
  );
};
