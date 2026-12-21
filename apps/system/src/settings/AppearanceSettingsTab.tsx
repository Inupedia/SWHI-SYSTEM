import React from 'react';
import {
  Button,
  SegmentedControl,
  SettingsGroup,
  SettingsRow,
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
  getPresetById,
  toLegacySkinId,
  type ThemePackage,
} from '@swhi/system-theme';
import { Check, RotateCcw, Sparkles } from '@swhi/system-ui/icons';
import { applyPresetPreferences, isPresetMatched } from './appearance-preset';
import { AppearanceLivePreview } from './AppearanceLivePreview';

export interface AppearanceSettingsTabProps {
  prefs: UserPreferences;
  resolvedTheme: 'light' | 'dark';
  onUpdatePreferences: (updater: (prev: UserPreferences) => UserPreferences) => void;
}

const SEASONAL_PRESET_MAP = new Map(
  BUILTIN_THEME_PRESETS.map((preset) => [preset.themeId, preset] as const)
);

function applyThemeSelection(current: UserPreferences, pkg: ThemePackage): UserPreferences {
  const targetPreset = SEASONAL_PRESET_MAP.get(pkg.manifest.id);

  // Seasonal skins apply their full curated bundle (theme + paired wallpaper + dynamic effects).
  if (pkg.manifest.category === 'seasonal' && targetPreset) {
    return applyPresetPreferences(current, targetPreset);
  }

  // When returning from an unmodified seasonal preset to a workspace theme, restore the
  // default landscape wallpaper instead of leaving a festive backdrop stranded behind.
  const activePreset = getPresetById(current.presetId);
  const leavingUntouchedSeasonal =
    Boolean(activePreset && activePreset.id !== 'default' && isPresetMatched(current, activePreset));
  const nextWallpaperId = leavingUntouchedSeasonal ? 'swhi-aurora' : current.wallpaperId;

  return {
    ...current,
    themeId: pkg.manifest.id,
    skinId: toLegacySkinId(pkg.manifest.id),
    wallpaperId: nextWallpaperId,
    presetId:
      pkg.manifest.id === 'default' &&
      nextWallpaperId === 'swhi-aurora' &&
      current.accentColor === 'theme'
        ? 'default'
        : null,
  };
}

