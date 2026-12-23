import type { BuiltinThemeId } from '@swhi/system-contracts';
import { CYBER_CAT_THEME_PACK } from './cyber-cat';
import { DEFAULT_THEME_PACK } from './default';
import { JIANGTUN_THEME_PACK } from './jiangtun';
import { KOI_THEME_PACK } from './koi';
import { PANDA_THEME_PACK } from './panda';
import { SHIBA_THEME_PACK } from './shiba';
import type { SceneAnchorDefinition, ThemeVisualPack } from './types';

export const THEME_VISUAL_PACKS: Readonly<Record<BuiltinThemeId, ThemeVisualPack>> = {
  default: DEFAULT_THEME_PACK,
  panda: PANDA_THEME_PACK,
  shiba: SHIBA_THEME_PACK,
  jiangtun: JIANGTUN_THEME_PACK,
  'cyber-cat': CYBER_CAT_THEME_PACK,
  koi: KOI_THEME_PACK,
};

export function getThemeVisualPack(themeId?: string | null): ThemeVisualPack {
  if (themeId && themeId in THEME_VISUAL_PACKS) {
    return THEME_VISUAL_PACKS[themeId as BuiltinThemeId];
  }
  return THEME_VISUAL_PACKS.default;
}

export function getThemeSceneAnchors(themeId?: string | null): readonly SceneAnchorDefinition[] {
  return getThemeVisualPack(themeId).anchors;
}
