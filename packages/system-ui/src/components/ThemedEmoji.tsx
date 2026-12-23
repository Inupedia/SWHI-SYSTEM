import * as React from 'react';
import { useActiveThemeMeta } from '../hooks/useActiveThemeMeta';
import { getThemeVisualPack } from '../themes/registry';
import {
  THEME_CORE_EMOJIS,
  THEME_CORE_EMOJI_SET,
  type ThemeCoreEmoji,
} from '../themes/types';

export interface ThemedEmojiProps {
  emoji: string;
  size?: number;
  themeId?: string | null;
  /** Override whether themed emoji replacement is enabled (defaults to document `data-swhi-emoji`). */
  enabled?: boolean;
  className?: string;
}

/**
 * Renders a core Unicode chat emoji as the active dynamic theme's character illustration
 * while preserving the underlying standard Unicode text for clipboard/search/accessibility.
 */
export const ThemedEmoji: React.FC<ThemedEmojiProps> = ({
  emoji,
  size = 22,
  themeId,
  enabled,
  className,
}) => {
  const domTheme = useActiveThemeMeta();
  const isEnabled = enabled ?? domTheme.emojiEnabled;
  const activeThemeId = themeId ?? domTheme.themeId;

  const pack = getThemeVisualPack(activeThemeId);
  if (!isEnabled || pack.isNative || !THEME_CORE_EMOJI_SET.has(emoji)) {
    return (
      <span
        data-slot="themed-emoji-native"
        className={className ? `inline-block leading-none ${className}` : 'inline-block leading-none'}
      >
        {emoji}
      </span>
    );
  }

  const Glyph = pack.EmojiGlyph;

  return (
    <span
      role="img"
      aria-label={emoji}
      data-slot="themed-emoji"
      data-theme-emoji={activeThemeId}
      data-emoji-char={emoji}
      className={
        className
          ? `inline-flex shrink-0 items-center justify-center align-[-0.22em] ${className}`
          : 'inline-flex shrink-0 items-center justify-center align-[-0.22em]'
      }
      style={{ width: size, height: size }}
    >
      <Glyph emoji={emoji as ThemeCoreEmoji} size={size} />
    </span>
  );
};

// Escape each core Unicode emoji for exact non-backtracking alternation matching.
const CORE_EMOJI_SPLIT_RE = new RegExp(
  `(${THEME_CORE_EMOJIS.map((ch) => ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`,
  'g'
);

/**
 * Splits plain text around core Unicode emojis and replaces each match with `<ThemedEmoji />`.
 * Safe pure-React rendering (zero HTML injection); underlying copied text stays plain Unicode.
 */
export function renderTextWithThemedEmojis(
  text: string,
  options?: { keyPrefix?: string; size?: number; themeId?: string | null; enabled?: boolean }
): React.ReactNode {
  if (!text) return text;
  const parts = text.split(CORE_EMOJI_SPLIT_RE);
  if (parts.length === 1) return text;
  const prefix = options?.keyPrefix ?? 'te';
  const size = options?.size ?? 22;

  return parts.map((part, idx) => {
    if (!part) return null;
    if (THEME_CORE_EMOJI_SET.has(part)) {
      return (
        <ThemedEmoji
          key={`${prefix}-e-${idx}`}
          emoji={part}
          size={size}
          themeId={options?.themeId}
          enabled={options?.enabled}
        />
      );
    }
    return <React.Fragment key={`${prefix}-t-${idx}`}>{part}</React.Fragment>;
  });
}
