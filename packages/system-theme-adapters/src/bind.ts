import {
  THEME_TOKEN_VERSION,
  type AppearanceSupportLevel,
  type SdkThemeState,
} from '@swhi/system-contracts';
import {
  defaultThemeEngine,
  resolveEffectiveThemeId,
  sanitizeLegacySkinTokens,
  sanitizeThemeTokens,
  toLegacySkinId,
  type ResolvedThemeSnapshot,
} from '@swhi/system-theme';
import type {
  BindStandaloneThemeOptions,
  BindWorkspaceThemeOptions,
  ThemeClientLike,
} from './types.js';

/**
 * Normalizes any SDK `SdkThemeState` (both modern v1 payloads with pre-resolved `tokens`
 * and legacy payloads carrying only `resolvedTheme`/`skinId`/`skinTokens`) into a
 * canonical `ResolvedThemeSnapshot` without re-running palette math when Host tokens exist.
 */
export function normalizeSdkThemeToSnapshot(
  raw: SdkThemeState,
  localSupportOverride?: AppearanceSupportLevel
): ResolvedThemeSnapshot {
  const supportLevel = localSupportOverride ?? raw.supportLevel ?? 'full';
  const effectiveThemeId = resolveEffectiveThemeId({
    themeId: raw.themeId,
    skinId: raw.skinId,
  });

  // If Host already resolved tokens (modern protocol), avoid recomputing palettes inside each iframe!
  const hasHostTokens = raw.tokens !== undefined;
  if (hasHostTokens) {
    const cleanTokens =
      supportLevel === 'none' || supportLevel === 'mode'
        ? {}
        : sanitizeThemeTokens(raw.tokens, { allowProtectedTiers: true });
    const cleanLegacy = sanitizeLegacySkinTokens(raw.skinTokens);
    return {
      tokenVersion: raw.tokenVersion ?? THEME_TOKEN_VERSION,
      revision: raw.revision ?? 1,
      resolvedTheme: raw.resolvedTheme,
      themeId: effectiveThemeId,
      presetId: raw.presetId ?? null,
      accentColor: raw.accentColor ?? 'theme',
      customAccentHex: raw.customAccentHex ?? null,
      material: raw.material ?? (raw.reducedTransparency ? 'solid' : 'liquid-glass'),
      fontScale: raw.fontScale ?? 'default',
      reducedMotion: raw.reducedMotion,
      reducedTransparency: raw.reducedTransparency ?? false,
      highContrast: raw.highContrast ?? false,
      skinId: raw.skinId ?? toLegacySkinId(effectiveThemeId),
      supportLevel,
      tokens: cleanTokens,
      ...(Object.keys(cleanLegacy).length > 0 ? { skinTokens: cleanLegacy } : {}),
    };
  }

  // Backward compatibility: older Host sent legacy payload without `tokens` -> resolve fallback cleanly
  const resolved = defaultThemeEngine.resolve({
    resolvedTheme: raw.resolvedTheme,
    themeId: effectiveThemeId,
    presetId: raw.presetId ?? null,
    accentColor: raw.accentColor ?? 'theme',
    customAccentHex: raw.customAccentHex ?? null,
    material: raw.material ?? (raw.reducedTransparency ? 'solid' : 'liquid-glass'),
    fontScale: raw.fontScale ?? 'default',
    reducedMotion: raw.reducedMotion,
    reducedTransparency: raw.reducedTransparency ?? false,
    highContrast: raw.highContrast ?? false,
    skinId: raw.skinId,
    skinTokens: raw.skinTokens,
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
    snapshot.fontScale,
    snapshot.reducedMotion ? '1' : '0',
    snapshot.reducedTransparency ? '1' : '0',
    snapshot.highContrast ? '1' : '0',
    snapshot.supportLevel,
    Object.keys(snapshot.tokens).length,
  ].join('|');
}

/**
 * Unified SDK theme binding helper for independent-origin apps (React, Vue, HTML, GIS).
 * Handles initial `theme.get()`, live `theme.subscribe()`, revision deduplication,
 * legacy payload compatibility, safe sanitization, and graceful fallback on disconnect.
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
    // Ignore stale out-of-order revisions if a newer Host revision was already applied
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

  // Subscribe immediately so no live push is missed while `theme.get()` is in flight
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
      // Graceful fallback to default OS-matched theme so app remains usable
      const prefersDark =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-color-scheme: dark)').matches;
      const fallback = defaultThemeEngine.resolve({
        resolvedTheme: prefersDark ? 'dark' : 'light',
        themeId: 'default',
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
 * Automatically tracks `prefers-color-scheme` and `prefers-reduced-motion`.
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
      themeId: options.themeId ?? 'default',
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
