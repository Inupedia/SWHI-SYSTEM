import type * as React from 'react';
import type { BuiltinThemeId } from '@swhi/system-contracts';

export const THEME_CORE_EMOJIS = [
  '👍',
  '👌',
  '👏',
  '🙌',
  '🤝',
  '🙏',
  '😊',
  '😄',
  '😁',
  '🤔',
  '😅',
  '🥳',
  '💡',
  '📌',
  '✅',
  '💪',
  '☕',
  '🎉',
] as const;

export type ThemeCoreEmoji = (typeof THEME_CORE_EMOJIS)[number];

export const THEME_CORE_EMOJI_SET: ReadonlySet<string> = new Set<string>(THEME_CORE_EMOJIS);

export interface ThemeSpotlightPeekProps {
  /** Horizontal eye-tracking vector (-1 left to +1 right). */
  gazeX: number;
  /** Vertical eye-tracking vector (-1 up to +1 down). */
  gazeY: number;
  mood: 'idle' | 'typing' | 'found' | 'empty';
  reduceMotion?: boolean;
}

export interface ThemeAuthPeekProps {
  /** 'idle' = calm breathing; 'cover' = paws/visor covering eyes; 'peek' = one eye peeking; 'happy' = unlocked; 'confused' = wrong password. */
  mode: 'idle' | 'cover' | 'peek' | 'happy' | 'confused';
  gazeX?: number;
  reduceMotion?: boolean;
}

export interface SceneAnchorDefinition {
  id: string;
  label: string;
  /** Relative horizontal coordinate in viewport (0.08..0.92). */
  xPct: number;
  /** Relative vertical coordinate in viewport (0.18..0.86). */
  yPct: number;
  /** Short verb shown when user interacts with this anchor. */
  actionLabel: string;
}

export interface ThemeSceneWallpaperProps {
  resolvedTheme: 'light' | 'dark';
  /** Monotonic trigger counts keyed by anchorId for live pulse feedback. */
  anchorPulses: Readonly<Record<string, number>>;
  /** Normalized cursor parallax (-1..1). */
  parallaxX?: number;
  parallaxY?: number;
  reduceMotion?: boolean;
  compact?: boolean;
  onAnchorInteract?: (anchor: SceneAnchorDefinition, clientX: number, clientY: number) => void;
}

export interface ThemeDockChromeProps {
  position: 'bottom' | 'left' | 'right';
  reduceMotion?: boolean;
}

export interface ThemeSpotlightAuraProps {
  reduceMotion?: boolean;
}

export interface ThemeMenubarEmblemProps {
  size?: number;
}

export interface ThemeClickParticleProps {
  size?: number;
}

export interface ThemeEmojiGlyphProps {
  emoji: ThemeCoreEmoji;
  size?: number;
  className?: string;
}

export interface ThemeVisualPack {
  id: BuiltinThemeId;
  /** True for skinless native macOS 26 `default` theme. */
  isNative?: boolean;
  anchors: readonly SceneAnchorDefinition[];
  SpotlightPeek: React.FC<ThemeSpotlightPeekProps>;
  AuthPeek: React.FC<ThemeAuthPeekProps>;
  SceneWallpaper: React.FC<ThemeSceneWallpaperProps>;
  DockChrome: React.FC<ThemeDockChromeProps>;
  SpotlightAura: React.FC<ThemeSpotlightAuraProps>;
  MenubarEmblem: React.FC<ThemeMenubarEmblemProps>;
  ClickParticle: React.FC<ThemeClickParticleProps>;
  EmojiGlyph: React.FC<ThemeEmojiGlyphProps>;
}
