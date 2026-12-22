import * as React from 'react';
import type { BuiltinThemeId, FestiveId, WallpaperId } from '@swhi/system-contracts';
import { getFestiveOverlayById } from '@swhi/system-theme';
import { VectorWallpaperScene, type VectorWallpaperKind } from './WallpaperVectors';

const commandPreview = new URL('../assets/wallpapers/previews/wp-command-dark.webp', import.meta.url).href;
const wpCommandDark = new URL('../assets/wallpapers/wp-command-dark.webp', import.meta.url).href;
const wpGraphiteDark = new URL('../assets/wallpapers/wp-graphite-dark.webp', import.meta.url).href;
const wpGraphiteLight = new URL('../assets/wallpapers/wp-graphite-light.webp', import.meta.url).href;
const wpJingweiDark = new URL('../assets/wallpapers/wp-jingwei-dark.webp', import.meta.url).href;
const wpJingweiLight = new URL('../assets/wallpapers/wp-jingwei-light.webp', import.meta.url).href;
const wpQingshanDark = new URL('../assets/wallpapers/wp-qingshan-dark.webp', import.meta.url).href;
const wpQingshanLight = new URL('../assets/wallpapers/wp-qingshan-light.webp', import.meta.url).href;
const wpXuanzhiDark = new URL('../assets/wallpapers/wp-xuanzhi-dark.webp', import.meta.url).href;
const wpXuanzhiLight = new URL('../assets/wallpapers/wp-xuanzhi-light.webp', import.meta.url).href;

export interface WallpaperDefinition {
  id: WallpaperId;
  name: string;
  category: 'theme' | 'vector';
  themeId?: BuiltinThemeId;
  subtitle: string;
  previewGradient: {
    light: string;
    dark: string;
  };
  /** Top-48px calibrated MenuBar contrast tone (`'light'` = light sky/dark ink, `'dark'` = dark sky/light ink). */
  topTone: {
    light: 'light' | 'dark';
    dark: 'light' | 'dark';
  };
  /** High-craft self-hosted WebP bitmap pair (light & dark editions). */
  images?: {
    light: string;
    dark: string;
  };
  previews?: Record<'light' | 'dark', string>;
  /** Distinct generative vector scene for zero-bitmap fallback & lightweight mode. */
  vectorKind?: VectorWallpaperKind;
  skyTop: {
    light: string;
    dark: string;
  };
  skyBottom: {
    light: string;
    dark: string;
  };
}

