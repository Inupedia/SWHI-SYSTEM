import wallpaperDay from '../../assets/themes/tianyuan/wallpapers/day.webp';
import wallpaperNight from '../../assets/themes/tianyuan/wallpapers/night.webp';
import wallpaperDayPreview from '../../assets/themes/tianyuan/wallpapers/day-preview.webp';
import wallpaperNightPreview from '../../assets/themes/tianyuan/wallpapers/night-preview.webp';
import spotlightPeek from '../../assets/themes/tianyuan/shell/spotlight-peek.webp';
import authIdle from '../../assets/themes/tianyuan/shell/auth-idle.webp';
import authCover from '../../assets/themes/tianyuan/shell/auth-cover.webp';
import authPeek from '../../assets/themes/tianyuan/shell/auth-peek.webp';
import authHappy from '../../assets/themes/tianyuan/shell/auth-happy.webp';
import authConfused from '../../assets/themes/tianyuan/shell/auth-confused.webp';
import menubarEmblem from '../../assets/themes/tianyuan/shell/menubar-emblem.webp';
import clickParticle from '../../assets/themes/tianyuan/shell/click-particle.webp';
import { createRasterThemePack } from '../raster-pack';
import type { SceneAnchorDefinition, ThemeVisualPack } from '../types';

const TIANYUAN_SCENE_ANCHORS = [
  { id: 'brocade-ball', label: '彩绣绒球', xPct: 0.24, yPct: 0.80, actionLabel: '轻拨绣球' },
  { id: 'osmanthus-tree', label: '金桂花枝', xPct: 0.37, yPct: 0.44, actionLabel: '轻拂桂香' },
  { id: 'courtyard-kennel', label: '青瓦小窝', xPct: 0.78, yPct: 0.65, actionLabel: '轻叩平安牌' },
] as const satisfies readonly SceneAnchorDefinition[];

export const TIANYUAN_THEME_PACK: ThemeVisualPack = createRasterThemePack({
  id: 'tianyuan',
  anchors: TIANYUAN_SCENE_ANCHORS,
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
