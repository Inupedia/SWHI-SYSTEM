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

export type ProjectNavGroupKey = 'planning' | 'tasks' | 'delivery' | 'resources'

export interface ProjectNavEntry {
  key: string
  label: string
  icon: LucideIcon
  group: ProjectNavGroupKey
}

const PROJECT_NAV_GROUP_DEFINITIONS: readonly { key: ProjectNavGroupKey; label: string }[] = [
  { key: 'planning', label: '策划与组织' },
  { key: 'tasks', label: '任务与协同' },
  { key: 'delivery', label: '经营与交付' },
  { key: 'resources', label: '资料与空间' },
]

export const PROJECT_NAV_ENTRIES: readonly ProjectNavEntry[] = [
  { key: 'overview', label: '项目概况', icon: ChartNoAxesCombined, group: 'planning' },
  { key: 'team', label: '项目团队', icon: Users, group: 'planning' },
  { key: 'planning', label: '项目策划', icon: ClipboardList, group: 'planning' },
  { key: 'materials', label: '来源材料', icon: Layers3, group: 'planning' },
  { key: 'progress', label: '进度与变更', icon: Workflow, group: 'planning' },
  { key: 'tasks', label: '任务分解与派工', icon: ListTree, group: 'tasks' },
  { key: 'execution', label: '任务办理', icon: ClipboardCheck, group: 'tasks' },
  { key: 'collaboration', label: '跨专业协同', icon: UsersRound, group: 'tasks' },
  { key: 'field-service', label: '现场服务', icon: MapPin, group: 'tasks' },
  { key: 'commercial', label: '产值成本分析', icon: DollarSign, group: 'delivery' },
  { key: 'outsourcing', label: '分包与外协', icon: BriefcaseBusiness, group: 'delivery' },
  { key: 'closeout', label: '成果交付与项目收尾', icon: PackageCheck, group: 'delivery' },
  { key: 'forms', label: '标准表单', icon: FileText, group: 'resources' },
  { key: 'map', label: '项目空间地图', icon: Map, group: 'resources' },
]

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

export const projectNav: [string, string, LucideIcon][] = PROJECT_NAV_ENTRIES.map(
  ({ key, label, icon }) => [key, label, icon],
)

export const projectNavGroups: { key: ProjectNavGroupKey; label: string; items: typeof projectNav }[] =
  PROJECT_NAV_GROUP_DEFINITIONS.map(({ key, label }) => ({
    key,
    label,
    items: PROJECT_NAV_ENTRIES.filter((entry) => entry.group === key).map(
      (entry): [string, string, LucideIcon] => [entry.key, entry.label, entry.icon],
    ),
  }))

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
