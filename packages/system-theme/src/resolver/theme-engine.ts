import {
  THEME_TOKEN_VERSION,
  type AppearanceSupportLevel,
  type SdkThemeState,
} from '@swhi/system-contracts';
import {
  ThemeResolutionInputSchema,
  type ResolvedThemeSnapshot,
  type ThemeResolutionInput,
} from '../schema/dtcg.js';
import { migrateLegacySkinTokens, normalizeLegacyInput, toLegacySkinId } from '../migration/legacy.js';
import { deriveAccentTokens, hexToRgba } from '../palette/color-utils.js';
import { defaultThemeRegistry, type ThemeRegistry } from '../registry/theme-registry.js';
import { PROTECTED_BASE_TOKENS, getAccentHex } from '../themes/builtin.js';
import { flattenDtcgGroup, sanitizeLegacySkinTokens, sanitizeThemeTokens } from '../validation/validator.js';

const COLOR_ONLY_TOKEN_KEYS = new Set<string>([
  '--swhi-color-action-primary',
  '--swhi-color-action-primary-hover',
  '--swhi-color-action-on-primary',
  '--swhi-color-accent-soft',
  '--swhi-color-accent-foreground',
  '--swhi-color-focus-ring',
  '--swhi-color-sidebar-primary',
  '--swhi-color-sidebar-accent',
  '--swhi-color-sidebar-accent-fg',
  '--swhi-color-sidebar-ring',
  '--swhi-color-motion-highlight',
]);

export class ThemeEngine {
  private readonly registry: ThemeRegistry;
  private revision = 0;
  private lastCacheKey: string | null = null;
  private lastSnapshot: ResolvedThemeSnapshot | null = null;

  constructor(registry: ThemeRegistry = defaultThemeRegistry) {
    this.registry = registry;
  }

  getRegistry(): ThemeRegistry {
    return this.registry;
  }

  getCurrentRevision(): number {
    return this.revision;
  }

