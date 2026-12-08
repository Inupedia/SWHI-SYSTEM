import type { SkinId } from '@swhi/system-contracts';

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
  /** Preview gradient shown in System Settings skin picker cards. */
  previewGradient: string;
  /** Preview accent color swatch (light mode primary). */
  accentSwatch: string;
  /** Preview subtle secondary shimmer swatch (gold / celadon / violet). */
  highlightSwatch: string;
  /** Optional curated desktop vector backdrop paired with holiday skins (null = follow user wallpaper). */
  backdrop: SkinBackdropPalette | null;
}

export const SKIN_CATALOG: readonly SkinDefinition[] = [
  {
    id: 'default',
    name: '经纬蓝',
    badge: '默认标准',
    subtitle: '冷静克制的工程蓝与通透液态玻璃，跟随自选壁纸',
    previewGradient: 'linear-gradient(135deg, #0b162c 0%, #1d4e89 52%, #2ec4b6 100%)',
    accentSwatch: '#0a5fd6',
    highlightSwatch: '#60a5fa',
    backdrop: null,
  },
  {
    id: 'spring-festival',
    name: '岁朝朱金',
    badge: '春节限定',
    subtitle: '朱砂绛红与香槟流金，暖意灯火质感外壳',
    previewGradient: 'linear-gradient(135deg, #3b0a12 0%, #8f1d2c 52%, #d97706 100%)',
    accentSwatch: '#be123c',
    highlightSwatch: '#f59e0b',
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
  {
    id: 'mid-autumn',
    name: '桂月清辉',
    badge: '中秋限定',
    subtitle: '深靛秋夜与桂金月华，温润琥珀光晕',
    previewGradient: 'linear-gradient(135deg, #0c1433 0%, #1e3264 56%, #d97706 100%)',
    accentSwatch: '#b45309',
    highlightSwatch: '#fbbf24',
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
  {
    id: 'dragon-boat',
    name: '端阳青竹',
    badge: '端午限定',
    subtitle: '雨过天青与竹韵青岚，清雅水墨玻璃',
    previewGradient: 'linear-gradient(135deg, #072624 0%, #0f685f 54%, #34d399 100%)',
    accentSwatch: '#0f766e',
    highlightSwatch: '#2dd4bf',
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
  {
    id: 'national-day',
    name: '山河锦绣',
    badge: '国庆限定',
    subtitle: '礼赞赤绯与鎏金朝晖，庄重大气外壳',
    previewGradient: 'linear-gradient(135deg, #270b14 0%, #7f1d1d 52%, #ea580c 100%)',
    accentSwatch: '#b91c1c',
    highlightSwatch: '#f59e0b',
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
  {
    id: 'new-year',
    name: '岁启极光',
    badge: '元旦庆典',
    subtitle: '星曜靛紫与香槟流光，焕新启岁氛围',
    previewGradient: 'linear-gradient(135deg, #110b2e 0%, #4c1d95 52%, #a855f7 100%)',
    accentSwatch: '#6d28d9',
    highlightSwatch: '#c084fc',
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
] as const;

export function getSkinById(id?: string | null): SkinDefinition {
  return SKIN_CATALOG.find((s) => s.id === id) ?? SKIN_CATALOG[0]!;
}

/**
 * Strict allow-list of CSS custom properties permitted for future HQ server-pushed holiday skins.
 * Prevents arbitrary CSS injection while allowing dynamic seasonal re-skinning across all apps
 * with zero per-app code changes or rebuilds.
 */
export const SAFE_SKIN_CSS_VARS = new Set<string>([
  '--primary',
  '--primary-hover',
  '--ring',
  '--accent',
  '--accent-foreground',
  '--sidebar',
  '--sidebar-accent',
  '--sidebar-accent-foreground',
  '--sidebar-border',
  '--skin-hairline',
  '--skin-sidebar-glow',
  '--skin-header-sheen',
]);

const SAFE_COLOR_VALUE_RE =
  /^(#[0-9a-fA-F]{3,8}|(rgb|rgba|hsl|hsla|oklab|oklch)\([0-9a-zA-Z.,%\s/+-]+\)|linear-gradient\([0-9a-zA-Z#.,%\s/+-]+\)|radial-gradient\([0-9a-zA-Z#.,%\s/+-]+\))$/;

export function sanitizeSkinTokens(
  tokens?: Record<string, string> | null
): Record<string, string> {
  if (!tokens) return {};
  const clean: Record<string, string> = {};
  for (const [key, value] of Object.entries(tokens)) {
    if (!SAFE_SKIN_CSS_VARS.has(key)) continue;
    const trimmed = value.trim();
    if (trimmed.length > 0 && trimmed.length <= 120 && SAFE_COLOR_VALUE_RE.test(trimmed)) {
      clean[key] = trimmed;
    }
  }
  return clean;
}
