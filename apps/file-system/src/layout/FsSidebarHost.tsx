import type { DragEvent, ReactNode } from 'react';
import {
  FsSidebarNav,
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  type StagingShelfItem,
} from '@swhi/system-ui';
import type { FsEntry } from '@swhi/file-system-contracts';
import {
  FS_PLACES_LINKS,
  activatePlace,
  activateQuick,
  visibleQuickTiles,
} from '../config/fsNav';
import { FS_ENTRIES_DRAG_MIME, parseFsEntriesDrag } from '../lib/fsDrag';
import { localMountRootEntryId } from '../lib/local-grants';
import { resolveFilesystemAccess, type FilesystemAccess } from '../lib/permissions';
import { FsShelfContextMenu } from '../menu/FsShelfContextMenu';
import type { BrowserSection, FsBrowserState } from '../state/useFsBrowser';

export interface FsSidebarHostProps {
  browser: FsBrowserState;
  access?: FilesystemAccess;
  narrow: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  blockOrder?: string[];
  hiddenBlocks?: readonly string[];
  compact?: boolean;
  onAddLocalMount?: () => void;
  onToggleSplit?: () => void;
}

export function FsSidebarHost({
  browser,
  access: providedAccess,
  narrow,
  open,
  onOpenChange,
  blockOrder,
  hiddenBlocks,
  compact = false,
  onAddLocalMount,
  onToggleSplit,
}: FsSidebarHostProps) {
  const shelfItems = browser.shelf.list().map((item) => ({
    id: item.bindingId,
    label: item.displayName ?? item.ref?.name ?? '未命名',
    inactive: item.status === 'missing',
  }));

  const wrapShelfItem = (item: StagingShelfItem, row: ReactNode) => (
    <FsShelfContextMenu
      bindingId={item.id}
      inactive={item.inactive}
      onReveal={(id) => browser.revealShelfItem(id)}
      onRemove={(id) => {
        browser.shelf.remove([id]);
        browser.bumpShelf();
      }}
    >
      {row}
    </FsShelfContextMenu>
  );

  const onShelfDrop = (event: DragEvent<HTMLElement>) => {
    const raw = event.dataTransfer.getData(FS_ENTRIES_DRAG_MIME);
    const payload = parseFsEntriesDrag(raw);
    if (!payload || payload.section === 'trash') return;
    const entries: FsEntry[] = payload.entries.map((snap) => ({
      id: snap.id,
      name: snap.name,
      kind: snap.kind,
      parentId: null,
      sizeBytes: snap.sizeBytes,
      mimeType: snap.mimeType,
      resourceRef: snap.resourceRef ?? undefined,
    }));
    browser.addEntriesToShelf(entries, {
      section: payload.section as typeof browser.section,
    });
  };

  const activeLocalMountId =
    browser.section === 'local' && browser.localMount
      ? browser.localMount.id
      : browser.section === 'local' && browser.currentParentId
        ? browser.currentParentId.match(/^local:([^:]+):/)?.[1]
        : undefined;

  const activePlaceId = ['personal', 'project', 'shared', 'trash', 'nas'].includes(
    browser.section
  )
    ? browser.section
    : undefined;

  const closeIfNeeded = (closeOnNavigate: boolean) => {
    if (closeOnNavigate) onOpenChange(false);
  };

  const access = providedAccess ?? resolveFilesystemAccess(null);

  const quickTiles = visibleQuickTiles(browser)
    .filter((t) => {
      if (t.id === 'quick-personal' || t.id === 'quick-photos') {
        return access.canViewSection('personal');
      }
      if (t.id === 'quick-local') return access.canViewSection('local');
      return true;
    })
    .map((t) => ({
      id: t.id,
      label: t.label,
      icon: t.icon,
    }));

  const placesLinks = FS_PLACES_LINKS.filter((l) =>
    access.canViewSection(l.id as BrowserSection)
  ).map((l) => ({
    id: l.id,
    label: l.label,
    icon: l.icon,
  }));

  const nav = (closeOnNavigate: boolean) => (
    <FsSidebarNav
      className={
        closeOnNavigate
          ? 'h-[calc(100%-3rem)] w-full'
          : compact
            ? 'w-56 shrink-0'
            : 'w-60 shrink-0'
      }
      homeActive={browser.section === 'home'}
      onHome={() => {
        browser.selectSection('home');
        closeIfNeeded(closeOnNavigate);
      }}
      quickTiles={quickTiles}
      onQuickActivate={(id) => {
        activateQuick(browser, id);
        closeIfNeeded(closeOnNavigate);
      }}
      placesLinks={placesLinks}
      activePlaceId={activePlaceId}
      onPlaceSelect={(id) => {
        activatePlace(browser, id);
        closeIfNeeded(closeOnNavigate);
      }}
      localMounts={
        access.canViewSection('local')
          ? browser.localMounts.map((m) => ({
              id: m.id,
              label: m.rootName,
              badge: m.mode === 'snapshot' ? '本次' : '已授权',
            }))
          : []
      }
      activeLocalMountId={activeLocalMountId}
      onLocalMountSelect={(mountId) => {
        const mount = browser.localMounts.find((m) => m.id === mountId);
        if (!mount) {
          browser.selectSection('local');
        } else {
          browser.openLocationFolder('local', {
            id: localMountRootEntryId(mount.id),
            label: mount.rootName,
          });
        }
        closeIfNeeded(closeOnNavigate);
      }}
      onLocalMountAdd={onAddLocalMount}
      shelfItems={shelfItems}
      onShelfClear={() => {
        browser.shelf.remove(browser.shelf.list().map((i) => i.bindingId));
        browser.bumpShelf();
      }}
      onShelfRemove={(id) => {
        browser.shelf.remove([id]);
        browser.bumpShelf();
      }}
      wrapShelfItem={wrapShelfItem}
      canAcceptShelfDrop={(types) => types.includes(FS_ENTRIES_DRAG_MIME)}
      onShelfDrop={onShelfDrop}
      tabs={browser.tabs}
      activeTabId={browser.activeTabId ?? undefined}
      onTabSelect={browser.selectTab}
      onTabClose={browser.closeTab}
      onTabPinToggle={browser.pinTab}
      onTabCreate={browser.openNewTab}
      onTabRestore={browser.restoreClosedTab}
      onToggleSplit={onToggleSplit}
      splitActive={browser.splitLocal}
      blockOrder={blockOrder}
      hiddenBlocks={hiddenBlocks}
      footer={
        closeOnNavigate ? undefined : (
          <p className="text-caption text-muted-foreground" data-shelf-rev={browser.shelfTick}>
            暂存架仅 ResourceRef / 指纹
          </p>
        )
      }
    />
  );

  if (narrow) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent side="left" className="w-72 p-0">
          <SheetHeader className="border-b border-border/60 px-3 py-2">
            <SheetTitle>导航</SheetTitle>
          </SheetHeader>
          {nav(true)}
        </SheetContent>
      </Sheet>
    );
  }

  return nav(false);
}
