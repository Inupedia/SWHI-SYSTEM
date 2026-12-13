import type { GrantedApp } from '@swhi/system-contracts';
import { describe, expect, it } from 'vitest';
import { buildLaunchpadSections } from './launchpad-groups';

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
