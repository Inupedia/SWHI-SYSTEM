import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { getWallpaperById, getWallpaperPreviewBackground, WallpaperLayer } from '../components/WallpaperLayer';

it.each(['wp-xuanzhi', 'wp-graphite', 'wp-qingshan', 'wp-command'] as const)(
  'uses smaller previews without substituting them on the desktop for %s',
  (id) => {
    const wp = getWallpaperById(id);
    for (const mode of ['light', 'dark'] as const) {
      const preview = getWallpaperPreviewBackground(wp, mode);
      expect(preview.backgroundImage).toContain('/previews/');
      const desktop = renderToStaticMarkup(<WallpaperLayer wallpaperId={id} resolvedTheme={mode} />);
      expect(desktop).toContain(`src="${wp.images?.[mode]}"`);
      expect(desktop).not.toContain('/previews/');
    }
  }
);
