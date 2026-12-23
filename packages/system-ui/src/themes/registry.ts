import type { BuiltinThemeId } from '@swhi/system-contracts';
import { CYBER_CAT_THEME_PACK } from './cyber-cat';
import { DEFAULT_THEME_PACK } from './default';
import { JIANGTUN_THEME_PACK } from './jiangtun';
import { RED_PANDA_THEME_PACK } from './red-panda';
import { PANDA_THEME_PACK } from './panda';
import { TIANYUAN_THEME_PACK } from './tianyuan';
import type { ThemeVisualPack } from './types';

export const THEME_VISUAL_PACKS: Readonly<Record<BuiltinThemeId, ThemeVisualPack>> = {
  default: DEFAULT_THEME_PACK,
  panda: PANDA_THEME_PACK,
  tianyuan: TIANYUAN_THEME_PACK,
  jiangtun: JIANGTUN_THEME_PACK,
  'cyber-cat': CYBER_CAT_THEME_PACK,
  'red-panda': RED_PANDA_THEME_PACK,
};

export function getThemeVisualPack(themeId?: string | null): ThemeVisualPack {
  if (themeId && Object.hasOwn(THEME_VISUAL_PACKS, themeId)) {
    return THEME_VISUAL_PACKS[themeId as BuiltinThemeId];
  }
  return THEME_VISUAL_PACKS.default;
}