export const WALLPAPER_CATALOG: readonly WallpaperDefinition[] = [
  {
    id: 'wp-jingwei',
    name: '经纬光影',
    category: 'theme',
    themeId: 'jingwei',
    subtitle: '流体玻璃光波与明净天际',
    previewGradient: {
      light: 'linear-gradient(135deg, #dceeff 0%, #93c5fd 52%, #2563eb 100%)',
      dark: 'linear-gradient(135deg, #071020 0%, #102a52 52%, #1d4ed8 100%)',
    },
    topTone: { light: 'light', dark: 'dark' },
    images: { light: wpJingweiLight, dark: wpJingweiDark },
    skyTop: { light: '#d1e2ee', dark: '#070f19' },
    skyBottom: { light: '#bdd9f5', dark: '#0d2240' },
  },
  {
    id: 'wp-xuanzhi',
    name: '双鹤朝阳',
    category: 'theme',
    themeId: 'xuanzhi',
    subtitle: '青绿山水间，双鹤迎旭日',
    previewGradient: {
      light: 'linear-gradient(135deg, #f6f0e2 0%, #e7dbc6 58%, #b09878 100%)',
      dark: 'linear-gradient(135deg, #14110e 0%, #2a2117 58%, #7c4a1d 100%)',
    },
    topTone: { light: 'light', dark: 'dark' },
    images: { light: wpXuanzhiLight, dark: wpXuanzhiDark },
    previews: {
      light: new URL('../assets/wallpapers/previews/wp-xuanzhi-light.webp', import.meta.url).href,
      dark: new URL('../assets/wallpapers/previews/wp-xuanzhi-dark.webp', import.meta.url).href,
    },
    skyTop: { light: '#f2e9d5', dark: '#13130e' },
    skyBottom: { light: '#dfd2bc', dark: '#271f17' },
  },
  {
    id: 'wp-graphite',
    name: '石墨棱镜',
    category: 'theme',
    themeId: 'graphite',
    subtitle: '晨光照亮向上舒展的钛金属翼面',
    previewGradient: {
      light: 'linear-gradient(135deg, #e5e8ed 0%, #cfd5de 55%, #94a3b8 100%)',
      dark: 'linear-gradient(135deg, #111317 0%, #1f242d 55%, #3b4252 100%)',
    },
    topTone: { light: 'light', dark: 'dark' },
    images: { light: wpGraphiteLight, dark: wpGraphiteDark },
    previews: {
      light: new URL('../assets/wallpapers/previews/wp-graphite-light.webp', import.meta.url).href,
      dark: new URL('../assets/wallpapers/previews/wp-graphite-dark.webp', import.meta.url).href,
    },
    skyTop: { light: '#d7dbe0', dark: '#141519' },
    skyBottom: { light: '#bfc6d0', dark: '#22262f' },
  },
  {
    id: 'wp-qingshan',
    name: '青山叠翠',
    category: 'theme',
    themeId: 'qingshan',
    subtitle: '日照雪峰与碧湖花海',
    previewGradient: {
      light: 'linear-gradient(135deg, #e2f2ef 0%, #b7ddd5 56%, #4d9a8d 100%)',
      dark: 'linear-gradient(135deg, #0b1b21 0%, #133638 56%, #1f5d5a 100%)',
    },
    topTone: { light: 'light', dark: 'dark' },
    images: { light: wpQingshanLight, dark: wpQingshanDark },
    previews: {
      light: new URL('../assets/wallpapers/previews/wp-qingshan-light.webp', import.meta.url).href,
      dark: new URL('../assets/wallpapers/previews/wp-qingshan-dark.webp', import.meta.url).href,
    },
    skyTop: { light: '#daeaea', dark: '#0d202b' },
    skyBottom: { light: '#b8d7d0', dark: '#17383a' },
  },
  {
    id: 'wp-command',
    name: '流域遥测',
    category: 'theme',
    themeId: 'command',
    subtitle: '朝阳下的河谷水系与山脊等高线',
    previewGradient: {
      light: 'linear-gradient(135deg, #060f1a 0%, #0b243f 56%, #0284c7 100%)',
      dark: 'linear-gradient(135deg, #060f1a 0%, #0b243f 56%, #0284c7 100%)',
    },
    topTone: { light: 'dark', dark: 'dark' },
    images: { light: wpCommandDark, dark: wpCommandDark },
    previews: { light: commandPreview, dark: commandPreview },
    skyTop: { light: '#060f1a', dark: '#060f1a' },
    skyBottom: { light: '#0c233c', dark: '#0c233c' },
  },
  {
    id: 'wp-vector-contour',
    name: '水文等高',
    category: 'vector',
    subtitle: '轻量矢量流域等高线',
    previewGradient: {
      light: 'linear-gradient(180deg, #e0f2fe 0%, #bae6fd 58%, #7dd3fc 100%)',
      dark: 'linear-gradient(180deg, #071324 0%, #0c2340 58%, #0f3a5c 100%)',
    },
    topTone: { light: 'light', dark: 'dark' },
    vectorKind: 'contour',
    skyTop: { light: '#e0f2fe', dark: '#071324' },
    skyBottom: { light: '#bae6fd', dark: '#0f3554' },
  },
  {
    id: 'wp-vector-prism',
    name: '极光折射',
    category: 'vector',
    subtitle: '轻量矢量几何折光面',
    previewGradient: {
      light: 'linear-gradient(135deg, #eff6ff 0%, #dbeafe 54%, #93c5fd 100%)',
      dark: 'linear-gradient(135deg, #0b1024 0%, #172554 54%, #1e3a8a 100%)',
    },
    topTone: { light: 'light', dark: 'dark' },
    vectorKind: 'prism',
    skyTop: { light: '#eff6ff', dark: '#0b1024' },
    skyBottom: { light: '#bfdbfe', dark: '#1e3a8a' },
  },
  {
    id: 'wp-vector-horizon',
    name: '静谧海平',
    category: 'vector',
    subtitle: '轻量矢量江海潮汐地平线',
    previewGradient: {
      light: 'linear-gradient(180deg, #e0f2fe 0%, #bae6fd 56%, #60a5fa 100%)',
      dark: 'linear-gradient(180deg, #061626 0%, #0b3452 56%, #114b70 100%)',
    },
    topTone: { light: 'light', dark: 'dark' },
    vectorKind: 'horizon',
    skyTop: { light: '#e0f2fe', dark: '#061626' },
    skyBottom: { light: '#60a5fa', dark: '#0b3452' },
  },
];

