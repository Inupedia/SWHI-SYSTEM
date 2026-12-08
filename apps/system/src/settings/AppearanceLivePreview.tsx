import React from 'react';
import type { UserPreferences } from '@swhi/system-contracts';
import {
  SURFACE_MATERIAL_OPTIONS,
  defaultThemeRegistry,
} from '@swhi/system-theme';
import { Button, getWallpaperById } from '@swhi/system-ui';
import { FolderKanban, Layers, Plus, Search, ShieldAlert } from '@swhi/system-ui/icons';

export interface AppearanceLivePreviewProps {
  prefs: UserPreferences;
  resolvedTheme: 'light' | 'dark';
}

/**
 * Live interactive preview stage inside System Settings -> Appearance.
 * Renders real `@swhi/system-ui` tokens and controls over the user's currently selected
 * wallpaper so Theme, Accent, Material, Color Mode, Font Scale, and Wallpaper combinations
 * are immediately visible — while showing that operational status badges stay protected.
 */
export const AppearanceLivePreview: React.FC<AppearanceLivePreviewProps> = ({
  prefs,
  resolvedTheme,
}) => {
  const wallpaper = getWallpaperById(prefs.wallpaperId);
  const themePkg = defaultThemeRegistry.get(prefs.themeId);
  const effectiveMaterialId = prefs.accessibility.reduceTransparency ? 'solid' : prefs.material;
  const materialOption =
    SURFACE_MATERIAL_OPTIONS.find((m) => m.id === effectiveMaterialId) ??
    SURFACE_MATERIAL_OPTIONS[0]!;

  return (
    <div
      data-testid="appearance-live-preview"
      className="relative overflow-hidden rounded-2xl border border-border"
    >
      {/* Live miniature desktop wallpaper backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: `linear-gradient(180deg, ${wallpaper.skyTop} 0%, ${wallpaper.skyMid} 54%, ${wallpaper.skyBottom} 100%)`,
        }}
      >
        <div
          className="absolute -inset-6"
          style={{
            background: `radial-gradient(60% 52% at 22% 24%, ${wallpaper.glowA}, transparent 70%), radial-gradient(55% 48% at 80% 30%, ${wallpaper.glowB}, transparent 72%)`,
          }}
        />
      </div>

      {/* Live preview window floating above the chosen wallpaper */}
      <div className="relative z-10 p-4 sm:p-5">
        <div
          className="swhi-window-glass relative overflow-hidden rounded-xl border text-foreground shadow-modal"
          style={{ borderColor: 'var(--swhi-glass-outline)' }}
        >
          {/* Theme hairline */}
          <div
            aria-hidden="true"
            className="swhi-window-skin-hairline pointer-events-none absolute inset-x-0 top-0 h-[2px]"
          />

          {/* Mini Window Titlebar */}
          <div
            className="flex h-8 items-center justify-between border-b border-border px-3"
            style={{ background: 'var(--swhi-window-chrome)' }}
          >
            <div className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-full" style={{ background: 'var(--swhi-traffic-red)' }} />
              <span className="size-2.5 rounded-full" style={{ background: 'var(--swhi-traffic-yellow)' }} />
              <span className="size-2.5 rounded-full" style={{ background: 'var(--swhi-traffic-green)' }} />
              <span className="ml-2 text-supporting font-medium text-foreground">生产项目管理</span>
            </div>
            <span className="tabular text-supporting text-muted-foreground">
              {themePkg.manifest.name} · {resolvedTheme === 'dark' ? '深色' : '浅色'} · {materialOption.name}
              {prefs.accessibility.highContrast ? ' · 高对比度' : ''}
            </span>
          </div>

          {/* Mini AppShell: Sidebar + Real Business Stage */}
          <div className="grid min-h-[152px] grid-cols-1 sm:grid-cols-[156px_minmax(0,1fr)]">
            {/* Translucent Sidebar */}
            <div className="macos-sidebar-glass hidden flex-col justify-between border-r border-sidebar-border p-2.5 sm:flex">
              <div className="space-y-1">
                <div className="flex items-center gap-2 rounded-lg bg-sidebar-accent px-2.5 py-1.5 text-supporting font-semibold text-sidebar-accent-foreground">
                  <FolderKanban size={14} aria-hidden="true" />
                  <span>项目总览</span>
                </div>
                <div className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-supporting text-sidebar-foreground/80">
                  <Layers size={14} aria-hidden="true" />
                  <span>资源文件</span>
                </div>
                <div className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-supporting text-sidebar-foreground/80">
                  <ShieldAlert size={14} aria-hidden="true" />
                  <span>防汛监测</span>
                </div>
              </div>
              <div className="truncate px-1 text-supporting text-muted-foreground">
                壁纸：{wallpaper.name}
              </div>
            </div>

            {/* Real Business Controls + Protected Status Row */}
            <div className="macos-stage-surface flex flex-col justify-between gap-3 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 rounded-lg border border-input bg-card px-2.5 py-1 text-supporting text-muted-foreground">
                  <Search size={13} aria-hidden="true" />
                  <span>检索工程与测站…</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button type="button" size="xs" tabIndex={-1}>
                    <Plus size={13} aria-hidden="true" />
                    新建项目
                  </Button>
                  <Button type="button" size="xs" variant="outline" tabIndex={-1}>
                    导出
                  </Button>
                </div>
              </div>

              {/* Real status & domain row demonstrating semantic protection */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2">
                <div className="min-w-0">
                  <div className="truncate text-control font-medium text-foreground">
                    骨干水库汛期巡检
                  </div>
                  <div className="tabular text-supporting text-muted-foreground">
                    12 处测站在线 · 水位 142.8m
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-supporting font-medium text-success">
                    <span className="size-1.5 rounded-full bg-success" />
                    正常
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2 py-0.5 text-supporting font-medium text-warning">
                    <span className="size-1.5 rounded-full bg-warning" />
                    预警
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-danger-soft px-2 py-0.5 text-supporting font-medium text-danger">
                    <span className="size-1.5 rounded-full bg-danger" />
                    险情
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
