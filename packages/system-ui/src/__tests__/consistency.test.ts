import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { cn } from '../lib/cn';
import { SKIN_CATALOG, getSkinById, sanitizeSkinTokens } from '../lib/skins';
import { getWallpaperTopTone } from '../components/WallpaperLayer';
import { buttonVariants } from '../ui/button';
import { inputVariants } from '../ui/input';

const CUSTOM_FONT_SIZES = [
  'text-display',
  'text-page-title',
  'text-detail-title',
  'text-section-title',
  'text-body',
  'text-control',
  'text-supporting',
  'text-caption',
  'text-metric',
] as const;

const SEMANTIC_TEXT_COLORS = [
  'text-foreground',
  'text-muted-foreground',
  'text-primary',
  'text-primary-foreground',
  'text-accent-foreground',
  'text-sidebar-foreground',
  'text-sidebar-accent-foreground',
  'text-success',
  'text-warning',
  'text-danger',
  'text-info',
  'text-neutral',
] as const;

describe('@swhi/system-ui cn() token consistency', () => {
  it('preserves every custom typography scale token when paired with semantic text colors in either order', () => {
    for (const sizeToken of CUSTOM_FONT_SIZES) {
      for (const colorToken of SEMANTIC_TEXT_COLORS) {
        const sizeFirst = cn(sizeToken, colorToken).split(/\s+/);
        expect(sizeFirst).toContain(sizeToken);
        expect(sizeFirst).toContain(colorToken);

        const colorFirst = cn(colorToken, sizeToken).split(/\s+/);
        expect(colorFirst).toContain(sizeToken);
        expect(colorFirst).toContain(colorToken);
      }
    }
  });

  it('keeps SWHI auth badge typography (text-supporting) intact alongside text-success', () => {
    const merged = cn(
      'inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-supporting font-medium leading-none',
      'border-success/25 bg-success-soft text-success'
    );
    expect(merged.split(/\s+/)).toContain('text-supporting');
    expect(merged.split(/\s+/)).toContain('text-success');
  });

  it('allows custom typography tokens to override each other cleanly without dropping text color', () => {
    const merged = cn('text-control text-muted-foreground', 'text-supporting', 'text-success');
    const classes = merged.split(/\s+/);
    expect(classes).not.toContain('text-control');
    expect(classes).not.toContain('text-muted-foreground');
    expect(classes).toContain('text-supporting');
    expect(classes).toContain('text-success');
  });

  it('keeps caption typography beside protected domain colors', () => {
    const merged = cn('text-caption text-domain-warning', 'bg-domain-emergency');
    const classes = merged.split(/\s+/);
    expect(classes).toContain('text-caption');
    expect(classes).toContain('text-domain-warning');
    expect(classes).toContain('bg-domain-emergency');
  });

  it('merges custom shadow tokens without retaining stale shadows', () => {
    expect(cn('shadow-soft', 'shadow-float')).toBe('shadow-float');
    expect(cn('shadow-card', 'shadow-none')).toBe('shadow-none');
    expect(cn('shadow-none', 'shadow-modal')).toBe('shadow-modal');
  });

  it('lets a later z-index replace the shared dialog layer', () => {
    expect(cn('z-[var(--z-dialog)]', 'z-[660]')).toBe('z-[660]');
    expect(cn('z-[660]', 'z-[var(--z-dialog)]')).toBe('z-[var(--z-dialog)]');
  });
});

describe('@swhi/system-ui control height parity', () => {
  it('keeps Button and Input aligned on identical --control-height / sm / xs scales', () => {
    expect(buttonVariants({ size: 'default' })).toContain('h-(--control-height)');
    expect(inputVariants({ inputSize: 'default' })).toContain('h-(--control-height)');

    expect(buttonVariants({ size: 'sm' })).toContain('h-9');
    expect(inputVariants({ inputSize: 'sm' })).toContain('h-9');

    expect(buttonVariants({ size: 'xs' })).toContain('h-8');
    expect(inputVariants({ inputSize: 'xs' })).toContain('h-8');
  });

  it('preserves text-control on primary and outline Buttons alongside text color variants', () => {
    const primary = cn(buttonVariants({ variant: 'default' })).split(/\s+/);
    expect(primary).toContain('text-control');
    expect(primary).toContain('text-primary-foreground');

    const outline = cn(buttonVariants({ variant: 'outline' })).split(/\s+/);
    expect(outline).toContain('text-control');
    expect(outline).toContain('text-foreground');
  });
});

