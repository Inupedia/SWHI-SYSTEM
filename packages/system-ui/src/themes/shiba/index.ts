import wallpaperDay from '../../assets/themes/shiba/wallpapers/day.webp';
import wallpaperNight from '../../assets/themes/shiba/wallpapers/night.webp';
import wallpaperDayPreview from '../../assets/themes/shiba/wallpapers/day-preview.webp';
import wallpaperNightPreview from '../../assets/themes/shiba/wallpapers/night-preview.webp';
import spotlightPeek from '../../assets/themes/shiba/shell/spotlight-peek.webp';
import authIdle from '../../assets/themes/shiba/shell/auth-idle.webp';
import authCover from '../../assets/themes/shiba/shell/auth-cover.webp';
import authPeek from '../../assets/themes/shiba/shell/auth-peek.webp';
import authHappy from '../../assets/themes/shiba/shell/auth-happy.webp';
import authConfused from '../../assets/themes/shiba/shell/auth-confused.webp';
import menubarEmblem from '../../assets/themes/shiba/shell/menubar-emblem.webp';
import clickParticle from '../../assets/themes/shiba/shell/click-particle.webp';
import { createRasterThemePack } from '../raster-pack';
import type { SceneAnchorDefinition, ThemeVisualPack } from '../types';

export const SHIBA_SCENE_ANCHORS = [
  { id: 'frisbee', label: '庭院飞盘', xPct: 0.19, yPct: 0.76, actionLabel: '掷出飞盘' },
  { id: 'dandelion', label: '向阳花丛', xPct: 0.48, yPct: 0.71, actionLabel: '吹散蒲公英' },
  { id: 'doghouse', label: '红顶小屋', xPct: 0.80, yPct: 0.64, actionLabel: '轻叩小屋' },
] as const satisfies readonly SceneAnchorDefinition[];

export const SHIBA_THEME_PACK: ThemeVisualPack = createRasterThemePack({
  id: 'shiba',
  anchors: SHIBA_SCENE_ANCHORS,
  accentRgb: '217, 119, 6',
  wallpapers: {
    day: wallpaperDay,
    night: wallpaperNight,
    dayPreview: wallpaperDayPreview,
    nightPreview: wallpaperNightPreview,
  },
  shell: {
    spotlightPeek,
    authIdle,
    authCover,
    authPeek,
    authHappy,
    authConfused,
    menubarEmblem,
    clickParticle,
  },
});
