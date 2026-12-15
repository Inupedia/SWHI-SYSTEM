import { useCallback, useEffect, useState } from 'react';
import type { LayoutEditorBlock } from '@swhi/system-ui';
import {
  FS_SIDEBAR_BLOCK_IDS,
  FS_TOOLBAR_BUTTON_IDS,
  type FsSidebarBlockId,
  type FsToolbarButtonId,
} from '../config/fsNav';

const STORAGE_KEY = 'swhi-fs-layout-prefs-v3';

const SIDEBAR_LABELS: Record<FsSidebarBlockId, string> = {
  quick: '快捷入口',
  places: '位置',
  shelf: '暂存架',
  tabs: '标签页',
};

const TOOLBAR_LABELS: Record<FsToolbarButtonId, string> = {
  goUp: '上级',
  refresh: '刷新',
  newFolder: '新建',
  upload: '上传',
  viewMode: '视图',
  split: '分栏',
};

/** Map legacy v1/v2 block ids into v3 SWHI IA. */
function migrateSidebar(blocks: LayoutEditorBlock[]): LayoutEditorBlock[] {
  const legacyMap: Record<string, FsSidebarBlockId> = {
    favorites: 'quick',
    thisPc: 'places',
    enterprise: 'places',
    network: 'places',
    places: 'places',
    shelf: 'shelf',
    quick: 'quick',
    tabs: 'tabs',
  };
  const seen = new Set<string>();
  const next: LayoutEditorBlock[] = [];
  for (const block of blocks) {
    const id = legacyMap[block.id] ?? (block.id as FsSidebarBlockId);
    if (!FS_SIDEBAR_BLOCK_IDS.includes(id as FsSidebarBlockId) || seen.has(id)) continue;
    seen.add(id);
    next.push({
      id,
      label: SIDEBAR_LABELS[id as FsSidebarBlockId],
      hidden: block.hidden,
    });
  }
  for (const id of FS_SIDEBAR_BLOCK_IDS) {
    if (!seen.has(id)) next.push({ id, label: SIDEBAR_LABELS[id], hidden: false });
  }
  return next;
}

function defaultSidebar(): LayoutEditorBlock[] {
  return FS_SIDEBAR_BLOCK_IDS.map((id) => ({ id, label: SIDEBAR_LABELS[id], hidden: false }));
}

function defaultToolbar(): LayoutEditorBlock[] {
  return FS_TOOLBAR_BUTTON_IDS.map((id) => ({ id, label: TOOLBAR_LABELS[id], hidden: false }));
}

function load(): { sidebar: LayoutEditorBlock[]; toolbar: LayoutEditorBlock[] } {
  try {
    const raw =
      localStorage.getItem(STORAGE_KEY) ??
      localStorage.getItem('swhi-fs-layout-prefs-v2') ??
      localStorage.getItem('swhi-fs-layout-prefs-v1');
    if (!raw) return { sidebar: defaultSidebar(), toolbar: defaultToolbar() };
    const parsed = JSON.parse(raw) as {
      sidebar?: LayoutEditorBlock[];
      toolbar?: LayoutEditorBlock[];
    };
    return {
      sidebar: parsed.sidebar?.length ? migrateSidebar(parsed.sidebar) : defaultSidebar(),
      toolbar: parsed.toolbar?.length ? parsed.toolbar : defaultToolbar(),
    };
  } catch {
    return { sidebar: defaultSidebar(), toolbar: defaultToolbar() };
  }
}

export function useFsLayoutPrefs() {
  const [sidebarBlocks, setSidebarBlocks] = useState<LayoutEditorBlock[]>(() => defaultSidebar());
  const [toolbarButtons, setToolbarButtons] = useState<LayoutEditorBlock[]>(() => defaultToolbar());
  const [layoutEditorOpen, setLayoutEditorOpen] = useState(false);

  useEffect(() => {
    const loaded = load();
    setSidebarBlocks(loaded.sidebar);
    setToolbarButtons(loaded.toolbar);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ sidebar: sidebarBlocks, toolbar: toolbarButtons })
      );
    } catch {
      /* ignore quota */
    }
  }, [sidebarBlocks, toolbarButtons]);

  const reset = useCallback(() => {
    setSidebarBlocks(defaultSidebar());
    setToolbarButtons(defaultToolbar());
  }, []);

  return {
    sidebarBlocks,
    setSidebarBlocks,
    toolbarButtons,
    setToolbarButtons,
    layoutEditorOpen,
    setLayoutEditorOpen,
    reset,
    blockOrder: sidebarBlocks.filter((b) => !b.hidden).map((b) => b.id),
    hiddenBlocks: sidebarBlocks.filter((b) => b.hidden).map((b) => b.id),
    hiddenToolbarButtons: toolbarButtons.filter((b) => b.hidden).map((b) => b.id),
  };
}