describe('@swhi/system-ui widget material tokens', () => {
  it('paints widget glass from theme-engine shell tokens instead of hardcoded colors', () => {
    const css = fs.readFileSync(path.resolve(__dirname, '../styles/desktop-glass.css'), 'utf8');
    const block = css.match(/\.swhi-widget-glass\s*\{([^}]+)\}/)?.[1] ?? '';
    expect(block).toContain('background: var(--swhi-widget-bg)');
    expect(block).toContain('border: 1px solid var(--swhi-widget-border)');
    expect(block).toContain('box-shadow: var(--swhi-widget-shadow)');
    expect(block).toContain('blur(var(--swhi-widget-blur))');
    expect(block).not.toMatch(/background:\s*rgba\(/);
  });

  it('paints dock glass shadow from theme tokens and keeps business window/stage surfaces solid', () => {
    const desktopCss = fs.readFileSync(path.resolve(__dirname, '../styles/desktop-glass.css'), 'utf8');
    const dockBlock = desktopCss.match(/\.swhi-dock-glass\s*\{([^}]+)\}/)?.[1] ?? '';
    expect(dockBlock).toContain('background: var(--swhi-dock-bg)');
    expect(dockBlock).toContain('border: 1px solid var(--swhi-dock-border)');
    expect(dockBlock).toContain('box-shadow: var(--swhi-dock-shadow)');

    const windowBlock = desktopCss.match(/\.swhi-window-glass\s*\{([^}]+)\}/)?.[1] ?? '';
    expect(windowBlock).not.toContain('backdrop-filter');

    const titlebarBlock = desktopCss.match(/\.swhi-titlebar-glass\s*\{([^}]+)\}/)?.[1] ?? '';
    expect(titlebarBlock).toContain('backdrop-filter:');

    const themeCss = fs.readFileSync(path.resolve(__dirname, '../styles/theme.css'), 'utf8');
    expect(themeCss).toContain('@utility touch-target');
    expect(themeCss).not.toMatch(/\.macos-stage-surface\s*\{[^}]*color-mix\(/s);
  });

  it('derives wallpaper-adaptive MenuBar ink tones from top sky luminance', () => {
    expect(getWallpaperTopTone('swhi-aurora')).toBe('dark');
    expect(getWallpaperTopTone('swhi-ocean')).toBe('dark');
    expect(getWallpaperTopTone('swhi-mist')).toBe('light');
    expect(getWallpaperTopTone({ skyTop: '#ffffff' })).toBe('light');
    expect(getWallpaperTopTone({ skyTop: '#0b1120' })).toBe('dark');
  });
});

describe('@swhi/system-ui Liquid Glass CSS LightningCSS safety', () => {
  it('places -webkit-backdrop-filter before standard backdrop-filter in all glass stylesheets', () => {
    for (const file of ['theme.css', 'desktop-glass.css']) {
      const css = fs.readFileSync(path.resolve(__dirname, '../styles', file), 'utf8');
      const blocks = css.split('}');
      for (const block of blocks) {
        const stdIdx = block.indexOf('backdrop-filter:');
        const webkitIdx = block.indexOf('-webkit-backdrop-filter:');
        if (stdIdx !== -1 && webkitIdx !== -1) {
          // Ensure `-webkit-backdrop-filter` precedes standard `backdrop-filter` (not the substring inside `-webkit-`)
          const standaloneStdIdx = block.search(/(?<!-webkit-)backdrop-filter:/);
          expect(
            standaloneStdIdx,
            `${file} block must place standard backdrop-filter AFTER -webkit-backdrop-filter`
          ).toBeGreaterThan(webkitIdx);
        }
      }
    }
  });
});

describe('@swhi/system-ui holiday skin catalog & token sanitization', () => {
  it('provides built-in default plus 5 holiday skins with curated backdrops', () => {
    expect(SKIN_CATALOG.length).toBe(6);
    expect(getSkinById('default').backdrop).toBeNull();
    expect(getSkinById('spring-festival').backdrop).not.toBeNull();
    expect(getSkinById('mid-autumn').backdrop?.celestial).toBeDefined();
    expect(getSkinById('unknown-skin-id').id).toBe('default');
  });

  it('allows safe allow-listed skin CSS variables and blocks injection attempts', () => {
    const clean = sanitizeSkinTokens({
      '--primary': '#be123c',
      '--skin-hairline': 'linear-gradient(90deg, #be123c, #f59e0b)',
      '--background': '#000000',
      '--primary-hover': 'url(javascript:alert(1))',
      '--evil-var': 'red',
    });
    expect(clean).toEqual({
      '--primary': '#be123c',
      '--skin-hairline': 'linear-gradient(90deg, #be123c, #f59e0b)',
    });
  });
});
