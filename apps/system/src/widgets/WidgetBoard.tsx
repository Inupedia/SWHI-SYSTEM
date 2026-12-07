import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { selectGrantedApps, selectVisibleWindows } from '@swhi/system-core';
import { GlassPanel } from '@swhi/system-ui';
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { EASE_APPLE, SPRING_POPOVER, pickTransition } from '../motion/tokens';
import { ShellErrorBoundary } from '../shell/ShellErrorBoundary';
import { WIDGET_CATALOG } from './widget-registry';
import { CalendarWidgetView, ClockWidgetView, StandardDataWidgetView } from './WidgetRenderers';

export const WidgetBoard: React.FC = () => {
  const core = useSystemCore();
  const workspace = useWorkspace();

  const items = useWorkspaceSnapshot((s) => s.preferences.widgets.items);
  const notifications = useWorkspaceSnapshot((s) => s.notifications);
  const unreadCount = useWorkspaceSnapshot((s) => s.unreadCount);
  const online = useWorkspaceSnapshot((s) => s.online);
  const prefSync = useWorkspaceSnapshot((s) => s.preferencesSync);
  const reduceMotion = useWorkspaceSnapshot((s) => s.preferences.accessibility.reduceMotion);
  const timezone = useWorkspaceSnapshot((s) => s.session?.timezone ?? 'Asia/Shanghai');

  const catalog = useSystemSelector((s) => s.catalog);
  const windows = useSystemSelector((s) => s.windows);
  const [addMenuOpen, setAddMenuOpen] = useState(false);

  const sortedItems = useMemo(() => [...items].sort((a, b) => a.order - b.order), [items]);
  const grantedCount = useMemo(
    () =>
      selectGrantedApps({
        catalog,
        instances: {},
        windows: {},
        focusedWindowId: null,
        nextZIndex: 20,
        workArea: core.getState().workArea,
        activeOverlay: 'none',
        settingsOpen: false,
        activeContext: null,
      }).length,
    [catalog, core]
  );
  const visibleWinCount = useMemo(
    () =>
      selectVisibleWindows({
        catalog: {},
        instances: {},
        windows,
        focusedWindowId: null,
        nextZIndex: 20,
        workArea: core.getState().workArea,
        activeOverlay: 'none',
        settingsOpen: false,
        activeContext: null,
      }).length,
    [windows, core]
  );

  const addWidget = (widgetId: string) => {
    const def = WIDGET_CATALOG.find((d) => d.id === widgetId);
    if (!def) return;
    workspace.updatePreferences((prev) => ({
      ...prev,
      widgets: {
        items: [
          ...prev.widgets.items,
          {
            instanceId: `w-${widgetId.replace(/[^a-z0-9]/gi, '-')}-${Date.now().toString(36)}`,
            widgetId: def.id,
            size: def.defaultSize,
            order: prev.widgets.items.length,
            config: {},
          },
        ],
      },
    }));
    setAddMenuOpen(false);
  };

  const removeWidget = (instanceId: string) => {
    workspace.updatePreferences((prev) => ({
      ...prev,
      widgets: {
        items: prev.widgets.items
          .filter((i) => i.instanceId !== instanceId)
          .map((i, idx) => ({ ...i, order: idx })),
      },
    }));
  };

  const moveWidget = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= sortedItems.length) return;
    const next = [...sortedItems];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved!);
    workspace.updatePreferences((prev) => ({
      ...prev,
      widgets: {
        items: next.map((item, idx) => ({ ...item, order: idx })),
      },
    }));
  };

  const availableToAdd = WIDGET_CATALOG.filter(
    (def) => !sortedItems.some((item) => item.widgetId === def.id)
  );

  const renderWidgetContent = (widgetId: string) => {
    const nowIso = new Date().toISOString();
    switch (widgetId) {
      case 'system.clock':
        return <ClockWidgetView timezone={timezone} />;
      case 'system.calendar':
        return <CalendarWidgetView timezone={timezone} />;
      case 'system.workspace-metric':
        return (
          <StandardDataWidgetView
            rawData={{
              kind: 'metric',
              headline: '已授权业务应用',
              value: String(grantedCount),
              unit: '个应用',
              delta: `当前活跃窗口 ${visibleWinCount} 个 · 未读通知 ${unreadCount} 条`,
              status: grantedCount > 0 ? 'positive' : 'neutral',
              updatedAt: nowIso,
            }}
          />
        );
      case 'system.recent-notifications':
        return (
          <StandardDataWidgetView
            rawData={{
              kind: 'list',
              heading: '近期通知',
              emptyText: '暂无新通知',
              items: notifications.slice(0, 4).map((n) => ({
                id: n.id,
                title: n.title,
                subtitle: n.sourceLabel,
                badge: n.readAt ? undefined : '未读',
                action: n.action
                  ? { appId: n.action.appId, route: n.action.route }
                  : undefined,
              })),
              updatedAt: nowIso,
            }}
            onAction={(appId, route) => {
              workspace.openDeepLink(appId, route);
            }}
          />
        );
      case 'system.session-timeline':
        return (
          <StandardDataWidgetView
            rawData={{
              kind: 'timeline',
              heading: '工作空间状态',
              events: [
                {
                  id: 'tl-net',
                  timeLabel: online ? '在线' : '离线',
                  title: '平台服务连接',
                  detail: online ? '与 Platform API 保持通信' : '网络断开，只读降级',
                  state: online ? 'done' : 'upcoming',
                },
                {
                  id: 'tl-pref',
                  timeLabel: prefSync === 'idle' ? '已同步' : prefSync,
                  title: '个人偏好持久化',
                  detail: '支持多端 revision 乐观锁',
                  state: prefSync === 'idle' ? 'done' : 'active',
                },
                {
                  id: 'tl-catalog',
                  timeLabel: `${grantedCount} 项`,
                  title: '授权应用目录',
                  detail: '按最小权限实时同步',
                  state: 'active',
                },
              ],
              updatedAt: nowIso,
            }}
          />
        );
      default:
        return (
          <StandardDataWidgetView
            rawData={{ invalid: true }}
          />
        );
    }
  };

  // Group widgets into desktop columns (each column holds 2-unit grid rows) so desktop widgets
  // NEVER scroll or clip ambient shadows — additional widgets naturally flow to a 2nd column!
  const widgetColumns = useMemo(() => {
    const cols: Array<typeof sortedItems> = [[]];
    let unitsInCurrentCol = 0;
    const MAX_UNITS_PER_COL = 6; // 2 small (1 unit each) + 2 medium (2 units each) = fits comfortably on 768p+
    for (const item of sortedItems) {
      const units = item.size === 'sm' ? 1 : 2;
      if (unitsInCurrentCol > 0 && unitsInCurrentCol + units > MAX_UNITS_PER_COL) {
        cols.push([item]);
        unitsInCurrentCol = units;
      } else {
        cols[cols.length - 1]!.push(item);
        unitsInCurrentCol += units;
      }
    }
    return cols;
  }, [sortedItems]);

  return (
    <section
      aria-label="桌面小组件面板"
      data-testid="widget-board"
      className="flex flex-col items-start gap-3.5 overflow-visible"
    >
      <div className="flex flex-wrap items-start gap-4 overflow-visible">
        {widgetColumns.map((colItems, colIdx) => (
          <div key={colIdx} className="grid w-[344px] max-w-[calc(100vw-48px)] grid-cols-2 gap-3.5 overflow-visible">
            <AnimatePresence initial={false}>
              {colItems.map((item) => {
                const idx = sortedItems.findIndex((i) => i.instanceId === item.instanceId);
                const def = WIDGET_CATALOG.find((d) => d.id === item.widgetId);
                const spanClass = item.size === 'sm' ? 'col-span-1' : 'col-span-2';
                return (
                  <motion.div
                    key={item.instanceId}
                    layout={!reduceMotion}
                    initial={reduceMotion ? false : { opacity: 0, scale: 0.9, y: 12 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={
                      reduceMotion
                        ? undefined
                        : { opacity: 0, scale: 0.88, y: -8, transition: { duration: 0.18, ease: EASE_APPLE } }
                    }
                    transition={pickTransition(reduceMotion, SPRING_POPOVER)}
                    className={`${spanClass} overflow-visible`}
                  >
                    <div
                      data-testid={`widget-card-${item.widgetId}`}
                      className="swhi-widget-glass group relative h-full rounded-[22px] p-3.5 text-foreground transition-transform duration-200 hover:-translate-y-0.5"
                    >
                      {/* Accessible reorder & remove controls */}
                      <div className="absolute right-2 top-2 z-10 flex items-center gap-0.5 rounded-lg bg-black/50 p-0.5 opacity-0 backdrop-blur-md transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100">
                        <button
                          type="button"
                          disabled={idx <= 0}
                          aria-label={`前移 ${def?.title ?? item.widgetId}`}
                          data-testid={`widget-move-up-${item.widgetId}`}
                          onClick={() => moveWidget(idx, -1)}
                          className="rounded p-1 text-white/80 transition-colors hover:bg-white/20 disabled:opacity-30"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx >= sortedItems.length - 1}
                          aria-label={`后移 ${def?.title ?? item.widgetId}`}
                          data-testid={`widget-move-down-${item.widgetId}`}
                          onClick={() => moveWidget(idx, 1)}
                          className="rounded p-1 text-white/80 transition-colors hover:bg-white/20 disabled:opacity-30"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          aria-label={`移除 ${def?.title ?? item.widgetId}`}
                          data-testid={`widget-remove-${item.widgetId}`}
                          onClick={() => removeWidget(item.instanceId)}
                          className="rounded p-1 text-rose-200 transition-colors hover:bg-rose-500/40"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>

                      <ShellErrorBoundary areaLabel={`小组件「${def?.title ?? item.widgetId}」`}>
                        {renderWidgetContent(item.widgetId)}
                      </ShellErrorBoundary>
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        ))}
      </div>

      {/* Add Widget Button */}
      <div className="relative overflow-visible">
        <button
          type="button"
          data-testid="widget-add-trigger"
          onClick={() => setAddMenuOpen((o) => !o)}
          className="swhi-widget-glass inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium text-foreground transition-transform duration-150 hover:scale-[1.03] active:scale-95"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>添加小组件</span>
        </button>

        <AnimatePresence>
          {addMenuOpen && (
            <motion.div
              initial={reduceMotion ? false : { opacity: 0, y: -8, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduceMotion ? undefined : { opacity: 0, y: -6, scale: 0.95 }}
              transition={pickTransition(reduceMotion, SPRING_POPOVER)}
              style={{ transformOrigin: 'top left' }}
              className="absolute left-0 top-full z-30 mt-2"
            >
              <GlassPanel
                strength="strong"
                data-testid="widget-add-menu"
                className="w-72 p-2 text-foreground"
              >
                {availableToAdd.length === 0 ? (
                  <div className="px-2 py-2 text-xs text-muted-foreground">
                    全部可用系统小组件均已添加到桌面
                  </div>
                ) : (
                  <div className="space-y-1">
                    {availableToAdd.map((def) => (
                      <button
                        key={def.id}
                        type="button"
                        data-testid={`widget-add-option-${def.id}`}
                        onClick={() => addWidget(def.id)}
                        className="flex w-full flex-col rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-primary hover:text-primary-foreground"
                      >
                        <span className="text-xs font-semibold">{def.title}</span>
                        <span className="text-[11px] opacity-75">{def.description}</span>
                      </button>
                    ))}
                  </div>
                )}
              </GlassPanel>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
};
