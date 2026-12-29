import { useEffect } from 'react'
import {
  subscribeWorkspaceSync,
  type SpotlightCommandItem,
  type WorkspaceClient,
} from '@swhi/system-sdk'
import { stagePath } from '@/app/utils'
import { canAccessProjectStage } from '@/services/production'
import { useEnterpriseArchiving } from '@/stores/enterprise-archiving'
import { useProduction } from '@/stores/production'
import type { Database } from '@/types/domain'

export const HOSTED_WORKSPACE_COMMAND_ROUTES = new Set([
  '/workbench',
  '/projects',
  '/collab',
  '/applications',
  '/map',
])

export const HOSTED_PROJECT_SECTION_KEYS = new Set([
  'overview',
  'team',
  'planning',
  'execution',
  'collaboration',
  'map',
])

export const WORKSPACE_COMMANDS: ReadonlyArray<{
  id: string
  route: string
  title: string
  subtitle: string
  keywords: string[]
}> = [
  { id: 'ws-workbench', route: '/workbench', title: '我的工作台', subtitle: '待办事项、逾期提醒与近期项目总览', keywords: ['工作台', '待办', 'workbench', 'todo'] },
  { id: 'ws-projects', route: '/projects', title: '全部项目', subtitle: '浏览、筛选与导出全部授权项目', keywords: ['项目', '全部项目', 'projects', '列表'] },
  { id: 'ws-collab', route: '/collab', title: '协同设计流程', subtitle: '跨专业任务办理、三审校审与提资协同', keywords: ['协同', '流程', '校审', '提资', 'collab'] },
  { id: 'ws-applications', route: '/applications', title: '立项申请', subtitle: '发起与审批生产项目立项申请', keywords: ['立项', '申请', 'applications'] },
  { id: 'ws-hours', route: '/hours', title: '个人工时', subtitle: '填报与核对个人设计工时', keywords: ['工时', '个人工时', 'hours'] },
  { id: 'ws-hours-review', route: '/hours-review', title: '工时核对与审批', subtitle: '专业负责人与设总工时核对审批', keywords: ['工时审批', '工时核对', 'hours'] },
  { id: 'ws-resources', route: '/resources', title: '资源与负荷', subtitle: '跨项目人员排期与负荷核对', keywords: ['资源', '负荷', 'workload', 'resources'] },
  { id: 'ws-map', route: '/map', title: '项目一张图', subtitle: '流域与区域工程空间分布地图', keywords: ['地图', '一张图', '空间', 'map', 'gis'] },
]

