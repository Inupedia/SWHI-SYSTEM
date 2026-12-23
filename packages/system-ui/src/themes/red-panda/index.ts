import wallpaperDay from '../../assets/themes/red-panda/wallpapers/day.webp';
import wallpaperNight from '../../assets/themes/red-panda/wallpapers/night.webp';
import wallpaperDayPreview from '../../assets/themes/red-panda/wallpapers/day-preview.webp';
import wallpaperNightPreview from '../../assets/themes/red-panda/wallpapers/night-preview.webp';
import spotlightPeek from '../../assets/themes/red-panda/shell/spotlight-peek.webp';
import authIdle from '../../assets/themes/red-panda/shell/auth-idle.webp';
import authCover from '../../assets/themes/red-panda/shell/auth-cover.webp';
import authPeek from '../../assets/themes/red-panda/shell/auth-peek.webp';
import authHappy from '../../assets/themes/red-panda/shell/auth-happy.webp';
import authConfused from '../../assets/themes/red-panda/shell/auth-confused.webp';
import menubarEmblem from '../../assets/themes/red-panda/shell/menubar-emblem.webp';
import clickParticle from '../../assets/themes/red-panda/shell/click-particle.webp';
import { createRasterThemePack } from '../raster-pack';
import type { SceneAnchorDefinition, ThemeVisualPack } from '../types';

const RED_PANDA_SCENE_ANCHORS = [
  { id: 'maple-pavilion', label: '丹枫亭台', xPct: 0.28, yPct: 0.48, actionLabel: '赏枫凭栏' },
  { id: 'stone-bridge', label: '青石拱桥', xPct: 0.47, yPct: 0.67, actionLabel: '溪桥听水' },
  { id: 'tea-lantern', label: '枫下茶灯', xPct: 0.82, yPct: 0.74, actionLabel: '围炉煮茶' },
] as const satisfies readonly SceneAnchorDefinition[];

export const RED_PANDA_THEME_PACK: ThemeVisualPack = createRasterThemePack({
  id: 'red-panda',
  anchors: RED_PANDA_SCENE_ANCHORS,
  accentRgb: '217, 68, 54',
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
