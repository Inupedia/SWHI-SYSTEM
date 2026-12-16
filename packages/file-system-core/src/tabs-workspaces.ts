import { createFsUuid } from '@swhi/file-system-contracts';

export interface PaneState {
  locationKey: string;
  parentId: string | null;
  pathLabel: string;
  section?: string;
  viewMode?: string;
}

function leafTitleFromPath(pathLabel: string | undefined): string | undefined {
  if (!pathLabel) return undefined;
  return pathLabel.split(' / ').filter(Boolean).at(-1) || pathLabel || undefined;
}

export interface TabState {
  id: string;
  title: string;
  pinned: boolean;
  split: {
    enabled: boolean;
    ratio: number;
    syncBrowsing: boolean;
    compareActive: boolean;
    activePane: 'left' | 'right';
  };
  panes: [PaneState, PaneState?];
}

export class TabWorkspaceStore {
  tabs: TabState[] = [];
  activeTabId: string | null = null;
  private closed: TabState[] = [];

  openTab(title: string, pane: PaneState): TabState {
    const tab: TabState = {
      id: createFsUuid(),
      title,
      pinned: false,
      split: {
        enabled: false,
        ratio: 0.5,
        syncBrowsing: false,
        compareActive: false,
        activePane: 'left',
      },
      panes: [pane],
    };
    this.tabs = [...this.tabs, tab];
    this.activeTabId = tab.id;
    return tab;
  }

  selectTab(id: string): TabState | null {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return null;
    this.activeTabId = id;
    return tab;
  }

  closeTab(id: string): void {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab || tab.pinned) return;
    this.closed.push(tab);
    this.tabs = this.tabs.filter((t) => t.id !== id);
    if (this.activeTabId === id) {
      this.activeTabId = this.tabs.at(-1)?.id ?? null;
    }
  }

  setPinned(id: string, pinned: boolean): void {
    this.tabs = this.tabs.map((t) => {
      if (t.id !== id) return t;
      if (pinned) {
        /* Freeze current title as the pinned label. */
        return { ...t, pinned: true };
      }
      const leaf = leafTitleFromPath(t.panes[0]?.pathLabel) || t.title;
      return { ...t, pinned: false, title: leaf };
    });
  }

  renameTab(id: string, title: string): void {
    this.tabs = this.tabs.map((t) => (t.id === id ? { ...t, title } : t));
  }

  /**
   * @param titleOverride Leaf folder/section name for the tab chrome.
   *   Defaults to the last segment of `pane.pathLabel` (split on ` / `).
   *   Pinned tabs are frozen bookmarks: title and panes stay as at pin time.
   */
  updateActivePane(
    pane: PaneState,
    which: 'left' | 'right' = 'left',
    titleOverride?: string
  ): void {
    const id = this.activeTabId;
    if (!id) return;
    const leafTitle =
      titleOverride?.trim() || leafTitleFromPath(pane.pathLabel) || pane.pathLabel || undefined;
    this.tabs = this.tabs.map((t) => {
      if (t.id !== id) return t;
      if (t.pinned) return t;
      if (which === 'left') {
        return {
          ...t,
          title: leafTitle || t.title,
          panes: [pane, t.panes[1]],
        };
      }
      return { ...t, panes: [t.panes[0], pane] };
    });
  }

  restoreClosed(): TabState | null {
    const tab = this.closed.pop();
    if (!tab) return null;
    this.tabs = [...this.tabs, tab];
    this.activeTabId = tab.id;
    return tab;
  }

  cycleTab(delta: number): TabState | null {
    if (this.tabs.length === 0) return null;
    const index = this.tabs.findIndex((t) => t.id === this.activeTabId);
    const next = this.tabs[(index + delta + this.tabs.length) % this.tabs.length];
    if (!next) return null;
    this.activeTabId = next.id;
    return next;
  }

  enableSplit(id: string, right: PaneState): void {
    this.tabs = this.tabs.map((t) =>
      t.id === id
        ? {
            ...t,
            split: { ...t.split, enabled: true },
            panes: [t.panes[0], right],
          }
        : t
    );
  }

  disableSplit(id: string): void {
    this.tabs = this.tabs.map((t) =>
      t.id === id
        ? {
            ...t,
            split: { ...t.split, enabled: false },
            panes: [t.panes[0]],
          }
        : t
    );
  }

  setSplitFlags(
    id: string,
    flags: Partial<Pick<TabState['split'], 'syncBrowsing' | 'compareActive' | 'activePane' | 'ratio'>>
  ): void {
    this.tabs = this.tabs.map((t) =>
      t.id === id ? { ...t, split: { ...t.split, ...flags } } : t
    );
  }

  get activeTab(): TabState | null {
    return this.tabs.find((t) => t.id === this.activeTabId) ?? null;
  }
}
