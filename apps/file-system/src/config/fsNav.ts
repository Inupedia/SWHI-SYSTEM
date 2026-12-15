import {
  Building2,
  Folder,
  HardDrive,
  Image,
  Monitor,
  Share2,
  Trash2,
  type LucideIcon,
} from '@swhi/system-ui/icons';
import type { FsBrowserState } from '../state/useFsBrowser';
import { localMountRootEntryId } from '../lib/local-grants';

export interface QuickTileDef {
  id: string;
  label: string;
  icon: LucideIcon;
  /** When true, only show if browser has at least one local mount. */
  requiresLocalMount?: boolean;
}

/** SWHI quick destinations — not OS folder clones. */
export const QUICK_TILES: readonly QuickTileDef[] = [
  { id: 'quick-personal', label: '我的文件', icon: Folder },
  { id: 'quick-photos', label: '现场影像', icon: Image },
  { id: 'quick-local', label: '本地电脑', icon: Monitor, requiresLocalMount: true },
] as const;

/** @deprecated Use QUICK_TILES */
export const FAVORITE_TILES = QUICK_TILES;

export interface PlacesLinkDef {
  id: string;
  label: string;
  icon: LucideIcon;
}

/** Enterprise + NAS + trash (local mounts injected by host). */
export const FS_PLACES_LINKS: readonly PlacesLinkDef[] = [
  { id: 'personal', label: '我的文件', icon: Folder },
  { id: 'project', label: '项目空间', icon: Building2 },
  { id: 'shared', label: '与我共享', icon: Share2 },
  { id: 'nas', label: '企业 NAS', icon: HardDrive },
  { id: 'trash', label: '回收站', icon: Trash2 },
] as const;

export const FS_ENTERPRISE_SECTION = {
  id: 'enterprise',
  title: '企业位置',
  links: FS_PLACES_LINKS.filter((l) =>
    ['personal', 'project', 'shared'].includes(l.id)
  ).map((l) => ({ id: l.id, label: l.label, icon: l.icon })),
} as const;

/** @deprecated Prefer FS_PLACES_LINKS + local mounts in host. */
export const FS_PLACES_SECTION = {
  id: 'places',
  title: '位置',
  links: [
    ...FS_ENTERPRISE_SECTION.links,
    { id: 'local', label: '本地电脑', icon: Monitor },
    { id: 'nas', label: '企业 NAS', icon: HardDrive },
    { id: 'trash', label: '回收站', icon: Trash2 },
  ],
} as const;

export const FS_NAV_SECTIONS = [FS_PLACES_SECTION] as const;

/** LayoutEditor / FsSidebarNav block ids (SWHI four-segment IA). */
export const FS_SIDEBAR_BLOCK_IDS = ['quick', 'places', 'shelf', 'tabs'] as const;
export type FsSidebarBlockId = (typeof FS_SIDEBAR_BLOCK_IDS)[number];

export const FS_TOOLBAR_BUTTON_IDS = [
  'goUp',
  'refresh',
  'newFolder',
  'upload',
  'viewMode',
  'split',
] as const;
export type FsToolbarButtonId = (typeof FS_TOOLBAR_BUTTON_IDS)[number];

export function visibleQuickTiles(browser: FsBrowserState): QuickTileDef[] {
  return QUICK_TILES.filter((t) => !t.requiresLocalMount || browser.localMounts.length > 0);
}

export function activateQuick(browser: FsBrowserState, id: string) {
  if (id === 'quick-personal' || id === 'fav-documents') {
    browser.selectSection('personal');
    return;
  }
  if (id === 'quick-photos' || id === 'fav-pictures') {
    browser.openLocationFolder('personal', { id: 'folder-photos', label: '现场影像' }, {
      viewMode: 'photos',
    });
    return;
  }
  if (id === 'quick-local') {
    if (browser.localMounts.length === 1) {
      const mount = browser.localMounts[0]!;
      browser.openLocationFolder('local', {
        id: localMountRootEntryId(mount.id),
        label: mount.rootName,
      });
      return;
    }
    browser.selectSection('local');
    return;
  }
  /* Legacy tile ids fall through to local */
  browser.selectSection('local');
}

/** @deprecated Use activateQuick */
export const activateFavorite = activateQuick;

export function activatePlace(browser: FsBrowserState, id: string) {
  if (id === 'personal' || id === 'project' || id === 'shared' || id === 'trash' || id === 'nas') {
    browser.selectSection(id);
    return;
  }
  if (id === 'local') {
    browser.selectSection('local');
  }
}

export function isEnterpriseBrowse(section: FsBrowserState['section']): boolean {
  return section === 'personal' || section === 'project' || section === 'shared';
}
