import {
  DEFAULT_THEME_IMMERSION,
  THEME_TOKEN_VERSION,
  type AppearanceSupportLevel,
  type SdkThemeState,
} from '@swhi/system-contracts';
import {
  DEFAULT_THEME_ID,
  defaultThemeEngine,
  migrateLegacyThemeIdentity,
  sanitizeThemeTokens,
  type ResolvedThemeSnapshot,
} from '@swhi/system-theme';
import type {
  BindStandaloneThemeOptions,
  BindWorkspaceThemeOptions,
  ThemeClientLike,
} from './types.js';

/**
 * Normalizes an SDK `SdkThemeState` into a canonical `ResolvedThemeSnapshot`
 * without re-running palette math when Host-resolved tokens exist.
 */
export function normalizeSdkThemeToSnapshot(
  raw: SdkThemeState,
  localSupportOverride?: AppearanceSupportLevel
): ResolvedThemeSnapshot {
  const supportLevel = localSupportOverride ?? raw.supportLevel ?? 'full';
  const migrated = migrateLegacyThemeIdentity({ themeId: raw.themeId });
  const effectiveThemeId = migrated.themeId;
  const immersion = {
    petEnabled: raw.immersion?.petEnabled ?? DEFAULT_THEME_IMMERSION.petEnabled,
    frameMascotEnabled:
      raw.immersion?.frameMascotEnabled ?? DEFAULT_THEME_IMMERSION.frameMascotEnabled,
    cursorEnabled: raw.immersion?.cursorEnabled ?? DEFAULT_THEME_IMMERSION.cursorEnabled,
    themedEmojiEnabled:
      raw.immersion?.themedEmojiEnabled ?? DEFAULT_THEME_IMMERSION.themedEmojiEnabled,
  };

  // If Host already resolved tokens, avoid recomputing palettes inside each iframe.
  const hasHostTokens = raw.tokens !== undefined;
  if (hasHostTokens) {
    const cleanTokens =
      supportLevel === 'none' || supportLevel === 'mode'
        ? {}
        : sanitizeThemeTokens(raw.tokens, { allowProtectedTiers: true });
    return {
      tokenVersion: raw.tokenVersion ?? THEME_TOKEN_VERSION,
      revision: raw.revision ?? 1,
      resolvedTheme: raw.resolvedTheme,
      themeId: effectiveThemeId,
      accentColor: raw.accentColor ?? 'theme',
      customAccentHex: raw.customAccentHex ?? null,
      material: raw.material ?? (raw.reducedTransparency ? 'solid' : 'liquid-glass'),
      density: raw.density ?? 'regular',
      fontScale: raw.fontScale ?? 'default',
      immersion,
      reducedMotion: raw.reducedMotion,
      reducedTransparency: raw.reducedTransparency ?? false,
      highContrast: raw.highContrast ?? false,
      supportLevel,
      tokens: cleanTokens,
    };
  }

  // Fallback when an older or minimal payload omitted `tokens`
  const resolved = defaultThemeEngine.resolve({
    resolvedTheme: raw.resolvedTheme,
    themeId: effectiveThemeId,
    accentColor: raw.accentColor ?? 'theme',
    customAccentHex: raw.customAccentHex ?? null,
    material: raw.material ?? (raw.reducedTransparency ? 'solid' : 'liquid-glass'),
    density: raw.density ?? 'regular',
    fontScale: raw.fontScale ?? 'default',
    immersion,
    reducedMotion: raw.reducedMotion,
    reducedTransparency: raw.reducedTransparency ?? false,
    highContrast: raw.highContrast ?? false,
  });

  if (supportLevel !== 'full') {
    const filtered = defaultThemeEngine.toSdkPayload(resolved, { support: supportLevel });
    return normalizeSdkThemeToSnapshot(filtered, supportLevel);
  }
  return resolved;
}

function buildDedupFingerprint(snapshot: ResolvedThemeSnapshot): string {
  return [
    snapshot.revision,
    snapshot.resolvedTheme,
    snapshot.themeId,
    snapshot.accentColor,
    snapshot.customAccentHex ?? '',
    snapshot.material,
    snapshot.density,
    snapshot.fontScale,
    snapshot.immersion.petEnabled ? '1' : '0',
    snapshot.immersion.frameMascotEnabled ? '1' : '0',
    snapshot.immersion.cursorEnabled ? '1' : '0',
    snapshot.immersion.themedEmojiEnabled ? '1' : '0',
    snapshot.reducedMotion ? '1' : '0',
    snapshot.reducedTransparency ? '1' : '0',
    snapshot.highContrast ? '1' : '0',
    snapshot.supportLevel,
    Object.keys(snapshot.tokens).length,
  ].join('|');
}

/**
 * Unified SDK theme binding helper for independent-origin apps (React, Vue, HTML, GIS).
 */
export function bindWorkspaceTheme(
  client: ThemeClientLike,
  options: BindWorkspaceThemeOptions
): () => void {
  let disposed = false;
  let lastFingerprint: string | null = null;
  let lastRevision = -1;

  const applySdkState = (raw: SdkThemeState) => {
    if (disposed) return;
    const snapshot = normalizeSdkThemeToSnapshot(raw, options.support);
    if (raw.tokens !== undefined && snapshot.revision < lastRevision) {
      return;
    }
    const fp = buildDedupFingerprint(snapshot);
    if (fp === lastFingerprint) return;
    lastFingerprint = fp;
    if (raw.tokens !== undefined) {
      lastRevision = snapshot.revision;
    }

    options.adapter.apply(snapshot, {
      root: options.root,
      isHosted: true,
    });
    options.onApplied?.(snapshot);
  };

  const unsubscribe = client.theme.subscribe((next) => {
    applySdkState(next);
  });

  void client.theme
    .get()
    .then((initial) => {
      applySdkState(initial);
    })
    .catch((err) => {
      if (disposed) return;
      options.onError?.(err);
      const prefersDark =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-color-scheme: dark)').matches;
      const fallback = defaultThemeEngine.resolve({
        resolvedTheme: prefersDark ? 'dark' : 'light',
        themeId: DEFAULT_THEME_ID,
      });
      options.adapter.apply(fallback, { root: options.root, isHosted: true });
      options.onApplied?.(fallback);
    });

  return () => {
    if (disposed) return;
    disposed = true;
    unsubscribe();
    options.adapter.dispose?.();
  };
}

/**
 * Standalone appearance binder for when an app runs directly outside the SWHI Host iframe.
 */
export function bindStandaloneTheme(options: BindStandaloneThemeOptions): () => void {
  const applyCurrent = () => {
    const prefersDark =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const snapshot = defaultThemeEngine.resolve({
      resolvedTheme: prefersDark ? 'dark' : 'light',
      themeId: options.themeId ?? DEFAULT_THEME_ID,
      reducedMotion: prefersReducedMotion,
      fontScale: 'default',
    });
    options.adapter.apply(snapshot, { root: options.root, isHosted: false });
    options.onApplied?.(snapshot);
  };

  applyCurrent();

  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {
      options.adapter.dispose?.();
    };
  }

  const colorMql = window.matchMedia('(prefers-color-scheme: dark)');
  const motionMql = window.matchMedia('(prefers-reduced-motion: reduce)');
  colorMql.addEventListener?.('change', applyCurrent);
  motionMql.addEventListener?.('change', applyCurrent);

  return () => {
    colorMql.removeEventListener?.('change', applyCurrent);
    motionMql.removeEventListener?.('change', applyCurrent);
    options.adapter.dispose?.();
  };
}
