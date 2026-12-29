import { Link, useMatch } from 'react-router-dom'
import {
  BriefcaseBusiness,
  ChartNoAxesCombined,
  ClipboardCheck,
  ClipboardList,
  Clock3,
  DollarSign,
  FileText,
  FolderKanban,
  Layers3,
  LayoutDashboard,
  ListTree,
  Map,
  MapPin,
  PackageCheck,
  Users,
  UsersRound,
  Workflow,
} from '@swhi/system-ui/icons'
import type { LucideIcon } from '@swhi/system-ui/icons'
import { AppShellNavItem } from '@swhi/system-ui'
import { preloadRoute } from './preload'

export const HOSTED_GLOBAL_PATHS = new Set([
  '/workbench',
  '/projects',
  '/collab',
  '/applications',
  '/map',
])

export const HOSTED_PROJECT_KEYS = new Set([
  'overview',
  'team',
  'planning',
  'execution',
  'collaboration',
  'map',
])

export const globalNav: [string, string, LucideIcon][] = [
  ['/workbench', '我的工作台', LayoutDashboard],
  ['/projects', '全部项目', FolderKanban],
  ['/collab', '协同设计流程', Workflow],
  ['/applications', '立项申请', ClipboardList],
  ['/hours', '个人工时', Clock3],
  ['/hours-review', '工时核对与审批', ClipboardCheck],
  ['/resources', '资源与负荷', Users],
  ['/map', '项目一张图', Map],
]

export const projectNav: [string, string, LucideIcon][] = [
  ['overview', '项目概况', ChartNoAxesCombined],
  ['team', '项目团队', Users],
  ['planning', '项目策划', ClipboardList],
  ['materials', '来源材料', Layers3],
  ['progress', '进度与变更', Workflow],
  ['tasks', '任务分解与派工', ListTree],
  ['execution', '任务办理', ClipboardCheck],
  ['collaboration', '跨专业协同', UsersRound],
  ['field-service', '现场服务', MapPin],
  ['commercial', '产值成本分析', DollarSign],
  ['outsourcing', '分包与外协', BriefcaseBusiness],
  ['closeout', '成果交付与项目收尾', PackageCheck],
  ['forms', '标准表单', FileText],
  ['map', '项目空间地图', Map],
]

export const projectNavGroups: { key: string; label: string; items: typeof projectNav }[] = [
  { key: 'planning', label: '策划与组织', items: projectNav.slice(0, 5) },
  { key: 'tasks', label: '任务与协同', items: projectNav.slice(5, 9) },
  { key: 'delivery', label: '经营与交付', items: projectNav.slice(9, 12) },
  { key: 'resources', label: '资料与空间', items: projectNav.slice(12) },
]

export function RouterNavItem({
  to,
  label,
  icon: Icon,
  collapsed,
  count,
  onNavigate,
  end,
  sectionCurrent,
  indicatorGroup,
  pending = false,
  suppressIndicator = false,
  onNavigateStart,
}: {
  to: string
  label: string
  icon: LucideIcon
  collapsed?: boolean
  count?: number
  onNavigate?: () => void
  end?: boolean
  sectionCurrent?: boolean
  indicatorGroup?: string
  pending?: boolean
  suppressIndicator?: boolean
  onNavigateStart?: (to: string) => void
}) {
  const match = useMatch({ path: to.split('?')[0], end: end ?? false })
  const current = match ? 'page' : sectionCurrent ? 'location' : undefined
  const active = pending || (Boolean(current) && !suppressIndicator)

  return (
    <AppShellNavItem
      asChild
      icon={<Icon size={17} aria-hidden="true" />}
      label={label}
      active={active}
      collapsed={collapsed}
      count={count}
      ariaCurrent={current}
      busy={pending}
      indicatorGroup={indicatorGroup}
    >
      <Link
        to={to}
        onClick={() => {
          preloadRoute(to)
          onNavigateStart?.(to)
          onNavigate?.()
        }}
        onPointerEnter={() => preloadRoute(to)}
        onFocus={() => preloadRoute(to)}
      />
    </AppShellNavItem>
  )
}
