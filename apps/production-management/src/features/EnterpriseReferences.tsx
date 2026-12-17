import { useEffect, useState } from 'react'
import { AnimatedDisclosure, AppPage, Button, Input, Panel, SelectControl } from '@swhi/system-ui'
import { Link } from 'react-router-dom'
import { enterpriseApi, classifyEnterpriseApiError } from '@/integration/enterprise-api'
import { fetchServerWorkbenchSummary } from '@/integration/production-api'
import { createRuoYiCondition } from '@swhi/api-client/legacy'
import { EnterpriseRegister } from './EnterpriseRegister'

type Load<T> = { key: string; value?: T; error?: string }
function useQuery<T>(key: string, load: () => Promise<T>) {
  const [result, setResult] = useState<Load<T>>()
  const [attempt, retry] = useState(0)
  useEffect(() => {
    if (!key) return
    let active = true
    setResult(undefined)
    load().then(
      (value) => {
        if (active) setResult({ key, value })
      },
      (e) => {
        if (active) setResult({ key, error: classifyEnterpriseApiError(e).message })
      },
    )
    return () => {
      active = false
    }
  }, [key, attempt])
  const state = result?.key === key ? result : undefined
  const status = !key ? null : state?.error ? (
    <p role="alert">
      {state.error}{' '}
      <Button size="sm" variant="outline" onClick={() => retry((n) => n + 1)}>
        重试
      </Button>
    </p>
  ) : !state ? (
    <p role="status">加载中…</p>
  ) : null
  return { value: state?.value, status }
}

export function WorkbenchSummary() {
  const { value, status } = useQuery('production-summary', fetchServerWorkbenchSummary)
  const [config, input] = useState('')
  const [request, submit] = useState('')
  const diagnostic = useQuery(request, async () => {
    if (request === 'hello') {
      await enterpriseApi.pm.hello.get()
      return '企业项目服务连接正常'
    }
    const configName = request.slice(7)
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(configName)) throw new Error('请输入有效的页面配置名称')
    const data = await enterpriseApi.pm.v1.configByConfigName({ configName })
    return data == null ? '未配置' : '已加载配置 ' + configName
  })
  return (
    <Panel className="space-y-2 p-3">
      <h2 className="font-semibold">生产服务工作摘要</h2>
      <p className="text-xs text-muted-foreground">来自 Production API，单独统计，不与企业项目日历合计。</p>
      {status}
      {value && (
        <>
          <div className="flex flex-wrap gap-4">
            <span>进行中项目 {value.counts.activeProjects}</span>
            <span>未完成任务 {value.counts.openTasks}</span>
            <span>逾期 {value.counts.overdueTasks}</span>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <strong>待处理任务</strong>
              {!value.pendingTasks.length && <p>暂无待办</p>}
              {value.pendingTasks.map((t) => (
                <p key={t.id}>{[t.project_name, t.title, t.state, t.due_date].filter(Boolean).join(' · ')}</p>
              ))}
            </div>
            <div>
              <strong>近期里程碑</strong>
              {!value.upcomingMilestones.length && <p>暂无近期里程碑</p>}
              {value.upcomingMilestones.map((m) => (
                <p key={m.id}>{[m.project_name, m.title, m.target_date].join(' · ')}</p>
              ))}
            </div>
          </div>
        </>
      )}
      <AnimatedDisclosure summary="企业服务检查">
        <div className="flex flex-wrap gap-2 py-2">
          <Button size="sm" variant="outline" onClick={() => submit('hello')}>
            验证会话
          </Button>
          <Input
            aria-label="页面配置名称"
            className="max-w-xs"
            placeholder="页面配置名称"
            value={config}
            onChange={(e) => input(e.target.value)}
          />
          <Button
            size="sm"
            variant="outline"
            disabled={!config.trim()}
            onClick={() => submit('config:' + config.trim())}
          >
            检查页面配置
          </Button>
        </div>
        {diagnostic.status}
        {diagnostic.value}
      </AnimatedDisclosure>
    </Panel>
  )
}

