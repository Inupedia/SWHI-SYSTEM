import wallpaperDay from '../../assets/themes/koi/wallpapers/day.webp';
import wallpaperNight from '../../assets/themes/koi/wallpapers/night.webp';
import wallpaperDayPreview from '../../assets/themes/koi/wallpapers/day-preview.webp';
import wallpaperNightPreview from '../../assets/themes/koi/wallpapers/night-preview.webp';
import spotlightPeek from '../../assets/themes/koi/shell/spotlight-peek.webp';
import authIdle from '../../assets/themes/koi/shell/auth-idle.webp';
import authCover from '../../assets/themes/koi/shell/auth-cover.webp';
import authPeek from '../../assets/themes/koi/shell/auth-peek.webp';
import authHappy from '../../assets/themes/koi/shell/auth-happy.webp';
import authConfused from '../../assets/themes/koi/shell/auth-confused.webp';
import menubarEmblem from '../../assets/themes/koi/shell/menubar-emblem.webp';
import clickParticle from '../../assets/themes/koi/shell/click-particle.webp';
import { createRasterThemePack } from '../raster-pack';
import type { SceneAnchorDefinition, ThemeVisualPack } from '../types';

export const KOI_SCENE_ANCHORS = [
  { id: 'lotus-pond', label: '翠荷莲池', xPct: 0.18, yPct: 0.66, actionLabel: '戏荷荡漪' },
  { id: 'river-lantern', label: '朱砂荷灯', xPct: 0.53, yPct: 0.70, actionLabel: '点亮河灯' },
  { id: 'jade-bridge', label: '白玉拱桥', xPct: 0.82, yPct: 0.64, actionLabel: '映月拱桥' },
] as const satisfies readonly SceneAnchorDefinition[];

export const KOI_THEME_PACK: ThemeVisualPack = createRasterThemePack({
  id: 'koi',
  anchors: KOI_SCENE_ANCHORS,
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
