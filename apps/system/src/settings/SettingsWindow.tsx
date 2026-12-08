import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from '@swhi/system-ui/motion';
import {
  AppShellNavItem,
  BrandLogo,
  Button,
  CloseButton,
  SKIN_CATALOG,
  ScrollArea,
  SettingsGroup,
  SettingsRow,
  SidebarContent,
  Slider,
  Switch,
  Tabs,
  TabsList,
  TabsTrigger,
  WALLPAPER_CATALOG,
  getSkinById,
} from '@swhi/system-ui';
import type { DockPosition, FontScale, ThemeMode } from '@swhi/system-contracts';
import type { RuntimeCapabilities } from '@swhi/system-runtime';
import {
  Accessibility,
  Info,
  LayoutGrid,
  Lock,
  LogOut,
  Palette,
  PanelBottom,
  RotateCcw,
  Shield,
  X,
} from '@swhi/system-ui/icons';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { EASE_APPLE, SPRING_WINDOW, pickTransition } from '../motion/tokens';
import { resolveEffectiveWidgetCatalog } from '../widgets/widget-registry';

type SettingsTab = 'appearance' | 'dock' | 'widgets' | 'accessibility' | 'account' | 'about';

export const SettingsWindow: React.FC = () => {
  const core = useSystemCore();
  const workspace = useWorkspace();
  const open = useSystemSelector((s) => s.settingsOpen);
  const prefs = useWorkspaceSnapshot((s) => s.preferences);
  const revision = useWorkspaceSnapshot((s) => s.preferencesRevision);
  const prefSync = useWorkspaceSnapshot((s) => s.preferencesSync);
  const prefError = useWorkspaceSnapshot((s) => s.preferencesError);
  const serverWidgetCatalog = useWorkspaceSnapshot((s) => s.widgetCatalog);
  const session = useWorkspaceSnapshot((s) => s.session);

  const effectiveWidgets = resolveEffectiveWidgetCatalog(serverWidgetCatalog);

  const [tab, setTab] = useState<SettingsTab>('appearance');
  const [capabilities, setCapabilities] = useState<RuntimeCapabilities | null>(null);

  useEffect(() => {
    if (!open) return;
    void workspace.runtime.getCapabilities().then(setCapabilities);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') core.setSettingsOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, workspace, core]);

  const toggleWidget = (widgetId: string) => {
    workspace.updatePreferences((prev) => {
      const exists = prev.widgets.items.some((w) => w.widgetId === widgetId);
      if (exists) {
        return {
          ...prev,
          widgets: {
            items: prev.widgets.items
              .filter((w) => w.widgetId !== widgetId)
              .map((w, idx) => ({ ...w, order: idx })),
          },
        };
      }
      const def = effectiveWidgets.find((d) => d.id === widgetId);
      if (!def) return prev;
      return {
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
      };
    });
  };

  const tabs: Array<{ id: SettingsTab; label: string; Icon: React.ComponentType<{ size?: number; className?: string }> }> = [
    { id: 'appearance', label: '外观与壁纸', Icon: Palette },
    { id: 'dock', label: '程序坞', Icon: PanelBottom },
    { id: 'widgets', label: '桌面小组件', Icon: LayoutGrid },
    { id: 'accessibility', label: '辅助功能', Icon: Accessibility },
    { id: 'account', label: '账户与会话', Icon: Shield },
    { id: 'about', label: '关于系统', Icon: Info },
  ];

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="settings-root"
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 1, transition: { duration: prefs.accessibility.reduceMotion ? 0.01 : 0.18 } }}
          className="pointer-events-none fixed inset-0 z-[560] flex items-center justify-center p-4"
        >
          <motion.div
            role="dialog"
            aria-modal="false"
            aria-label="系统设置"
            data-testid="settings-window"
            initial={prefs.accessibility.reduceMotion ? false : { opacity: 0, scale: 0.93, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={
              prefs.accessibility.reduceMotion
                ? undefined
                : { opacity: 0, scale: 0.94, y: 10, transition: { duration: 0.15, ease: EASE_APPLE } }
            }
            transition={pickTransition(prefs.accessibility.reduceMotion, SPRING_WINDOW)}
            style={{
              boxShadow: 'var(--swhi-window-shadow)',
              border: '1px solid var(--swhi-glass-outline)',
              willChange: 'transform, opacity',
            }}
            className="swhi-window-glass pointer-events-auto flex h-[min(660px,calc(100vh-100px))] w-[min(900px,calc(100vw-32px))] flex-col overflow-hidden rounded-2xl text-foreground"
          >
            {/* macOS 26 Title Bar */}
            <div
              className="relative flex h-11 shrink-0 items-center justify-between border-b border-border px-4"
              style={{
                background: 'var(--swhi-window-chrome)',
                WebkitBackdropFilter: 'blur(24px) saturate(160%)',
                backdropFilter: 'blur(24px) saturate(160%)',
              }}
            >
              <div
                aria-hidden="true"
                className="swhi-window-skin-hairline pointer-events-none absolute inset-x-0 top-0 h-[2px]"
              />
              <div className="group/lights flex items-center gap-2">
                <button
                  type="button"
                  aria-label="关闭系统设置"
                  onClick={() => core.setSettingsOpen(false)}
                  className="flex h-3 w-3 items-center justify-center rounded-full transition-transform duration-150 hover:scale-110 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  style={{ background: 'var(--swhi-traffic-red)' }}
                >
                  <X
                    className="h-2 w-2 text-[#6b0000] opacity-0 transition-opacity duration-150 group-hover/lights:opacity-100"
                    strokeWidth={2.5}
                  />
                </button>
                <span className="ml-2 text-control font-semibold text-foreground">系统设置</span>
              </div>

              <div className="flex items-center gap-2 text-supporting text-muted-foreground">
                <span className="tabular">
                  v{revision} ·{' '}
                  {prefSync === 'saving'
                    ? '保存中…'
                    : prefSync === 'unsynced'
                      ? '未同步'
                      : prefSync === 'conflict'
                        ? '存在冲突'
                        : '已同步'}
                </span>
                <CloseButton
                  size="sm"
                  aria-label="关闭设置窗口"
                  onClick={() => core.setSettingsOpen(false)}
                />
              </div>
            </div>

            {prefError && (
              <div className="flex items-center justify-between border-b border-warning/25 bg-warning-soft px-4 py-2 text-supporting text-warning">
                <span>{prefError}</span>
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() =>
                    prefSync === 'conflict'
                      ? void workspace.reloadPreferencesFromServer()
                      : void workspace.flushPreferences()
                  }
                >
                  {prefSync === 'conflict' ? '拉取最新' : '重试'}
                </Button>
              </div>
            )}

            {/* Canonical macOS 26 Sidebar (with MagicUI ProgressiveBlur) + ScrollArea Stage */}
            <div className="flex min-h-0 flex-1 overflow-hidden">
              <aside
                aria-label="设置分类"
                className="macos-sidebar-glass flex w-56 shrink-0 flex-col overflow-hidden border-r border-sidebar-border"
              >
                <SidebarContent className="px-2.5 py-3">
                  <div className="space-y-0.5">
                    {tabs.map(({ id, label, Icon }) => (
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
              </aside>

              <ScrollArea
                className="macos-stage-surface min-h-0 flex-1 [--scroll-fade-color:var(--background)]"
                contentClassName="p-6"
              >
                <main>
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.div
                      key={tab}
                      initial={prefs.accessibility.reduceMotion ? false : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={prefs.accessibility.reduceMotion ? undefined : { opacity: 0, y: -4 }}
                      transition={pickTransition(prefs.accessibility.reduceMotion, {
                        duration: 0.14,
                        ease: EASE_APPLE,
                      })}
                    >
                      {tab === 'appearance' && (
                        <div className="space-y-6">
                          <SettingsGroup title="外观">
                            <SettingsRow
                              label="主题模式"
                              control={
                                <Tabs
                                  value={prefs.theme}
                                  onValueChange={(v) =>
                                    workspace.updatePreferences((p) => ({ ...p, theme: v as ThemeMode }))
                                  }
                                >
                                  <TabsList size="sm" aria-label="主题模式">
                                    <TabsTrigger value="light" data-testid="settings-theme-light">
                                      浅色
                                    </TabsTrigger>
                                    <TabsTrigger value="dark" data-testid="settings-theme-dark">
                                      深色
                                    </TabsTrigger>
                                    <TabsTrigger value="system" data-testid="settings-theme-system">
                                      系统
                                    </TabsTrigger>
                                  </TabsList>
                                </Tabs>
                              }
                            />
                            <SettingsRow
                              label="字体大小"
                              control={
                                <Tabs
                                  value={prefs.fontScale}
                                  onValueChange={(v) =>
                                    workspace.updatePreferences((p) => ({
                                      ...p,
                                      fontScale: v as FontScale,
                                    }))
                                  }
                                >
                                  <TabsList size="sm" aria-label="字体大小">
                                    <TabsTrigger value="compact" data-testid="settings-font-scale-compact">
                                      紧凑
                                    </TabsTrigger>
                                    <TabsTrigger value="default" data-testid="settings-font-scale-default">
                                      标准
                                    </TabsTrigger>
                                    <TabsTrigger value="large" data-testid="settings-font-scale-large">
                                      大号
                                    </TabsTrigger>
                                  </TabsList>
                                </Tabs>
                              }
                            />
                          </SettingsGroup>

                          <SettingsGroup title="主题皮肤">
                            <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3">
                              {SKIN_CATALOG.map((skin) => {
                                const active = prefs.skinId === skin.id;
                                return (
                                  <button
                                    key={skin.id}
                                    type="button"
                                    data-testid={`settings-skin-${skin.id}`}
                                    aria-pressed={active}
                                    onClick={() =>
                                      workspace.updatePreferences((p) => ({ ...p, skinId: skin.id }))
                                    }
                                    className={`app-press overflow-hidden rounded-xl border text-left transition-all ${
                                      active
                                        ? 'border-primary ring-2 ring-primary'
                                        : 'border-border hover:border-foreground/35'
                                    }`}
                                  >
                                    <div
                                      className="relative h-20 w-full overflow-hidden p-2"
                                      style={{ background: skin.previewGradient }}
                                    >
                                      <div className="flex h-full w-full overflow-hidden rounded-md border border-white/25 bg-white/80 shadow-soft backdrop-blur-sm dark:bg-slate-900/75">
                                        <div
                                          className="h-full w-1/3 border-r border-black/10 p-1.5 dark:border-white/10"
                                          style={{
                                            background: `linear-gradient(180deg, ${skin.highlightSwatch}24 0%, transparent 100%)`,
                                          }}
                                        >
                                          <div className="mb-1 flex gap-0.5">
                                            <span className="size-1 rounded-full bg-rose-400" />
                                            <span className="size-1 rounded-full bg-amber-400" />
                                            <span className="size-1 rounded-full bg-emerald-400" />
                                          </div>
                                          <div
                                            className="mt-1.5 h-2 w-full rounded-[3px]"
                                            style={{ backgroundColor: `${skin.accentSwatch}30` }}
                                          />
                                          <div className="mt-1 h-1.5 w-3/4 rounded-[2px] bg-black/10 dark:bg-white/15" />
                                        </div>
                                        <div className="flex flex-1 flex-col justify-between p-1.5">
                                          <div className="flex items-center justify-between">
                                            <div className="h-1.5 w-8 rounded-[2px] bg-black/20 dark:bg-white/25" />
                                            <div
                                              className="h-2.5 w-6 rounded-full"
                                              style={{ backgroundColor: skin.accentSwatch }}
                                            />
                                          </div>
                                          <div className="space-y-1">
                                            <div className="h-1.5 w-full rounded-[2px] bg-black/10 dark:bg-white/15" />
                                            <div className="h-1.5 w-4/5 rounded-[2px] bg-black/10 dark:bg-white/15" />
                                          </div>
                                        </div>
                                      </div>
                                      <span className="absolute right-1.5 top-1.5 rounded-full bg-black/45 px-2 py-0.5 text-supporting font-medium leading-none text-white backdrop-blur-md">
                                        {skin.badge}
                                      </span>
                                    </div>

                                    <div className="flex items-center gap-2 px-3 py-2.5">
                                      <span
                                        className="size-2.5 shrink-0 rounded-full ring-1 ring-black/10"
                                        style={{ backgroundColor: skin.accentSwatch }}
                                      />
                                      <span className="truncate text-control font-medium text-foreground">
                                        {skin.name}
                                      </span>
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          </SettingsGroup>

                          <SettingsGroup title="桌面壁纸">
                            {prefs.skinId !== 'default' && (
                              <div className="flex items-center justify-between gap-3 border-b border-border bg-accent/50 px-4 py-2.5 text-supporting">
                                <span className="text-accent-foreground">
                                  当前使用「{getSkinById(prefs.skinId).name}」背景
                                </span>
                                <Button
                                  type="button"
                                  size="xs"
                                  variant="outline"
                                  onClick={() =>
                                    workspace.updatePreferences((p) => ({ ...p, skinId: 'default' }))
                                  }
                                >
                                  恢复默认
                                </Button>
                              </div>
                            )}
                            <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3">
                              {WALLPAPER_CATALOG.map((wp) => {
                                const active = prefs.skinId === 'default' && prefs.wallpaperId === wp.id;
                                return (
                                  <button
                                    key={wp.id}
                                    type="button"
                                    data-testid={`settings-wallpaper-${wp.id}`}
                                    onClick={() =>
                                      workspace.updatePreferences((p) => ({
                                        ...p,
                                        wallpaperId: wp.id,
                                        skinId: 'default',
                                      }))
                                    }
                                    className={`app-press overflow-hidden rounded-xl border text-left transition-all ${
                                      active
                                        ? 'border-primary ring-2 ring-primary'
                                        : 'border-border hover:border-foreground/35'
                                    }`}
                                  >
                                    <div className="h-20 w-full" style={{ background: wp.previewGradient }} />
                                    <div className="px-3 py-2.5">
                                      <div className="truncate text-control font-medium text-foreground">
                                        {wp.name}
                                      </div>
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          </SettingsGroup>
                        </div>
                      )}

                      {tab === 'dock' && (
                        <SettingsGroup title="程序坞">
                          <SettingsRow
                            label="位置"
                            control={
                              <Tabs
                                value={prefs.dock.position}
                                onValueChange={(v) =>
                                  workspace.updatePreferences((p) => ({
                                    ...p,
                                    dock: { ...p.dock, position: v as DockPosition },
                                  }))
                                }
                              >
                                <TabsList size="sm" aria-label="程序坞位置">
                                  <TabsTrigger value="bottom" data-testid="settings-dock-pos-bottom">
                                    底部
                                  </TabsTrigger>
                                  <TabsTrigger value="left" data-testid="settings-dock-pos-left">
                                    左侧
                                  </TabsTrigger>
                                  <TabsTrigger value="right" data-testid="settings-dock-pos-right">
                                    右侧
                                  </TabsTrigger>
                                </TabsList>
                              </Tabs>
                            }
                          />
                          <SettingsRow
                            label="图标尺寸"
                            control={
                              <div className="flex items-center gap-3">
                                <Slider
                                  aria-label="程序坞图标尺寸"
                                  min={44}
                                  max={72}
                                  step={2}
                                  value={[prefs.dock.iconSize]}
                                  onValueChange={(vals) => {
                                    const next = vals[0];
                                    if (typeof next === 'number') {
                                      workspace.updatePreferences((p) => ({
                                        ...p,
                                        dock: { ...p.dock, iconSize: next },
                                      }));
                                    }
                                  }}
                                  className="w-36"
                                />
                                <span className="tabular w-10 text-right font-mono text-supporting text-muted-foreground">
                                  {prefs.dock.iconSize}px
                                </span>
                              </div>
                            }
                          />
                          <SettingsRow
                            label="悬停放大"
                            control={
                              <Switch
                                aria-label="悬停放大"
                                checked={prefs.dock.magnification}
                                onCheckedChange={(checked) =>
                                  workspace.updatePreferences((p) => ({
                                    ...p,
                                    dock: { ...p.dock, magnification: checked },
                                  }))
                                }
                              />
                            }
                          />
                          <SettingsRow
                            label="自动隐藏"
                            control={
                              <Switch
                                aria-label="自动隐藏"
                                checked={prefs.dock.autoHide}
                                onCheckedChange={(checked) =>
                                  workspace.updatePreferences((p) => ({
                                    ...p,
                                    dock: { ...p.dock, autoHide: checked },
                                  }))
                                }
                              />
                            }
                          />
                        </SettingsGroup>
                      )}

                      {tab === 'widgets' && (
                        <SettingsGroup title="桌面小组件">
                          {effectiveWidgets.map((def) => {
                            const enabled = prefs.widgets.items.some((w) => w.widgetId === def.id);
                            return (
                              <SettingsRow
                                key={def.id}
                                label={def.title}
                                control={
                                  <Switch
                                    aria-label={`启用小组件：${def.title}`}
                                    data-testid={`settings-widget-toggle-${def.id}`}
                                    checked={enabled}
                                    onCheckedChange={() => toggleWidget(def.id)}
                                  />
                                }
                              />
                            );
                          })}
                        </SettingsGroup>
                      )}

                      {tab === 'accessibility' && (
                        <SettingsGroup title="辅助功能">
                          <SettingsRow
                            label="减弱动态效果"
                            control={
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
                            }
                          />
                          <SettingsRow
                            label="降低毛玻璃透明度"
                            control={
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
                            }
                          />
                          <SettingsRow
                            label="恢复默认偏好"
                            control={
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => void workspace.resetPreferencesToDefault()}
                              >
                                <RotateCcw size={15} />
                                恢复默认
                              </Button>
                            }
                          />
                        </SettingsGroup>
                      )}

                      {tab === 'account' && (
                        <SettingsGroup title="账户与会话">
                          <SettingsRow
                            label="姓名"
                            control={
                              <span className="text-control font-medium text-foreground">
                                {session?.user?.displayName}
                              </span>
                            }
                          />
                          <SettingsRow
                            label="账号"
                            control={
                              <span className="font-mono text-control text-muted-foreground">
                                {session?.user?.login}
                              </span>
                            }
                          />
                          <SettingsRow
                            label="角色"
                            control={
                              <span className="text-control text-muted-foreground">
                                {session?.user?.roles.join(', ') || 'employee'}
                              </span>
                            }
                          />
                          <SettingsRow
                            label="会话到期"
                            control={
                              <span className="tabular font-mono text-supporting text-muted-foreground">
                                {session?.expiresAt
                                  ? new Date(session.expiresAt).toLocaleString('zh-CN')
                                  : '-'}
                              </span>
                            }
                          />
                          <SettingsRow
                            label="会话操作"
                            control={
                              <div className="flex gap-2">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    core.setSettingsOpen(false);
                                    void workspace.lock();
                                  }}
                                >
                                  <Lock size={15} />
                                  锁定屏幕
                                </Button>
                                <Button
                                  size="sm"
                                  variant="destructive"
                                  onClick={() => {
                                    core.setSettingsOpen(false);
                                    void workspace.logout();
                                  }}
                                >
                                  <LogOut size={15} />
                                  退出登录
                                </Button>
                              </div>
                            }
                          />
                        </SettingsGroup>
                      )}

                      {tab === 'about' && (
                        <div className="space-y-4">
                          <div className="surface-frame flex items-center gap-4 p-5">
                            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-card p-2 shadow-soft ring-1 ring-border">
                              <BrandLogo className="h-full w-full" aria-label="InupediaOS" />
                            </div>
                            <div>
                              <h2 className="text-detail-title font-semibold tracking-tight text-foreground">
                                InupediaOS
                              </h2>
                              <p className="text-supporting text-muted-foreground">
                                Designed &amp; Developed by Inupedia
                              </p>
                            </div>
                          </div>
                          <SettingsGroup title="系统信息">
                            <SettingsRow
                              label="系统名称"
                              control={<span className="text-control font-semibold text-foreground">InupediaOS</span>}
                            />
                            <SettingsRow
                              label="作者"
                              control={<span className="text-control font-medium text-primary">Inupedia</span>}
                            />
                            <SettingsRow
                              label="版本"
                              control={<span className="font-mono text-control text-muted-foreground">v0.2.0</span>}
                            />
                            <SettingsRow
                              label="运行环境"
                              control={
                                <span className="font-mono text-control text-muted-foreground">
                                  {workspace.runtime.kind}
                                </span>
                              }
                            />
                            <SettingsRow
                              label="本地能力"
                              control={
                                <span className="font-mono text-supporting text-muted-foreground">
                                  {capabilities
                                    ? `FS:${String(capabilities.localFilesystem)} · Proc:${String(capabilities.localProcess)} · Sandbox:${String(capabilities.localSandbox)}`
                                    : '检测中…'}
                                </span>
                              }
                            />
                          </SettingsGroup>
                        </div>
                      )}
                    </motion.div>
                  </AnimatePresence>
                </main>
              </ScrollArea>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