export const AppearanceSettingsTab: React.FC<AppearanceSettingsTabProps> = ({
  prefs,
  resolvedTheme,
  onUpdatePreferences,
}) => {
  const sourcePreset = BUILTIN_THEME_PRESETS.find((preset) => preset.id === prefs.presetId);
  const showCustomBanner = Boolean(sourcePreset && !isPresetMatched(prefs, sourcePreset));

  const workspaceThemes = BUILTIN_THEME_PACKAGES.filter((p) => p.manifest.category === 'workspace');
  const seasonalThemes = BUILTIN_THEME_PACKAGES.filter((p) => p.manifest.category === 'seasonal');

  return (
    <div className="space-y-6">
      {/* Live real-component preview stage */}
      <AppearanceLivePreview prefs={prefs} resolvedTheme={resolvedTheme} />

      {showCustomBanner && sourcePreset && (
        <div
          data-testid="appearance-custom-state"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3"
        >
          <div className="min-w-0">
            <p className="text-control font-medium text-foreground">已自定义搭配</p>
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

      {/* Unified core appearance controls (no single-row redundant group titles) */}
      <SettingsGroup title="基础外观">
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

      {/* Unified non-overlapping Theme & Skin Gallery: Workspace (4) + Seasonal Dynamic Skins (5) */}
      <SettingsGroup title="主题皮肤">
        <div className="divide-y divide-border">
          <div className="space-y-3 p-4">
            <div className="flex items-center justify-between text-supporting font-medium text-muted-foreground">
              <span>工作台主题</span>
              <span className="tabular">{workspaceThemes.length}</span>
            </div>
            <div className="grid grid-cols-1 gap-3 @[26rem]/settings:grid-cols-2">
              {workspaceThemes.map((pkg) => {
                const active = prefs.themeId === pkg.manifest.id;
                const previewCanvas =
                  resolvedTheme === 'dark'
                    ? pkg.manifest.swatches.canvasDark
                    : pkg.manifest.swatches.canvasLight;
                const effectLabel = pkg.manifest.atmosphere?.label ?? pkg.manifest.badge;
                return (
                  <button
                    key={pkg.manifest.id}
                    type="button"
                    data-testid={`settings-skin-${pkg.manifest.id}`}
                    aria-pressed={active}
                    onClick={() =>
                      onUpdatePreferences((current) => applyThemeSelection(current, pkg))
                    }
                    className={`app-press overflow-hidden rounded-xl border text-left transition-[box-shadow,filter,transform] ${
                      active
                        ? 'border-primary ring-2 ring-primary'
                        : 'border-border hover:brightness-[1.03]'
                    }`}
                  >
                    <div
                      className="relative flex h-14 items-end justify-between gap-2 p-2.5"
                      style={{ backgroundColor: previewCanvas }}
                    >
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span
                          className="h-5 w-8 rounded-md shadow-soft"
                          style={{ backgroundColor: pkg.manifest.swatches.primary }}
                        />
                        <span
                          className="size-5 rounded-md ring-1 ring-black/10"
                          style={{ backgroundColor: pkg.manifest.swatches.secondary }}
                        />
                      </div>
                      <span className="shrink-0 whitespace-nowrap rounded-full bg-black/55 px-2 py-0.5 text-caption font-medium leading-none text-white">
                        {effectLabel}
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

          <div className="space-y-3 p-4">
            <div className="flex items-center justify-between text-supporting font-medium text-muted-foreground">
              <span>节日限定皮肤</span>
              <span className="tabular">{seasonalThemes.length}</span>
            </div>
            <div className="grid grid-cols-1 gap-3 @[22rem]/settings:grid-cols-2 @[34rem]/settings:grid-cols-3">
              {seasonalThemes.map((pkg) => {
                const preset = SEASONAL_PRESET_MAP.get(pkg.manifest.id);
                const active = prefs.themeId === pkg.manifest.id;
                const matchedPreset = preset ? isPresetMatched(prefs, preset) : false;
                const wallpaper = preset
                  ? WALLPAPER_CATALOG.find((item) => item.id === preset.recommendedWallpaperId)
                  : undefined;
                const effectLabel = pkg.manifest.atmosphere?.label ?? pkg.manifest.badge;

                return (
                  <button
                    key={pkg.manifest.id}
                    type="button"
                    data-testid={`settings-skin-${pkg.manifest.id}`}
                    data-preset-id={preset?.id}
                    aria-pressed={active}
                    onClick={() =>
                      onUpdatePreferences((current) => applyThemeSelection(current, pkg))
                    }
                    className={`app-press overflow-hidden rounded-xl border text-left transition-[box-shadow,filter,transform] ${
                      active
                        ? 'border-primary ring-2 ring-primary'
                        : 'border-border hover:brightness-[1.03]'
                    }`}
                  >
                    <div
                      className="relative h-[84px] overflow-hidden"
                      style={{
                        background:
                          wallpaper?.previewGradient ??
                          `linear-gradient(135deg, ${pkg.manifest.swatches.primary}, ${pkg.manifest.swatches.secondary})`,
                      }}
                    >
                      {/* Miniature desktop & dynamic rim preview */}
                      <div className="absolute inset-x-4 top-3 bottom-5 rounded-md border border-white/35 bg-card/85 shadow-soft">
                        <span
                          className="absolute top-1.5 left-1.5 size-2 rounded-full"
                          style={{ backgroundColor: pkg.manifest.swatches.primary }}
                        />
                        <span
                          className="absolute top-1.5 left-4.5 size-2 rounded-full opacity-85"
                          style={{ backgroundColor: pkg.manifest.swatches.secondary }}
                        />
                      </div>
                      <span className="absolute right-2 top-2 whitespace-nowrap rounded-full bg-black/55 px-2 py-0.5 text-caption font-medium leading-none text-white">
                        {effectLabel}
                      </span>
                      <div className="absolute inset-x-0 bottom-1.5 flex justify-center gap-1">
                        <span className="size-1.5 rounded-[2px] bg-white/85" />
                        <span className="size-1.5 rounded-[2px] bg-white/85" />
                        <span className="size-1.5 rounded-[2px] bg-white/85" />
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 bg-card px-3 py-2">
                      <span className="truncate text-control font-medium text-foreground">
                        {preset?.name ?? pkg.manifest.name}
                      </span>
                      {active ? (
                        matchedPreset || !preset ? (
                          <Check size={14} className="shrink-0 text-primary" aria-hidden="true" />
                        ) : (
                          <span className="shrink-0 text-caption text-primary">自定义</span>
                        )
                      ) : (
                        <span className="shrink-0 text-caption text-muted-foreground">
                          {pkg.manifest.badge}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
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
    </div>
  );
};
