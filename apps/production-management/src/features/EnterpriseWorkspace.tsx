import { useEffect, useState } from 'react'
import { Link, useLocation, useOutletContext, useParams, useSearchParams } from 'react-router-dom'
import { AppPage, Button, Input, Panel } from '@swhi/system-ui'
import { createRuoYiCondition } from '@swhi/api-client/legacy/enterprise-pm'
import type { EnterpriseScope } from '@/app/enterprise-scope'
import { enterpriseApi, classifyEnterpriseApiError } from '@/integration/enterprise-api'
import { mapProjectVoToRecord, type ProjectArchiveRecord } from '@/services/enterprise-archiving'
import { ProjectSection, type MainSection } from './EnterpriseProjectDetails'
import { EnterpriseArchivingPanel } from './EnterpriseArchivingPanel'
import { EnterpriseRegister } from './EnterpriseRegister'
import { moduleRegisters, registers, type Register } from '@/services/enterprise-registers'
import { WorkbenchSummary } from './EnterpriseReferences'

function EnterpriseSummary({
  kind,
  onProject,
}: {
  kind: 'workbench' | 'map'
  onProject: (id: string) => void
}) {
  const [events, setEvents] = useState<Awaited<ReturnType<typeof enterpriseApi.pm.workbench.calendar>>>()
  const [map, setMap] = useState<Awaited<ReturnType<typeof enterpriseApi.pm.map.projects>>>()
  const [error, setError] = useState('')
  const [revision, reload] = useState(0)
  useEffect(() => {
    let active = true
    const pm = enterpriseApi.pm
    const request =
      kind === 'workbench'
        ? pm.workbench.calendar({}).then((items) => {
            if (active) setEvents(items)
          })
        : pm.map.projects({}).then((points) => {
            if (active) setMap(points)
          })
    request.catch((reason) => {
      if (active) setError(classifyEnterpriseApiError(reason).message)
    })
    return () => {
      active = false
    }
  }, [kind, revision])
  if (error)
    return (
      <p role="alert">
        {error}
        <Button
          onClick={() => {
            setError('')
            reload((n) => n + 1)
          }}
        >
          重试
        </Button>
      </p>
    )
  return (
    <Panel className="max-h-80 space-y-2 overflow-auto p-3">
      <h2 className="font-semibold">{kind === 'map' ? '项目点位' : '工作日历'}</h2>
      {!events && !map && <p role="status">正在加载…</p>}
      {events?.length === 0 && <p>暂无日历事项</p>}
      {events?.map((item, i) => (
        <div key={i} className="flex items-center justify-between border-t py-2">
          <div>
            <strong>{item.title}</strong>
            <p>
              {[item.startTime, item.endTime, item.projectName, item.location, item.handleStatus]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          {item.pmProjectId && (
            <Button variant="outline" onClick={() => onProject(item.pmProjectId!)}>
              查看项目日历
            </Button>
          )}
        </div>
      ))}
      {map && (
        <p>
          已定位 {map.locatedCount ?? '—'} 个，未定位 {map.unlocatedCount ?? '—'} 个
        </p>
      )}
      {map?.projects?.map((item) => (
        <div key={item.projectId} className="flex items-center justify-between border-t py-2">
          <div>
            <strong>{item.projectName}</strong>
            <p>
              {item.location} ·{' '}
              {item.located && item.longitude != null && item.latitude != null
                ? [item.longitude, item.latitude].join(', ')
                : item.locationHint || '未定位'}
            </p>
          </div>
          {item.projectId && (
            <Button variant="outline" onClick={() => onProject(item.projectId!)}>
              地图详情
            </Button>
          )}
        </div>
      ))}
    </Panel>
  )
}

export const projectModules: Record<string, readonly [string, ...MainSection[]]> = {
  overview: ['项目概况', '项目团队', '工作日历', '资料总览'],
  team: ['项目团队', '项目团队', '任命历史', '角色候选人', '专业字典'],
  planning: ['项目策划', '策划树', '策划节点', '甘特计划', '时间调整'],
  materials: ['来源材料', '来源目录', '来源材料', '资料总览'],
  progress: ['进度与变更', '甘特计划', '时间调整'],
  tasks: ['任务分解与派工', '甘特计划', '策划节点'],
  execution: ['任务办理', '甘特计划'],
  collaboration: ['跨专业协同', '提资记录', '收资记录', '提资工作包', '收资工作包'],
  'field-service': ['现场服务', '策划树'],
  closeout: ['成果交付与项目收尾', '待处理成果', '成果归档'],
  map: ['项目空间地图', '项目地图', '项目点位'],
}

function ModuleBody({
  moduleKey,
  engineeringId,
  projectId,
  config,
  taskId,
}: {
  projectId: string
  config: readonly [string, ...MainSection[]]
  taskId?: string
  moduleKey?: string
  engineeringId?: string
}) {
  const [title, ...items] = config
  const [section, choose] = useState(items[0]!)
  const [page, change] = useState(1)
  const [revision, reload] = useState(0)
  const [register, setRegister] = useState<Register>()
  const available = moduleKey && !taskId ? (moduleRegisters[moduleKey] ?? []) : []
  return (
    <>
      <h1 className="text-lg font-semibold">{title}</h1>
      <div className="flex flex-wrap gap-2">
        {items.map((item) => (
          <Button
            key={item}
            type="button"
            size="sm"
            aria-pressed={!register && item === section}
            variant={!register && item === section ? 'default' : 'outline'}
            onClick={() => {
              setRegister(undefined)
              choose(item)
              change(1)
            }}
          >
            {item}
          </Button>
        ))}
        {available.map((key) => (
          <Button
            type="button"
            size="sm"
            key={key}
            variant={register === key ? 'default' : 'outline'}
            aria-pressed={register === key}
            onClick={() => setRegister(key)}
          >
            {registers[key]}台账
          </Button>
        ))}
        <Button type="button" size="sm" variant="ghost" onClick={() => reload((v) => v + 1)}>
          刷新
        </Button>
      </div>
      {register ? (
        <EnterpriseRegister
          key={register + revision}
          kind={register}
          projectId={projectId}
          engineeringId={engineeringId}
        />
      ) : (
        <ProjectSection
          key={[projectId, section, page, revision, taskId].join('/')}
          section={section}
          projectId={projectId}
          pageTitle={title}
          page={page}
          change={change}
          refresh={() => reload((v) => v + 1)}
          taskId={taskId}
        />
      )}
    </>
  )
}

export function EnterpriseProjectPage() {
  const scope = useOutletContext<EnterpriseScope | undefined>()
  const { projectId, stageId } = useParams()
  const parts = useLocation().pathname.split('/').filter(Boolean)
  const module = parts[4] ?? 'overview'
  const taskId = module === 'tasks' ? parts[5] : undefined
  const config = projectModules[taskId ? 'execution' : module]
  const view = scope?.view
  if (!scope) return <p role="status">正在核实企业项目…</p>
  if (
    !view ||
    view.project.id !== projectId ||
    view.stage.id !== stageId ||
    !config ||
    !Object.hasOwn(projectModules, module)
  )
    return (
      <Panel className="p-4">
        <p role="alert">{scope.error || '此业务暂无已确认的企业接口。'}</p>
        <Link to="/projects">返回项目列表</Link>
      </Panel>
    )
  const p = view.project
  return (
    <AppPage layout="viewport">
      <div className="min-h-0 flex-1 space-y-4 overflow-auto p-4">
        <div className="text-sm">
          {p.code} · {p.name}
        </div>
        {module === 'overview' && (
          <Panel className="p-4">
            <p>建设单位　{p.owner || '未提供'}</p>
            <p>工程地点　{p.location || '未提供'}</p>
            <p>
              计划起止　{view.stage.start || '未提供'} 至 {view.stage.end || '未提供'}
            </p>
          </Panel>
        )}
        <ModuleBody
          key={projectId + ':' + module + ':' + taskId}
          projectId={projectId}
          moduleKey={taskId ? 'execution' : module}
          engineeringId={p.engineeringId}
          config={config}
          taskId={taskId}
        />
      </div>
    </AppPage>
  )
}

type RootPage = 'projects' | 'workbench' | 'map'
export function EnterpriseDirectory({ kind }: { kind: RootPage }) {
  const [params, setParams] = useSearchParams()
  const archive = kind === 'projects' && params.get('tab') === 'archiving'
  const register =
    kind === 'projects' && (params.get('tab') === 'engineering' || params.get('tab') === 'project')
      ? (params.get('tab') as 'engineering' | 'project')
      : undefined
  const [search, setSearch] = useState('')
  const [filter, apply] = useState('')
  const [page, setPage] = useState(1)
  const [refresh, retry] = useState(0)
  const [result, setResult] = useState<{ rows: ProjectArchiveRecord[]; total: number }>()
  const [error, setError] = useState('')
  const [selected, select] = useState('')
  const [linked, setLinked] = useState<ProjectArchiveRecord>()
  const [linkedError, setLinkedError] = useState('')
  useEffect(() => {
    if (archive || register) return
    let active = true
    setResult(undefined)
    setError('')
    select('')
    enterpriseApi.pm.project
      .page({
        pageNum: page,
        pageSize: 15,
        conditions: filter ? [createRuoYiCondition('projectName', 'like', filter)] : [],
      })
      .then((data) => {
        if (!active) return
        const rows = data.rows.map(mapProjectVoToRecord)
        if (rows.some((row) => !row.id)) throw new Error('项目缺少编号，无法进入项目空间。')
        setResult({ rows, total: data.total })
      })
      .catch((reason) => {
        if (active) setError(classifyEnterpriseApiError(reason).message)
      })
    return () => {
      active = false
    }
  }, [page, filter, refresh, archive, kind, register])
  const target = params.get('projectId')
  const current = target
    ? linked?.id === target
      ? linked
      : undefined
    : result?.rows.find((row) => row.id === selected)
  useEffect(() => {
    setLinked(undefined)
    setLinkedError('')
    if (kind === 'projects' || !target) return
    let active = true
    enterpriseApi.pm.project
      .details({ conditions: [createRuoYiCondition('id', 'eq', target)] })
      .then((vo) => {
        if (!active) return
        if (!vo) throw new Error('项目不存在')
        const record = mapProjectVoToRecord(vo)
        if (record.id !== target) throw new Error('项目编号不一致')
        setLinked(record)
      })
      .catch((reason) => {
        if (active) setLinkedError(classifyEnterpriseApiError(reason).message)
      })
    return () => {
      active = false
    }
  }, [kind, target])
  return (
    <AppPage layout="viewport">
      <div className="flex items-center justify-between gap-2 p-3">
        <h1 className="text-lg font-semibold">
          {{ projects: '工程与项目', workbench: '工作台', map: '项目一张图' }[kind]}
        </h1>
        {kind === 'projects' && (
          <div className="flex flex-wrap gap-2">
            <Button variant={!archive && !register ? 'default' : 'outline'} onClick={() => setParams({})}>
              项目列表
            </Button>
            <Button variant={archive ? 'default' : 'outline'} onClick={() => setParams({ tab: 'archiving' })}>
              工程与项目建档
            </Button>
            {(['engineering', 'project'] as const).map((key) => (
              <Button
                key={key}
                variant={register === key ? 'default' : 'outline'}
                onClick={() => setParams({ tab: key })}
              >
                {registers[key]}台账
              </Button>
            ))}
          </div>
        )}
      </div>
      {register ? (
        <div className="min-h-0 flex-1 overflow-auto p-3">
          <EnterpriseRegister key={register} kind={register} />
        </div>
      ) : archive ? (
        <EnterpriseArchivingPanel />
      ) : (
        <div className="min-h-0 flex-1 space-y-3 overflow-auto p-3">
          {kind !== 'projects' && target && !current ? (
            <>
              <Button onClick={() => setParams({})}>返回</Button>
              <p>{linkedError || '正在核实项目…'}</p>
            </>
          ) : current ? (
            <>
              <Button
                variant="outline"
                onClick={() => {
                  select('')
                  setParams({})
                }}
              >
                切换项目
              </Button>
              <p>{current.projectName}</p>
              <ModuleBody
                key={current.id}
                projectId={current.id}
                config={
                  kind === 'workbench'
                    ? ['工作台', '工作日历', '会议']
                    : ['项目一张图', '项目点位', '项目地图', '底图配置']
                }
              />
            </>
          ) : (
            <>
              {kind === 'workbench' && <WorkbenchSummary />}
              {kind !== 'projects' && (
                <EnterpriseSummary kind={kind} onProject={(projectId) => setParams({ projectId })} />
              )}
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault()
                  setPage(1)
                  apply(search.trim())
                  retry((n) => n + 1)
                }}
              >
                <Input
                  aria-label="项目名称"
                  placeholder="按项目名称查询"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <Button type="submit">查询</Button>
              </form>
              {error ? (
                <p role="alert">{error}</p>
              ) : !result ? (
                <p role="status">正在加载企业项目…</p>
              ) : (
                <>
                  <p>
                    {kind === 'projects'
                      ? '选择项目进入项目空间'
                      : kind === 'map'
                        ? '选择项目查看点位'
                        : '选择项目查看日历与会议'}{' '}
                    · 共 {result.total} 个项目
                  </p>
                  {result.rows.map((row) => (
                    <Panel key={row.id} className="flex items-center justify-between gap-2 p-3">
                      <div>
                        <strong>{row.projectName}</strong>
                        <p>
                          {[row.projectCode, row.engineeringName, row.constructionStage, row.chiefUserName]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>
                      {kind === 'projects' ? (
                        <Button asChild variant="outline">
                          <Link
                            to={
                              '/projects/' +
                              encodeURIComponent(row.id) +
                              '/stages/' +
                              encodeURIComponent(row.id + '-stage-current') +
                              '/overview'
                            }
                          >
                            进入项目
                          </Link>
                        </Button>
                      ) : (
                        <Button variant="outline" onClick={() => select(row.id)}>
                          {kind === 'map' ? '查看点位' : '日历与会议'}
                        </Button>
                      )}
                    </Panel>
                  ))}
                  <div className="flex items-center gap-2">
                    <Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                      上一页
                    </Button>
                    第 {page} 页
                    <Button
                      variant="outline"
                      disabled={page * 15 >= result.total}
                      onClick={() => setPage(page + 1)}
                    >
                      下一页
                    </Button>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      )}
    </AppPage>
  )
}
