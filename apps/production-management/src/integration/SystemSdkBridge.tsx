import { useEffect, useRef } from 'react'
import { useLocation, useMatch, useNavigate } from 'react-router-dom'
import {
  createWorkspaceClient,
  type SdkUserSummary,
  type WorkspaceClient,
} from '@swhi/system-sdk'
import { useProduction } from '@/stores/production'
import { useSystemHostStatus } from './host-status'

const ROUTE_TITLES: Record<string, string> = {
  '/workbench': '我的工作台',
  '/projects': '全部项目',
  '/applications': '立项申请',
  '/hours': '个人工时',
  '/hours-review': '工时核对与审批',
  '/resources': '资源与负荷',
  '/map': '项目一张图',
  '/settings': '系统配置与审计',
}

const SECTION_TITLES: Record<string, string> = {
  overview: '项目概况',
  planning: '立项与策划',
  materials: '来源材料',
  team: '项目团队',
  progress: '进度与变更',
  tasks: '任务分解与派工',
  execution: '任务办理',
  collaboration: '跨专业协同',
  'field-service': '现场服务',
  commercial: '产值成本分析',
  outsourcing: '分包与外协',
  closeout: '成果交付与项目收尾',
  forms: '标准表单',
  map: '项目空间地图',
}

/**
 * Non-intrusive SWHI System SDK bridge for the full S01 Production Management app.
 * Preserves 100% of original P01-P21 UI and functionality while syncing:
 *  - Dynamic SWHI System window title
 *  - Deep link navigation (`navigation.onOpenRoute`)
 *  - Bounded read-only active context (`context.publish`)
 *  - Reduced-motion preference from the desktop host
 */
export function SystemSdkBridge() {
  const navigate = useNavigate()
  const navigateRef = useRef(navigate)
  useEffect(() => {
    navigateRef.current = navigate
  }, [navigate])

  const location = useLocation()
  const locationPathRef = useRef(location.pathname)
  useEffect(() => {
    locationPathRef.current = location.pathname
  }, [location.pathname])

  const stageMatch = useMatch('/projects/:projectId/stages/:stageId/*')
  const matchedProjectId = stageMatch?.params.projectId
  const matchedStageId = stageMatch?.params.stageId
  const matchedSubPath = (stageMatch?.params['*'] ?? '').split('/')[0] || 'overview'
  const data = useProduction((s) => s.data)
  const connected = useSystemHostStatus((s) => s.connected)

  const clientRef = useRef<WorkspaceClient | null>(null)
  const lastTitleRef = useRef<string | null>(null)
  const lastContextRef = useRef<string | null>(null)

  useEffect(() => {
    const applyTheme = (resolvedTheme: 'light' | 'dark', reducedMotion: boolean) => {
      const root = document.documentElement
      root.classList.toggle('dark', resolvedTheme === 'dark')
      root.style.colorScheme = resolvedTheme
      root.setAttribute('data-reduce-motion', String(reducedMotion))
    }

    const inIframe = typeof window !== 'undefined' && window.parent && window.parent !== window
    useSystemHostStatus.setState({ hosted: Boolean(inIframe) })
    if (inIframe) {
      const prod = useProduction.getState()
      if (prod.scenario !== 'normal') {
        prod.setScenario('normal')
      }
    }
    if (!inIframe) {
      // Standalone mode: follow system color-scheme preference cleanly
      if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
        const mql = window.matchMedia('(prefers-color-scheme: dark)')
        const syncStandalone = () =>
          applyTheme(
            mql.matches ? 'dark' : 'light',
            window.matchMedia('(prefers-reduced-motion: reduce)').matches,
          )
        syncStandalone()
        mql.addEventListener?.('change', syncStandalone)
        return () => mql.removeEventListener?.('change', syncStandalone)
      }
      return
    }

    const ac = new AbortController()
    let unsubRoute: (() => void) | null = null
    let unsubTheme: (() => void) | null = null

    createWorkspaceClient({ timeoutMs: 10_000, signal: ac.signal })
      .then(async (client) => {
        if (ac.signal.aborted) {
          client.dispose()
          return
        }
        clientRef.current = client
        const boot = await client.app.getBootInfo()
        const theme = await client.theme.get()
        applyTheme(theme.resolvedTheme, theme.reducedMotion)

        let userSummary: SdkUserSummary | null = null
        if (boot.capabilities.includes('session:summary')) {
          try {
            userSummary = await client.session.getUserSummary()
          } catch {
            userSummary = null
          }
        }

        useSystemHostStatus.setState({ hosted: true, connected: true, userSummary })

        if (
          boot.initialRoute &&
          boot.initialRoute !== '/' &&
          boot.initialRoute !== locationPathRef.current
        ) {
          navigateRef.current(boot.initialRoute, { replace: true })
        }

        unsubTheme = client.theme.subscribe((next) => {
          applyTheme(next.resolvedTheme, next.reducedMotion)
        })

        unsubRoute = client.navigation.onOpenRoute((route) => {
          if (route && route.startsWith('/')) {
            navigateRef.current(route)
          }
        })
      })
      .catch(() => {
        if (!ac.signal.aborted) {
          useSystemHostStatus.setState({ hosted: true, connected: false, userSummary: null })
        }
      })

    return () => {
      ac.abort()
      unsubRoute?.()
      unsubTheme?.()
      clientRef.current?.dispose()
      clientRef.current = null
      lastTitleRef.current = null
      lastContextRef.current = null
      useSystemHostStatus.setState({ connected: false, userSummary: null })
    }
  }, [])

  // Sync window title & read-only context cleanly on connect or route/project change
  useEffect(() => {
    const client = clientRef.current
    if (!connected || !client) return

    const projectId = matchedProjectId
    const stageId = matchedStageId
    const subPath = matchedSubPath
    const project = projectId ? data?.projects.find((p) => p.id === projectId) : undefined
    const stage = project && stageId ? data?.stages.find((st) => st.id === stageId) : undefined

    let nextTitle = '生产项目管理'
    if (project) {
      const sectionLabel = SECTION_TITLES[subPath] ?? '项目空间'
      nextTitle = `${project.name} · ${sectionLabel}`
    } else {
      const base = '/' + (location.pathname.split('/')[1] || 'workbench')
      const pageLabel = ROUTE_TITLES[base]
      nextTitle = pageLabel ? `${pageLabel} · 生产项目管理` : '生产项目管理'
    }

    if (lastTitleRef.current !== nextTitle) {
      lastTitleRef.current = nextTitle
      void client.window.setTitle(nextTitle).catch(() => {})
    }

    const attributes: Record<string, string | number | boolean> = project
      ? {
          code: project.code,
          stage: stage?.name ?? '',
          section: SECTION_TITLES[subPath] ?? subPath,
          status: project.status,
        }
      : {
          route: location.pathname,
        }

    const ctx = {
      type: project ? 's01.project' : 's01.page',
      id: project ? project.id : location.pathname,
      label: project ? project.name : nextTitle,
      attributes,
    }

    const serialized = JSON.stringify(ctx)
    if (lastContextRef.current !== serialized) {
      lastContextRef.current = serialized
      void client.context.publish(ctx).catch(() => {})
    }
  }, [connected, location.pathname, matchedProjectId, matchedStageId, matchedSubPath, data])

  return null
}