  /**
   * Resolves user appearance settings into a single cached, revisioned token snapshot.
   * Identical consecutive inputs return the exact cached snapshot without bumping revision.
   */
  resolve(rawInput: ThemeResolutionInput): ResolvedThemeSnapshot {
    const normalized = normalizeLegacyInput(rawInput);
    const parsed = ThemeResolutionInputSchema.parse(normalized);

    const cacheKey = JSON.stringify({
      resolvedTheme: parsed.resolvedTheme,
      themeId: parsed.themeId,
      presetId: parsed.presetId ?? null,
      accentColor: parsed.accentColor,
      customAccentHex: parsed.customAccentHex ?? null,
      material: parsed.material,
      fontScale: parsed.fontScale,
      reducedMotion: parsed.reducedMotion,
      reducedTransparency: parsed.reducedTransparency,
      highContrast: parsed.highContrast,
      skinTokens: parsed.skinTokens ?? null,
    });

    if (this.lastCacheKey === cacheKey && this.lastSnapshot) {
      return this.lastSnapshot;
    }

    const pkg = this.registry.get(parsed.themeId);
    const mode = parsed.resolvedTheme;

    // 1. Base tokens from DTCG theme package (ui + shell tiers)
    const tokens: Record<string, string> = flattenDtcgGroup(pkg.modes[mode], {
      allowProtectedTiers: false,
    });

    // 2. Apply independent Accent Color override when not following theme
    const accentHex = getAccentHex(parsed.accentColor, parsed.customAccentHex);
    if (accentHex) {
      const surfaceBg = tokens['--swhi-color-surface-canvas'] ?? (mode === 'dark' ? '#12151d' : '#f2f4f7');
      const derived = deriveAccentTokens(accentHex, mode, surfaceBg);
      tokens['--swhi-color-action-primary'] = derived.primary;
      tokens['--swhi-color-action-primary-hover'] = derived.primaryHover;
      tokens['--swhi-color-action-on-primary'] = derived.onPrimary;
      tokens['--swhi-color-focus-ring'] = derived.ring;
      tokens['--swhi-color-accent-soft'] = derived.accentSoft;
      tokens['--swhi-color-accent-foreground'] = derived.accentForeground;
      tokens['--swhi-color-sidebar-primary'] = derived.sidebarPrimary;
      tokens['--swhi-color-sidebar-accent'] = derived.sidebarAccent;
      tokens['--swhi-color-sidebar-accent-fg'] = derived.sidebarAccentForeground;
      tokens['--swhi-color-sidebar-ring'] = derived.sidebarRing;
      tokens['--swhi-color-motion-highlight'] = derived.motionHighlight;
      tokens['--swhi-color-chart-1'] = derived.primary;
      if (pkg.manifest.id !== 'default') {
        tokens['--swhi-shell-skin-hairline'] = `linear-gradient(90deg, ${hexToRgba(derived.primary, 0.72)} 0%, ${hexToRgba(derived.motionHighlight, 0.84)} 50%, ${hexToRgba(derived.primary, 0.72)} 100%)`;
      }
    }

    // 3. Apply optional legacy remote skinTokens (sanitized, ui/shell tiers only)
    const cleanLegacySkinTokens = sanitizeLegacySkinTokens(parsed.skinTokens);
    const migratedLegacyTokens = sanitizeThemeTokens(migrateLegacySkinTokens(cleanLegacySkinTokens), {
      allowProtectedTiers: false,
    });
    Object.assign(tokens, migratedLegacyTokens);

    // 4. High Contrast accessibility adjustments
    if (parsed.highContrast) {
      if (mode === 'light') {
        tokens['--swhi-color-text-primary'] = '#030712';
        tokens['--swhi-color-text-muted'] = '#374151';
        tokens['--swhi-color-border-default'] = '#94a3b8';
        tokens['--swhi-color-border-input'] = '#64748b';
        tokens['--swhi-color-sidebar-border'] = '#94a3b8';
        tokens['--swhi-shell-menubar-bg'] = '#ffffff';
        tokens['--swhi-shell-menubar-fg'] = '#030712';
      } else {
        tokens['--swhi-color-text-primary'] = '#ffffff';
        tokens['--swhi-color-text-muted'] = '#cbd5e1';
        tokens['--swhi-color-border-default'] = '#64748b';
        tokens['--swhi-color-border-input'] = '#94a3b8';
        tokens['--swhi-color-sidebar-border'] = '#64748b';
        tokens['--swhi-shell-menubar-bg'] = '#0b0e14';
        tokens['--swhi-shell-menubar-fg'] = '#ffffff';
      }
    }

    // 5. Enforce protected status.* and domain.* semantic tokens LAST (cannot be overridden!)
    Object.assign(tokens, PROTECTED_BASE_TOKENS[mode]);

    this.revision += 1;
    const effectiveMaterial = parsed.reducedTransparency ? 'solid' : parsed.material;
    const snapshot: ResolvedThemeSnapshot = {
      tokenVersion: THEME_TOKEN_VERSION,
      revision: this.revision,
      resolvedTheme: mode,
      themeId: pkg.manifest.id,
      presetId: parsed.presetId ?? null,
      accentColor: parsed.accentColor,
      customAccentHex: parsed.customAccentHex ?? null,
      material: effectiveMaterial,
      fontScale: parsed.fontScale,
      reducedMotion: parsed.reducedMotion,
      reducedTransparency: parsed.reducedTransparency || parsed.material === 'solid',
      highContrast: parsed.highContrast,
      skinId: pkg.manifest.legacySkinId ?? toLegacySkinId(pkg.manifest.id),
      supportLevel: 'full',
      tokens,
      ...(Object.keys(cleanLegacySkinTokens).length > 0 ? { skinTokens: cleanLegacySkinTokens } : {}),
    };

    this.lastCacheKey = cacheKey;
    this.lastSnapshot = snapshot;
    return snapshot;
  }

