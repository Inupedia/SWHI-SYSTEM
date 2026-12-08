import type { SkinId } from '@swhi/system-contracts';
import {
  BUILTIN_THEME_PACKAGES,
  SAFE_LEGACY_SKIN_VARS,
  sanitizeLegacySkinTokens,
} from '@swhi/system-theme';

export interface SkinBackdropPalette {
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  glowA: string;
  glowB: string;
  ridgeBack: string;
  ridgeMid: string;
  ridgeFront: string;
  /** Optional moon / lantern / starlight focal orb on the vector backdrop. */
  celestial?: {
    cx: number;
    cy: number;
    r: number;
    fill: string;
    halo: string;
  };
}

export interface SkinDefinition {
  id: SkinId;
  name: string;
  badge: string;
  subtitle: string;
  previewGradient: string;
  accentSwatch: string;
  highlightSwatch: string;
  backdrop: SkinBackdropPalette | null;
}

const LEGACY_BACKDROPS: Readonly<Record<SkinId, { gradient: string; backdrop: SkinBackdropPalette | null }>> = {
  default: {
    gradient: 'linear-gradient(135deg, #0b162c 0%, #1d4e89 52%, #2ec4b6 100%)',
    backdrop: null,
  },
  'spring-festival': {
    gradient: 'linear-gradient(135deg, #3b0a12 0%, #8f1d2c 52%, #d97706 100%)',
    backdrop: {
      skyTop: '#24070d',
      skyMid: '#64121f',
      skyBottom: '#9f2328',
      glowA: 'rgba(251, 191, 36, 0.42)',
      glowB: 'rgba(244, 63, 94, 0.34)',
      ridgeBack: '#54121c',
      ridgeMid: '#3a0c14',
      ridgeFront: '#22060b',
      celestial: {
        cx: 1510,
        cy: 250,
        r: 72,
        fill: 'rgba(254, 240, 199, 0.85)',
        halo: 'rgba(251, 191, 36, 0.34)',
      },
    },
  },
  'mid-autumn': {
    gradient: 'linear-gradient(135deg, #0c1433 0%, #1e3264 56%, #d97706 100%)',
    backdrop: {
      skyTop: '#070c1f',
      skyMid: '#13224a',
      skyBottom: '#263b69',
      glowA: 'rgba(253, 224, 71, 0.36)',
      glowB: 'rgba(96, 165, 250, 0.28)',
      ridgeBack: '#17274d',
      ridgeMid: '#101c38',
      ridgeFront: '#091124',
      celestial: {
        cx: 1460,
        cy: 230,
        r: 86,
        fill: 'rgba(254, 249, 195, 0.94)',
        halo: 'rgba(253, 224, 71, 0.32)',
      },
    },
  },
  'dragon-boat': {
    gradient: 'linear-gradient(135deg, #072624 0%, #0f685f 54%, #34d399 100%)',
    backdrop: {
      skyTop: '#061d1c',
      skyMid: '#0e4743',
      skyBottom: '#1f7a72',
      glowA: 'rgba(45, 212, 191, 0.40)',
      glowB: 'rgba(167, 243, 208, 0.28)',
      ridgeBack: '#0e423f',
      ridgeMid: '#092f2d',
      ridgeFront: '#051c1b',
    },
  },
  'national-day': {
    gradient: 'linear-gradient(135deg, #270b14 0%, #7f1d1d 52%, #ea580c 100%)',
    backdrop: {
      skyTop: '#1d0911',
      skyMid: '#5a1622',
      skyBottom: '#9a3412',
      glowA: 'rgba(251, 146, 60, 0.44)',
      glowB: 'rgba(248, 113, 113, 0.30)',
      ridgeBack: '#49141d',
      ridgeMid: '#310d14',
      ridgeFront: '#1b070b',
    },
  },
  'new-year': {
    gradient: 'linear-gradient(135deg, #110b2e 0%, #4c1d95 52%, #a855f7 100%)',
    backdrop: {
      skyTop: '#0b0820',
      skyMid: '#2a1861',
      skyBottom: '#572891',
      glowA: 'rgba(192, 132, 252, 0.44)',
      glowB: 'rgba(56, 189, 248, 0.30)',
      ridgeBack: '#261754',
      ridgeMid: '#1a103b',
      ridgeFront: '#0f0924',
    },
  },
};

const LEGACY_SKIN_IDS: readonly SkinId[] = [
  'default',
  'spring-festival',
  'mid-autumn',
  'dragon-boat',
  'national-day',
  'new-year',
];

/**
 * Backward-compatible skin catalog derived directly from `@swhi/system-theme` packages
 * so swatches and metadata remain single-sourced with the Theme Engine.
 */
export const SKIN_CATALOG: readonly SkinDefinition[] = LEGACY_SKIN_IDS.map((id) => {
  const pkg = BUILTIN_THEME_PACKAGES.find((p) => p.manifest.id === id);
  const visual = LEGACY_BACKDROPS[id];
  return {
    id,
    name: pkg?.manifest.name ?? id,
    badge: pkg?.manifest.badge ?? '',
    subtitle: pkg?.manifest.description ?? '',
    previewGradient: visual.gradient,
    accentSwatch: pkg?.manifest.swatches.primary ?? '#0a5fd6',
    highlightSwatch: pkg?.manifest.swatches.secondary ?? '#60a5fa',
    backdrop: visual.backdrop,
  };
});

export function getSkinById(id?: string | null): SkinDefinition {
  return SKIN_CATALOG.find((s) => s.id === id) ?? SKIN_CATALOG[0]!;
}

/** @deprecated Use `SAFE_SWHI_TOKEN_NAMES` from `@swhi/system-theme` for new theme contracts. */
export const SAFE_SKIN_CSS_VARS = SAFE_LEGACY_SKIN_VARS;

/** @deprecated Use `sanitizeThemeTokens` from `@swhi/system-theme` for new theme contracts. */
export const sanitizeSkinTokens = sanitizeLegacySkinTokens;
