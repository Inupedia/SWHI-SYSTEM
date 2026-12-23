import type { ThemePackage } from '../schema/dtcg.js';
import { CYBER_CAT_THEME } from './packages/cyber-cat.js';
import { DEFAULT_THEME } from './packages/default.js';
import { JIANGTUN_THEME } from './packages/jiangtun.js';
import { KOI_THEME } from './packages/koi.js';
import { PANDA_THEME } from './packages/panda.js';
import { SHIBA_THEME } from './packages/shiba.js';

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
  DEFAULT_THEME,
  PANDA_THEME,
  SHIBA_THEME,
  JIANGTUN_THEME,
  CYBER_CAT_THEME,
  KOI_THEME,
];