  /**
   * Produces a capability-bounded SDK payload according to an App Manifest's `appearance.support` level.
   * - `full`: complete semantic + shell + status + domain tokens
   * - `color`: color mode + primary/accent/focus tokens only
   * - `mode`: light/dark mode only (no custom colors)
   * - `none`: preserves app's native look (no token overrides)
   */
  toSdkPayload(
    snapshot: ResolvedThemeSnapshot,
    options: {
      support?: AppearanceSupportLevel;
      supportedModes?: ReadonlyArray<'light' | 'dark'>;
      supportsDensity?: boolean;
    } = {}
  ): SdkThemeState {
    const support = options.support ?? 'full';
    const supportedModes = options.supportedModes ?? ['light', 'dark'];
    const effectiveMode = supportedModes.includes(snapshot.resolvedTheme)
      ? snapshot.resolvedTheme
      : (supportedModes[0] ?? 'light');
    const effectiveFontScale = options.supportsDensity === false ? 'default' : snapshot.fontScale;

    if (support === 'none') {
      return {
        tokenVersion: snapshot.tokenVersion,
        revision: snapshot.revision,
        resolvedTheme: effectiveMode,
        themeId: 'default',
        presetId: null,
        accentColor: 'theme',
        customAccentHex: null,
        material: 'solid',
        reducedMotion: snapshot.reducedMotion,
        reducedTransparency: true,
        highContrast: snapshot.highContrast,
        fontScale: effectiveFontScale,
        skinId: 'default',
        supportLevel: 'none',
        tokens: {},
      };
    }

    if (support === 'mode') {
      return {
        tokenVersion: snapshot.tokenVersion,
        revision: snapshot.revision,
        resolvedTheme: effectiveMode,
        themeId: 'default',
        presetId: null,
        accentColor: 'theme',
        customAccentHex: null,
        material: snapshot.material,
        reducedMotion: snapshot.reducedMotion,
        reducedTransparency: snapshot.reducedTransparency,
        highContrast: snapshot.highContrast,
        fontScale: effectiveFontScale,
        skinId: 'default',
        supportLevel: 'mode',
        tokens: {},
      };
    }

    if (support === 'color') {
      const colorOnly: Record<string, string> = {};
      for (const key of COLOR_ONLY_TOKEN_KEYS) {
        const val = snapshot.tokens[key];
        if (val) colorOnly[key] = val;
      }
      return {
        tokenVersion: snapshot.tokenVersion,
        revision: snapshot.revision,
        resolvedTheme: effectiveMode,
        themeId: snapshot.themeId,
        presetId: snapshot.presetId ?? null,
        accentColor: snapshot.accentColor,
        customAccentHex: snapshot.customAccentHex ?? null,
        material: snapshot.material,
        reducedMotion: snapshot.reducedMotion,
        reducedTransparency: snapshot.reducedTransparency,
        highContrast: snapshot.highContrast,
        fontScale: effectiveFontScale,
        skinId: snapshot.skinId,
        supportLevel: 'color',
        tokens: colorOnly,
      };
    }

    return {
      tokenVersion: snapshot.tokenVersion,
      revision: snapshot.revision,
      resolvedTheme: effectiveMode,
      themeId: snapshot.themeId,
      presetId: snapshot.presetId ?? null,
      accentColor: snapshot.accentColor,
      customAccentHex: snapshot.customAccentHex ?? null,
      material: snapshot.material,
      reducedMotion: snapshot.reducedMotion,
      reducedTransparency: snapshot.reducedTransparency,
      highContrast: snapshot.highContrast,
      fontScale: effectiveFontScale,
      skinId: snapshot.skinId,
      supportLevel: 'full',
      tokens: { ...snapshot.tokens },
      ...(snapshot.skinTokens ? { skinTokens: { ...snapshot.skinTokens } } : {}),
    };
  }
}

export const defaultThemeEngine = new ThemeEngine(defaultThemeRegistry);
