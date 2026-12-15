import type { ComponentType, DragEvent, ReactNode, SVGProps } from 'react'
import { Columns2, Home, Layers, Monitor, Plus, RotateCcw } from 'lucide-react'
import { cn } from '../lib/cn'
import { Button } from '../ui/button'
import { SidebarContent } from '../ui/sidebar'
import { FavoriteTileGrid, type FavoriteTileItem } from './favorite-tile-grid'
import { SidebarTabList, type SidebarTab } from './sidebar-tab-list'
import { StagingShelf, type StagingShelfItem } from './staging-shelf'

export type FsNavIcon = ComponentType<SVGProps<SVGSVGElement>>

export interface FsNavLink {
  id: string
  label: string
  icon?: FsNavIcon
  iconSrc?: string
  badge?: ReactNode
}

export interface FsNavSection {
  id: string
  title?: string
  links: FsNavLink[]
}

export interface FsLocalMountRow {
  id: string
  label: string
  badge?: ReactNode
}

export interface FsSidebarNavProps {
  homeLabel?: string
  onHome?: () => void
  homeActive?: boolean
  /** Quick destination tiles (SWHI IA). */
  quickTiles?: FavoriteTileItem[]
  onQuickActivate?: (id: string) => void
  /** @deprecated Prefer quickTiles */
  favorites?: FavoriteTileItem[]
  /** @deprecated Prefer onQuickActivate */
  onFavoriteActivate?: (id: string) => void
  placesLinks?: FsNavLink[]
  activePlaceId?: string
  onPlaceSelect?: (id: string) => void
  localMounts?: FsLocalMountRow[]
  activeLocalMountId?: string
  onLocalMountSelect?: (mountId: string) => void
  onLocalMountAdd?: () => void
  shelfItems?: StagingShelfItem[]
  onShelfRemove?: (id: string) => void
  onShelfClear?: () => void
  wrapShelfItem?: (item: StagingShelfItem, row: ReactNode) => ReactNode
  canAcceptShelfDrop?: (types: readonly string[]) => boolean
  onShelfDrop?: (event: DragEvent<HTMLElement>) => void
  tabs?: SidebarTab[]
  activeTabId?: string
  onTabSelect?: (id: string) => void
  onTabClose?: (id: string) => void
  onTabPinToggle?: (id: string, pinned: boolean) => void
  onTabCreate?: () => void
  onTabRestore?: () => void
  onToggleSplit?: () => void
  splitActive?: boolean
  /** @deprecated LayoutEditor migration */
  sections?: FsNavSection[]
  activeLinkId?: string
  onLinkSelect?: (id: string) => void
  blockOrder?: string[]
  hiddenBlocks?: readonly string[]
  footer?: ReactNode
  className?: string
  ariaLabel?: string
}

/** @deprecated Kept for type compatibility during migration. */
export type FsThisPcMount = FsLocalMountRow

function SectionTitle({
  title,
  action,
}: {
  title: string
  action?: ReactNode
}) {
  return (
    <div className="flex items-center gap-1 px-1 pb-0.5">
      <h2 className="min-w-0 flex-1 text-caption font-medium text-muted-foreground/80">{title}</h2>
      {action}
    </div>
  )
}

function NavLinkButton({
  link,
  selected,
  onSelect,
}: {
  link: FsNavLink
  selected: boolean
  onSelect?: (id: string) => void
}) {
  const Icon = link.icon
  return (
    <button
      type="button"
      className={cn(
        'flex min-h-8 w-full items-center gap-2 rounded-[2px] px-2 text-left text-control transition-[background-color,color]',
        selected
          ? 'bg-secondary font-semibold text-foreground'
          : 'text-muted-foreground hover:bg-muted/80 hover:text-foreground'
      )}
      onClick={() => onSelect?.(link.id)}
      aria-current={selected ? 'page' : undefined}
    >
      {link.iconSrc ? (
        <img
          src={link.iconSrc}
          alt=""
          className="size-3.5 shrink-0 object-contain"
          draggable={false}
          aria-hidden="true"
        />
      ) : Icon ? (
        <span className="flex size-5 shrink-0 items-center justify-center rounded-[2px] bg-secondary">
          <Icon className="size-3.5 opacity-90" aria-hidden="true" />
        </span>
      ) : null}
      <span className="min-w-0 flex-1 truncate">{link.label}</span>
      {link.badge ? (
        <span className="shrink-0 text-caption tabular text-muted-foreground">{link.badge}</span>
      ) : null}
    </button>
  )
}