function Staff({ onSelect }: { onSelect: (id: string) => void }) {
  const [dept, change] = useState('')
  const [page, setPage] = useState(1)
  const { system } = enterpriseApi
  const departments = useQuery('departments', () =>
    system.dept.list({ dept: { deptName: '', orderNum: 0 }, pageQuery: { pageNum: 1, pageSize: 200 } }),
  )
  const staff = useQuery(JSON.stringify([dept, page]), async () => {
    if (dept) {
      const all = await system.user.getUserListByDeptId({ deptId: dept })
      return { rows: all.slice((page - 1) * 20, page * 20), total: all.length }
    }
    return system.user.list({
      user: { nickName: '', phonenumber: '', userName: '' },
      pageQuery: { pageNum: page, pageSize: 20 },
    })
  })
  return (
    <Panel className="space-y-2 p-3">
      <h2 className="font-semibold">部门与人员</h2>
      {departments.status}
      <SelectControl
        width="full"
        label="部门"
        value={dept}
        onChange={(id) => {
          change(id)
          setPage(1)
          onSelect('')
        }}
        options={[
          { label: '全部部门', value: '' },
          ...(departments.value?.rows ?? []).flatMap((d) =>
            d.deptId ? [{ value: d.deptId, label: d.deptName || d.deptId }] : [],
          ),
        ]}
      />
      {staff.status}
      <div className="max-h-60 overflow-auto">
        {staff.value?.rows.map((u) => (
          <div key={u.userId} className="flex items-center justify-between border-t py-1">
            <span>{[u.nickName || u.userName, u.deptName].filter(Boolean).join(' · ')}</span>
            <Button size="sm" variant="ghost" disabled={!u.userId} onClick={() => onSelect(u.userId!)}>
              查看分工
            </Button>
          </div>
        ))}
      </div>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
          上一页
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={!staff.value || page * 20 >= staff.value.total}
          onClick={() => setPage(page + 1)}
        >
          下一页
        </Button>
      </div>
    </Panel>
  )
}

function Assignments({ projectId, userId }: { projectId: string; userId: string }) {
  const pm = enterpriseApi.pm
  const scope = { pmProjectId: projectId }
  const team = useQuery('team', () => pm.projectSpecialty.current(scope))
  const dictionary = useQuery('specialties', () => pm.specialty.list())
  const roles = useQuery('candidates', () => pm.projectRoleCandidate.list(scope))
  const plan = useQuery('plan', () => pm.planNode.taskGantt(scope))
  const adjustments = useQuery('adjustments', () =>
    pm.timeAdjustment.page({
      conditions: [createRuoYiCondition('pmProjectId', 'eq', projectId)],
      pageNum: 1,
      pageSize: 20,
    }),
  )
  const [specialty, filter] = useState('')
  const [task, choose] = useState('')
  const detail = useQuery(task, () =>
    pm.planNode.details({ conditions: [createRuoYiCondition('id', 'eq', task)] }),
  )
  const stages = plan.value?.flatMap((n) =>
    (n.stages ?? [])
      .filter((s) => !userId || s.assigneeUserId === userId)
      .map((s) => ({ ...s, nodeName: n.nodeName, nodeId: n.id })),
  )
  const people = roles.value?.filter(
    (person) =>
      (!person.pmProjectId || person.pmProjectId === projectId) &&
      (!userId || person.userId === userId) &&
      (!specialty || person.specialtyValue === specialty),
  )
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Panel className="space-y-2 p-3">
        <h2 className="font-semibold">专业与岗位</h2>
        {team.status}
        {dictionary.status}
        {roles.status}
        <SelectControl
          width="full"
          label="专业"
          value={specialty}
          onChange={filter}
          options={[
            { value: '', label: '全部专业' },
            ...(dictionary.value ?? []).flatMap((item) =>
              item.dictValue ? [{ value: item.dictValue, label: item.dictLabel || item.dictValue }] : [],
            ),
          ]}
        />
        {team.value?.specialties
          ?.filter(
            (s) => (!specialty || s.specialtyValue === specialty) && (!userId || s.leadUserId === userId),
          )
          .map((s) => (
            <p key={s.id}>
              {s.specialtyLabel || s.specialtyValue} · 负责人 {s.leadUserName || s.leadUserId}
            </p>
          ))}
        {people?.map((person) => (
          <p key={person.id}>
            {person.specialtyLabel || person.specialtyValue} · {person.roleType}候选人 ·{' '}
            {person.userName || person.userId}
          </p>
        ))}
      </Panel>
      <Panel className="space-y-2 p-3">
        <h2 className="font-semibold">已分配的任务阶段 {stages?.length}</h2>
        {plan.status}
        {stages?.map((s, i) => (
          <div key={s.id ?? i} className="border-t py-2">
            <Button size="sm" variant="ghost" disabled={!s.nodeId} onClick={() => choose(s.nodeId!)}>
              {s.nodeName}
            </Button>
            <p>
              {[s.stageType, s.assigneeUserName, s.plannedStartDate, s.plannedEndDate, s.stageStatus]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
        ))}
        {detail.status}
        {detail.value && detail.value.id === task && detail.value.pmProjectId === projectId && (
          <p>
            {detail.value.nodeName} · {detail.value.workContent || '未填写工作内容'}
          </p>
        )}
      </Panel>
      <Panel className="space-y-2 p-3">
        <h2 className="font-semibold">项目时间调整（前 20 条）</h2>
        {adjustments.status}
        {adjustments.value?.rows
          .filter((r) => r.pmProjectId === projectId)
          .map((r) => (
            <p key={r.id}>
              {[r.nodeName, r.proposedStartDate, r.proposedEndDate, r.reason].filter(Boolean).join(' · ')}
            </p>
          ))}
      </Panel>
    </div>
  )
}

