import type { ThemePackage } from '../schema/dtcg.js';
import { COMMAND_THEME } from './packages/command.js';
import { GRAPHITE_THEME } from './packages/graphite.js';
import { JINGWEI_THEME } from './packages/jingwei.js';
import { QINGSHAN_THEME } from './packages/qingshan.js';
import { XUANZHI_THEME } from './packages/xuanzhi.js';

export {
  ACCENT_COLOR_PRESETS,
  CONTROL_DENSITY_OPTIONS,
  DENSITY_TOKENS,
  JETBRAINS_MONO_STACK,
  PROTECTED_BASE_TOKENS,
  SURFACE_MATERIAL_OPTIONS,
  SYSTEM_MONO_STACK,
  SYSTEM_SANS_STACK,
  XUANZHI_SERIF_STACK,
  buildThemeModeGroup,
  getAccentHex,
  type AccentColorPreset,
  type DensityOption,
  type MaterialOption,
  type ThemePaletteSpec,
  type ThemeVisualLanguageSpec,
} from './builder.js';

export const BUILTIN_THEME_PACKAGES: readonly ThemePackage[] = [
  JINGWEI_THEME,
  XUANZHI_THEME,
  GRAPHITE_THEME,
  QINGSHAN_THEME,
  COMMAND_THEME,
];