/**
 * SWHI file-system sidebar IA:
 * Home → Quick tiles → Places (enterprise + local + NAS + trash) → Shelf → bottom Tabs.
 */
export function FsSidebarNav({
  homeLabel = '首页',
  onHome,
  homeActive = false,
  quickTiles,
  onQuickActivate,
  favorites = [],
  onFavoriteActivate,
  placesLinks = [],
  activePlaceId,
  onPlaceSelect,
  localMounts = [],
  activeLocalMountId,
  onLocalMountSelect,
  onLocalMountAdd,
  shelfItems = [],
  onShelfRemove,
  onShelfClear,
  wrapShelfItem,
  canAcceptShelfDrop,
  onShelfDrop,
  tabs = [],
  activeTabId,
  onTabSelect,
  onTabClose,
  onTabPinToggle,
  onTabCreate,
  onTabRestore,
  onToggleSplit,
  splitActive = false,
  sections = [],
  activeLinkId,
  onLinkSelect,
  blockOrder = ['quick', 'places', 'shelf', 'tabs'],
  hiddenBlocks = [],
  footer,
  className,
  ariaLabel = '文件导航',
}: FsSidebarNavProps) {
  const hidden = new Set(hiddenBlocks)
  const order = blockOrder.filter((id) => !hidden.has(id))

  const tiles = quickTiles ?? favorites
  const onTileActivate = onQuickActivate ?? onFavoriteActivate

  const resolvedPlaces =
    placesLinks.length > 0
      ? placesLinks
      : (sections[0]?.links ?? []).filter((l) =>
          ['personal', 'project', 'shared', 'nas', 'trash', 'local'].includes(l.id)
        )

  const quickBlock = (
    <section key="quick" className="flex flex-col gap-1.5" aria-label="快捷入口">
      <SectionTitle title="快捷入口" />
      {tiles.length > 0 ? (
        <FavoriteTileGrid
          items={tiles}
          columns={tiles.length <= 2 ? 2 : 3}
          onActivate={onTileActivate}
          ariaLabel="快捷入口"
        />
      ) : null}
    </section>
  )

  const placesBlock = (
    <section key="places" className="flex flex-col gap-1.5" aria-label="位置">
      <SectionTitle title="位置" />
      <ul role="list" className="flex flex-col gap-0.5">
        {resolvedPlaces
          .filter((l) => ['personal', 'project', 'shared'].includes(l.id))
          .map((link) => (
            <li key={link.id}>
              <NavLinkButton
                link={link}
                selected={link.id === (activePlaceId ?? activeLinkId)}
                onSelect={onPlaceSelect ?? onLinkSelect}
              />
            </li>
          ))}
      </ul>

      <SectionTitle
        title="本机"
        action={
          onLocalMountAdd ? (
            <Button
              type="button"
              size="icon-xs"
              variant="ghost"
              aria-label="添加本地目录"
              onClick={onLocalMountAdd}
            >
              <Plus className="size-3.5" aria-hidden="true" />
            </Button>
          ) : null
        }
      />
      {localMounts.length === 0 ? (
        <p className="px-2 py-1 text-caption text-muted-foreground">尚未授权本机文件夹</p>
      ) : (
        <ul role="list" className="flex flex-col gap-0.5">
          {localMounts.map((mount) => {
            const selected = mount.id === activeLocalMountId
            return (
              <li key={mount.id}>
                <button
                  type="button"
                  className={cn(
                    'flex min-h-8 w-full items-center gap-2 rounded-[2px] px-2 text-left text-control transition-[background-color,color]',
                    selected
                      ? 'bg-secondary font-semibold text-foreground'
                      : 'text-muted-foreground hover:bg-muted/80 hover:text-foreground'
                  )}
                  onClick={() => onLocalMountSelect?.(mount.id)}
                  aria-current={selected ? 'page' : undefined}
                  title={mount.label}
                >
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-[2px] bg-secondary">
                    <Monitor className="size-3.5 opacity-90" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1 truncate">{mount.label}</span>
                  {mount.badge ? (
                    <span className="shrink-0 text-caption text-muted-foreground">{mount.badge}</span>
                  ) : null}
                </button>
              </li>
            )
          })}
        </ul>
      )}

      <ul role="list" className="mt-0.5 flex flex-col gap-0.5">
        {resolvedPlaces
          .filter((l) => l.id === 'nas' || l.id === 'trash')
          .map((link) => (
            <li key={link.id}>
              <NavLinkButton
                link={link}
                selected={link.id === (activePlaceId ?? activeLinkId)}
                onSelect={onPlaceSelect ?? onLinkSelect}
              />
            </li>
          ))}
      </ul>
    </section>
  )

  const shelfBlock = (
    <section key="shelf" className="flex flex-col gap-0.5" aria-label="暂存架">
      <StagingShelf
        className="max-h-44 rounded-[2px]"
        title={
          <span className="inline-flex items-center gap-1.5">
            <Layers className="size-3.5 shrink-0 opacity-80" aria-hidden="true" />
            暂存架
          </span>
        }
        items={shelfItems}
        onRemoveItem={onShelfRemove}
        onClear={onShelfClear}
        wrapItem={wrapShelfItem}
        canAcceptDrop={canAcceptShelfDrop}
        onDrop={onShelfDrop}
      />
    </section>
  )

  const hasTabs = tabs.length > 0
  const tabsBlock = (
    <section
      key="tabs"
      className={cn(
        'mt-auto flex flex-col gap-1 border-t border-border/50 pt-2',
        hasTabs ? 'min-h-[8rem]' : 'min-h-0'
      )}
      aria-label="标签页"
    >
      <div className="flex items-center gap-0.5 px-1">
        <h2 className="min-w-0 flex-1 text-caption font-semibold text-muted-foreground">
          {hasTabs ? '标签页' : '标签'}
        </h2>
        {onTabCreate ? (
          <Button type="button" size="icon-xs" variant="ghost" aria-label="新建标签" onClick={onTabCreate}>
            <Plus className="size-3.5" aria-hidden="true" />
          </Button>
        ) : null}
        {hasTabs && onTabRestore ? (
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            aria-label="恢复关闭的标签"
            onClick={onTabRestore}
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
          </Button>
        ) : null}
        {onToggleSplit ? (
          <Button
            type="button"
            size="icon-xs"
            variant={splitActive ? 'secondary' : 'ghost'}
            aria-label="分栏"
            aria-pressed={splitActive}
            onClick={onToggleSplit}
          >
            <Columns2 className="size-3.5" aria-hidden="true" />
          </Button>
        ) : null}
      </div>
      {hasTabs ? (
        <SidebarTabList
          className="min-h-0 flex-1 bg-transparent"
          tabs={tabs}
          activeId={activeTabId}
          onSelect={onTabSelect}
          onClose={onTabClose}
          onPinToggle={onTabPinToggle}
        />
      ) : onTabCreate ? (
        <button
          type="button"
          className="mx-1 flex min-h-8 items-center justify-center rounded-[2px] px-2 text-caption text-muted-foreground hover:bg-muted/80 hover:text-foreground"
          onClick={onTabCreate}
        >
          新建标签
        </button>
      ) : null}
    </section>
  )

  const blocks: Record<string, ReactNode> = {
    quick: quickBlock,
    places: placesBlock,
    shelf: shelfBlock,
    tabs: tabsBlock,
    /* legacy aliases */
    favorites: quickBlock,
    thisPc: placesBlock,
    enterprise: placesBlock,
    network: placesBlock,
  }

  return (
    <aside
      data-slot="fs-sidebar-nav"
      aria-label={ariaLabel}
      className={cn('macos-sidebar-glass flex h-full min-h-0 min-w-0 flex-col', className)}
    >
      <SidebarContent
        className="min-h-0 flex-1"
        contentClassName="flex min-h-0 flex-1 flex-col gap-2.5 p-2 pb-2"
        edgeStyle="blur"
      >
        <button
          type="button"
          className={cn(
            'flex min-h-8 w-full shrink-0 items-center gap-2 rounded-[2px] px-2 text-left text-control transition-[background-color,color]',
            homeActive
              ? 'bg-secondary font-semibold text-foreground'
              : 'text-muted-foreground hover:bg-muted/80 hover:text-foreground'
          )}
          onClick={onHome}
          aria-current={homeActive ? 'page' : undefined}
        >
          <span className="flex size-5 shrink-0 items-center justify-center rounded-[2px] bg-secondary">
            <Home className="size-3.5 opacity-90" aria-hidden="true" />
          </span>
          {homeLabel}
        </button>

        <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto">
          {order.filter((id) => id !== 'tabs').map((id) => blocks[id] ?? null)}
        </div>

        {order.includes('tabs') ? tabsBlock : null}
      </SidebarContent>

      {footer ? (
        <div className="shrink-0 border-t border-border/60 px-2.5 py-1.5 text-caption text-muted-foreground">
          {footer}
        </div>
      ) : null}
    </aside>
  )
}
