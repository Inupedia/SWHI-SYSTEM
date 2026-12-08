import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from '@swhi/system-ui/motion';
import {
  BrandLogo,
  Button,
  CloseButton,
  SKIN_CATALOG,
  SettingsGroup,
  SettingsRow,
  Switch,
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

  const tabs: Array<{ id: SettingsTab; label: string; Icon: React.ComponentType<{ className?: string }> }> = [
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
            style={{ willChange: 'transform, opacity' }}
            className="pointer-events-auto flex h-[min(620px,calc(100vh-110px))] w-[min(860px,calc(100vw-32px))] flex-col overflow-hidden rounded-2xl border border-border bg-background text-foreground shadow-2xl"
          >
          {/* Title bar */}
          <div
            className="relative flex h-11 shrink-0 items-center justify-between border-b border-border px-4"
            style={{ background: 'var(--swhi-window-chrome)' }}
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
              <span className="ml-2 text-sm font-semibold">系统设置</span>
            </div>

            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span>
                配置版本 v{revision} ·{' '}
                {prefSync === 'saving'
                  ? '正在保存…'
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
            <div className="flex items-center justify-between border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs text-amber-600 dark:text-amber-300">
              <span>{prefError}</span>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  prefSync === 'conflict'
                    ? void workspace.reloadPreferencesFromServer()
                    : void workspace.flushPreferences()
                }
              >
                {prefSync === 'conflict' ? '拉取最新配置' : '重试同步'}
              </Button>
            </div>
          )}

          {/* Body: Sidebar + Solid High-Contrast Content */}
          <div className="flex min-h-0 flex-1">
            <aside className="w-48 shrink-0 border-r border-border bg-secondary/30 p-3">
              <nav aria-label="设置分类" className="space-y-1">
                {tabs.map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    data-testid={`settings-tab-${id}`}
                    onClick={() => setTab(id)}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors ${
                      tab === id
                        ? 'bg-primary text-primary-foreground'
                        : 'text-foreground hover:bg-secondary'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{label}</span>
                  </button>
                ))}
              </nav>
            </aside>

            <main className="flex-1 overflow-y-auto p-6">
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
                  <SettingsGroup title="外观模式" description="支持浅色、深色或自动跟随操作系统外观">
                    <SettingsRow
                      label="主题模式"
                      control={
                        <div className="inline-flex rounded-lg border border-border p-0.5">
                          {(
                            [
                              { id: 'light', label: '浅色' },
                              { id: 'dark', label: '深色' },
                              { id: 'system', label: '系统' },
                            ] as Array<{ id: ThemeMode; label: string }>
                          ).map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              data-testid={`settings-theme-${item.id}`}
                              onClick={() =>
                                workspace.updatePreferences((p) => ({ ...p, theme: item.id }))
                              }
                              className={`rounded-md px-3 py-1 text-xs font-medium ${
                                prefs.theme === item.id
                                  ? 'bg-primary text-primary-foreground'
                                  : 'text-muted-foreground hover:text-foreground'
                              }`}
                            >
                              {item.label}
                            </button>
                          ))}
                        </div>
                      }
                    />
                    <SettingsRow
                      label="全局字体大小"
                      hint="统一缩放系统桌面与全部已打开业务应用的文字及列表高度"
                      control={
                        <div className="inline-flex rounded-lg border border-border p-0.5">
                          {(
                            [
                              { id: 'compact', label: '紧凑' },
                              { id: 'default', label: '标准' },
                              { id: 'large', label: '大号' },
                            ] as Array<{ id: FontScale; label: string }>
                          ).map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              data-testid={`settings-font-scale-${item.id}`}
                              onClick={() =>
                                workspace.updatePreferences((p) => ({ ...p, fontScale: item.id }))
                              }
                              className={`rounded-md px-3 py-1 text-xs font-medium ${
                                prefs.fontScale === item.id
                                  ? 'bg-primary text-primary-foreground'
                                  : 'text-muted-foreground hover:text-foreground'
                              }`}
                            >
                              {item.label}
                            </button>
                          ))}
                        </div>
                      }
                    />
                  </SettingsGroup>

                  <SettingsGroup
                    title="节日与主题皮肤"
                    description="一键切换桌面背景与全部应用外壳点缀色（所有独立业务应用通过 SDK 自动适配，无需改业务代码）"
                  >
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
                            className={`group overflow-hidden rounded-xl border text-left transition-all ${
                              active
                                ? 'border-primary ring-2 ring-primary'
                                : 'border-border hover:border-foreground/40'
                            }`}
                          >
                            {/* Mini macOS 26 desktop + translucent window shell preview */}
                            <div
                              className="relative h-20 w-full overflow-hidden p-2"
                              style={{ background: skin.previewGradient }}
                            >
                              <div className="flex h-full w-full overflow-hidden rounded-md border border-white/25 bg-white/80 shadow-sm backdrop-blur-sm dark:bg-slate-900/75">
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
                              <span className="absolute right-1.5 top-1.5 rounded-full bg-black/45 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-md">
                                {skin.badge}
                              </span>
                            </div>

                            <div className="flex items-start justify-between gap-2 p-2.5">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 text-xs font-semibold">
                                  <span
                                    className="size-2.5 shrink-0 rounded-full ring-1 ring-black/10"
                                    style={{ backgroundColor: skin.accentSwatch }}
                                  />
                                  <span className="truncate">{skin.name}</span>
                                </div>
                                <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
                                  {skin.subtitle}
                                </div>
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </SettingsGroup>

                  <SettingsGroup title="桌面壁纸" description="全部为自托管原创矢量壁纸，零第三方版权风险">
                    {prefs.skinId !== 'default' && (
                      <div className="flex items-center justify-between gap-3 border-b border-border bg-accent/50 px-4 py-2.5 text-xs">
                        <span className="text-accent-foreground">
                          当前正在显示「{getSkinById(prefs.skinId).name}」节日配套背景；选择下方个人壁纸将切回「经纬蓝」标准皮肤。
                        </span>
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          onClick={() =>
                            workspace.updatePreferences((p) => ({ ...p, skinId: 'default' }))
                          }
                        >
                          恢复默认皮肤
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
                            className={`overflow-hidden rounded-xl border text-left transition-all ${
                              active
                                ? 'border-primary ring-2 ring-primary'
                                : 'border-border hover:border-foreground/40'
                            }`}
                          >
                            <div className="h-20 w-full" style={{ background: wp.previewGradient }} />
                            <div className="p-2">
                              <div className="text-xs font-semibold">{wp.name}</div>
                              <div className="truncate text-[11px] text-muted-foreground">
                                {wp.subtitle}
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
                <SettingsGroup title="程序坞配置" description="更改后实时重新计算桌面工作区与窗口边界">
                  <SettingsRow
                    label="程序坞位置"
                    control={
                      <div className="inline-flex rounded-lg border border-border p-0.5">
                        {(
                          [
                            { id: 'bottom', label: '底部' },
                            { id: 'left', label: '左侧' },
                            { id: 'right', label: '右侧' },
                          ] as Array<{ id: DockPosition; label: string }>
                        ).map((pos) => (
                          <button
                            key={pos.id}
                            type="button"
                            data-testid={`settings-dock-pos-${pos.id}`}
                            onClick={() =>
                              workspace.updatePreferences((p) => ({
                                ...p,
                                dock: { ...p.dock, position: pos.id },
                              }))
                            }
                            className={`rounded-md px-3 py-1 text-xs font-medium ${
                              prefs.dock.position === pos.id
                                ? 'bg-primary text-primary-foreground'
                                : 'text-muted-foreground hover:text-foreground'
                            }`}
                          >
                            {pos.label}
                          </button>
                        ))}
                      </div>
                    }
                  />
                  <SettingsRow
                    label="图标尺寸"
                    hint={`当前 ${prefs.dock.iconSize}px`}
                    control={
                      <input
                        type="range"
                        min={44}
                        max={72}
                        step={2}
                        aria-label="程序坞图标尺寸"
                        value={prefs.dock.iconSize}
                        onChange={(e) =>
                          workspace.updatePreferences((p) => ({
                            ...p,
                            dock: { ...p.dock, iconSize: Number(e.target.value) },
                          }))
                        }
                        className="w-36 accent-primary"
                      />
                    }
                  />
                  <SettingsRow
                    label="悬停放大效果"
                    hint="鼠标经过程序坞时平滑放大邻近图标"
                    control={
                      <Switch
                        aria-label="悬停放大效果"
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
                    label="自动隐藏程序坞"
                    control={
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
                    }
                  />
                </SettingsGroup>
              )}

              {tab === 'widgets' && (
                <SettingsGroup
                  title="桌面小组件管理"
                  description="仅包含系统原生组件与标准受控数据渲染器，不执行外部任意脚本"
                >
                  {effectiveWidgets.map((def) => {
                    const enabled = prefs.widgets.items.some((w) => w.widgetId === def.id);
                    return (
                      <SettingsRow
                        key={def.id}
                        label={`${def.title}${def.source === 'system' ? '' : ` (${def.source})`}`}
                        hint={def.description}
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
                <SettingsGroup title="辅助功能与性能降级">
                  <SettingsRow
                    label="减弱动态效果"
                    hint="禁用窗口、程序坞与浮层的缩放及弹簧动画"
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
                    hint="以高对比实色表面替代 backdrop-filter 模糊，适配高对比度与低功耗设备"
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
                    hint="将主题、壁纸、程序坞和小组件布局恢复为系统默认值"
                    control={
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void workspace.resetPreferencesToDefault()}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        恢复默认
                      </Button>
                    }
                  />
                </SettingsGroup>
              )}

              {tab === 'account' && (
                <SettingsGroup title="当前员工会话" description="所有会话状态以平台后端数据库为准">
                  <SettingsRow label="姓名" control={<span className="text-sm font-medium">{session?.user?.displayName}</span>} />
                  <SettingsRow label="登录账号" control={<span className="font-mono text-xs">{session?.user?.login}</span>} />
                  <SettingsRow
                    label="系统角色"
                    control={
                      <span className="text-xs text-muted-foreground">
                        {session?.user?.roles.join(', ') || 'employee'}
                      </span>
                    }
                  />
                  <SettingsRow
                    label="会话绝对过期时间"
                    control={
                      <span className="font-mono text-xs text-muted-foreground">
                        {session?.expiresAt ? new Date(session.expiresAt).toLocaleString('zh-CN') : '-'}
                      </span>
                    }
                  />
                  <SettingsRow
                    label="安全操作"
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
                          <Lock className="h-3.5 w-3.5" />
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
                          <LogOut className="h-3.5 w-3.5" />
                          退出登录
                        </Button>
                      </div>
                    }
                  />
                </SettingsGroup>
              )}

              {tab === 'about' && (
                <div className="space-y-4">
                  <div className="flex items-center gap-4 rounded-2xl border border-border bg-card p-5 shadow-sm">
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white p-2 shadow-sm ring-1 ring-border dark:bg-[#1e2433]">
                      <BrandLogo className="h-full w-full" aria-label="InupediaOS" />
                    </div>
                    <div>
                      <h2 className="text-lg font-semibold tracking-tight text-foreground">InupediaOS</h2>
                      <p className="text-xs text-muted-foreground">
                        SWHI 企业数字工作空间 · Designed &amp; Developed by Inupedia
                      </p>
                    </div>
                  </div>
                  <SettingsGroup
                    title="系统信息"
                    description="Desktop First · Headless Core · SDK Driven · Native Ready Architecture"
                  >
                    <SettingsRow label="操作系统名称" control={<span className="text-xs font-semibold text-foreground">InupediaOS</span>} />
                    <SettingsRow label="开发者署名" control={<span className="text-xs font-medium text-primary">Inupedia</span>} />
                    <SettingsRow label="系统版本" control={<span className="font-mono text-xs">v0.2.0-phase2.1</span>} />
                    <SettingsRow label="当前运行环境" control={<span className="font-mono text-xs">{workspace.runtime.kind}</span>} />
                    <SettingsRow
                      label="本地文件系统 / 进程 / Sandbox"
                      hint="Web Runtime 下明确不可用（NOT_SUPPORTED），不伪装成功"
                      control={
                        <span className="text-xs text-muted-foreground">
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
          </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