export function getWallpaperById(id: WallpaperId | string): WallpaperDefinition {
  return WALLPAPER_CATALOG.find((w) => w.id === id) ?? WALLPAPER_CATALOG[0]!;
}

export function getWallpaperPreviewBackground(
  wp: WallpaperDefinition,
  mode: 'light' | 'dark' = 'dark'
): React.CSSProperties {
  const imgUrl = wp.previews?.[mode] ?? wp.images?.[mode];
  if (imgUrl) {
    return {
      backgroundImage: `url(${imgUrl})`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
      backgroundColor: wp.skyTop[mode],
    };
  }
  return {
    background: wp.previewGradient[mode],
  };
}

function srgbToLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/**
 * Determines whether the top edge of a wallpaper (behind the transparent MenuBar)
 * is visually `'light'` or `'dark'` so MenuBar text and icons automatically maintain high legibility.
 */
export function getWallpaperTopTone(
  wallpaperOrId: WallpaperId | WallpaperDefinition | { skyTop: string },
  mode: 'light' | 'dark' = 'dark'
): 'light' | 'dark' {
  if (typeof wallpaperOrId === 'string') {
    return getWallpaperById(wallpaperOrId).topTone[mode];
  }
  if ('topTone' in wallpaperOrId) {
    return wallpaperOrId.topTone[mode];
  }
  const hex = wallpaperOrId.skyTop.trim();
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
  resolvedTheme?: 'light' | 'dark';
  festiveId?: FestiveId | null;
  className?: string;
}

export const WallpaperLayer: React.FC<WallpaperLayerProps> = ({
  wallpaperId,
  resolvedTheme = 'dark',
  festiveId = null,
  className,
}) => {
  const gradId = React.useId().replace(/:/g, '');
  const activeWp = getWallpaperById(wallpaperId);
  const activeKey = `${activeWp.id}:${resolvedTheme}`;
  const [prevEntry, setPrevEntry] = React.useState<{
    wp: WallpaperDefinition;
    mode: 'light' | 'dark';
    key: string;
  } | null>(null);
  const currentRef = React.useRef({ wp: activeWp, mode: resolvedTheme, key: activeKey });

  React.useEffect(() => {
    if (currentRef.current.key === activeKey) return;
    const outgoing = currentRef.current;
    currentRef.current = { wp: activeWp, mode: resolvedTheme, key: activeKey };
    setPrevEntry(outgoing);
    const timer = window.setTimeout(() => setPrevEntry(null), 460);
    return () => window.clearTimeout(timer);
  }, [activeKey, activeWp, resolvedTheme]);

  const layers =
    prevEntry && prevEntry.key !== activeKey
      ? [prevEntry, { wp: activeWp, mode: resolvedTheme, key: activeKey }]
      : [{ wp: activeWp, mode: resolvedTheme, key: activeKey }];

  const festive = getFestiveOverlayById(festiveId);

  return (
    <div
      className={className}
      data-wallpaper-id={activeWp.id}
      data-wallpaper-mode={resolvedTheme}
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 0,
        overflow: 'hidden',
        pointerEvents: 'none',
      }}
      aria-hidden="true"
    >
      {layers.map(({ wp, mode, key }) => {
        const active = key === activeKey;
        const bitmapSrc = wp.images?.[mode];
        return (
          <div
            key={key}
            style={{
              position: 'absolute',
              inset: 0,
              opacity: active ? 1 : 0,
              transition: 'opacity 420ms cubic-bezier(0.22, 1, 0.36, 1)',
              background: `linear-gradient(180deg, ${wp.skyTop[mode]} 0%, ${wp.skyBottom[mode]} 100%)`,
            }}
          >
            {bitmapSrc ? (
              <img
                src={bitmapSrc}
                alt=""
                decoding="async"
                draggable={false}
                style={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  objectPosition: 'center',
                }}
              />
            ) : wp.vectorKind ? (
              <VectorWallpaperScene kind={wp.vectorKind} mode={mode} gradId={`${gradId}-${wp.id}-${mode}`} />
            ) : null}
          </div>
        );
      })}
      {festive && (
        <div
          data-slot="wallpaper-festive-tint"
          style={{
            position: 'absolute',
            inset: 0,
            background: festive.backdropTint[resolvedTheme],
            pointerEvents: 'none',
          }}
        />
      )}
    </div>
  );
};
