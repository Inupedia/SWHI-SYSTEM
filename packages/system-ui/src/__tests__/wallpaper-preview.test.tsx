import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { WallpaperLayer } from '../components/WallpaperLayer';

it.each(['default', 'panda', 'tianyuan', 'jiangtun', 'cyber-cat', 'red-panda'] as const)(
  'renders interactive day/night scene wallpapers cleanly for %s',
  (themeId) => {
    const isNativeSvg = themeId === 'default';
    for (const mode of ['light', 'dark'] as const) {
      const desktop = renderToStaticMarkup(
        <WallpaperLayer themeId={themeId} resolvedTheme={mode} interactive />
      );
      expect(desktop).toContain(`data-theme-scene="${themeId}"`);
      expect(desktop).toContain(`data-scene-mode="${mode}"`);
      expect(desktop).toContain(
        isNativeSvg ? 'data-slot="native-svg-wallpaper"' : 'data-slot="raster-scene-wallpaper"'
      );
      expect(desktop).toContain(isNativeSvg ? '<svg' : '<img');
      expect(desktop).not.toContain('translate3d(');
      expect(desktop).not.toContain('scale(1.035)');

      const preview = renderToStaticMarkup(
        <WallpaperLayer themeId={themeId} resolvedTheme={mode} compact />
      );
      expect(preview).toContain(`data-theme-scene="${themeId}"`);
      expect(preview).toContain(
        isNativeSvg ? 'data-slot="native-svg-wallpaper"' : 'data-slot="raster-scene-wallpaper"'
      );
      expect(preview).toContain(isNativeSvg ? '<svg' : '<img');
      expect(preview).not.toContain('translate3d(');
    }
  }
);
