import type { AppCategory, AppId, AppTrustMode, GrantedApp } from '@swhi/system-contracts';

export const LAUNCHPAD_TRUST_LABEL: Record<AppTrustMode, string> = {
  trusted_internal: '内部应用',
  restricted_external: '受限外部',
  external_link: '外部链接',
};

export const LAUNCHPAD_CATEGORY_LABEL: Record<AppCategory, string> = {
  productivity: '综合办公',
  engineering: '工程设计',
  operations: '生产运行',
  analytics: '分析',
  communication: '沟通',
  utilities: '工具',
  testing: '测试',
};

export interface LaunchpadSection {
  id: string;
  title: string;
  apps: GrantedApp[];
}

/** Pinned, then currently open, then the remaining apps grouped by category. Each app appears once. */
export function buildLaunchpadSections(
  apps: readonly GrantedApp[],
  pinnedIds: readonly AppId[],
  recentIds: readonly AppId[],
  frequentIds: readonly AppId[] = [],
  customOrder: readonly AppId[] = []
): LaunchpadSection[] {
  const orderRank = new Map<AppId, number>();
  customOrder.forEach((id, idx) => orderRank.set(id, idx));
  const sortByCustomOrder = (list: GrantedApp[]): GrantedApp[] => {
    if (orderRank.size === 0) return list;
    return [...list].sort((a, b) => {
      const ra = orderRank.get(a.manifest.id) ?? Number.MAX_SAFE_INTEGER;
      const rb = orderRank.get(b.manifest.id) ?? Number.MAX_SAFE_INTEGER;
      return ra - rb;
    });
  };

  const byId = new Map(apps.map((app) => [app.manifest.id, app]));
  const used = new Set<AppId>();
  const take = (ids: readonly AppId[]) => {
    const picked: GrantedApp[] = [];
    for (const id of ids) {
      const app = byId.get(id);
      if (!app || used.has(id)) continue;
      used.add(id);
      picked.push(app);
    }
    return picked;
  };

  const sections: LaunchpadSection[] = [];
  const pinned = take(pinnedIds);
  if (pinned.length > 0) sections.push({ id: 'pinned', title: '固定', apps: pinned });
  const frequent = take(frequentIds);
  if (frequent.length > 0) sections.push({ id: 'frequent', title: '常用', apps: frequent });
  const recent = take(recentIds);
  if (recent.length > 0) sections.push({ id: 'recent', title: '最近使用', apps: recent });

  const remaining = apps.filter((app) => !used.has(app.manifest.id));
  const categories = new Map<AppCategory, GrantedApp[]>();
  for (const app of remaining) {
    const list = categories.get(app.manifest.category) ?? [];
    list.push(app);
    categories.set(app.manifest.category, list);
  }
  for (const [category, categoryApps] of categories) {
    sections.push({
      id: category,
      title: LAUNCHPAD_CATEGORY_LABEL[category],
      apps: sortByCustomOrder(categoryApps),
    });
  }
  return sections;
}

export const LAUNCHPAD_COL_GAP = 24;
export const LAUNCHPAD_ROW_GAP = 28;
export const LAUNCHPAD_TILE_WIDTH = 140;
export const LAUNCHPAD_TILE_MIN_HEIGHT = 144;
export const LAUNCHPAD_MAX_GRID_WIDTH = 960;

/** Computes the centered grid container max-width (≤ 960px) for a given column count. */
export function computeLaunchpadGridMaxWidth(cols: number): number {
  const safeCols = Math.max(1, Math.min(6, Math.floor(cols)));
  return Math.min(
    LAUNCHPAD_MAX_GRID_WIDTH,
    safeCols * LAUNCHPAD_TILE_WIDTH + Math.max(0, safeCols - 1) * LAUNCHPAD_COL_GAP
  );
}

/** Computes an adaptive centered macOS-style Launchpad grid (3–6 columns × 2–5 rows, ≤ 960px wide). */
export function computeLaunchpadGrid(stageWidth: number, stageHeight: number): { cols: number; rows: number } {
  const effectiveWidth = Math.min(stageWidth, LAUNCHPAD_MAX_GRID_WIDTH);
  const cols = Math.max(
    3,
    Math.min(6, Math.floor((effectiveWidth + LAUNCHPAD_COL_GAP) / (LAUNCHPAD_TILE_WIDTH + LAUNCHPAD_COL_GAP)))
  );
  const rows = Math.max(
    2,
    Math.min(5, Math.floor((stageHeight + LAUNCHPAD_ROW_GAP) / (LAUNCHPAD_TILE_MIN_HEIGHT + LAUNCHPAD_ROW_GAP)))
  );
  return { cols, rows };
}

export function estimateInitialLaunchpadGrid(
  viewportWidth: number,
  viewportHeight: number
): { cols: number; rows: number } {
  const stageOuterWidth = Math.min(1080, Math.max(320, viewportWidth - 48));
  const horizontalPad = viewportWidth >= 640 ? 112 : 48;
  const estStageWidth = Math.max(240, stageOuterWidth - horizontalPad);
  const estStageHeight = Math.max(280, viewportHeight - 300);
  return computeLaunchpadGrid(estStageWidth, estStageHeight);
}
