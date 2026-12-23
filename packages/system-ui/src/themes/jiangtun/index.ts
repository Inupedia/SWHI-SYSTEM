import wallpaperDay from '../../assets/themes/jiangtun/wallpapers/day.webp';
import wallpaperNight from '../../assets/themes/jiangtun/wallpapers/night.webp';
import wallpaperDayPreview from '../../assets/themes/jiangtun/wallpapers/day-preview.webp';
import wallpaperNightPreview from '../../assets/themes/jiangtun/wallpapers/night-preview.webp';
import spotlightPeek from '../../assets/themes/jiangtun/shell/spotlight-peek.webp';
import authIdle from '../../assets/themes/jiangtun/shell/auth-idle.webp';
import authCover from '../../assets/themes/jiangtun/shell/auth-cover.webp';
import authPeek from '../../assets/themes/jiangtun/shell/auth-peek.webp';
import authHappy from '../../assets/themes/jiangtun/shell/auth-happy.webp';
import authConfused from '../../assets/themes/jiangtun/shell/auth-confused.webp';
import menubarEmblem from '../../assets/themes/jiangtun/shell/menubar-emblem.webp';
import clickParticle from '../../assets/themes/jiangtun/shell/click-particle.webp';
import { createRasterThemePack } from '../raster-pack';
import type { SceneAnchorDefinition, ThemeVisualPack } from '../types';

export const JIANGTUN_SCENE_ANCHORS = [
  { id: 'river-wave', label: '碧波江面', xPct: 0.17, yPct: 0.68, actionLabel: '激起浪花' },
  { id: 'lighthouse', label: '观江灯塔', xPct: 0.53, yPct: 0.54, actionLabel: '点亮灯塔' },
  { id: 'hydro-buoy', label: '水文浮标', xPct: 0.82, yPct: 0.65, actionLabel: '遥测水位' },
] as const satisfies readonly SceneAnchorDefinition[];

export const JIANGTUN_THEME_PACK: ThemeVisualPack = createRasterThemePack({
  id: 'jiangtun',
  anchors: JIANGTUN_SCENE_ANCHORS,
  accentRgb: '3, 105, 161',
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
