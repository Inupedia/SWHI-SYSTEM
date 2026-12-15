import React from 'react';
import {
  Button,
  SegmentedControl,
  SettingsGroup,
  SettingsRow,
  Switch,
  WALLPAPER_CATALOG,
} from '@swhi/system-ui';
import type {
  AccentColorId,
  FontScale,
  SurfaceMaterial,
  ThemeMode,
  UserPreferences,
} from '@swhi/system-contracts';
import {
  ACCENT_COLOR_PRESETS,
  BUILTIN_THEME_PACKAGES,
  BUILTIN_THEME_PRESETS,
  SURFACE_MATERIAL_OPTIONS,
  toLegacySkinId,
} from '@swhi/system-theme';
import { Check, RotateCcw, Sparkles } from '@swhi/system-ui/icons';
import {
  applyPresetPreferences,
  isPresetMatched,
  isReduceTransparencyActive,
  toggleReduceTransparencyPreferences,
} from './appearance-preset';
import { AppearanceLivePreview } from './AppearanceLivePreview';

export interface AppearanceSettingsTabProps {
  prefs: UserPreferences;
  resolvedTheme: 'light' | 'dark';
  onUpdatePreferences: (updater: (prev: UserPreferences) => UserPreferences) => void;
}

export const AppearanceSettingsTab: React.FC<AppearanceSettingsTabProps> = ({
  prefs,
  resolvedTheme,
  onUpdatePreferences,
}) => {
  const sourcePreset = BUILTIN_THEME_PRESETS.find((preset) => preset.id === prefs.presetId);
  const showCustomBanner = Boolean(sourcePreset && !isPresetMatched(prefs, sourcePreset));

  return (
    <div className="space-y-6">
      {/* Live real-component preview stage */}
      <AppearanceLivePreview prefs={prefs} resolvedTheme={resolvedTheme} />

      {showCustomBanner && sourcePreset && (
        <div
          data-testid="appearance-custom-state"
          className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3"
        >
          <div className="min-w-0">
            <p className="text-control font-medium text-foreground">自定义</p>
            <p className="truncate text-caption text-muted-foreground">{sourcePreset.name}</p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="appearance-restore-preset"
            onClick={() =>
              onUpdatePreferences((current) => applyPresetPreferences(current, sourcePreset))
            }
          >
            <RotateCcw size={14} />
            恢复预设
          </Button>
        </div>
      )}

      <SettingsGroup title="推荐外观">
        <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3">
          {BUILTIN_THEME_PRESETS.map((preset) => {
            const matched = isPresetMatched(prefs, preset);
            const customized = prefs.presetId === preset.id && !matched;
            const pkg = BUILTIN_THEME_PACKAGES.find(
              (item) => item.manifest.id === preset.themeId
            );
            const wallpaper = WALLPAPER_CATALOG.find(
              (item) => item.id === preset.recommendedWallpaperId
            );
            return (
              <button
                key={preset.id}
                type="button"
                data-testid={`settings-preset-${preset.id}`}
                aria-pressed={matched}
                onClick={() =>
                  onUpdatePreferences((current) => applyPresetPreferences(current, preset))
                }
                className={`app-press overflow-hidden rounded-xl border text-left transition-[box-shadow,filter,transform] ${
                  matched
                    ? 'border-primary ring-2 ring-primary'
                    : 'border-border hover:brightness-[1.03]'
                }`}
              >
                <div
                  className="relative h-[92px]"
                  style={{ background: wallpaper?.previewGradient }}
                >
                  <div className="absolute inset-x-2 top-2 h-4 rounded-md bg-card/85 shadow-soft" />
                  <div className="absolute inset-x-5 top-8 bottom-5 rounded-md border border-border bg-card/80 shadow-soft">
                    <span
                      className="absolute top-2 left-2 size-2 rounded-full"
                      style={{
                        backgroundColor: pkg?.manifest.swatches.primary ?? '#0a5fd6',
                      }}
                    />
                  </div>
                  <div className="absolute inset-x-0 bottom-1.5 flex justify-center gap-1">
                    <span className="size-2 rounded-[3px] bg-card" />
                    <span className="size-2 rounded-[3px] bg-card" />
                    <span className="size-2 rounded-[3px] bg-card" />
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 bg-card px-3 py-2">
                  <span className="truncate text-control font-medium text-foreground">
                    {preset.name}
                  </span>
                  {matched ? (
                    <Check size={14} className="shrink-0 text-primary" aria-hidden="true" />
                  ) : customized ? (
                    <span className="shrink-0 text-caption text-muted-foreground">自定义</span>
                  ) : (
                    <span className="shrink-0 text-caption text-muted-foreground">
                      {preset.badge}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </SettingsGroup>

      <SettingsGroup title="颜色模式">
        <SettingsRow
          label="颜色模式"
          control={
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
          }
        />
      </SettingsGroup>

      {/* Decoupled Theme Schemes chunked into Workspace (4) and Seasonal (5) */}
      <SettingsGroup title="主题方案">
        <div className="divide-y divide-border">
          {(
            [
              ['workspace', '工作台主题'],
              ['seasonal', '节日与仪式主题'],
            ] as const
          ).map(([category, groupLabel]) => {
            const items = BUILTIN_THEME_PACKAGES.filter(
              (p) => p.manifest.category === category
            );
            return (
              <div key={category} className="space-y-3 p-4">
                <div className="flex items-center justify-between text-supporting font-medium text-muted-foreground">
                  <span>{groupLabel}</span>
                  <span className="tabular">{items.length}</span>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {items.map((pkg) => {
                    const active = prefs.themeId === pkg.manifest.id;
                    const previewCanvas =
                      resolvedTheme === 'dark'
                        ? pkg.manifest.swatches.canvasDark
                        : pkg.manifest.swatches.canvasLight;
                    return (
                      <button
                        key={pkg.manifest.id}
                        type="button"
                        data-testid={`settings-skin-${pkg.manifest.id}`}
                        aria-pressed={active}
                        onClick={() =>
                          onUpdatePreferences((p) => ({
                            ...p,
                            themeId: pkg.manifest.id,
                            skinId: toLegacySkinId(pkg.manifest.id),
                          }))
                        }
                        className={`app-press overflow-hidden rounded-xl border text-left transition-[box-shadow,filter,transform] ${
                          active
                            ? 'border-primary ring-2 ring-primary'
                            : 'border-border hover:brightness-[1.03]'
                        }`}
                      >
                        <div
                          className="relative flex h-14 items-end justify-between p-2.5"
                          style={{ backgroundColor: previewCanvas }}
                        >
                          <div className="flex items-center gap-1.5">
                            <span
                              className="h-5 w-10 rounded-md shadow-soft"
                              style={{ backgroundColor: pkg.manifest.swatches.primary }}
                            />
                            <span
                              className="size-5 rounded-md ring-1 ring-black/10"
                              style={{ backgroundColor: pkg.manifest.swatches.secondary }}
                            />
                          </div>
                          <span className="rounded-full bg-black/50 px-2 py-0.5 text-supporting font-medium leading-none text-white backdrop-blur-sm">
                            {pkg.manifest.badge}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 bg-card px-3 py-2">
                          <span className="truncate text-control font-medium text-foreground">
                            {pkg.manifest.name}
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

      <SettingsGroup title="强调色">
        <SettingsRow
          label="强调色"
          control={
            <div className="flex flex-wrap items-center justify-end gap-2">
              {ACCENT_COLOR_PRESETS.map((opt) => {
                const active = prefs.accentColor === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    title={opt.name}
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
                  style={{
                    backgroundColor: prefs.customAccentHex ?? '#0a5fd6',
                  }}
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
      </SettingsGroup>

      <SettingsGroup title="材质">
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
      </SettingsGroup>

      {/* Decoupled Desktop Wallpapers chunked into Landscape (5) & Festive (5) */}
      <SettingsGroup title="桌面壁纸">
        <div className="divide-y divide-border">
          {(
            [
              ['landscape', '自然山岚'],
              ['festive', '节日限定'],
            ] as const
          ).map(([category, groupLabel]) => {
            const items = WALLPAPER_CATALOG.filter((w) => w.category === category);
            return (
              <div key={category} className="space-y-3 p-4">
                <div className="flex items-center justify-between text-supporting font-medium text-muted-foreground">
                  <span>{groupLabel}</span>
                  <span className="tabular">{items.length}</span>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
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
                        className={`app-press overflow-hidden rounded-xl border text-left transition-[box-shadow,filter,transform] ${
                          active
                            ? 'border-primary ring-2 ring-primary'
                            : 'border-border hover:brightness-[1.03]'
                        }`}
                      >
                        <div className="h-16 w-full" style={{ background: wp.previewGradient }} />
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

      <SettingsGroup title="排印">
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

      <SettingsGroup title="辅助功能">
        <SettingsRow
          label="高对比度"
          control={
            <Switch
              aria-label="高对比度"
              data-testid="settings-high-contrast"
              checked={prefs.accessibility.highContrast}
              onCheckedChange={(checked) =>
                onUpdatePreferences((p) => ({
                  ...p,
                  accessibility: { ...p.accessibility, highContrast: checked },
                }))
              }
            />
          }
        />
        <SettingsRow
          label="减弱动态效果"
          control={
            <Switch
              aria-label="减弱动态效果"
              data-testid="settings-reduce-motion"
              checked={prefs.accessibility.reduceMotion}
              onCheckedChange={(checked) =>
                onUpdatePreferences((p) => ({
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
              data-testid="settings-reduce-transparency"
              checked={isReduceTransparencyActive(prefs)}
              onCheckedChange={(checked) =>
                onUpdatePreferences((p) => toggleReduceTransparencyPreferences(p, checked))
              }
            />
          }
        />
      </SettingsGroup>
    </div>
  );
};
