import type { GrantedApp } from '@swhi/system-contracts';
import { describe, expect, it } from 'vitest';
import {
  buildLaunchpadSections,
  computeLaunchpadGrid,
  computeLaunchpadGridMaxWidth,
  estimateInitialLaunchpadGrid,
} from './launchpad-groups';

function app(id: string, category: GrantedApp['manifest']['category']): GrantedApp {
  return {
    enabled: true,
    manifest: {
      id,
      name: id,
      category,
    },
  } as GrantedApp;
}

describe('launchpad sections', () => {
  it('puts pinned and open apps ahead of category groups without duplicating them', () => {
    const apps = [
      app('files', 'utilities'),
      app('pm', 'engineering'),
      app('mail', 'communication'),
    ];
    const sections = buildLaunchpadSections(apps, ['files'], ['pm', 'files']);
    expect(sections.map((section) => section.id)).toEqual(['pinned', 'recent', 'communication']);
    expect(sections[0]?.apps.map((entry) => entry.manifest.id)).toEqual(['files']);
    expect(sections[1]?.apps.map((entry) => entry.manifest.id)).toEqual(['pm']);
    expect(sections[2]?.apps.map((entry) => entry.manifest.id)).toEqual(['mail']);
  });

  it('respects persisted custom appOrder within category sections', () => {
    const apps = [
      app('app-a', 'engineering'),
      app('app-b', 'engineering'),
      app('app-c', 'engineering'),
    ];
    const sections = buildLaunchpadSections(apps, [], [], [], ['app-c', 'app-a', 'app-b']);
    expect(sections[0]?.apps.map((entry) => entry.manifest.id)).toEqual(['app-c', 'app-a', 'app-b']);
  });
});

describe('computeLaunchpadGrid', () => {
  it('adapts column and row counts to stage dimensions within 3–6 cols and 2–5 rows', () => {
    expect(computeLaunchpadGrid(320, 260)).toEqual({ cols: 3, rows: 2 });
    expect(computeLaunchpadGrid(640, 480)).toEqual({ cols: 4, rows: 2 });
    expect(computeLaunchpadGrid(880, 560)).toEqual({ cols: 5, rows: 3 });
    expect(computeLaunchpadGrid(960, 680)).toEqual({ cols: 6, rows: 4 });
    expect(computeLaunchpadGrid(1184, 860)).toEqual({ cols: 6, rows: 5 });
    expect(computeLaunchpadGrid(2400, 1800)).toEqual({ cols: 6, rows: 5 });
  });

  it('caps centered grid max-width within 960px for balanced vertical alignment', () => {
    expect(computeLaunchpadGridMaxWidth(3)).toBe(468);
    expect(computeLaunchpadGridMaxWidth(6)).toBe(960);
    expect(computeLaunchpadGridMaxWidth(8)).toBe(960);
  });

  it('estimates sensible initial desktop and laptop grids from viewport size', () => {
    expect(estimateInitialLaunchpadGrid(1440, 900)).toEqual({ cols: 6, rows: 3 });
    expect(estimateInitialLaunchpadGrid(1280, 720)).toEqual({ cols: 6, rows: 2 });
    expect(estimateInitialLaunchpadGrid(1920, 1080)).toEqual({ cols: 6, rows: 4 });
  });
});
