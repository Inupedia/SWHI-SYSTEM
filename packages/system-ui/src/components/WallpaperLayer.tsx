import * as React from 'react';
import type { SkinId, WallpaperId } from '@swhi/system-contracts';

export interface WallpaperCelestial {
  cx: number;
  cy: number;
  r: number;
  fill: string;
  halo: string;
}

export interface WallpaperDefinition {
  id: WallpaperId;
  name: string;
  category: 'landscape' | 'festive';
  subtitle: string;
  previewGradient: string;
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  glowA: string;
  glowB: string;
  ridgeBack: string;
  ridgeMid: string;
  ridgeFront: string;
  celestial?: WallpaperCelestial;
}

/**
 * Independent wallpaper catalog: personal landscapes + seasonal vector art.
 * Wallpapers are completely decoupled from color themes — users can freely pair
 * any theme (e.g., Spring Festival or Warm Paper) with any wallpaper.
 */
export const WALLPAPER_CATALOG: readonly WallpaperDefinition[] = [
  {
    id: 'swhi-aurora',
    name: '晨曦极光',
    category: 'landscape',
    subtitle: '深邃山峦与冷蓝晨光',
    previewGradient: 'linear-gradient(135deg, #0b162c 0%, #1d4e89 48%, #2ec4b6 100%)',
    skyTop: '#071121',
    skyMid: '#12315c',
    skyBottom: '#1f5f78',
    glowA: 'rgba(56, 189, 248, 0.42)',
    glowB: 'rgba(52, 211, 153, 0.30)',
    ridgeBack: '#12294a',
    ridgeMid: '#0d1e38',
    ridgeFront: '#071324',
  },
  {
    id: 'swhi-ocean',
    name: '江海潮汐',
    category: 'landscape',
    subtitle: '水文青蓝与静谧海平线',
    previewGradient: 'linear-gradient(135deg, #0c2340 0%, #0e7490 55%, #38bdf8 100%)',
    skyTop: '#061a2e',
    skyMid: '#0b4a6e',
    skyBottom: '#1a7ca3',
    glowA: 'rgba(14, 165, 233, 0.45)',
    glowB: 'rgba(125, 211, 252, 0.28)',
    ridgeBack: '#0a3a57',
    ridgeMid: '#072a40',
    ridgeFront: '#041a29',
  },
  {
    id: 'swhi-dusk',
    name: '暮色云脊',
    category: 'landscape',
    subtitle: '靛青暮空与暖橙余晖',
    previewGradient: 'linear-gradient(135deg, #1b1736 0%, #5b2c6f 50%, #e67e22 100%)',
    skyTop: '#110f24',
    skyMid: '#3a2254',
    skyBottom: '#9e4747',
    glowA: 'rgba(251, 146, 60, 0.38)',
    glowB: 'rgba(168, 85, 247, 0.32)',
    ridgeBack: '#2b1b42',
    ridgeMid: '#1d1230',
    ridgeFront: '#120b1f',
  },
  {
    id: 'swhi-slate',
    name: '岩灰静界',
    category: 'landscape',
    subtitle: '低干扰专注深岩质感',
    previewGradient: 'linear-gradient(135deg, #0f172a 0%, #334155 55%, #64748b 100%)',
    skyTop: '#0b1120',
    skyMid: '#1e293b',
    skyBottom: '#334155',
    glowA: 'rgba(148, 163, 184, 0.28)',
    glowB: 'rgba(99, 102, 241, 0.22)',
    ridgeBack: '#1e293b',
    ridgeMid: '#151e2e',
    ridgeFront: '#0c121e',
  },
  {
    id: 'swhi-mist',
    name: '晴岚薄雾',
    category: 'landscape',
    subtitle: '明朗浅蓝与清透山岚',
    previewGradient: 'linear-gradient(135deg, #dbeafe 0%, #93c5fd 52%, #60a5fa 100%)',
    skyTop: '#93c5fd',
    skyMid: '#bfdbfe',
    skyBottom: '#e0f2fe',
    glowA: 'rgba(255, 255, 255, 0.65)',
    glowB: 'rgba(59, 130, 246, 0.25)',
    ridgeBack: '#60a5fa',
    ridgeMid: '#3b82f6',
    ridgeFront: '#1d4ed8',
  },
  {
    id: 'swhi-spring-lantern',
    name: '岁朝灯火',
    category: 'festive',
    subtitle: '朱砂绛夜与暖金灯辉',
    previewGradient: 'linear-gradient(135deg, #3b0a12 0%, #8f1d2c 52%, #d97706 100%)',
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
  {
    id: 'swhi-mid-autumn-moon',
    name: '桂月清辉',
    category: 'festive',
    subtitle: '深靛秋夜与朗月流金',
    previewGradient: 'linear-gradient(135deg, #0c1433 0%, #1e3264 56%, #d97706 100%)',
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
  {
    id: 'swhi-dragon-bamboo',
    name: '青竹烟岚',
    category: 'festive',
    subtitle: '雨过天青与翡翠山脊',
    previewGradient: 'linear-gradient(135deg, #072624 0%, #0f685f 54%, #34d399 100%)',
    skyTop: '#061d1c',
    skyMid: '#0e4743',
    skyBottom: '#1f7a72',
    glowA: 'rgba(45, 212, 191, 0.40)',
    glowB: 'rgba(167, 243, 208, 0.28)',
    ridgeBack: '#0e423f',
    ridgeMid: '#092f2d',
    ridgeFront: '#051c1b',
  },
  {
    id: 'swhi-national-dawn',
    name: '山河朝晖',
    category: 'festive',
    subtitle: '绯霞映山与鎏金晨雾',
    previewGradient: 'linear-gradient(135deg, #270b14 0%, #7f1d1d 52%, #ea580c 100%)',
    skyTop: '#1d0911',
    skyMid: '#5a1622',
    skyBottom: '#9a3412',
    glowA: 'rgba(251, 146, 60, 0.44)',
    glowB: 'rgba(248, 113, 113, 0.30)',
    ridgeBack: '#49141d',
    ridgeMid: '#310d14',
    ridgeFront: '#1b070b',
  },
  {
    id: 'swhi-new-year-aurora',
    name: '星曜启岁',
    category: 'festive',
    subtitle: '星夜靛紫与极光流彩',
    previewGradient: 'linear-gradient(135deg, #110b2e 0%, #4c1d95 52%, #a855f7 100%)',
    skyTop: '#0b0820',
    skyMid: '#2a1861',
    skyBottom: '#572891',
    glowA: 'rgba(192, 132, 252, 0.44)',
    glowB: 'rgba(56, 189, 248, 0.30)',
    ridgeBack: '#261754',
    ridgeMid: '#1a103b',
    ridgeFront: '#0f0924',
  },
];

export function getWallpaperById(id: WallpaperId): WallpaperDefinition {
  return WALLPAPER_CATALOG.find((w) => w.id === id) ?? WALLPAPER_CATALOG[0]!;
}

function srgbToLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/**
 * Determines whether the top edge of a wallpaper (behind the transparent MenuBar)
 * is visually `'light'` or `'dark'` using WCAG relative luminance so MenuBar text
 * and icons automatically maintain high legibility across all wallpapers.
 */
export function getWallpaperTopTone(
  wallpaperOrId: WallpaperId | Pick<WallpaperDefinition, 'skyTop'>
): 'light' | 'dark' {
  const skyTop =
    typeof wallpaperOrId === 'string'
      ? getWallpaperById(wallpaperOrId).skyTop
      : wallpaperOrId.skyTop;
  const hex = skyTop.trim();
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return 'dark';
  const r = Number.parseInt(hex.slice(1, 3), 16);
  const g = Number.parseInt(hex.slice(3, 5), 16);
  const b = Number.parseInt(hex.slice(5, 7), 16);
  const luminance =
    0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
  return luminance > 0.36 ? 'light' : 'dark';
}

export interface WallpaperLayerProps {
  wallpaperId: WallpaperId;
  /** @deprecated Wallpapers are now decoupled from themes/skins; kept only for source compatibility. */
  skinId?: SkinId;
  className?: string;
}

export const WallpaperLayer: React.FC<WallpaperLayerProps> = ({
  wallpaperId,
  className,
}) => {
  const gradId = React.useId().replace(/:/g, '');
  const activeWp = getWallpaperById(wallpaperId);
  const [prevWp, setPrevWp] = React.useState<WallpaperDefinition | null>(null);
  const currentRef = React.useRef<WallpaperDefinition>(activeWp);

  React.useEffect(() => {
    if (currentRef.current.id === activeWp.id) return;
    const outgoing = currentRef.current;
    currentRef.current = activeWp;
    setPrevWp(outgoing);
    const timer = window.setTimeout(() => setPrevWp(null), 460);
    return () => window.clearTimeout(timer);
  }, [activeWp]);

  const layers = prevWp && prevWp.id !== activeWp.id ? [prevWp, activeWp] : [activeWp];

  return (
    <div
      className={className}
      data-wallpaper-id={activeWp.id}
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 0,
        overflow: 'hidden',
        pointerEvents: 'none',
      }}
      aria-hidden="true"
    >
      {layers.map((wp) => {
        const active = wp.id === activeWp.id;
        return (
          <div
            key={wp.id}
            style={{
              position: 'absolute',
              inset: 0,
              opacity: active ? 1 : 0,
              transition: 'opacity 420ms cubic-bezier(0.22, 1, 0.36, 1)',
              background: `linear-gradient(180deg, ${wp.skyTop} 0%, ${wp.skyMid} 52%, ${wp.skyBottom} 100%)`,
            }}
          >
            <div
              style={{
                position: 'absolute',
                inset: '-15%',
                background: `radial-gradient(60% 48% at 24% 26%, ${wp.glowA}, transparent 70%), radial-gradient(55% 45% at 78% 32%, ${wp.glowB}, transparent 72%)`,
              }}
            />
            <svg
              viewBox="0 0 1920 1080"
              preserveAspectRatio="xMidYMax slice"
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
            >
              <defs>
                <linearGradient id={`${gradId}-${wp.id}-back`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={wp.ridgeBack} stopOpacity="0.88" />
                  <stop offset="100%" stopColor={wp.ridgeMid} stopOpacity="0.98" />
                </linearGradient>
                <linearGradient id={`${gradId}-${wp.id}-mid`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={wp.ridgeMid} stopOpacity="0.92" />
                  <stop offset="100%" stopColor={wp.ridgeFront} stopOpacity="1" />
                </linearGradient>
                {wp.celestial && (
                  <radialGradient id={`${gradId}-${wp.id}-orb`} cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor={wp.celestial.halo} stopOpacity="0.9" />
                    <stop offset="60%" stopColor={wp.celestial.halo} stopOpacity="0.24" />
                    <stop offset="100%" stopColor={wp.celestial.halo} stopOpacity="0" />
                  </radialGradient>
                )}
              </defs>
              {wp.celestial && (
                <>
                  <circle
                    cx={wp.celestial.cx}
                    cy={wp.celestial.cy}
                    r={wp.celestial.r * 3.2}
                    fill={`url(#${gradId}-${wp.id}-orb)`}
                  />
                  <circle
                    cx={wp.celestial.cx}
                    cy={wp.celestial.cy}
                    r={wp.celestial.r}
                    fill={wp.celestial.fill}
                  />
                </>
              )}
              <path
                d="M0 680 Q 280 510 560 610 T 1180 540 T 1700 620 L 1920 570 L 1920 1080 L 0 1080 Z"
                fill={`url(#${gradId}-${wp.id}-back)`}
              />
              <path
                d="M0 790 Q 340 650 720 755 T 1420 695 T 1920 760 L 1920 1080 L 0 1080 Z"
                fill={`url(#${gradId}-${wp.id}-mid)`}
              />
              <path
                d="M0 910 Q 480 820 980 895 T 1920 865 L 1920 1080 L 0 1080 Z"
                fill={wp.ridgeFront}
                opacity="0.96"
              />
            </svg>
          </div>
        );
      })}
    </div>
  );
};
