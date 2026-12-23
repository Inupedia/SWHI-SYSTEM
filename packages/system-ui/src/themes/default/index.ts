import wallpaperDay from '../../assets/themes/default/wallpapers/day.webp';
import wallpaperNight from '../../assets/themes/default/wallpapers/night.webp';
import wallpaperDayPreview from '../../assets/themes/default/wallpapers/day-preview.webp';
import wallpaperNightPreview from '../../assets/themes/default/wallpapers/night-preview.webp';
import { createNativeThemePack } from '../raster-pack';
import type { ThemeVisualPack } from '../types';

export const DEFAULT_THEME_PACK: ThemeVisualPack = createNativeThemePack({
  id: 'default',
  wallpapers: {
    day: wallpaperDay,
    night: wallpaperNight,
    dayPreview: wallpaperDayPreview,
    nightPreview: wallpaperNightPreview,
  },
});
