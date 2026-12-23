import * as React from 'react';
import { useActiveThemeMeta } from '../hooks/useActiveThemeMeta';
import { getThemeEmojiSrc } from '../themes/emoji-registry';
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

export function normalizeCoreEmoji(raw: string): ThemeCoreEmoji | null {
  const base = raw.endsWith('\uFE0F') ? raw.slice(0, -1) : raw;
  return THEME_CORE_EMOJI_SET.has(base) ? (base as ThemeCoreEmoji) : null;
}

export const THEMED_EMOJI_SCALE = 1.4;

/**
 * Illustrated theme emojis carry fine character artwork (expressions, outfits, props)
 * and need a larger optical footprint than monochrome/system default Unicode glyphs.
 */
export function resolveThemedEmojiSize(baseSize: number): number {
  return Math.round(baseSize * THEMED_EMOJI_SCALE);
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

  const canonicalEmoji = normalizeCoreEmoji(emoji);
  const emojiSrc = isEnabled && canonicalEmoji ? getThemeEmojiSrc(activeThemeId, canonicalEmoji) : null;
  if (!emojiSrc || !canonicalEmoji) {
    return (
      <span
        data-slot="themed-emoji-native"
        className={className ? `inline-block leading-none ${className}` : 'inline-block leading-none'}
      >
        {emoji}
      </span>
    );
  }

  const renderedSize = resolveThemedEmojiSize(size);

  return (
    <span
      role="img"
      aria-label={emoji}
      data-slot="themed-emoji"
      data-theme-emoji={activeThemeId}
      data-emoji-char={canonicalEmoji}
      className={
        className
          ? `inline-flex shrink-0 items-center justify-center align-[-0.28em] ${className}`
          : 'inline-flex shrink-0 items-center justify-center align-[-0.28em]'
      }
      style={{ width: renderedSize, height: renderedSize }}
    >
      <img
        src={emojiSrc}
        alt=""
        aria-hidden="true"
        draggable={false}
        style={{
          display: 'block',
          width: `${renderedSize}px`,
          height: `${renderedSize}px`,
          objectFit: 'contain',
          pointerEvents: 'none',
          userSelect: 'none',
        }}
      />
    </span>
  );
};

// Escape each core Unicode emoji (plus optional Variation Selector-16 \uFE0F from OS emoji pickers),
// while refusing to split Fitzpatrick skin-tone modifiers or ZWJ sequences into broken trailing glyphs.
export const CORE_EMOJI_SPLIT_RE = new RegExp(
  `((?:${THEME_CORE_EMOJIS.map((ch) => ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\uFE0F?(?!\u200D|[\\u{1F3FB}-\\u{1F3FF}]))`,
  'gu'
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
    if (normalizeCoreEmoji(part)) {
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
