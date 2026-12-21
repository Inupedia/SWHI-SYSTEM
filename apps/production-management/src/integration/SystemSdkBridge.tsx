import { useEffect, useRef } from 'react'
import { useLocation, useMatch, useNavigate } from 'react-router-dom'
import {
  createWorkspaceClient,
  type SdkUserSummary,
  type SpotlightCommandItem,
  type WorkspaceClient,
} from '@swhi/system-sdk'
import {
  bindStandaloneTheme,
  bindWorkspaceTheme,
  shadcnAdapter,
} from '@swhi/system-theme-adapters'
import { useProduction } from '@/stores/production'
import { useEnterpriseArchiving } from '@/stores/enterprise-archiving'
import { canAccessProjectStage } from '@/services/production'
import { stagePath } from '@/app/utils'
import { setPmWorkspaceClient, useSystemHostStatus } from './host-status'
import {
  checkProductionSession,
  getProductionCsrfToken,
  logoutProductionSession,
  redeemProductionLaunchTicket,
} from './production-api'
import { setEnterpriseUnauthorizedHandler } from './enterprise-api'

const WORKSPACE_COMMANDS: ReadonlyArray<{
  id: string
  route: string
  title: string
  subtitle: string
  keywords: string[]
}> = [
  { id: 'ws-workbench', route: '/workbench', title: '我的工作台', subtitle: '待办事项、逾期提醒与近期项目总览', keywords: ['工作台', '待办', 'workbench', 'todo'] },
  { id: 'ws-projects', route: '/projects', title: '全部项目', subtitle: '浏览、筛选与导出全部授权项目', keywords: ['项目', '全部项目', 'projects', '列表'] },
  { id: 'ws-applications', route: '/applications', title: '立项申请', subtitle: '发起与审批生产项目立项申请', keywords: ['立项', '申请', 'applications'] },
  { id: 'ws-hours', route: '/hours', title: '个人工时', subtitle: '填报与核对个人设计工时', keywords: ['工时', '个人工时', 'hours'] },
  { id: 'ws-hours-review', route: '/hours-review', title: '工时核对与审批', subtitle: '专业负责人与设总工时核对审批', keywords: ['工时审批', '工时核对', 'hours'] },
  { id: 'ws-resources', route: '/resources', title: '资源与负荷', subtitle: '跨项目人员排期与负荷核对', keywords: ['资源', '负荷', 'workload', 'resources'] },
  { id: 'ws-map', route: '/map', title: '项目一张图', subtitle: '流域与区域工程空间分布地图', keywords: ['地图', '一张图', '空间', 'map', 'gis'] },
]

const PROJECT_SECTIONS: ReadonlyArray<{
  key: string
  title: string
  keywords: string[]
}> = [
  { key: 'overview', title: '项目概况', keywords: ['概况', '概览', 'overview'] },
  { key: 'team', title: '项目团队', keywords: ['团队', '成员', '专业', '负责人', '任命', 'team'] },
  { key: 'planning', title: '项目策划', keywords: ['策划', '计划', 'wbs', '甘特图', 'gantt', 'planning'] },
  { key: 'materials', title: '来源材料', keywords: ['材料', '资料', 'materials'] },
  { key: 'progress', title: '进度与变更', keywords: ['进度', '变更', 'progress'] },
  { key: 'tasks', title: '任务分解与派工', keywords: ['任务', '派工', 'dispatch', 'tasks'] },
  { key: 'execution', title: '任务办理', keywords: ['办理', '校审', '校核', '审查', 'execution'] },
  { key: 'collaboration', title: '跨专业协同', keywords: ['协同', '提资', 'collaboration'] },
  { key: 'field-service', title: '现场服务', keywords: ['现场', '工代', 'field'] },
  { key: 'commercial', title: '产值成本分析', keywords: ['产值', '成本', '经营', 'commercial'] },
  { key: 'outsourcing', title: '分包与外协', keywords: ['分包', '外协', 'outsourcing'] },
  { key: 'closeout', title: '成果交付与项目收尾', keywords: ['交付', '归档', '收尾', 'closeout'] },
  { key: 'forms', title: '标准表单', keywords: ['表单', 'qb-2021', '打印', 'forms'] },
  { key: 'map', title: '项目空间地图', keywords: ['空间', '地图', 'map'] },
]

