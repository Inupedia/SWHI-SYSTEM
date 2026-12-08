import * as React from 'react';
import type { SkinId, WallpaperId } from '@swhi/system-contracts';
import { SKIN_CATALOG } from '../lib/skins';

export interface WallpaperDefinition {
  id: WallpaperId;
  name: string;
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
}

export const WALLPAPER_CATALOG: readonly WallpaperDefinition[] = [
  {
    id: 'swhi-aurora',
    name: '晨曦极光',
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
];

export function getWallpaperById(id: WallpaperId): WallpaperDefinition {
  return WALLPAPER_CATALOG.find((w) => w.id === id) ?? WALLPAPER_CATALOG[0]!;
}

export interface WallpaperLayerProps {
  wallpaperId: WallpaperId;
  /** Optional active holiday/seasonal skin; overrides desktop backdrop when skin has a curated backdrop. */
  skinId?: SkinId;
  className?: string;
}

export const WallpaperLayer: React.FC<WallpaperLayerProps> = ({
  wallpaperId,
  skinId = 'default',
  className,
}) => {
  const gradId = React.useId().replace(/:/g, '');
  const skinWithBackdrop = SKIN_CATALOG.find((s) => s.id === skinId && s.backdrop !== null);

  return (
    <div
      className={className}
      data-skin-backdrop={skinWithBackdrop ? skinWithBackdrop.id : 'wallpaper'}
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 0,
        overflow: 'hidden',
        pointerEvents: 'none',
      }}
      aria-hidden="true"
    >
      {/* Crossfade all 5 personal vector wallpapers smoothly via GPU opacity */}
      {WALLPAPER_CATALOG.map((wp) => {
        const active = !skinWithBackdrop && wp.id === wallpaperId;
        return (
          <div
            key={wp.id}
            style={{
              position: 'absolute',
              inset: 0,
              opacity: active ? 1 : 0,
              transition: 'opacity 420ms cubic-bezier(0.22, 1, 0.36, 1)',
              willChange: 'opacity',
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
              </defs>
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

      {/* Crossfade curated festive/seasonal skin backdrops (original vector, zero third-party art) */}
      {SKIN_CATALOG.filter((s) => s.backdrop !== null).map((skin) => {
        const bp = skin.backdrop!;
        const active = skinWithBackdrop?.id === skin.id;
        return (
          <div
            key={`skin-${skin.id}`}
            style={{
              position: 'absolute',
              inset: 0,
              opacity: active ? 1 : 0,
              transition: 'opacity 420ms cubic-bezier(0.22, 1, 0.36, 1)',
              willChange: 'opacity',
              background: `linear-gradient(180deg, ${bp.skyTop} 0%, ${bp.skyMid} 52%, ${bp.skyBottom} 100%)`,
            }}
          >
            <div
              style={{
                position: 'absolute',
                inset: '-15%',
                background: `radial-gradient(58% 46% at 22% 24%, ${bp.glowA}, transparent 70%), radial-gradient(52% 44% at 78% 28%, ${bp.glowB}, transparent 72%)`,
              }}
            />
            <svg
              viewBox="0 0 1920 1080"
              preserveAspectRatio="xMidYMax slice"
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
            >
              <defs>
                <linearGradient id={`${gradId}-skin-${skin.id}-back`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={bp.ridgeBack} stopOpacity="0.88" />
                  <stop offset="100%" stopColor={bp.ridgeMid} stopOpacity="0.98" />
                </linearGradient>
                <linearGradient id={`${gradId}-skin-${skin.id}-mid`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={bp.ridgeMid} stopOpacity="0.92" />
                  <stop offset="100%" stopColor={bp.ridgeFront} stopOpacity="1" />
                </linearGradient>
                {bp.celestial && (
                  <radialGradient id={`${gradId}-skin-${skin.id}-orb`} cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor={bp.celestial.halo} stopOpacity="0.9" />
                    <stop offset="60%" stopColor={bp.celestial.halo} stopOpacity="0.24" />
                    <stop offset="100%" stopColor={bp.celestial.halo} stopOpacity="0" />
                  </radialGradient>
                )}
              </defs>
              {bp.celestial && (
                <>
                  <circle
                    cx={bp.celestial.cx}
                    cy={bp.celestial.cy}
                    r={bp.celestial.r * 3.2}
                    fill={`url(#${gradId}-skin-${skin.id}-orb)`}
                  />
                  <circle
                    cx={bp.celestial.cx}
                    cy={bp.celestial.cy}
                    r={bp.celestial.r}
                    fill={bp.celestial.fill}
                  />
                </>
              )}
              <path
                d="M0 680 Q 280 510 560 610 T 1180 540 T 1700 620 L 1920 570 L 1920 1080 L 0 1080 Z"
                fill={`url(#${gradId}-skin-${skin.id}-back)`}
              />
              <path
                d="M0 790 Q 340 650 720 755 T 1420 695 T 1920 760 L 1920 1080 L 0 1080 Z"
                fill={`url(#${gradId}-skin-${skin.id}-mid)`}
              />
              <path
                d="M0 910 Q 480 820 980 895 T 1920 865 L 1920 1080 L 0 1080 Z"
                fill={bp.ridgeFront}
                opacity="0.96"
              />
            </svg>
          </div>
        );
      })}
    </div>
  );
};
