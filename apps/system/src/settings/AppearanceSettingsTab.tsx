import React from 'react';
import {
  Button,
  SegmentedControl,
  SettingsGroup,
  SettingsRow,
  ToneBadge,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  WALLPAPER_CATALOG,
  getWallpaperById,
  getWallpaperPreviewBackground,
} from '@swhi/system-ui';
import type {
  AccentColorId,
  ControlDensity,
  FestiveId,
  FestiveOverlayMode,
  FontScale,
  SurfaceMaterial,
  ThemeMode,
  UserPreferences,
} from '@swhi/system-contracts';
import {
  ACCENT_COLOR_PRESETS,
  BUILTIN_THEME_PACKAGES,
  CONTROL_DENSITY_OPTIONS,
  FESTIVE_OVERLAY_CATALOG,
  SURFACE_MATERIAL_OPTIONS,
  defaultThemeRegistry,
  getFestiveOverlayById,
} from '@swhi/system-theme';
import { Check, RotateCcw, Sparkles } from '@swhi/system-ui/icons';
import { applyThemeBundle, isThemeCustomized } from './appearance-preset';
import { AppearanceLivePreview } from './AppearanceLivePreview';

export interface AppearanceSettingsTabProps {
  prefs: UserPreferences;
  resolvedTheme: 'light' | 'dark';
  festiveId?: FestiveId | null;
  onUpdatePreferences: (updater: (prev: UserPreferences) => UserPreferences) => void;
}

