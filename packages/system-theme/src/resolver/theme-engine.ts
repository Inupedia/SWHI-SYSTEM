import {
  DEFAULT_THEME_IMMERSION,
  THEME_TOKEN_VERSION,
  type AppearanceSupportLevel,
  type ControlDensity,
  type SdkThemeState,
} from '@swhi/system-contracts';
import {
  ThemeResolutionInputSchema,
  type ResolvedThemeSnapshot,
  type ThemeResolutionInput,
} from '../schema/dtcg.js';
import { normalizeThemeResolutionInput } from '../migration/legacy.js';
import { deriveAccentTokens } from '../palette/color-utils.js';
import { DEFAULT_THEME_ID, defaultThemeRegistry, type ThemeRegistry } from '../registry/theme-registry.js';
import { DENSITY_TOKENS, PROTECTED_BASE_TOKENS, getAccentHex } from '../themes/builtin.js';
import { flattenDtcgGroup } from '../validation/validator.js';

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
   * Resolves user appearance settings into a single cached, revisioned v3 token snapshot.
   * Enforces theme mode constraints, density tokens, WCAG AA accent derivation,
   * dynamic immersion switches, and protected status/domain semantic tiers.
   */
  resolve(rawInput: ThemeResolutionInput & { skinId?: string | null }): ResolvedThemeSnapshot {
    const normalized = normalizeThemeResolutionInput(rawInput);
    const parsed = ThemeResolutionInputSchema.parse(normalized);

    const pkg = this.registry.get(parsed.themeId);
    const supportedModes = pkg.manifest.constraints.supportedModes;
    const effectiveMode = supportedModes.includes(parsed.resolvedTheme)
      ? parsed.resolvedTheme
      : (supportedModes[0] ?? 'dark');

    const isNativeTheme = Boolean(pkg.manifest.world.isNative || pkg.manifest.id === 'default');
    const immersion = isNativeTheme
      ? {
          frameMascotEnabled: false,
          cursorEnabled: false,
          themedEmojiEnabled: false,
        }
      : {
          frameMascotEnabled: parsed.immersion.frameMascotEnabled && !parsed.highContrast,
          cursorEnabled: parsed.immersion.cursorEnabled && !parsed.highContrast,
          themedEmojiEnabled: parsed.immersion.themedEmojiEnabled,
        };

    const cacheKey = JSON.stringify({
      resolvedTheme: effectiveMode,
      themeId: pkg.manifest.id,
      accentColor: parsed.accentColor,
      customAccentHex: parsed.customAccentHex ?? null,
      material: parsed.material,
      density: parsed.density,
      fontScale: parsed.fontScale,
      immersion,
      reducedMotion: parsed.reducedMotion,
      reducedTransparency: parsed.reducedTransparency,
      highContrast: parsed.highContrast,
    });

    if (this.lastCacheKey === cacheKey && this.lastSnapshot) {
      return this.lastSnapshot;
    }

    // 1. Base visual-language tokens from DTCG theme package
    const tokens: Record<string, string> = flattenDtcgGroup(pkg.modes[effectiveMode], {
      allowProtectedTiers: false,
    });

    // 2. Apply control & surface density tokens
    Object.assign(tokens, DENSITY_TOKENS[parsed.density]);

    // 3. Apply independent Accent Color override when not following theme
    const accentHex = getAccentHex(parsed.accentColor, parsed.customAccentHex);
    if (accentHex) {
      const surfaceBg =
        tokens['--swhi-color-surface-canvas'] ?? (effectiveMode === 'dark' ? '#121514' : '#ffffff');
      const derived = deriveAccentTokens(accentHex, effectiveMode, surfaceBg);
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
    }

    // 4. Dynamic theme world shell glow tokens
    tokens['--swhi-shell-theme-accent'] = pkg.manifest.world.particleColor;
    tokens['--swhi-shell-theme-glow'] = pkg.manifest.world.accentGlow;

    // 5. High Contrast accessibility overrides (always supersedes theme aesthetics)
    if (parsed.highContrast) {
      tokens['--swhi-border-width'] = '1.5px';
      tokens['--swhi-shell-theme-accent'] = 'transparent';
      tokens['--swhi-shell-theme-glow'] = 'transparent';
      if (effectiveMode === 'light') {
        tokens['--swhi-color-text-primary'] = '#000000';
        tokens['--swhi-color-text-muted'] = '#3a3a3c';
        tokens['--swhi-color-border-default'] = '#636366';
        tokens['--swhi-color-border-input'] = '#48484a';
        tokens['--swhi-color-sidebar-border'] = '#636366';
        tokens['--swhi-shell-menubar-bg'] = '#ffffff';
        tokens['--swhi-shell-menubar-fg'] = '#000000';
      } else {
        tokens['--swhi-color-text-primary'] = '#ffffff';
        tokens['--swhi-color-text-muted'] = '#d1d1d6';
        tokens['--swhi-color-border-default'] = '#8e8e93';
        tokens['--swhi-color-border-input'] = '#aeaeb2';
        tokens['--swhi-color-sidebar-border'] = '#8e8e93';
        tokens['--swhi-shell-menubar-bg'] = '#0c0c0e';
        tokens['--swhi-shell-menubar-fg'] = '#ffffff';
      }
    }

    // 6. Enforce protected status.* and domain.* semantic tokens LAST (cannot be overridden)
    Object.assign(tokens, PROTECTED_BASE_TOKENS[effectiveMode]);

    this.revision += 1;
    const effectiveMaterial = parsed.reducedTransparency ? 'solid' : parsed.material;
    const snapshot: ResolvedThemeSnapshot = {
      tokenVersion: THEME_TOKEN_VERSION,
      revision: this.revision,
      resolvedTheme: effectiveMode,
      themeId: pkg.manifest.id,
      accentColor: parsed.accentColor,
      customAccentHex: parsed.customAccentHex ?? null,
      material: effectiveMaterial,
      density: parsed.density,
      fontScale: parsed.fontScale,
      immersion,
      reducedMotion: parsed.reducedMotion,
      reducedTransparency: parsed.reducedTransparency || parsed.material === 'solid',
      highContrast: parsed.highContrast,
      supportLevel: 'full',
      tokens,
    };

    this.lastCacheKey = cacheKey;
    this.lastSnapshot = snapshot;
    return snapshot;
  }

  /**
   * Produces a capability-bounded SDK payload according to an App Manifest's `appearance.support` level.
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
    const effectiveDensity: ControlDensity =
      options.supportsDensity === false ? 'regular' : snapshot.density;

    if (support === 'none') {
      return {
        tokenVersion: snapshot.tokenVersion,
        revision: snapshot.revision,
        resolvedTheme: effectiveMode,
        themeId: DEFAULT_THEME_ID,
        accentColor: 'theme',
        customAccentHex: null,
        material: 'solid',
        density: 'regular',
        immersion: {
          ...DEFAULT_THEME_IMMERSION,
          frameMascotEnabled: false,
          cursorEnabled: false,
          themedEmojiEnabled: false,
        },
        reducedMotion: snapshot.reducedMotion,
        reducedTransparency: true,
        highContrast: snapshot.highContrast,
        fontScale: effectiveFontScale,
        supportLevel: 'none',
        tokens: {},
      };
    }

    if (support === 'mode') {
      return {
        tokenVersion: snapshot.tokenVersion,
        revision: snapshot.revision,
        resolvedTheme: effectiveMode,
        themeId: DEFAULT_THEME_ID,
        accentColor: 'theme',
        customAccentHex: null,
        material: snapshot.material,
        density: 'regular',
        immersion: {
          ...DEFAULT_THEME_IMMERSION,
          frameMascotEnabled: false,
          cursorEnabled: false,
          themedEmojiEnabled: false,
        },
        reducedMotion: snapshot.reducedMotion,
        reducedTransparency: snapshot.reducedTransparency,
        highContrast: snapshot.highContrast,
        fontScale: effectiveFontScale,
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
        accentColor: snapshot.accentColor,
        customAccentHex: snapshot.customAccentHex ?? null,
        material: snapshot.material,
        density: 'regular',
        immersion: snapshot.immersion,
        reducedMotion: snapshot.reducedMotion,
        reducedTransparency: snapshot.reducedTransparency,
        highContrast: snapshot.highContrast,
        fontScale: effectiveFontScale,
        supportLevel: 'color',
        tokens: colorOnly,
      };
    }

    const fullTokens = { ...snapshot.tokens };
    if (options.supportsDensity === false) {
      Object.assign(fullTokens, DENSITY_TOKENS.regular);
    }

    return {
      tokenVersion: snapshot.tokenVersion,
      revision: snapshot.revision,
      resolvedTheme: effectiveMode,
      themeId: snapshot.themeId,
      accentColor: snapshot.accentColor,
      customAccentHex: snapshot.customAccentHex ?? null,
      material: snapshot.material,
      density: effectiveDensity,
      immersion: snapshot.immersion,
      reducedMotion: snapshot.reducedMotion,
      reducedTransparency: snapshot.reducedTransparency,
      highContrast: snapshot.highContrast,
      fontScale: effectiveFontScale,
      supportLevel: 'full',
      tokens: fullTokens,
    };
  }
}

export const defaultThemeEngine = new ThemeEngine(defaultThemeRegistry);
