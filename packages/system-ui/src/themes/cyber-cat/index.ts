import wallpaperDay from '../../assets/themes/cyber-cat/wallpapers/day.webp';
import wallpaperNight from '../../assets/themes/cyber-cat/wallpapers/night.webp';
import wallpaperDayPreview from '../../assets/themes/cyber-cat/wallpapers/day-preview.webp';
import wallpaperNightPreview from '../../assets/themes/cyber-cat/wallpapers/night-preview.webp';
import spotlightPeek from '../../assets/themes/cyber-cat/shell/spotlight-peek.webp';
import authIdle from '../../assets/themes/cyber-cat/shell/auth-idle.webp';
import authCover from '../../assets/themes/cyber-cat/shell/auth-cover.webp';
import authPeek from '../../assets/themes/cyber-cat/shell/auth-peek.webp';
import authHappy from '../../assets/themes/cyber-cat/shell/auth-happy.webp';
import authConfused from '../../assets/themes/cyber-cat/shell/auth-confused.webp';
import menubarEmblem from '../../assets/themes/cyber-cat/shell/menubar-emblem.webp';
import clickParticle from '../../assets/themes/cyber-cat/shell/click-particle.webp';
import { createRasterThemePack } from '../raster-pack';
import type { SceneAnchorDefinition, ThemeVisualPack } from '../types';

export const CYBER_CAT_SCENE_ANCHORS = [
  { id: 'charge-pad', label: '充能矩阵', xPct: 0.19, yPct: 0.77, actionLabel: '超频充能' },
  { id: 'signal-tower', label: '全息信号塔', xPct: 0.52, yPct: 0.61, actionLabel: '扫频脉冲' },
  { id: 'holo-city', label: '霓虹天际线', xPct: 0.81, yPct: 0.62, actionLabel: '链路巡检' },
] as const satisfies readonly SceneAnchorDefinition[];

export const CYBER_CAT_THEME_PACK: ThemeVisualPack = createRasterThemePack({
  id: 'cyber-cat',
  anchors: CYBER_CAT_SCENE_ANCHORS,
  accentRgb: '34, 211, 238',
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
