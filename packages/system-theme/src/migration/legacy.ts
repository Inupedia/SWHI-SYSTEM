import type { SkinId, ThemeId } from '@swhi/system-contracts';
import type { ThemeResolutionInput } from '../schema/dtcg.js';
import { sanitizeLegacySkinTokens } from '../validation/validator.js';

const LEGACY_TO_SWHI_MAP: Readonly<Record<string, string>> = {
  '--primary': '--swhi-color-action-primary',
  '--primary-hover': '--swhi-color-action-primary-hover',
  '--ring': '--swhi-color-focus-ring',
  '--accent': '--swhi-color-accent-soft',
  '--accent-foreground': '--swhi-color-accent-foreground',
  '--sidebar': '--swhi-color-sidebar-bg',
  '--sidebar-accent': '--swhi-color-sidebar-accent',
  '--sidebar-accent-foreground': '--swhi-color-sidebar-accent-fg',
  '--sidebar-border': '--swhi-color-sidebar-border',
  '--skin-hairline': '--swhi-shell-skin-hairline',
  '--skin-sidebar-glow': '--swhi-shell-sidebar-glow',
  '--skin-header-sheen': '--swhi-shell-header-sheen',
};

const KNOWN_LEGACY_SKINS = new Set<string>([
  'default',
  'spring-festival',
  'mid-autumn',
  'dragon-boat',
  'national-day',
  'new-year',
]);

/**
 * Resolves the effective ThemeId when migrating older preference or SDK payloads
 * that only carried `skinId` and did not yet set `themeId`.
 */
export function resolveEffectiveThemeId(input: {
  themeId?: ThemeId | null;
  skinId?: SkinId | null;
}): ThemeId {
  if (input.themeId && input.themeId !== 'default') {
    return input.themeId;
  }
  if (input.skinId && input.skinId !== 'default' && (!input.themeId || input.themeId === 'default')) {
    return input.skinId;
  }
  return input.themeId ?? 'default';
}

/**
 * Maps a modern ThemeId back to a legacy SkinId for older SDK consumers.
 */
export function toLegacySkinId(themeId: ThemeId): SkinId {
  if (KNOWN_LEGACY_SKINS.has(themeId)) {
    return themeId as SkinId;
  }
  return 'default';
}

/**
 * Translates sanitized legacy `skinTokens` (`--primary`, `--skin-hairline`, ...) into `--swhi-*` tokens.
 */
export function migrateLegacySkinTokens(
  skinTokens?: Record<string, string> | null
): Record<string, string> {
  const cleanLegacy = sanitizeLegacySkinTokens(skinTokens);
  const migrated: Record<string, string> = {};
  for (const [legacyKey, value] of Object.entries(cleanLegacy)) {
    const swhiKey = LEGACY_TO_SWHI_MAP[legacyKey];
    if (swhiKey) {
      migrated[swhiKey] = value;
    }
  }
  return migrated;
}

/**
 * Normalizes a partial legacy or v1 input into a canonical ThemeResolutionInput.
 */
export function normalizeLegacyInput(input: ThemeResolutionInput): ThemeResolutionInput {
  const effectiveThemeId = resolveEffectiveThemeId({
    themeId: input.themeId,
    skinId: input.skinId,
  });
  return {
    ...input,
    themeId: effectiveThemeId,
    skinId: input.skinId ?? toLegacySkinId(effectiveThemeId),
  };
}
