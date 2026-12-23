import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { WallpaperLayer } from '../components/WallpaperLayer';

it.each(['default', 'panda', 'shiba', 'jiangtun', 'cyber-cat', 'koi'] as const)(
  'renders interactive day/night pure-image scene wallpapers cleanly for %s',
  (themeId) => {
    for (const mode of ['light', 'dark'] as const) {
      const desktop = renderToStaticMarkup(
        <WallpaperLayer themeId={themeId} resolvedTheme={mode} interactive />
      );
      expect(desktop).toContain(`data-theme-scene="${themeId}"`);
      expect(desktop).toContain(`data-scene-mode="${mode}"`);
      expect(desktop).toContain('data-slot="raster-scene-wallpaper"');
      expect(desktop).toContain('<img');

      const preview = renderToStaticMarkup(
        <WallpaperLayer themeId={themeId} resolvedTheme={mode} compact />
      );
      expect(preview).toContain(`data-theme-scene="${themeId}"`);
      expect(preview).toContain('data-slot="raster-scene-wallpaper"');
      expect(preview).toContain('<img');
    }
  }
);
