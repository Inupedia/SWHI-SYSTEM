import React from 'react';
import {
  Button,
  SegmentedControl,
  SettingsGroup,
  SettingsRow,
  Switch,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@swhi/system-ui';
import { ThemeMenubarEmblemBadge, WallpaperLayer } from '@swhi/system-ui/desktop-themes';
import type {
  AccentColorId,
  ControlDensity,
  FontScale,
  SurfaceMaterial,
  ThemeMode,
  UserPreferences,
} from '@swhi/system-contracts';
import {
  ACCENT_COLOR_PRESETS,
  BUILTIN_THEME_PACKAGES,
  CONTROL_DENSITY_OPTIONS,
  SURFACE_MATERIAL_OPTIONS,
  defaultThemeRegistry,
} from '@swhi/system-theme';
import { Check, Monitor, RotateCcw, Sparkles } from '@swhi/system-ui/icons';
import { applyThemeBundle, isThemeCustomized } from './appearance-preset';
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
  const activePkg = defaultThemeRegistry.get(prefs.themeId);
  const isNativeTheme = Boolean(activePkg.manifest.world.isNative || activePkg.manifest.id === 'default');
  const showCustomBanner = isThemeCustomized(prefs, activePkg);

  return (
    <div className="space-y-6">
      <AppearanceLivePreview prefs={prefs} resolvedTheme={resolvedTheme} />

      {showCustomBanner && (
        <div
          data-testid="appearance-custom-state"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3"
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

      {/* Theme Gallery: native macOS 26 `default` + 5 optional themed skins */}
      <SettingsGroup title="系统主题">
        <div className="p-4">
          <div className="grid grid-cols-1 gap-3 @[26rem]/settings:grid-cols-2 @[40rem]/settings:grid-cols-3">
            {BUILTIN_THEME_PACKAGES.map((pkg) => {
              const active = prefs.themeId === pkg.manifest.id;
              const isCardNative = Boolean(pkg.manifest.world.isNative || pkg.manifest.id === 'default');
              const cardMode: 'light' | 'dark' = pkg.manifest.world.defaultMode ?? resolvedTheme;

              return (
                <button
                  key={pkg.manifest.id}
                  type="button"
                  data-testid={`settings-skin-${pkg.manifest.id}`}
                  aria-pressed={active}
                  onClick={() =>
                    onUpdatePreferences((current) => applyThemeBundle(current, pkg))
                  }
                  className={`app-press overflow-hidden rounded-xl border text-left transition-[box-shadow,filter,transform] ${
                    active
                      ? 'border-primary ring-2 ring-primary'
                      : 'border-border hover:brightness-[1.03]'
                  }`}
                >
                  <div className="relative flex min-h-[104px] flex-col justify-between overflow-hidden p-2.5">
                    <WallpaperLayer
                      themeId={pkg.manifest.id}
                      resolvedTheme={cardMode}
                      reduceMotion={prefs.accessibility.reduceMotion}
                      compact
                    />
                    <div className="relative z-10 flex items-center justify-between">
                      <span className="whitespace-nowrap rounded-full bg-black/55 px-2 py-0.5 text-caption font-medium leading-none text-white">
                        {pkg.manifest.badge}
                      </span>
                      <span className="whitespace-nowrap rounded-full bg-black/45 px-2 py-0.5 text-caption leading-none text-white/90">
                        {pkg.manifest.world.mascotName}
                      </span>
                    </div>
                    <div className="relative z-10 mt-1 flex items-end justify-between gap-2">
                      <div className="flex items-center gap-1.5 rounded-lg border border-white/25 bg-black/35 px-2 py-1 backdrop-blur-sm">
                        <span
                          className="h-3.5 w-6 rounded-xs"
                          style={{ backgroundColor: pkg.manifest.swatches.primary }}
                        />
                        <span
                          className="size-3.5 rounded-xs"
                          style={{ backgroundColor: pkg.manifest.swatches.secondary }}
                        />
                      </div>
                      <div className="flex size-8 shrink-0 items-center justify-center rounded-full border border-white/25 bg-black/30 backdrop-blur-sm">
                        {isCardNative ? (
                          <Monitor size={15} className="text-white" aria-hidden="true" />
                        ) : (
                          <ThemeMenubarEmblemBadge themeId={pkg.manifest.id} enabled size={20} />
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 bg-card px-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-control font-medium text-foreground">
                        {pkg.manifest.name}
                      </p>
                      <p className="truncate text-caption text-muted-foreground">
                        {pkg.manifest.world.sceneName}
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

      {/* Granular Immersion Switches (only for optional themed skins; hidden on native macOS 26 default) */}
      {!isNativeTheme && (
        <SettingsGroup title="主题外壳与互动">
          <SettingsRow
            label="使用主题自定义指针"
            hint={
              prefs.accessibility.highContrast
                ? '高对比度下已自动恢复系统原生指针'
                : '关闭后全桌面与所有应用恢复使用系统原生鼠标指针'
            }
            control={
              <Switch
                aria-label="使用主题自定义指针"
                data-testid="settings-immersion-cursor"
                checked={prefs.immersion.cursorEnabled}
                disabled={prefs.accessibility.highContrast}
                onCheckedChange={(cursorEnabled) =>
                  onUpdatePreferences((p) => ({
                    ...p,
                    immersion: { ...p.immersion, cursorEnabled },
                  }))
                }
              />
            }
          />
          <SettingsRow
            label="主题互动装饰"
            hint={
              prefs.accessibility.highContrast
                ? '高对比度下已自动暂停'
                : '聚焦窗柔光边、Spotlight 探头、锁屏互动与点击微粒'
            }
            control={
              <Switch
                aria-label="主题互动装饰"
                data-testid="settings-immersion-frame"
                checked={prefs.immersion.frameMascotEnabled}
                disabled={prefs.accessibility.highContrast}
                onCheckedChange={(frameMascotEnabled) =>
                  onUpdatePreferences((p) => ({
                    ...p,
                    immersion: { ...p.immersion, frameMascotEnabled },
                  }))
                }
              />
            }
          />
          <SettingsRow
            label="聊天表情主题换肤"
            hint="即时通讯表情面板、气泡与回应实时切换"
            control={
              <Switch
                aria-label="聊天表情主题换肤"
                data-testid="settings-immersion-emoji"
                checked={prefs.immersion.themedEmojiEnabled}
                onCheckedChange={(themedEmojiEnabled) =>
                  onUpdatePreferences((p) => ({
                    ...p,
                    immersion: { ...p.immersion, themedEmojiEnabled },
                  }))
                }
              />
            }
          />
        </SettingsGroup>
      )}

      {/* Core User-Overridable Appearance Dimensions */}
      <SettingsGroup title="基础外观">
        <SettingsRow
          label="昼夜模式"
          control={
            <SegmentedControl<ThemeMode>
              ariaLabel="昼夜模式"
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
                className={`relative inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-supporting font-medium transition-[background-color,box-shadow,color] focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-card ${
                  prefs.accentColor === 'custom'
                    ? 'border-primary ring-2 ring-primary ring-offset-2 ring-offset-card'
                    : 'border-border hover:bg-surface-secondary'
                }`}
              >
                <span
                  className="size-3.5 rounded-full ring-1 ring-black/15"
                  style={{ backgroundColor: prefs.customAccentHex ?? '#157347' }}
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
                  value={prefs.customAccentHex ?? '#157347'}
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
    </div>
  );
};
