import { useEffect } from 'react'
import { subscribeWorkspaceSync, type WorkspaceClient } from '@swhi/system-sdk'
import { useEnterpriseArchiving } from '@/stores/enterprise-archiving'
import { useProduction } from '@/stores/production'

export const WORKSPACE_COMMANDS: ReadonlyArray<{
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
