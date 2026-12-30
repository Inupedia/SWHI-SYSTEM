import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence } from '@swhi/system-ui/motion'
import * as m from '@swhi/system-ui/motion/m'
import { Bell, ChevronRight, Settings2, WifiOff } from '@swhi/system-ui/icons'
import type { LucideIcon } from '@swhi/system-ui/icons'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
  Button,
  isOverlayOpen,
  motionTransitions,
  notify,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@swhi/system-ui'
import { QuickNavigation } from './QuickNavigation'

export interface QuickNavEntry {
  to: string
  label: string
  icon: LucideIcon
  group: string
}

export function useOnlineStatusNotifier(setOnline: (online: boolean) => void) {
  useEffect(() => {
    const handleOnline = () => {
      setOnline(true)
      notify.success('网络已恢复')
    }
    const handleOffline = () => {
      setOnline(false)
      notify.warning('网络已断开', { description: '已加载的数据仍可查看；提交前请确认连接。' })
    }
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [setOnline])
}

export function useRouteHeadingAndSearchFocus(pathname: string) {
  const previousPathname = useRef(pathname)

  useEffect(() => {
    if (previousPathname.current === pathname) return
    previousPathname.current = pathname

    const activeOnNavigation = document.activeElement
    let timer = 0
    let attempts = 0
    const focusHeading = () => {
      if (isOverlayOpen({ includeMenus: false })) return
      const active = document.activeElement
      if (active !== document.body && active !== activeOnNavigation) return

      const main = document.getElementById('main')
      if (main?.contains(active)) return

      const heading = main?.querySelector<HTMLElement>('h1')
      if (heading) {
        heading.tabIndex = -1
        heading.focus({ preventScroll: true })
        return
      }
      if (attempts++ < 8) timer = window.setTimeout(focusHeading, 120)
    }
    timer = window.setTimeout(focusHeading, 350)
    return () => window.clearTimeout(timer)
  }, [pathname])

  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if (
        event.key !== '/' ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.shiftKey ||
        event.isComposing
      ) {
        return
      }
      const target = event.target
      if (
        target instanceof HTMLElement &&
        target.closest('input, textarea, select, [contenteditable="true"]')
      ) {
        return
      }
      if (isOverlayOpen({ includeMenus: false })) return
      const search = document.querySelector<HTMLInputElement>('input[type="search"]')
      if (!search || search.disabled || search.readOnly || !search.getClientRects().length) return
      event.preventDefault()
      event.stopPropagation()
      window.requestAnimationFrame(() => {
        search.focus()
        search.select()
      })
    }
    document.addEventListener('keydown', focusSearch)
    return () => document.removeEventListener('keydown', focusSearch)
  }, [])
}

