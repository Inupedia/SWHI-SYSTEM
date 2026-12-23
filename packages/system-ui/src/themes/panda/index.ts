import wallpaperDay from '../../assets/themes/panda/wallpapers/day.webp';
import wallpaperNight from '../../assets/themes/panda/wallpapers/night.webp';
import wallpaperDayPreview from '../../assets/themes/panda/wallpapers/day-preview.webp';
import wallpaperNightPreview from '../../assets/themes/panda/wallpapers/night-preview.webp';
import spotlightPeek from '../../assets/themes/panda/shell/spotlight-peek.webp';
import authIdle from '../../assets/themes/panda/shell/auth-idle.webp';
import authCover from '../../assets/themes/panda/shell/auth-cover.webp';
import authPeek from '../../assets/themes/panda/shell/auth-peek.webp';
import authHappy from '../../assets/themes/panda/shell/auth-happy.webp';
import authConfused from '../../assets/themes/panda/shell/auth-confused.webp';
import menubarEmblem from '../../assets/themes/panda/shell/menubar-emblem.webp';
import clickParticle from '../../assets/themes/panda/shell/click-particle.webp';
import { createRasterThemePack } from '../raster-pack';
import type { SceneAnchorDefinition, ThemeVisualPack } from '../types';

export const PANDA_SCENE_ANCHORS = [
  { id: 'bamboo-grove', label: '翠竹林', xPct: 0.12, yPct: 0.60, actionLabel: '摇竹落露' },
  { id: 'tea-stone', label: '青石茶席', xPct: 0.74, yPct: 0.79, actionLabel: '青石品茶' },
  { id: 'bamboo-shoot', label: '嫩竹笋', xPct: 0.87, yPct: 0.73, actionLabel: '轻触竹笋' },
] as const satisfies readonly SceneAnchorDefinition[];

export const PANDA_THEME_PACK: ThemeVisualPack = createRasterThemePack({
  id: 'panda',
  anchors: PANDA_SCENE_ANCHORS,
  accentRgb: '21, 122, 84',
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