export const PROJECT_SECTIONS: ReadonlyArray<{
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

export const ROUTE_TITLES: Record<string, string> = {
  ...Object.fromEntries(WORKSPACE_COMMANDS.map((item) => [item.route, item.title])),
  '/settings': '系统配置与审计',
}

export const SECTION_TITLES: Record<string, string> = Object.fromEntries(
  PROJECT_SECTIONS.map((item) => [item.key, item.title]),
)

export function buildPmHostSyncPayload(params: {
  hosted: boolean
  businessAuthenticated: boolean
  pathname: string
  projectId?: string
  stageId?: string
  subPath: string
  data: Database | null
  actorId: string
  recentIds: string[]
  listSource: string
  serverProjects: Array<{
    id: string
    code: string
    name: string
    status: string
    region?: string
    basin?: string
    type?: string
    currentStageId: string
    currentStageName?: string
  }> | null
  enterpriseMode: string
  enterpriseProjects: Array<{
    id: string
    projectCode: string
    projectName: string
    engineeringName: string
    constructionStage: string
    chiefUserName: string
  }>
  selectedEnterpriseProject: {
    id: string
    projectCode: string
    projectName: string
    engineeringName: string
    constructionStage: string
    chiefUserName: string
  } | null
}): {
  title: string
  context: {
    type: string
    id: string
    label: string
    attributes: Record<string, string | number | boolean>
  }
  commands: SpotlightCommandItem[]
} {
  const {
    hosted,
    businessAuthenticated,
    pathname,
    projectId,
    stageId,
    subPath,
    data,
    actorId,
    recentIds,
    listSource,
    serverProjects,
    enterpriseMode,
    enterpriseProjects,
    selectedEnterpriseProject,
  } = params

  let activeProject:
    | { id: string; code: string; name: string; status: string; stageId: string; stageName: string }
    | undefined
  let spotlightProjects: Array<{
    id: string
    code: string
    name: string
    subtitle: string
    keywords: string[]
    route: string
  }> = []

  if (hosted) {
    if (businessAuthenticated) {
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
          keywords: [item.name, item.code, item.region, item.basin, item.type].filter(
            (v): v is string => Boolean(v),
          ),
          route: stagePath(item.id, item.currentStageId),
        }))
      }
    }
  } else {
    const stageAccessible = Boolean(
      projectId && stageId && canAccessProjectStage(projectId, stageId, actorId),
    )
    const project =
      stageAccessible && projectId
        ? data?.projects.find((p) => p.id === projectId && p.accessible)
        : undefined
    const stage =
      project && stageId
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
          return (
            (aRecent === -1 ? recentIds.length : aRecent) -
            (bRecent === -1 ? recentIds.length : bRecent)
          )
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

  let title = '生产项目管理'
  if (activeProject) {
    const sectionLabel = SECTION_TITLES[subPath] ?? '项目空间'
    title = `${activeProject.name} · ${sectionLabel}`
  } else {
    const base = '/' + (pathname.split('/')[1] || 'workbench')
    const pageLabel = ROUTE_TITLES[base]
    title = pageLabel ? `${pageLabel} · 生产项目管理` : '生产项目管理'
  }

  const attributes: Record<string, string | number | boolean> = activeProject
    ? {
        code: activeProject.code,
        stage: activeProject.stageName,
        section: SECTION_TITLES[subPath] ?? subPath,
        status: activeProject.status,
      }
    : {
        route: pathname,
      }

  const context = {
    type: activeProject ? 'production.project' : 'production.page',
    id: activeProject ? activeProject.id : pathname,
    label: activeProject ? activeProject.name : title,
    attributes,
  }

  const commands: SpotlightCommandItem[] = []
  const visibleProjectSections = hosted
    ? PROJECT_SECTIONS.filter((sec) => HOSTED_PROJECT_SECTION_KEYS.has(sec.key))
    : PROJECT_SECTIONS
  const visibleWorkspaceCommands = hosted
    ? WORKSPACE_COMMANDS.filter((ws) => HOSTED_WORKSPACE_COMMAND_ROUTES.has(ws.route))
    : WORKSPACE_COMMANDS

  if (activeProject) {
    for (const sec of visibleProjectSections) {
      const route =
        sec.key === 'overview'
          ? stagePath(activeProject.id, activeProject.stageId)
          : `/projects/${encodeURIComponent(activeProject.id)}/stages/${encodeURIComponent(activeProject.stageId)}/${sec.key}`
      commands.push({
        id: `sec-${sec.key}`,
        title: sec.title,
        subtitle: `${activeProject.name} · ${activeProject.stageName}`,
        group: '当前项目',
        keywords: [
          ...sec.keywords,
          activeProject.name,
          activeProject.code,
          activeProject.stageName,
        ].filter(Boolean),
        route,
      })
    }
  }

  for (const ws of visibleWorkspaceCommands) {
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

  return {
    title,
    context,
    commands: commands.slice(0, 60),
  }
}

export function usePmWorkspaceSync(params: {
  connected: boolean
  businessAuthenticated: boolean
  client: WorkspaceClient | null
}): void {
  const { connected, businessAuthenticated, client } = params

  useEffect(() => {
    if (!businessAuthenticated && !connected) return
    return subscribeWorkspaceSync({
      client,
      topics: ['files.node.changed', 'pm.project.changed', 'pm.task.changed'],
      focusStaleMs: 20_000,
      onRevalidate: (reason, event) => {
        if (reason === 'sync' && event?.topic === 'files.node.changed') {
          useEnterpriseArchiving.getState().invalidateAttachmentsCache()
          return
        }
        if (event?.topic === 'files.node.changed') {
          useEnterpriseArchiving.getState().invalidateAttachmentsCache()
        }
        const prod = useProduction.getState() as {
          loadServerProjects?: () => Promise<void>
        }
        if (typeof prod.loadServerProjects === 'function') {
          void prod.loadServerProjects().catch(() => {})
        }
        const archiving = useEnterpriseArchiving.getState()
        if (archiving.mode === 'enterprise') {
          void archiving.loadProjects().catch(() => {})
        }
      },
    })
  }, [businessAuthenticated, client, connected])
}