export const AppearanceSettingsTab: React.FC<AppearanceSettingsTabProps> = ({
  prefs,
  resolvedTheme,
  festiveId = null,
  onUpdatePreferences,
}) => {
  const activePkg = defaultThemeRegistry.get(prefs.themeId);
  const darkOnly =
    activePkg.manifest.constraints.supportedModes.length === 1 &&
    activePkg.manifest.constraints.supportedModes[0] === 'dark';
  const showCustomBanner = isThemeCustomized(prefs, activePkg);
  const activeFestival = getFestiveOverlayById(festiveId);
  const festiveMode = prefs.festiveOverlay.mode;

  const festiveStatusLabel = prefs.accessibility.reduceMotion
    ? '减弱动态已暂停'
    : prefs.accessibility.highContrast
      ? '高对比度已暂停'
      : festiveMode === 'off'
        ? '已关闭'
        : festiveMode === 'auto' && prefs.themeId === 'command'
          ? '指挥舱默认静音'
          : activeFestival
            ? `已生效 · ${activeFestival.shortName}`
            : '非节日静默';

  return (
    <div className="space-y-6">
      <AppearanceLivePreview prefs={prefs} resolvedTheme={resolvedTheme} festiveId={festiveId} />

      {showCustomBanner && (
        <div
          data-testid="appearance-custom-state"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3"
        >
          <div className="min-w-0">
            <p className="text-control font-medium text-foreground">已自定义搭配</p>
            <p className="truncate text-caption text-muted-foreground">{activePkg.manifest.name}</p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="appearance-restore-preset"
            onClick={() =>
              onUpdatePreferences((current) => applyThemeBundle(current, activePkg))
            }
          >
            <RotateCcw size={14} />
            恢复主题默认
          </Button>
        </div>
      )}

      {/* Visual-Language Theme Gallery (5 distinct OS personalities) */}
      <SettingsGroup title="工作台主题">
        <div className="p-4">
          <div className="grid grid-cols-1 gap-3 @[26rem]/settings:grid-cols-2 @[40rem]/settings:grid-cols-3">
            {BUILTIN_THEME_PACKAGES.map((pkg) => {
              const active = prefs.themeId === pkg.manifest.id;
              const isDarkOnlyPkg =
                pkg.manifest.constraints.supportedModes.length === 1 &&
                pkg.manifest.constraints.supportedModes[0] === 'dark';
              const cardMode: 'light' | 'dark' = isDarkOnlyPkg ? 'dark' : resolvedTheme;
              const wp = getWallpaperById(pkg.manifest.defaults.wallpaperId);
              const canvasBg =
                cardMode === 'dark'
                  ? pkg.manifest.swatches.canvasDark
                  : pkg.manifest.swatches.canvasLight;

              return (
                <button
                  key={pkg.manifest.id}
                  type="button"
                  data-testid={`settings-skin-${pkg.manifest.id}`}
                  aria-pressed={active}
                  onClick={() =>
                    onUpdatePreferences((current) => applyThemeBundle(current, pkg))
                  }
                  className={`app-press overflow-hidden rounded-md border text-left transition-[box-shadow,filter,transform] ${
                    active
                      ? 'border-primary ring-2 ring-primary'
                      : 'border-border hover:brightness-[1.03]'
                  }`}
                >
                  <div
                    className="flex min-h-[96px] flex-col justify-between gap-2 overflow-hidden p-2.5"
                    style={getWallpaperPreviewBackground(wp, cardMode)}
                  >
                    <div className="flex justify-end">
                      <span className="whitespace-nowrap rounded-full bg-black/55 px-2 py-0.5 text-caption font-medium leading-none text-white">
                        {pkg.manifest.badge}
                      </span>
                    </div>
                    {/* Miniature theme geometry & surface sample */}
                    <div
                      className="flex h-11 items-center justify-between border border-white/25 px-2.5 shadow-soft"
                      style={{
                        backgroundColor: canvasBg,
                        borderRadius: `${pkg.manifest.previewMeta.sampleRadiusPx}px`,
                      }}
                    >
                      <div className="flex items-center gap-1.5">
                        <span
                          className="h-4 w-7"
                          style={{
                            backgroundColor: pkg.manifest.swatches.primary,
                            borderRadius: `${Math.max(1, Math.round(pkg.manifest.previewMeta.sampleRadiusPx * 0.6))}px`,
                          }}
                        />
                        <span
                          className="size-4"
                          style={{
                            backgroundColor: pkg.manifest.swatches.secondary,
                            borderRadius: `${Math.max(1, Math.round(pkg.manifest.previewMeta.sampleRadiusPx * 0.6))}px`,
                          }}
                        />
                      </div>
                      <span
                        className={`truncate text-caption font-medium ${
                          cardMode === 'dark' ? 'text-white/75' : 'text-black/65'
                        }`}
                      >
                        {pkg.manifest.previewMeta.radiusLabel}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 bg-card px-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-control font-medium text-foreground">
                        {pkg.manifest.name}
                      </p>
                      <p className="truncate text-caption text-muted-foreground">
                        {pkg.manifest.previewMeta.fontLabel} · {pkg.manifest.previewMeta.motionLabel}
                      </p>
                    </div>
                    {active && (
                      <Check size={14} className="shrink-0 text-primary" aria-hidden="true" />
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </SettingsGroup>

      {/* Core User-Overridable Appearance Dimensions */}
      <SettingsGroup title="基础外观">
        <SettingsRow
          label="颜色模式"
          control={
            darkOnly ? (
              <div className="flex items-center gap-2">
                <ToneBadge tone="info" data-testid="settings-theme-dark-only">
                  深色专属
                </ToneBadge>
              </div>
            ) : (
              <SegmentedControl<ThemeMode>
                ariaLabel="颜色模式"
                value={prefs.theme}
                onValueChange={(theme) => onUpdatePreferences((p) => ({ ...p, theme }))}
                options={[
                  { value: 'light', label: '浅色', testId: 'settings-theme-light' },
                  { value: 'dark', label: '深色', testId: 'settings-theme-dark' },
                  { value: 'system', label: '系统', testId: 'settings-theme-system' },
                ]}
              />
            )
          }
        />
        <SettingsRow
          label="控件密度"
          control={
            <SegmentedControl<ControlDensity>
              ariaLabel="控件密度"
              value={prefs.density}
              onValueChange={(density) => onUpdatePreferences((p) => ({ ...p, density }))}
              options={CONTROL_DENSITY_OPTIONS.map((d) => ({
                value: d.id,
                label: d.name,
                testId: `settings-density-${d.id}`,
              }))}
            />
          }
        />
        <SettingsRow
          label="强调色"
          control={
            <div className="flex flex-wrap items-center justify-end gap-2">
              {ACCENT_COLOR_PRESETS.map((opt) => {
                const active = prefs.accentColor === opt.id;
                return (
                  <Tooltip key={opt.id}>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        aria-label={`强调色：${opt.name}`}
                        aria-pressed={active}
                        data-testid={`settings-accent-${opt.id}`}
                        onClick={() =>
                          onUpdatePreferences((p) => ({
                            ...p,
                            accentColor: opt.id as AccentColorId,
                          }))
                        }
                        className={`inline-flex h-7 items-center justify-center rounded-full border transition-[background-color,box-shadow,color,transform] ${
                          opt.swatch ? 'w-7' : 'gap-1 px-2.5 text-supporting font-medium'
                        } ${
                          active
                            ? 'border-primary ring-2 ring-primary ring-offset-2 ring-offset-card'
                            : opt.swatch
                              ? 'border-border hover:scale-105'
                              : 'border-border hover:bg-surface-secondary'
                        }`}
                        style={opt.swatch ? { backgroundColor: opt.swatch } : undefined}
                      >
                        {opt.swatch ? (
                          active && <Check size={13} className="text-white" aria-hidden="true" />
                        ) : (
                          <>
                            <Sparkles size={12} aria-hidden="true" />
                            <span>{opt.name}</span>
                          </>
                        )}
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="top">{opt.name}</TooltipContent>
                  </Tooltip>
                );
              })}
              <label
                title="自定义强调色"
                className={`relative inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-supporting font-medium transition-[background-color,box-shadow,color] focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-card ${
                  prefs.accentColor === 'custom'
                    ? 'border-primary ring-2 ring-primary ring-offset-2 ring-offset-card'
                    : 'border-border hover:bg-surface-secondary'
                }`}
              >
                <span
                  className="size-3.5 rounded-full ring-1 ring-black/15"
                  style={{ backgroundColor: prefs.customAccentHex ?? '#0a5fd6' }}
                />
                <span className={prefs.accentColor === 'custom' ? 'tabular font-mono' : undefined}>
                  {prefs.accentColor === 'custom' && prefs.customAccentHex
                    ? prefs.customAccentHex.toUpperCase()
                    : '自定义'}
                </span>
                <input
                  type="color"
                  aria-label="自定义强调色"
                  data-testid="settings-accent-custom"
                  value={prefs.customAccentHex ?? '#0a5fd6'}
                  onChange={(e) => {
                    const hex = e.target.value.toLowerCase();
                    onUpdatePreferences((p) => ({
                      ...p,
                      accentColor: 'custom',
                      customAccentHex: hex,
                    }));
                  }}
                  className="sr-only"
                />
              </label>
            </div>
          }
        />
        <SettingsRow
          label="窗口材质"
          control={
            <SegmentedControl<SurfaceMaterial>
              ariaLabel="窗口材质"
              value={prefs.accessibility.reduceTransparency ? 'solid' : prefs.material}
              onValueChange={(nextMat) => {
                onUpdatePreferences((p) => ({
                  ...p,
                  material: nextMat,
                  accessibility: {
                    ...p.accessibility,
                    reduceTransparency: nextMat === 'solid',
                  },
                }));
              }}
              options={SURFACE_MATERIAL_OPTIONS.map((m) => ({
                value: m.id,
                label: m.name,
                testId: `settings-material-${m.id}`,
              }))}
            />
          }
        />
        <SettingsRow
          label="字体大小"
          control={
            <SegmentedControl<FontScale>
              ariaLabel="字体大小"
              value={prefs.fontScale}
              onValueChange={(fontScale) => onUpdatePreferences((p) => ({ ...p, fontScale }))}
              options={[
                { value: 'compact', label: '紧凑', testId: 'settings-font-scale-compact' },
                { value: 'default', label: '标准', testId: 'settings-font-scale-default' },
                { value: 'large', label: '大号', testId: 'settings-font-scale-large' },
              ]}
            />
          }
        />
      </SettingsGroup>

      {/* Festive Atmosphere Overlay Layer (independent of base theme) */}
      <SettingsGroup title="节日氛围">
        <SettingsRow
          label="触发方式"
          hint={festiveStatusLabel}
          control={
            <SegmentedControl<FestiveOverlayMode>
              ariaLabel="节日氛围触发方式"
              value={festiveMode}
              onValueChange={(mode) =>
                onUpdatePreferences((p) => ({
                  ...p,
                  festiveOverlay: {
                    mode,
                    festivalId:
                      mode === 'manual' ? (p.festiveOverlay.festivalId ?? 'spring-festival') : null,
                  },
                }))
              }
              options={[
                { value: 'auto', label: '自动', testId: 'settings-festive-auto' },
                { value: 'off', label: '关闭', testId: 'settings-festive-off' },
                { value: 'manual', label: '指定', testId: 'settings-festive-manual' },
              ]}
            />
          }
        />
        {festiveMode === 'manual' && (
          <div className="flex flex-wrap gap-2 px-4 py-3">
            {FESTIVE_OVERLAY_CATALOG.map((item) => {
              const active = prefs.festiveOverlay.festivalId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`settings-festive-pick-${item.id}`}
                  aria-pressed={active}
                  onClick={() =>
                    onUpdatePreferences((p) => ({
                      ...p,
                      festiveOverlay: { mode: 'manual', festivalId: item.id as FestiveId },
                    }))
                  }
                  className={`app-press inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-supporting font-medium transition-[background-color,border-color,box-shadow] ${
                    active
                      ? 'border-primary bg-accent text-accent-foreground ring-1 ring-primary'
                      : 'border-border bg-card text-foreground hover:bg-surface-secondary'
                  }`}
                >
                  <span
                    className="size-3 rounded-full"
                    style={{ background: item.previewGradient }}
                    aria-hidden="true"
                  />
                  <span>{item.shortName}</span>
                  <span className="text-caption text-muted-foreground">{item.badge}</span>
                </button>
              );
            })}
          </div>
        )}
      </SettingsGroup>

      {/* Wallpapers: Theme-Exclusive WebP Pairs (5) & Lightweight Vectors (3) */}
      <SettingsGroup title="桌面壁纸">
        <div className="divide-y divide-border">
          {(
            [
              ['theme', '主题专属'],
              ['vector', '轻量矢量'],
            ] as const
          ).map(([category, groupLabel]) => {
            const items = WALLPAPER_CATALOG.filter((w) => w.category === category);
            return (
              <div key={category} className="space-y-3 p-4">
                <div className="flex items-center justify-between text-supporting font-medium text-muted-foreground">
                  <span>{groupLabel}</span>
                  <span className="tabular">{items.length}</span>
                </div>
                <div className="grid grid-cols-1 gap-3 @[22rem]/settings:grid-cols-2 @[34rem]/settings:grid-cols-3">
                  {items.map((wp) => {
                    const active = prefs.wallpaperId === wp.id;
                    return (
                      <button
                        key={wp.id}
                        type="button"
                        data-testid={`settings-wallpaper-${wp.id}`}
                        aria-pressed={active}
                        onClick={() =>
                          onUpdatePreferences((p) => ({
                            ...p,
                            wallpaperId: wp.id,
                          }))
                        }
                        className={`app-press overflow-hidden rounded-md border text-left transition-[box-shadow,filter,transform] ${
                          active
                            ? 'border-primary ring-2 ring-primary'
                            : 'border-border hover:brightness-[1.03]'
                        }`}
                      >
                        <div
                          className="h-16 w-full"
                          style={getWallpaperPreviewBackground(wp, resolvedTheme)}
                        />
                        <div className="flex items-center justify-between gap-2 bg-card px-3 py-2">
                          <span className="truncate text-control font-medium text-foreground">
                            {wp.name}
                          </span>
                          {active && (
                            <Check size={14} className="shrink-0 text-primary" aria-hidden="true" />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </SettingsGroup>
    </div>
  );
};
