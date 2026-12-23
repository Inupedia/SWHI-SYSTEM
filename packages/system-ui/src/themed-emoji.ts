export {
  CORE_EMOJI_SPLIT_RE,
  THEMED_EMOJI_SCALE,
  ThemedEmoji,
  normalizeCoreEmoji,
  renderTextWithThemedEmojis,
  resolveThemedEmojiSize,
  type ThemedEmojiProps,
} from './components/ThemedEmoji';
export { useActiveThemeMeta } from './hooks/useActiveThemeMeta';
export { getThemeEmojiSrc } from './themes/emoji-registry';
export {
  THEME_CORE_EMOJIS,
  THEME_CORE_EMOJI_SET,
  type ThemeCoreEmoji,
} from './themes/types';
