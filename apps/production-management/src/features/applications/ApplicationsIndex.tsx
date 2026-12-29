import {
  AppPage,
  Button,
  ContentSurface,
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
  PageHeader,
  PageToolbar,
  ScrollArea,
  SearchInput,
  SelectControl,
  ToneBadge,
  ToolbarGroup,
} from '@swhi/system-ui'
import {
  Empty,
  Failure,
  Loading,
  ProjectPhase,
  RecordMotionItem,
  Status,
  onTableViewportKeyDown,
} from '@swhi/system-ui/patterns'
import { useEffect } from 'react'
import { AnimatePresence } from '@swhi/system-ui/motion'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { ChevronRight, FilePlus2 } from '@swhi/system-ui/icons'
import { useProduction } from '@/stores/production'
import { useProjectSetup } from '@/stores/project-setup'
import type { ApplicationStatus } from '@/types/domain'
import { CONSTRUCTION_STAGES } from '@/types/dictionaries'

const applicationStatuses: ApplicationStatus[] = ['草稿', '待审批', '退回', '待建档', '已建档']

export function Applications() {
  const { data: appData, loading, error, load } = useProjectSetup()
  const people = useProduction((state) => state.data?.people ?? [])
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const projectFilter = params.get('projectId') ?? ''
  const search = params.get('q') ?? ''
  const requestedStatus = params.get('status') ?? ''
  const applicationStatusFilter = applicationStatuses.includes(requestedStatus as ApplicationStatus)
    ? requestedStatus as ApplicationStatus
    : ''
  const requestedStage = params.get('stage') ?? ''
  const stageFilter = CONSTRUCTION_STAGES.includes(requestedStage as (typeof CONSTRUCTION_STAGES)[number])
    ? requestedStage
    : ''
  const returnState = { from: location.pathname + location.search }

  function patchParams(mutate: (next: URLSearchParams) => void) {
    setParams((current) => {
      const next = new URLSearchParams(current)
      mutate(next)
      return next
    }, { replace: true })
  }

  function setSearch(value: string) {
    patchParams((next) => {
      if (value) next.set('q', value)
      else next.delete('q')
    })
  }

  function setApplicationStatusFilter(value: string) {
    patchParams((next) => {
      if (value) next.set('status', value)
      else next.delete('status')
    })
  }

  function setStageFilter(value: string) {
    patchParams((next) => {
      if (value) next.set('stage', value)
      else next.delete('stage')
    })
  }

  function clearFilters() {
    patchParams((next) => {
      next.delete('q')
      next.delete('status')
      next.delete('stage')
    })
  }

  useEffect(() => {
    if (!appData) void load()
  }, [appData, load])

  if (loading && !appData)
    return (
      <AppPage layout="viewport">
        <ContentSurface variant="card" className="p-4">
          <Loading />
        </ContentSurface>
      </AppPage>
    )
  if (error && !appData)
    return (
      <AppPage layout="viewport">
        <Empty fill title="立项申请加载失败" detail={error.message} action={<Button size="sm" variant="outline" onClick={() => void load()}>重试</Button>} />
        <Failure error={error} retry={() => void load()} />
      </AppPage>
    )

  const allApplications = appData?.applications ?? []
  const hasFilters = Boolean(applicationStatusFilter || stageFilter || search.trim())
  const keyword = search.trim().toLocaleLowerCase()
  const applications = allApplications
    .filter((application) => !projectFilter || application.projectId === projectFilter)
    .filter((application) => !applicationStatusFilter || application.status === applicationStatusFilter)
    .filter((application) => !stageFilter || application.stageName === stageFilter)
    .filter((application) => {
      if (!keyword) return true
      const applicant = people.find((person) => person.id === application.applicantId)?.name ?? ''
      return `${application.applicationNo} ${application.projectName} ${application.contractSnapshot} ${application.stageName} ${applicant}`
        .toLocaleLowerCase()
        .includes(keyword)
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))

  return (
    <AppPage layout="viewport">
      <PageHeader
        title="立项申请"
        meta={<ToneBadge tone="brand">{applications.length} 条申请</ToneBadge>}
        actions={
          <Button asChild>
            <Link to="/applications/new" state={returnState}>
              <FilePlus2 size={14} />
              新建申请
            </Link>
          </Button>
        }
      />

      <ContentSurface variant="card">
        <PageToolbar
          variant="attached"
          collapseBelow={980}
          search={
            <SearchInput
              id="application-search"
              aria-label="搜索申请"
              shortcut="/"
              placeholder="编号、项目、合同、申请人或建设阶段"
              value={search}
              onChange={setSearch}
            />
          }
          filters={
            <ToolbarGroup>
              <SelectControl
                label="申请状态"
                width="compact"
                value={applicationStatusFilter}
                onChange={(value) => setApplicationStatusFilter(value as ApplicationStatus | '')}
                options={[
                  { value: '', label: '全部状态' },
                  ...applicationStatuses.map((value) => ({ value, label: value })),
                ]}
              />
              <SelectControl
                label="建设阶段"
                width="compact"
                value={stageFilter}
                onChange={setStageFilter}
                options={[
                  { value: '', label: '全部阶段' },
                  ...CONSTRUCTION_STAGES.map((value) => ({ value, label: value })),
                ]}
              />
            </ToolbarGroup>
          }
          end={
            hasFilters ? (
              <Button variant="ghost" type="button" onClick={clearFilters}>
                清除筛选
              </Button>
            ) : undefined
          }
        />

        {applications.length ? (
          <ScrollArea className="min-h-0 flex-1" contentClassName="relative divide-y divide-border/80" viewportProps={{ role: 'list', tabIndex: 0, onKeyDown: onTableViewportKeyDown, 'aria-label': '立项申请列表' }}>
            <AnimatePresence initial={false} mode="popLayout">
            {applications.map((application) => (
              <RecordMotionItem key={application.id} role="listitem" animateLayout={applications.length <= 50}>
                <Item asChild size="sm" className="rounded-none px-4 py-3.5">
                  <Link to={`/applications/${application.id}`} state={returnState} className="app-press-row group/item hover:bg-surface-secondary/80">
                    <ItemContent className="min-w-0 gap-1">
                      <div className="flex min-w-0 items-start justify-between gap-3">
                        <div className="flex min-w-0 flex-wrap items-center gap-2">
                          <ItemTitle className="min-w-0 wrap-anywhere font-semibold">
                            {application.projectName.trim() || '未命名项目'}
                          </ItemTitle>
                          {application.stageName ? <ProjectPhase name={application.stageName} current /> : null}
                        </div>
                        <Status value={application.status} />
                      </div>
                      <ItemDescription className="truncate">{application.contractSnapshot}</ItemDescription>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-supporting text-muted-foreground">
                        <span className="font-mono">{application.applicationNo}</span>
                        <span>{application.projectType}{application.projectSubTypes?.length ? `（${application.projectSubTypes.join('、')}）` : ''}</span>
                        {application.engineeringGrade ? <span>{application.engineeringGrade}</span> : null}
                        {application.engineeringScale ? <span>{application.engineeringScale}</span> : null}
                        {application.constructionNature ? <span>{application.constructionNature}</span> : null}
                        <span>{people.find((person) => person.id === application.applicantId)?.name ?? '未知人员'}</span>
                        <span className="tabular">
                          {new Date(application.updatedAt).toLocaleDateString('zh-CN', { timeZone: 'Asia/Shanghai' })}
                        </span>
                      </div>
                    </ItemContent>
                    <ItemActions className="ml-auto self-center">
                      <ChevronRight size={16} className="text-muted-foreground transition-transform group-hover/item:translate-x-0.5" aria-hidden="true" />
                    </ItemActions>
                  </Link>
                </Item>
              </RecordMotionItem>
            ))}
            </AnimatePresence>
          </ScrollArea>
        ) : (
          <ScrollArea className="min-h-0 flex-1" contentClassName="p-4">
            <Empty fill
              title={hasFilters ? '没有符合条件的申请' : '暂无立项申请'}
              detail={hasFilters ? '可以清除搜索、状态或建设阶段筛选后再试。' : '点击右上角“新建申请”发起立项流程。'}
              action={hasFilters ? (
                <Button variant="outline" size="sm" onClick={clearFilters}>
                  清除筛选
                </Button>
              ) : undefined}
            />
          </ScrollArea>
        )}
      </ContentSurface>
    </AppPage>
  )
}
