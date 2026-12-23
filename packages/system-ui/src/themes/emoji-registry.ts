import type { BuiltinThemeId } from '@swhi/system-contracts';
import { CYBER_CAT_THEME_EMOJIS } from './cyber-cat/emojis';
import { JIANGTUN_THEME_EMOJIS } from './jiangtun/emojis';
import { RED_PANDA_THEME_EMOJIS } from './red-panda/emojis';
import { PANDA_THEME_EMOJIS } from './panda/emojis';
import { TIANYUAN_THEME_EMOJIS } from './tianyuan/emojis';
import type { ThemeCoreEmoji } from './types';

/**
 * Lightweight emoji-only asset registry separated from desktop wallpapers and shell chrome,
 * so chat consumers (e.g. `apps/message`) never bundle unused wallpaper or shell WebPs.
 */
export const THEME_EMOJI_ASSETS: Readonly<
  Record<BuiltinThemeId, Readonly<Record<ThemeCoreEmoji, string>> | null>
> = {
  default: null,
  panda: PANDA_THEME_EMOJIS,
  tianyuan: TIANYUAN_THEME_EMOJIS,
  jiangtun: JIANGTUN_THEME_EMOJIS,
  'cyber-cat': CYBER_CAT_THEME_EMOJIS,
  'red-panda': RED_PANDA_THEME_EMOJIS,
};

export function getThemeEmojiSrc(
  themeId: string | null | undefined,
  emoji: ThemeCoreEmoji
): string | null {
  if (!themeId || !Object.hasOwn(THEME_EMOJI_ASSETS, themeId)) return null;
  const pack = THEME_EMOJI_ASSETS[themeId as BuiltinThemeId];
  return pack ? pack[emoji] : null;
}
