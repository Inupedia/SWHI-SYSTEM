import { FavoriteTileGrid } from '@swhi/system-ui';
import { Folder } from '@swhi/system-ui/icons';
import { activateQuick, visibleQuickTiles } from '../config/fsNav';
import { resolveFilesystemAccess, type FilesystemAccess } from '../lib/permissions';
import type { BrowserSection, FsBrowserState } from '../state/useFsBrowser';

export interface HomeDashboardProps {
  browser: FsBrowserState;
  access?: FilesystemAccess;
}

export function HomeDashboard({ browser, access: providedAccess }: HomeDashboardProps) {
  const access = providedAccess ?? resolveFilesystemAccess(null);
  const tiles = visibleQuickTiles(browser)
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
  const visibleSpaces = browser.spaces.filter((space) => {
    const key = space.key;
    if (key === 'personal' || key === 'project' || key === 'shared' || key === 'nas') {
      return access.canViewSection(key as BrowserSection);
    }
    return true;
  });

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-3">
      <div>
        <h2 className="mb-1.5 px-0.5 text-caption font-medium text-muted-foreground/80">
          快捷入口
        </h2>
        <FavoriteTileGrid
          items={tiles}
          columns={tiles.length <= 2 ? 2 : 3}
          onActivate={(id) => activateQuick(browser, id)}
          ariaLabel="快捷入口"
        />
      </div>

      <div>
        <h2 className="mb-1.5 px-0.5 text-caption font-medium text-muted-foreground/80">最近访问</h2>
        {browser.recentVisits.length === 0 ? (
          <p className="px-0.5 py-2 text-caption text-muted-foreground">暂无最近位置</p>
        ) : (
          <ul className="flex flex-col gap-0.5">
            {browser.recentVisits.map((item) => (
              <li key={item.key}>
                <button
                  type="button"
                  className="flex min-h-8 w-full items-center gap-2 rounded-[2px] px-2 text-left text-control hover:bg-muted/55"
                  onClick={() => browser.openRecent(item)}
                >
                  <Folder className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate font-medium text-foreground">
                    {item.label}
                  </span>
                  <span className="shrink-0 text-caption text-muted-foreground">{item.section}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {browser.spacesError ? (
        <p className="px-0.5 text-caption text-muted-foreground">{browser.spacesError}</p>
      ) : visibleSpaces.length > 0 ? (
        <div>
          <h2 className="mb-1.5 px-0.5 text-caption font-medium text-muted-foreground/80">企业空间</h2>
          <ul className="flex flex-col gap-0.5">
            {visibleSpaces.map((space, index) => (
              <li key={space.id ?? space.key ?? String(index)}>
                <button
                  type="button"
                  className="flex min-h-8 w-full items-center gap-2 rounded-[2px] px-2 text-left text-control hover:bg-muted/55"
                  onClick={() => {
                    const key = space.key;
                    if (key === 'personal' || key === 'project' || key === 'shared') {
                      browser.selectSection(key);
                    }
                  }}
                >
                  <span className="min-w-0 flex-1 truncate font-medium text-foreground">
                    {space.label ?? space.key ?? '空间'}
                  </span>
                  <span className="shrink-0 text-caption text-muted-foreground">
                    {space.kind ?? 'enterprise'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
