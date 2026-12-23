import { createNativeThemePack } from '../raster-pack';
import type { ThemeVisualPack } from '../types';
import { DefaultWallpaperSvg } from './DefaultWallpaperSvg';

export const DEFAULT_THEME_PACK: ThemeVisualPack = createNativeThemePack({
  id: 'default',
  SceneWallpaper: DefaultWallpaperSvg,
});