export function EnterpriseReferences({
  kind,
}: {
  kind: 'applications' | 'resources' | 'hours' | 'hours-review'
}) {
  const [selected, select] = useState('')
  const [person, choose] = useState('')
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [filter, apply] = useState('')
  const projects = useQuery(JSON.stringify([filter, page]), () =>
    enterpriseApi.pm.project.page({
      pageNum: page,
      pageSize: 20,
      conditions: filter ? [createRuoYiCondition('projectName', 'like', filter)] : [],
    }),
  )
  const me = useQuery(kind === 'hours' ? 'me' : '', () => enterpriseApi.system.user.getInfo())
  const project = projects.value?.rows.find((item) => item.id === selected)
  const title = {
    applications: '立项申请',
    resources: '资源与负荷',
    hours: '个人工时',
    'hours-review': '工时核对与审批',
  }[kind]
  const note = {
    applications: '可查看工程和项目的业务工作流。尚未确认立项申请、合同关联及审批接口，不能在此提交立项。',
    resources: '按实际任务阶段查看计划安排，缺少产能和实际工时数据，暂不计算负荷率。',
    hours: '可核对个人任务安排。未提供工时填报接口，计划日期不计作实际工时。',
    'hours-review': '可核对人员、项目及任务分工。未提供工时审批接口，暂不能审批。',
  }[kind]
  return (
    <AppPage layout="viewport">
      <div className="min-h-0 flex-1 space-y-3 overflow-auto p-3">
        <h1 className="text-lg font-semibold">{title}</h1>
        <p>{note}</p>
        {kind === 'applications' && (
          <Link className="underline" to="/projects?tab=archiving">
            工程与项目建档
          </Link>
        )}
        {kind === 'hours' && (
          <>
            {me.status}
            <p>{me.value?.user?.nickName || me.value?.user?.userName}</p>
          </>
        )}
        {(kind === 'resources' || kind === 'hours-review') && <Staff onSelect={choose} />}
        {person && (
          <Button variant="outline" size="sm" onClick={() => choose('')}>
            取消人员筛选（{person}）
          </Button>
        )}
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            apply(search.trim())
            setPage(1)
            select('')
          }}
        >
          <Input
            aria-label="查询项目"
            placeholder="项目名称"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Button type="submit">搜索</Button>
        </form>
        {projects.status}
        <SelectControl
          label="项目"
          width="full"
          value={selected}
          onChange={select}
          options={[
            { value: '', label: '选择项目' },
            ...(projects.value?.rows ?? []).flatMap((p) =>
              p.id
                ? [{ value: p.id, label: [p.projectCode, p.projectName].filter(Boolean).join(' · ') || p.id }]
                : [],
            ),
          ]}
        />
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={page <= 1}
            onClick={() => {
              select('')
              setPage(page - 1)
            }}
          >
            上一页
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!projects.value || page * 20 >= projects.value.total}
            onClick={() => {
              select('')
              setPage(page + 1)
            }}
          >
            下一页
          </Button>
        </div>
        {project?.id &&
          (kind === 'applications' ? (
            <EnterpriseRegister
              key={selected}
              kind="project"
              projectId={selected}
              engineeringId={project.engineeringId}
            />
          ) : (
            (kind !== 'hours' || me.value?.user?.userId) && (
              <Assignments
                key={selected + ':' + person}
                projectId={selected}
                userId={kind === 'hours' ? me.value!.user!.userId! : person}
              />
            )
          ))}
      </div>
    </AppPage>
  )
}