export function ShellBreadcrumb({
  projectName,
  collabProjectName,
  projectListUrl,
  currentStageRoot,
  currentStageName,
  currentProjectNav,
  currentGlobal,
  onCloseMobile,
}: {
  projectName?: string
  collabProjectName?: string
  projectListUrl: string
  currentStageRoot?: string
  currentStageName?: string
  currentProjectNav?: [string, string, LucideIcon]
  currentGlobal: string
  onCloseMobile: () => void
}) {
  return (
    <Breadcrumb aria-label="面包屑" className="min-w-0">
      <BreadcrumbList className="min-w-0 flex-nowrap items-center gap-1.5 text-supporting sm:gap-1.5">
        <BreadcrumbItem className="hidden sm:inline-flex">
          <BreadcrumbLink asChild className="text-muted-foreground">
            <Link to="/workbench" onClick={onCloseMobile}>
              工作空间
            </Link>
          </BreadcrumbLink>
        </BreadcrumbItem>
        <BreadcrumbSeparator className="hidden text-muted-foreground/50 sm:block">
          <ChevronRight size={13} />
        </BreadcrumbSeparator>
        {projectName ? (
          <>
            <BreadcrumbItem className="hidden sm:inline-flex">
              <BreadcrumbLink asChild className="text-muted-foreground">
                <Link to={projectListUrl} onClick={onCloseMobile}>
                  全部项目
                </Link>
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator className="hidden text-muted-foreground/50 sm:block">
              <ChevronRight size={13} />
            </BreadcrumbSeparator>
            {currentStageRoot && currentProjectNav?.[0] !== 'overview' && (
              <>
                <BreadcrumbItem className="hidden min-w-0 sm:inline-flex">
                  <BreadcrumbLink asChild className="min-w-0 truncate text-muted-foreground">
                    <Link to={`${currentStageRoot}/overview`}>{projectName}</Link>
                  </BreadcrumbLink>
                </BreadcrumbItem>
                <BreadcrumbSeparator className="hidden text-muted-foreground/50 sm:block">
                  <ChevronRight size={13} />
                </BreadcrumbSeparator>
              </>
            )}
            <BreadcrumbItem className="min-w-0">
              <BreadcrumbPage className="truncate font-medium text-foreground">
                {currentProjectNav?.[0] === 'overview'
                  ? projectName
                  : currentProjectNav?.[1] ?? currentStageName}
              </BreadcrumbPage>
            </BreadcrumbItem>
          </>
        ) : collabProjectName ? (
          <>
            <BreadcrumbItem className="hidden sm:inline-flex">
              <BreadcrumbLink asChild className="text-muted-foreground">
                <Link to="/collab" onClick={onCloseMobile}>
                  协同设计流程
                </Link>
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator className="hidden text-muted-foreground/50 sm:block">
              <ChevronRight size={13} />
            </BreadcrumbSeparator>
            <BreadcrumbItem className="min-w-0">
              <BreadcrumbPage className="truncate font-medium text-foreground">
                {collabProjectName}
              </BreadcrumbPage>
            </BreadcrumbItem>
          </>
        ) : (
          <BreadcrumbItem className="min-w-0">
            <BreadcrumbPage className="truncate font-medium text-foreground">
              {currentGlobal}
            </BreadcrumbPage>
          </BreadcrumbItem>
        )}
      </BreadcrumbList>
    </Breadcrumb>
  )
}

export function ShellHeaderActions({
  showQuickNavigation,
  quickNavItems,
  online,
  canOpenAdministration,
  pathname,
  onNavigateStart,
}: {
  showQuickNavigation: boolean
  quickNavItems: QuickNavEntry[]
  online: boolean
  canOpenAdministration: boolean
  pathname: string
  onNavigateStart: (to: string) => void
}) {
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      {showQuickNavigation ? (
        <QuickNavigation items={quickNavItems} onNavigateStart={onNavigateStart} />
      ) : null}
      <AnimatePresence initial={false}>
        {!online ? (
          <m.span
            key="offline"
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: -2 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -2 }}
            transition={motionTransitions.feedback}
            className="hidden items-center gap-1.5 rounded-full border border-warning/25 bg-warning-soft px-2.5 py-1 text-supporting font-medium text-warning sm:inline-flex"
          >
            <WifiOff size={12} aria-hidden="true" />
            网络已断开
          </m.span>
        ) : null}
      </AnimatePresence>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" size="icon-sm" className="text-muted-foreground" asChild>
            <Link to="/workbench#workbench-queue" aria-label="查看我的待办">
              <Bell size={17} aria-hidden="true" />
            </Link>
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom">查看我的待办</TooltipContent>
      </Tooltip>
      {canOpenAdministration && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              asChild
              variant={pathname === '/settings' ? 'secondary' : 'ghost'}
              size="icon-sm"
              className="text-muted-foreground"
            >
              <Link
                to="/settings"
                aria-label="系统配置"
                aria-current={pathname === '/settings' ? 'page' : undefined}
              >
                <Settings2 size={17} aria-hidden="true" />
              </Link>
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">系统配置</TooltipContent>
        </Tooltip>
      )}
    </div>
  )
}
