// @vitest-environment jsdom
import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { LazyMotion, domMax } from 'motion/react';
import { describe, expect, it } from 'vitest';
import {
  AtSignAnimatedIcon,
  BellAnimatedIcon,
  CheckSquareAnimatedIcon,
  DownloadAnimatedIcon,
  FolderPlusAnimatedIcon,
  LayoutGridAnimatedIcon,
  LockAnimatedIcon,
  MoonAnimatedIcon,
  PaperclipAnimatedIcon,
  RefreshCwAnimatedIcon,
  SearchAnimatedIcon,
  SendAnimatedIcon,
  SettingsAnimatedIcon,
  SlidersHorizontalAnimatedIcon,
  SmileAnimatedIcon,
  SparklesAnimatedIcon,
  SunAnimatedIcon,
  ThumbsUpAnimatedIcon,
  TrashAnimatedIcon,
  UploadAnimatedIcon,
  type AnimatedIconHandle,
} from '../icons';

const ALL_ANIMATED_ICONS = [
  ['bell', BellAnimatedIcon],
  ['search', SearchAnimatedIcon],
  ['settings', SettingsAnimatedIcon],
  ['sliders-horizontal', SlidersHorizontalAnimatedIcon],
  ['sparkles', SparklesAnimatedIcon],
  ['sun', SunAnimatedIcon],
  ['moon', MoonAnimatedIcon],
  ['lock', LockAnimatedIcon],
  ['refresh-cw', RefreshCwAnimatedIcon],
  ['layout-grid', LayoutGridAnimatedIcon],
  ['send', SendAnimatedIcon],
  ['smile', SmileAnimatedIcon],
  ['paperclip', PaperclipAnimatedIcon],
  ['at-sign', AtSignAnimatedIcon],
  ['check-square', CheckSquareAnimatedIcon],
  ['thumbs-up', ThumbsUpAnimatedIcon],
  ['upload', UploadAnimatedIcon],
  ['download', DownloadAnimatedIcon],
  ['folder-plus', FolderPlusAnimatedIcon],
  ['trash', TrashAnimatedIcon],
] as const;

describe('@swhi/system-ui/icons animated icon set (pqoqubbw/icons style)', () => {
  it('renders every curated animated icon cleanly in SSR with standard Lucide 24x24 geometry', () => {
    for (const [slug, Icon] of ALL_ANIMATED_ICONS) {
      const html = renderToStaticMarkup(
        <LazyMotion features={domMax}>
          <Icon size={16} className="size-4" aria-hidden="true" />
        </LazyMotion>
      );
      expect(html).toContain(`data-animated-icon="${slug}"`);
      expect(html).toContain('viewBox="0 0 24 24"');
      expect(html).toContain('width="16"');
      expect(html).toContain('height="16"');
      expect(html).toContain('overflow-visible');
    }
  });

  it('exposes imperative startAnimation/stopAnimation handle and binds parent button hover safely', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const handleRef = React.createRef<AnimatedIconHandle>();

    await act(async () => {
      root.render(
        <LazyMotion features={domMax}>
          <button type="button" data-testid="parent-btn">
            <BellAnimatedIcon ref={handleRef} size={14} triggerKey={1} />
          </button>
        </LazyMotion>
      );
    });

    expect(typeof handleRef.current?.startAnimation).toBe('function');
    expect(typeof handleRef.current?.stopAnimation).toBe('function');

    const btn = host.querySelector<HTMLButtonElement>('[data-testid="parent-btn"]')!;
    await act(async () => {
      btn.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false }));
      btn.dispatchEvent(new MouseEvent('mouseleave', { bubbles: false }));
      handleRef.current?.startAnimation();
      handleRef.current?.stopAnimation();
    });

    // Respects DOM reduced-motion toggle without throwing
    document.documentElement.dataset.reduceMotion = 'true';
    await act(async () => {
      root.render(
        <LazyMotion features={domMax}>
          <button type="button" data-testid="parent-btn">
            <BellAnimatedIcon ref={handleRef} size={14} triggerKey={2} />
          </button>
        </LazyMotion>
      );
      btn.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false }));
      handleRef.current?.startAnimation();
    });
    delete document.documentElement.dataset.reduceMotion;

    await act(async () => {
      root.unmount();
    });
    host.remove();
  });
});