const ROUTE_TITLES: Record<string, string> = {
  ...Object.fromEntries(WORKSPACE_COMMANDS.map((item) => [item.route, item.title])),
  '/settings': '系统配置与审计',
}

const SECTION_TITLES: Record<string, string> = Object.fromEntries(
  PROJECT_SECTIONS.map((item) => [item.key, item.title]),
)

/**
 * Non-intrusive SWHI System SDK bridge for the full Production Management app.
 * Preserves 100% of original P01-P21 UI and functionality while syncing:
 *  - Dynamic SWHI System window title
 *  - Deep link navigation (`navigation.onOpenRoute`)
 *  - Bounded read-only active context (`context.publish`)
 *  - Light/Dark theme & reduced-motion preference from the desktop host
 *  - Unified System Spotlight commands (`spotlight.setCommands`) & Cmd/Ctrl+K forwarding (`spotlight.open`)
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
  const rawStageSubPath = stageMatch?.params['*'] ?? ''
  const matchedSubPath = /^tasks\/[^/]+/.test(rawStageSubPath)
    ? 'execution'
    : rawStageSubPath.split('/')[0] || 'overview'
  const data = useProduction((s) => s.data)
  const actorId = useProduction((s) => s.actorId)
  const recentIds = useProduction((s) => s.recentIds)
  const listSource = useProduction((s) => s.listSource)
  const serverProjects = useProduction((s) => s.serverProjects)
  const enterpriseMode = useEnterpriseArchiving((s) => s.mode)
  const enterpriseProjects = useEnterpriseArchiving((s) => s.projects)
  const selectedEnterpriseProject = useEnterpriseArchiving((s) => s.selectedProject)
  const hosted = useSystemHostStatus((s) => s.hosted)
  const connected = useSystemHostStatus((s) => s.connected)
  const businessAuth = useSystemHostStatus((s) => s.businessAuth)

  const clientRef = useRef<WorkspaceClient | null>(null)
  const lastTitleRef = useRef<string | null>(null)
  const lastContextRef = useRef<string | null>(null)
  const lastCommandsRef = useRef<string | null>(null)

  useEffect(() => {
    const inIframe = typeof window !== 'undefined' && window.parent && window.parent !== window
    useSystemHostStatus.setState({ hosted: Boolean(inIframe) })
    if (inIframe) {
      const prod = useProduction.getState()
      if (prod.scenario !== 'normal') {
        useProduction.setState({ scenario: 'normal' })
      }
    }
    if (!inIframe) {
      // Standalone mode: follow system color-scheme & reduced-motion via unified Theme Adapter
      return bindStandaloneTheme({ adapter: shadcnAdapter() })
    }

    // Forward Cmd/Ctrl+K inside the app iframe directly to SWHI System Spotlight
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.repeat ||
        event.isComposing ||
        event.defaultPrevented ||
        event.altKey ||
        event.shiftKey ||
        !(event.metaKey || event.ctrlKey) ||
        event.key.toLowerCase() !== 'k'
      ) {
        return
      }
      if (document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]')) {
        return
      }
      const client = clientRef.current
      if (!client) return
      event.preventDefault()
      event.stopPropagation()
      void client.spotlight.open().catch(() => {})
    }
    document.addEventListener('keydown', onKeyDown, true)

    const ac = new AbortController()
    let unsubRoute: (() => void) | null = null
    let unsubTheme: (() => void) | null = null
    let unsubLifecycle: (() => void) | null = null
    let unsubUserUpdated: (() => void) | null = null

    createWorkspaceClient({
      timeoutMs: 10_000,
      signal: ac.signal,
      autoReady: false,
      filesBridge: {
        baseUrl: '/api/v1/files-bridge',
        getCsrfToken: getProductionCsrfToken,
      },
    })
      .then(async (client) => {
        if (ac.signal.aborted) {
          client.dispose()
          return
        }
        clientRef.current = client
        setPmWorkspaceClient(client)
        const boot = await client.app.getBootInfo()
        unsubTheme = bindWorkspaceTheme(client, {
          adapter: shadcnAdapter(),
        })

        let userSummary: SdkUserSummary | null = null
        if (boot.capabilities.includes('session:summary')) {
          try {
            userSummary = await client.session.getUserSummary()
          } catch {
            userSummary = null
          }
          unsubUserUpdated = client.session.onUserUpdated?.((updated) => {
            if (ac.signal.aborted) return
            userSummary = updated
            useSystemHostStatus.setState((prev) => ({
              userSummary:
                prev.userSummary && prev.userSummary.id === updated.id
                  ? { ...prev.userSummary, ...updated }
                  : updated,
            }))
          }) ?? null
        }

        const canExchangeSession = boot.capabilities.includes('session:summary')
        useSystemHostStatus.setState({
          hosted: true,
          connected: true,
          businessAuth: canExchangeSession ? 'idle' : 'sdk_only',
          runtimeState: 'active',
          userSummary,
          capabilities: boot.capabilities,
        })

        // Signal app.ready AFTER userSummary & theme are synchronized so the first revealed frame
        // already displays the exact host employee identity (matching Files and App Factory).
        await client.app.ready()

        // Wire single-flight 401 re-authentication for all /api/v1/ext/* legacy clients
        // using the host SDK launch-ticket exchange (automatically rotates shared CsrfTokenStore).
        if (boot.capabilities.includes('session:summary')) {
          setEnterpriseUnauthorizedHandler(async () => {
            try {
              const issued = await client.session.getLaunchTicket()
              if (ac.signal.aborted) return false
              const redeemed = await redeemProductionLaunchTicket(issued.ticket)
              if (ac.signal.aborted) return false
              return Boolean(redeemed?.authenticated)
            } catch {
              return false
            }
          })
        }

        // ADR-011 + Fix 3: Establish real HttpOnly Production Management business session via Launch Assertion Ticket
        // Always force-verify platform status AND verify exact user.id + user.login consistency
        // so fast user switching NEVER reuses the previous user's business cookie.
        if (boot.capabilities.includes('session:summary')) {
          void (async () => {
            const existing = await checkProductionSession(true)
            if (ac.signal.aborted) return
            const identityMatches = Boolean(
              existing?.authenticated &&
                existing.user &&
                userSummary &&
                existing.user.id === userSummary.id &&
                existing.user.login === userSummary.login,
            )
            if (identityMatches && existing?.user) {
              const latest = useSystemHostStatus.getState().userSummary ?? userSummary
              useSystemHostStatus.setState({
                businessAuth: 'authenticated',
                userSummary: {
                  id: existing.user.id,
                  displayName: existing.user.displayName,
                  login: existing.user.login,
                  ...(latest?.enterpriseLogin ? { enterpriseLogin: latest.enterpriseLogin } : {}),
                  ...(latest?.avatar !== undefined ? { avatar: latest.avatar } : {}),
                  ...(latest?.avatarRevision !== undefined ? { avatarRevision: latest.avatarRevision } : {}),
                },
              })
              return
            }

            // If an authenticated cookie belonged to a different user, revoke & clear it immediately!
            if (existing?.authenticated) {
              await logoutProductionSession()
              if (ac.signal.aborted) return
            }

            try {
              const issued = await client.session.getLaunchTicket()
              if (ac.signal.aborted) return
              const redeemed = await redeemProductionLaunchTicket(issued.ticket)
              if (ac.signal.aborted) return
              if (redeemed?.authenticated && redeemed.user) {
                const latest = useSystemHostStatus.getState().userSummary ?? userSummary
                useSystemHostStatus.setState({
                  businessAuth: 'authenticated',
                  userSummary: {
                    id: redeemed.user.id,
                    displayName: redeemed.user.displayName,
                    login: redeemed.user.login,
                    ...(latest?.enterpriseLogin ? { enterpriseLogin: latest.enterpriseLogin } : {}),
                    ...(latest?.avatar !== undefined ? { avatar: latest.avatar } : {}),
                    ...(latest?.avatarRevision !== undefined ? { avatarRevision: latest.avatarRevision } : {}),
                  },
                })
              } else {
                useSystemHostStatus.setState({ businessAuth: 'sdk_only' })
              }
            } catch {
              if (!ac.signal.aborted) {
                useSystemHostStatus.setState({ businessAuth: 'sdk_only' })
              }
            }
          })()
        }

        if (
          boot.initialRoute &&
          boot.initialRoute !== '/' &&
          boot.initialRoute !== locationPathRef.current
        ) {
          navigateRef.current(boot.initialRoute, { replace: true })
        }

        unsubLifecycle = client.lifecycle.onStateChange((state) => {
          useSystemHostStatus.setState({ runtimeState: state })
        })

        unsubRoute = client.navigation.onOpenRoute((route) => {
          if (route && route.startsWith('/')) {
            navigateRef.current(route)
          }
        })
      })
      .catch(() => {
        if (!ac.signal.aborted) {
          useSystemHostStatus.setState({
            hosted: true,
            connected: false,
            businessAuth: 'sdk_only',
            userSummary: null,
          })
        }
      })

    return () => {
      document.removeEventListener('keydown', onKeyDown, true)
      ac.abort()
      setEnterpriseUnauthorizedHandler(null)
      unsubRoute?.()
      unsubTheme?.()
      unsubLifecycle?.()
      unsubUserUpdated?.()
      clientRef.current?.dispose()
      clientRef.current = null
      setPmWorkspaceClient(null)
      lastTitleRef.current = null
      lastContextRef.current = null
      lastCommandsRef.current = null
      useSystemHostStatus.setState({
        connected: false,
        businessAuth: 'idle',
        userSummary: null,
        capabilities: [],
      })
    }
  }, [])

  // Sync window title, read-only context, and unified System Spotlight commands cleanly
  useEffect(() => {
    const client = clientRef.current
    if (!connected || !client) return

    const projectId = matchedProjectId
    const stageId = matchedStageId
    const subPath = matchedSubPath

    type ActiveProjectInfo = {
      id: string
      code: string
      name: string
      status: string
      stageId: string
      stageName: string
    }
    type SpotlightProjectCandidate = {
      id: string
      code: string
      name: string
      subtitle: string
      keywords: string[]
      route: string
    }

    let activeProject: ActiveProjectInfo | undefined
    let spotlightProjects: SpotlightProjectCandidate[] = []

    if (hosted) {
      // Host mode MUST NEVER read Mock `data?.projects` or `mockDatabase`;
      // consume only real enterprise / authenticated server projects, or safely fall back to empty.
      if (businessAuth === 'authenticated') {
        const realEnterpriseProjects = enterpriseMode === 'enterprise' ? enterpriseProjects : []
        const realSelectedEnterprise =
          enterpriseMode === 'enterprise' ? selectedEnterpriseProject : null
        const realServerProjects = listSource === 'api' && serverProjects ? serverProjects : []

        if (projectId && stageId) {
          const matchedEnterprise =
            (realSelectedEnterprise?.id === projectId ? realSelectedEnterprise : undefined) ??
            realEnterpriseProjects.find((p) => p.id === projectId)
          if (matchedEnterprise) {
            activeProject = {
              id: matchedEnterprise.id,
              code: matchedEnterprise.projectCode,
              name: matchedEnterprise.projectName,
              status: matchedEnterprise.constructionStage || '进行中',
              stageId,
              stageName: matchedEnterprise.constructionStage || '当前阶段',
            }
          } else {
            const matchedServer = realServerProjects.find((p) => p.id === projectId)
            if (matchedServer) {
              activeProject = {
                id: matchedServer.id,
                code: matchedServer.code,
                name: matchedServer.name,
                status: matchedServer.status,
                stageId,
                stageName: matchedServer.currentStageName || '当前阶段',
              }
            }
          }
        }

        if (realEnterpriseProjects.length > 0) {
          spotlightProjects = realEnterpriseProjects.slice(0, 25).map((item) => ({
            id: item.id,
            code: item.projectCode,
            name: item.projectName,
            subtitle: [item.projectCode, item.engineeringName, item.constructionStage]
              .filter(Boolean)
              .join(' · '),
            keywords: [
              item.projectName,
              item.projectCode,
              item.engineeringName,
              item.constructionStage,
              item.chiefUserName,
            ].filter(Boolean),
            route: `/projects/${encodeURIComponent(item.id)}/stages/${encodeURIComponent(`${item.id}-stage-current`)}/overview`,
          }))
        } else if (realServerProjects.length > 0) {
          spotlightProjects = realServerProjects.slice(0, 25).map((item) => ({
            id: item.id,
            code: item.code,
            name: item.name,
            subtitle: [item.code, item.region, item.basin].filter(Boolean).join(' · '),
            keywords: [item.name, item.code, item.region, item.basin, item.type].filter(Boolean),
            route: stagePath(item.id, item.currentStageId),
          }))
        }
      }
    } else {
      const stageAccessible = Boolean(projectId && stageId && canAccessProjectStage(projectId, stageId, actorId))
      const project = stageAccessible && projectId
        ? data?.projects.find((p) => p.id === projectId && p.accessible)
        : undefined
      const stage = project && stageId
        ? data?.stages.find((st) => st.id === stageId && st.projectId === project.id)
        : undefined
      if (project && stage) {
        activeProject = {
          id: project.id,
          code: project.code,
          name: project.name,
          status: project.status,
          stageId: stage.id,
          stageName: stage.name,
        }
      }
      spotlightProjects = (data?.projects ?? [])
        .filter((item) => item.accessible && canAccessProjectStage(item.id, item.currentStageId, actorId))
        .sort((a, b) => {
          const aRecent = recentIds.indexOf(a.id)
          const bRecent = recentIds.indexOf(b.id)
          if (aRecent !== bRecent) {
            return (aRecent === -1 ? recentIds.length : aRecent) - (bRecent === -1 ? recentIds.length : bRecent)
          }
          return b.updatedAt.localeCompare(a.updatedAt)
        })
        .slice(0, 25)
        .map((item) => ({
          id: item.id,
          code: item.code,
          name: item.name,
          subtitle: `${item.code} · ${item.region} · ${item.basin}`,
          keywords: [item.name, item.code, item.region, item.basin, item.type].filter(Boolean),
          route: stagePath(item.id, item.currentStageId),
        }))
    }

    let nextTitle = '生产项目管理'
    if (activeProject) {
      const sectionLabel = SECTION_TITLES[subPath] ?? '项目空间'
      nextTitle = `${activeProject.name} · ${sectionLabel}`
    } else {
      const base = '/' + (location.pathname.split('/')[1] || 'workbench')
      const pageLabel = ROUTE_TITLES[base]
      nextTitle = pageLabel ? `${pageLabel} · 生产项目管理` : '生产项目管理'
    }

    if (lastTitleRef.current !== nextTitle) {
      lastTitleRef.current = nextTitle
      void client.window.setTitle(nextTitle).catch(() => {})
    }

    const attributes: Record<string, string | number | boolean> = activeProject
      ? {
          code: activeProject.code,
          stage: activeProject.stageName,
          section: SECTION_TITLES[subPath] ?? subPath,
          status: activeProject.status,
        }
      : {
          route: location.pathname,
        }

    const ctx = {
      type: activeProject ? 'production.project' : 'production.page',
      id: activeProject ? activeProject.id : location.pathname,
      label: activeProject ? activeProject.name : nextTitle,
      attributes,
    }

    const serializedCtx = JSON.stringify(ctx)
    if (lastContextRef.current !== serializedCtx) {
      lastContextRef.current = serializedCtx
      void client.context.publish(ctx).catch(() => {})
    }

    // Build contextual commands for System Spotlight (max 60 per contract)
    const commands: SpotlightCommandItem[] = []

    if (activeProject) {
      for (const sec of PROJECT_SECTIONS) {
        const route =
          sec.key === 'overview'
            ? stagePath(activeProject.id, activeProject.stageId)
            : `/projects/${encodeURIComponent(activeProject.id)}/stages/${encodeURIComponent(activeProject.stageId)}/${sec.key}`
        commands.push({
          id: `sec-${sec.key}`,
          title: sec.title,
          subtitle: `${activeProject.name} · ${activeProject.stageName}`,
          group: '当前项目',
          keywords: [...sec.keywords, activeProject.name, activeProject.code, activeProject.stageName].filter(Boolean),
          route,
        })
      }
    }

    for (const ws of WORKSPACE_COMMANDS) {
      commands.push({
        id: ws.id,
        title: ws.title,
        subtitle: ws.subtitle,
        group: '工作空间',
        keywords: ws.keywords,
        route: ws.route,
      })
    }

    for (const item of spotlightProjects) {
      commands.push({
        id: `proj-${item.id}`,
        title: item.name,
        subtitle: item.subtitle,
        group: '切换项目',
        keywords: item.keywords,
        route: item.route,
      })
    }

    const bounded = commands.slice(0, 60)
    const serializedCmds = JSON.stringify(bounded)
    if (lastCommandsRef.current !== serializedCmds) {
      lastCommandsRef.current = serializedCmds
      void client.spotlight.setCommands(bounded).catch(() => {})
    }
  }, [
    hosted,
    connected,
    businessAuth,
    location.pathname,
    matchedProjectId,
    matchedStageId,
    matchedSubPath,
    data,
    actorId,
    recentIds,
    listSource,
    serverProjects,
    enterpriseMode,
    enterpriseProjects,
    selectedEnterpriseProject,
  ])

  return null
}
