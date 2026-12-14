import { ScrollArea } from '@swhi/system-ui/ui/scroll-area'
import {
  onTableViewportKeyDown,
  TableViewport,
  WorkspaceSearch,
  WorkspaceToolbar,
} from '@swhi/system-ui/patterns/workspace'
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from '@swhi/system-ui/ui/item'
import { useEffect, useState, type FormEvent } from 'react'
import { AnimatePresence } from '@swhi/system-ui/motion'
import { RecordMotionItem } from '@swhi/system-ui/patterns/record-motion'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowRight, ChevronRight, FilePlus2 } from '@swhi/system-ui/icons'
import {
  BackLink,
  Empty,
  Failure,
  Loading,
  Notice,
  PageCanvas,
  PageHeader,
  PageLayout,
  Panel,
  SectionHeading,
  Select,
  SelectControl,
  Status,
  ToneBadge,
} from '@swhi/system-ui/patterns/patterns'
import { ApprovalTimeline, type ApprovalStepState } from '@swhi/system-ui/patterns/domain'
import { Button } from '@swhi/system-ui/ui/button'
import { FormField } from '@swhi/system-ui/patterns/form'
import { DatePicker } from '@swhi/system-ui/ui/date-picker'
import { Input } from '@swhi/system-ui/ui/input'
import { Label } from '@swhi/system-ui/ui/label'
import { Textarea } from '@swhi/system-ui/ui/textarea'
import { Checkbox } from '@swhi/system-ui/ui/checkbox'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@swhi/system-ui/ui/table'
import { cn } from '@swhi/system-ui/lib/cn'
import { notify, messageOf } from '@swhi/system-ui/lib/feedback'
import { useConfirm } from '@swhi/system-ui/patterns/confirm-context'
import { useProduction } from '@/stores/production'
import { useProjectSetup } from '@/stores/project-setup'
import type { ApplicationDraftInput } from '@/services/applications'
import type { ApplicationMaterialReference } from '@/services/applications'
import type { ApplicationStatus, ProjectApplication } from '@/types/domain'
import {
  CONSTRUCTION_NATURES,
  ENGINEERING_GRADES,
  ENGINEERING_SCALES,
  ENGINEERING_SUB_TYPES,
  ENGINEERING_TYPES,
  isGradeScaleOptionalType,
} from '@/types/dictionaries'

const fieldLabelClass = 'text-control font-medium text-foreground'
const requiredMark = (
  <b aria-hidden="true" className="ml-0.5 font-semibold text-danger">
    *
  </b>
)

function blankDraft(actorId: string, defaultContractId = ''): ApplicationDraftInput {
  return {
    contractId: defaultContractId,
    projectName: '',
    projectType: '水库工程',
    projectSubTypes: [],
    engineeringGrade: '待确定',
    engineeringScale: '待确定',
    constructionNature: '新建',
    stageName: '可行性研究',
    leadId: actorId,
    planStart: '',
    planEnd: '',
    basis: '',
    workContent: '',
    resources: '',
    technicalRequirements: '',
    timeRequirements: '',
    safetyPoints: '',
    otherMatters: '',
    distributionIds: [actorId],
    majorDecisionApplicable: null,
    majorDecisionReference: '',
    relatedMaterialIds: [],
  }
}
function currentRound(application: ProjectApplication) {
  return Math.max(0, ...application.submissionSnapshots.map((item) => item.round))
}

function snapshotMaterialReferences(content: string) {
  try {
    const snapshot = JSON.parse(content) as {
      relatedMaterialReferences?: {
        materialNo: string
        materialName: string
        files: { documentName: string; version: number }[]
      }[]
    }
    return (snapshot.relatedMaterialReferences ?? []).map((reference) => ({
      id: reference.materialNo,
      label: `${reference.materialNo} · ${reference.materialName}`,
      files: reference.files.map((file) => `${file.documentName} · V${file.version}`),
    }))
  } catch {
    return []
  }
}

function approvalStepState(state: ProjectApplication['approvalSteps'][number]['state']): ApprovalStepState {
  if (state === '已同意') return 'done'
  if (state === '已退回') return 'rejected'
  if (state === '待处理') return 'current'
  return 'pending'
}

function ApprovalHistory({ application, people }: { application: ProjectApplication; people: { id: string; name: string }[] }) {
  const rounds = [...new Set([
    ...application.submissionSnapshots.map((item) => item.round),
    ...application.approvalSteps.map((item) => item.round),
  ])].sort((a, b) => a - b)
  if (!rounds.length && !application.withdrawalHistory.length) return null
  return (
    <Panel className="overflow-hidden">
      <div className="border-b border-border p-4">
        <SectionHeading
          title="审批记录"
          actions={<ToneBadge tone="neutral">{rounds.length} 轮</ToneBadge>}
        />
      </div>
      <div className="divide-y divide-border">
        {rounds.map((round) => {
          const snapshot = application.submissionSnapshots.find((item) => item.round === round)
          const references = snapshot ? snapshotMaterialReferences(snapshot.content) : []
          const steps = application.approvalSteps
            .filter((step) => step.round === round)
            .sort((a, b) => a.order - b.order)
          return (
            <section className="space-y-2.5 p-4" key={`${application.id}-round-${round}`} aria-label={`第 ${round} 轮审批记录`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-control font-semibold text-foreground">第 {round} 轮</strong>
                <span className="text-supporting text-muted-foreground">
                  {snapshot ? new Date(snapshot.submittedAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }) : '提交快照待补录'}
                </span>
              </div>
              {references.length > 0 && (
                <ul className="space-y-1.5 rounded-xl bg-surface-secondary p-3">
                  {references.map((reference) => (
                    <li key={`${round}-${reference.id}`}>
                      <strong className="block text-control font-medium text-foreground">{reference.label}</strong>
                      <span className="mt-0.5 block text-supporting leading-relaxed text-muted-foreground">{reference.files.join('；')}</span>
                    </li>
                  ))}
                </ul>
              )}
              {steps.length > 0 && (
                <ApprovalTimeline
                  label={`第 ${round} 轮审批过程`}
                  steps={steps.map((step) => ({
                    id: step.id,
                    title: people.find((person) => person.id === step.approverId)?.name ?? '未知人员',
                    detail: step.opinion || undefined,
                    at: step.processedAt
                      ? new Date(step.processedAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })
                      : undefined,
                    state: approvalStepState(step.state),
                  }))}
                />
              )}
              {steps.length > 0 && (
                <TableViewport aria-label={`第 ${round} 轮审批步骤`}>
                  <Table containerProps={null} className="w-full min-w-[340px] text-control">
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="h-8 whitespace-nowrap px-2">审批人</TableHead>
                        <TableHead className="h-8 whitespace-nowrap px-2">状态</TableHead>
                        <TableHead className="h-8 w-full px-2">意见</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {steps.map((step) => (
                        <TableRow key={step.id}>
                          <TableCell className="whitespace-nowrap px-2 py-2 font-medium">
                            {people.find((person) => person.id === step.approverId)?.name ?? '未知人员'}
                          </TableCell>
                          <TableCell className="whitespace-nowrap px-2 py-2">
                            <Status value={step.state} />
                          </TableCell>
                          <TableCell className="px-2 py-2 text-pretty text-supporting leading-relaxed text-muted-foreground">{step.opinion}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableViewport>
              )}
            </section>
          )
        })}
        {application.withdrawalHistory.map((entry, index) => (
          <Notice
            tone="warning"
            className="rounded-none border-x-0 border-t-0 px-4 py-2.5"
            key={`${application.id}-withdrawal-${index}`}
          >
            第 {entry.round} 轮由{people.find((person) => person.id === entry.actorId)?.name ?? '申请人'}于{' '}
            {new Date(entry.withdrawnAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })} 撤回。
          </Notice>
        ))}
      </div>
    </Panel>
  )
}

export function Applications() {
  const { data: appData, loading, error, load } = useProjectSetup()
  const people = useProduction((state) => state.data?.people ?? [])
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const projectFilter = params.get('projectId') ?? ''
  const search = params.get('q') ?? ''
  const applicationStatuses: ApplicationStatus[] = ['草稿', '待审批', '退回', '待建档', '已建档']
  const requestedStatus = params.get('status') ?? ''
  const applicationStatusFilter = applicationStatuses.includes(requestedStatus as ApplicationStatus)
    ? requestedStatus as ApplicationStatus
    : ''
  function setApplicationStatusFilter(value: string) {
    setParams((current) => {
      const next = new URLSearchParams(current)
      if (value) next.set('status', value)
      else next.delete('status')
      return next
    }, { replace: true })
  }
  const returnState = { from: location.pathname + location.search }

  function setSearch(value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set('q', value)
    else next.delete('q')
    setParams(next, { replace: true })
  }

  useEffect(() => {
    if (!appData) void load()
  }, [appData, load])

  if (loading && !appData)
    return (
      <PageLayout>
        <PageCanvas>
          <Loading />
        </PageCanvas>
      </PageLayout>
    )
  if (error && !appData)
    return (
      <PageLayout>
        <PageCanvas>
          <Failure error={error} retry={() => void load()} />
        </PageCanvas>
      </PageLayout>
    )
  const allApplications = appData?.applications ?? []
  const hasFilters = Boolean(applicationStatusFilter || search.trim())
  const applications = allApplications
    .filter((application) => !projectFilter || application.projectId === projectFilter)
    .filter((application) => !applicationStatusFilter || application.status === applicationStatusFilter)
    .filter((application) => !search.trim() || `${application.applicationNo} ${application.projectName} ${application.contractSnapshot} ${people.find((person) => person.id === application.applicantId)?.name ?? ''}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))

  return (
    <PageLayout>
      <PageHeader
        title="立项申请"
        meta={<ToneBadge tone="brand">{applications.length} 条申请</ToneBadge>}
      >
        <Button asChild size="sm" className="h-9">
          <Link to="/applications/new" state={returnState}>
            <FilePlus2 size={14} />
            新建申请
          </Link>
        </Button>
      </PageHeader>

      <Panel className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <WorkspaceToolbar
          search={
            <WorkspaceSearch
              id="application-search"
              label="搜索申请"
              placeholder="编号、项目、合同或申请人"
              value={search}
              onChange={setSearch}
            />
          }
          primaryFilters={
            <Select
              label="申请状态"
              size="compact"
              value={applicationStatusFilter}
              onChange={(value) => setApplicationStatusFilter(value as ApplicationStatus | '')}
              options={[
                { value: '', label: '全部状态' },
                ...applicationStatuses.map((value) => ({ value, label: value })),
              ]}
            />
          }
          filterCount={applicationStatusFilter ? 1 : 0}
          onResetFilters={() => setApplicationStatusFilter('')}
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
                        <ItemTitle className="min-w-0 wrap-anywhere font-semibold">
                          {application.projectName.trim() || '未命名项目'}
                        </ItemTitle>
                        <Status value={application.status} />
                      </div>
                      <ItemDescription className="truncate">{application.contractSnapshot}</ItemDescription>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-supporting text-muted-foreground">
                        <span className="font-mono">{application.applicationNo}</span>
                        <span>{application.projectType}{application.projectSubTypes?.length ? `（${application.projectSubTypes.join('、')}）` : ''}</span>
                        <span>建设阶段：{application.stageName}</span>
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
              detail={hasFilters ? '可以清除搜索与状态筛选后再试。' : '点击右上角“新建申请”发起立项流程。'}
              action={hasFilters ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setParams((current) => {
                      const next = new URLSearchParams(current)
                      next.delete('q')
                      next.delete('status')
                      return next
                    }, { replace: true })
                  }}
                >
                  清除筛选
                </Button>
              ) : undefined}
            />
          </ScrollArea>
        )}
      </Panel>
    </PageLayout>
  )
}

export function ApplicationDetail() {
  const { applicationId = 'new' } = useParams()
  const { data, loading, error, load } = useProjectSetup()
  const isNew = applicationId === 'new'
  const application = data?.applications.find((item) => item.id === applicationId)

  useEffect(() => {
    if (!data) void load()
  }, [data, load])

  if (loading && !data)
    return (
      <PageLayout>
        <PageCanvas>
          <Loading />
        </PageCanvas>
      </PageLayout>
    )
  if (error && !data)
    return (
      <PageLayout>
        <PageCanvas>
          <Failure error={error} retry={() => void load()} />
        </PageCanvas>
      </PageLayout>
    )
  if (!isNew && !application) {
    return (
      <PageLayout>
        <div className="shrink-0">
          <BackLink to="/applications" label="返回立项申请" />
        </div>
        <PageCanvas>
          <Empty
            title="没有找到这条立项申请"
            detail="申请可能已被移除，请返回申请列表重新打开。"
            action={
              <Button asChild>
                <Link to="/applications">返回立项申请</Link>
              </Button>
            }
          />
        </PageCanvas>
      </PageLayout>
    )
  }

  return <ApplicationEditor key={applicationId} application={application ?? null} isNew={isNew} />
}

function toDraftInput(application: ProjectApplication): ApplicationDraftInput {
  const {
    id: _id,
    applicationNo: _number,
    contractSnapshot: _snapshot,
    applicantId: _applicant,
    status: _status,
    revision: _revision,
    approvalSteps: _steps,
    submissionSnapshots: _submissions,
    withdrawalHistory: _withdrawals,
    createdAt: _created,
    updatedAt: _updated,
    archiveActorId: _archiveActor,
    projectId: _project,
    archiveCode: _code,
    ...draft
  } = application
  return draft
}

function ApplicationEditor({ application, isNew }: { application: ProjectApplication | null; isNew: boolean }) {
  const navigate = useNavigate()
  const location = useLocation()
  const from = location.state?.from
  const backTo = typeof from === 'string' && /^\/(applications|workbench)([?#]|$)/.test(from) ? from : '/applications'
  const backLabel = backTo.startsWith('/workbench') ? '返回我的工作台' : '返回立项申请'
  const actorId = useProduction((state) => state.actorId)
  const globalData = useProduction((state) => state.data)
  const { data, saveApplication, submitApplication, withdrawApplication, decideApplication, archiveApplication, listApplicationMaterialReferences } = useProjectSetup()
  const defaultContractId = data?.contracts[0]?.id ?? ''
  const [form, setForm] = useState<ApplicationDraftInput>(() => application ? toDraftInput(application) : blankDraft(actorId, defaultContractId))
  /* oxlint-disable react/set-state-in-effect -- Populate default contract when project-setup data finishes loading for a new draft. */
  useEffect(() => {
    if (isNew && !form.contractId && defaultContractId) {
      setForm((current) => current.contractId ? current : { ...current, contractId: defaultContractId })
    }
  }, [defaultContractId, form.contractId, isNew])
  /* oxlint-enable react/set-state-in-effect */
  const [materialReferenceResult, setMaterialReferenceResult] = useState<{
    key: string
    items: ApplicationMaterialReference[]
    failed: boolean
  } | null>(null)
  const confirm = useConfirm()
  const [busy, setBusy] = useState(false)
  const [opinion, setOpinion] = useState('')
  const suggestedArchiveCode = `DEMO-2026-${String((globalData?.projects.length ?? 0) + 1).padStart(3, '0')}`
  const [archiveCode, setArchiveCode] = useState('')
  const archiveCodeValue = archiveCode || suggestedArchiveCode
  const materialReferenceKey = `${form.contractId}:${actorId}`

  useEffect(() => {
    let active = true
    void listApplicationMaterialReferences(form.contractId)
      .then((items) => {
        if (active) setMaterialReferenceResult({ key: materialReferenceKey, items, failed: false })
      })
      .catch(() => {
        if (active) setMaterialReferenceResult({ key: materialReferenceKey, items: [], failed: true })
      })
    return () => { active = false }
  }, [actorId, form.contractId, listApplicationMaterialReferences, materialReferenceKey])
  const materialReferences = materialReferenceResult?.key === materialReferenceKey
    ? materialReferenceResult.items
    : []

  const contractOptions = (data?.contracts ?? []).map((contract) => ({
    value: contract.id,
    label: `${contract.code} · ${contract.owner}`,
  }))
  const editable = isNew || (!!application && application.applicantId === actorId && ['草稿', '退回'].includes(application.status))
  const round = application ? currentRound(application) : 0
  const currentStep = application?.approvalSteps
    .filter((step) => step.round === round)
    .sort((a, b) => a.order - b.order)
    .find((step) => step.state === '待处理')
  const canDecide = !!application && application.status === '待审批' && currentStep?.approverId === actorId
  const canArchive = !!application && application.status === '待建档' && application.archiveActorId === actorId
  const actor = globalData?.people.find((person) => person.id === actorId)
  const applicationName = isNew ? '新建立项申请' : application?.projectName.trim() || application?.applicationNo || '立项申请'

  async function saveDraft() {
    setBusy(true)
    try {
      const saved = await saveApplication(form, isNew ? undefined : application?.id, application?.revision)
      notify.success('草稿已保存', { description: '当前内容仅保存在演示 Store 中。' })
      navigate(`/applications/${saved.id}`, { replace: true, state: { from: backTo } })
    } catch (caught) {
      notify.error(messageOf(caught, '保存失败，请检查申请内容后重试。'))
    } finally {
      setBusy(false)
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    let savedId: string | undefined
    try {
      const saved = await saveApplication(form, isNew ? undefined : application?.id, application?.revision)
      savedId = saved.id
      await submitApplication(saved.id)
      notify.success('立项申请已提交审批')
      navigate(`/applications/${saved.id}`, { replace: true, state: { from: backTo } })
    } catch (caught) {
      const description = messageOf(caught, '提交失败，请检查必填项后重试。')
      if (savedId) {
        notify.error('已保存草稿，提交未完成', { description })
        if (isNew) navigate(`/applications/${savedId}`, { replace: true, state: { from: backTo } })
      } else {
        notify.error(description)
      }
    } finally {
      setBusy(false)
    }
  }

  async function act(action: () => Promise<unknown>, success: string) {
    setBusy(true)
    try {
      await action()
      notify.success(success)
      setOpinion('')
    } catch (caught) {
      notify.error(messageOf(caught, '操作失败，请重试。'))
    } finally {
      setBusy(false)
    }
  }

  async function archive() {
    if (!application) return
    const confirmed = await confirm({
      title: '确认建档并创建项目？',
      description: `将以工程编码「${archiveCodeValue}」建立正式项目记录。`,
      details: '建档后申请进入已建档状态；重复确认不会重复创建项目。正式编号仍由经营合同岗位确认。',
      confirmLabel: '确认建档',
    })
    if (!confirmed) return
    await act(() => archiveApplication(application.id, archiveCodeValue), '演示建档完成；重复确认不会重复创建项目。')
  }

  async function withdraw() {
    if (!application) return
    const confirmed = await confirm({
      title: '撤回这项立项申请？',
      description: '撤回后本次审批流程终止，申请人可修改后重新提交。',
      details: '已产生的审批意见不会被删除，仍保留在审批历史中。',
      confirmLabel: '撤回申请',
      tone: 'danger',
    })
    if (!confirmed) return
    await act(() => withdrawApplication(application.id), '申请已撤回；审批意见未被删除。')
  }

  return (
    <PageLayout>
      <div className="shrink-0">
        <BackLink to={backTo} label={backLabel} />
      </div>
      <PageHeader
        title={applicationName}
        description={application?.applicationNo}
        meta={application ? <Status value={application.status} /> : undefined}
      />

      <ScrollArea className="min-h-0 flex-1 xl:[&>[data-orientation=vertical]]:hidden" contentClassName="grid gap-4 max-lg:pb-28 xl:grid-rows-[minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_360px] xl:h-full" viewportProps={{ className: "xl:overflow-y-hidden!" }}>
        <Panel className="flex min-h-0 min-w-0 flex-col overflow-hidden">
          <div className="shrink-0 border-b border-border p-4">
            <SectionHeading
              title="申请内容"
              description={`申请人：${globalData?.people.find((person) => person.id === application?.applicantId)?.name ?? actor?.name ?? '当前演示身份'}`}
            />
          </div>
          <form onSubmit={submit} className="min-h-0 flex-1 flex flex-col">
            <ScrollArea className="flex-1" contentClassName="space-y-6 p-4 sm:p-5">
            <div className="grid gap-x-5 gap-y-5 md:grid-cols-2">
              <FormField label="合同引用（已核对）">
                <SelectControl
                  label="合同引用（已核对）"
                  value={form.contractId}
                  disabled={!editable}
                  onChange={(contractId) => setForm((current) => ({ ...current, contractId, relatedMaterialIds: [] }))}
                  options={contractOptions}
                />
              </FormField>
              <FormField label="项目名称" htmlFor="application-project-name" required>
                <Input
                  id="application-project-name"
                  required={editable}
                  value={form.projectName}
                  readOnly={!editable}
                  maxLength={200}
                  onChange={(event) => setForm((current) => ({ ...current, projectName: event.target.value }))}
                  className={cn('h-10 text-control', !editable && 'bg-muted/40')}
                />
              </FormField>
              <FormField label="工程类型">
                <SelectControl
                  label="工程类型"
                  value={form.projectType}
                  disabled={!editable}
                  onChange={(projectType) =>
                    setForm((current) => {
                      const optional = isGradeScaleOptionalType(projectType)
                      return {
                        ...current,
                        projectType,
                        projectSubTypes: projectType === '多类型组合' ? (current.projectSubTypes ?? []) : [],
                        engineeringGrade: optional && (!current.engineeringGrade || current.engineeringGrade === '待确定')
                          ? '不适用'
                          : (current.engineeringGrade ?? '待确定'),
                        engineeringScale: optional && (!current.engineeringScale || current.engineeringScale === '待确定')
                          ? '不适用'
                          : (current.engineeringScale ?? '待确定'),
                      }
                    })
                  }
                  options={ENGINEERING_TYPES.map((item) => ({ value: item.label, label: `${item.code} ${item.label}` }))}
                />
              </FormField>
              <FormField label="建设阶段" htmlFor="application-stage-name" required>
                <Input
                  id="application-stage-name"
                  required={editable}
                  value={form.stageName}
                  readOnly={!editable}
                  maxLength={100}
                  onChange={(event) => setForm((current) => ({ ...current, stageName: event.target.value }))}
                  className={cn('h-10 text-control', !editable && 'bg-muted/40')}
                />
              </FormField>
              {form.projectType === '多类型组合' && (
                <div className="space-y-2 rounded-xl border border-border bg-muted/20 p-3 md:col-span-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-control font-medium text-foreground">
                      多类型组合 — 具体组成类型{editable ? requiredMark : null}
                    </span>
                    <span className="text-supporting text-muted-foreground">至少选择两项，便于后续分类检索</span>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {ENGINEERING_SUB_TYPES.map((item) => {
                      const checked = (form.projectSubTypes ?? []).includes(item.label)
                      return (
                        <label key={item.code} className="flex items-center gap-2 text-supporting text-foreground">
                          <Checkbox
                            checked={checked}
                            disabled={!editable}
                            onCheckedChange={(value) => {
                              setForm((current) => {
                                const list = current.projectSubTypes ?? []
                                const next = value === true
                                  ? [...new Set([...list, item.label])]
                                  : list.filter((entry) => entry !== item.label)
                                return { ...current, projectSubTypes: next }
                              })
                            }}
                          />
                          <span>{item.code} {item.label}</span>
                        </label>
                      )
                    })}
                  </div>
                </div>
              )}
              <FormField
                label="工程等别"
                hint={isGradeScaleOptionalType(form.projectType) ? '规划/专题咨询等项目可选“不适用”或“待确定”' : undefined}
              >
                <SelectControl
                  label="工程等别"
                  value={form.engineeringGrade ?? '待确定'}
                  disabled={!editable}
                  onChange={(engineeringGrade) => setForm((current) => ({ ...current, engineeringGrade }))}
                  options={ENGINEERING_GRADES.map((value) => ({ value, label: value }))}
                />
              </FormField>
              <FormField
                label="工程规模"
                hint={isGradeScaleOptionalType(form.projectType) ? '不强制填写虚构规模，可选“不适用”或“待确定”' : undefined}
              >
                <SelectControl
                  label="工程规模"
                  value={form.engineeringScale ?? '待确定'}
                  disabled={!editable}
                  onChange={(engineeringScale) => setForm((current) => ({ ...current, engineeringScale }))}
                  options={ENGINEERING_SCALES.map((value) => ({ value, label: value }))}
                />
              </FormField>
              <FormField label="建设性质">
                <SelectControl
                  label="建设性质"
                  value={form.constructionNature ?? '新建'}
                  disabled={!editable}
                  onChange={(constructionNature) => setForm((current) => ({ ...current, constructionNature }))}
                  options={CONSTRUCTION_NATURES.map((value) => ({ value, label: value }))}
                />
              </FormField>
              <FormField label="项目设总">
                <SelectControl
                  label="项目设总"
                  value={form.leadId}
                  disabled={!editable}
                  onChange={(leadId) => setForm((current) => ({ ...current, leadId }))}
                  options={(globalData?.people ?? []).map((person) => ({ value: person.id, label: `${person.name} · ${person.department}` }))}
                />
              </FormField>
              <FormField label="是否适用重大事项报批（按演示配置）">
                <SelectControl
                  label="是否适用重大事项报批（按演示配置）"
                  value={form.majorDecisionApplicable === null ? '' : String(form.majorDecisionApplicable)}
                  disabled={!editable}
                  onChange={(value) => setForm((current) => ({
                    ...current,
                    majorDecisionApplicable: value === '' ? null : value === 'true',
                    ...(value !== 'true' ? { majorDecisionReference: '' } : {}),
                  }))}
                  options={[{ value: '', label: '请选择' }, { value: 'false', label: '不适用' }, { value: 'true', label: '适用' }]}
                />
              </FormField>
              <FormField label="计划开始" htmlFor="application-plan-start" required>
                <DatePicker
                  id="application-plan-start"
                  required={editable}
                  value={form.planStart}
                  readOnly={!editable}
                  onChange={(nextDate) => setForm((current) => ({ ...current, planStart: nextDate }))}
                  className={cn('h-10 text-control', !editable && 'bg-muted/40')}
                />
              </FormField>
              <FormField label="计划结束" htmlFor="application-plan-end" required>
                <DatePicker
                  id="application-plan-end"
                  required={editable}
                  value={form.planEnd}
                  min={form.planStart || undefined}
                  readOnly={!editable}
                  onChange={(nextDate) => setForm((current) => ({ ...current, planEnd: nextDate }))}
                  className={cn('h-10 text-control', !editable && 'bg-muted/40')}
                />
              </FormField>
              <FormField label="立项依据" htmlFor="application-basis" required className="md:col-span-2">
                <Textarea
                  id="application-basis"
                  required={editable}
                  value={form.basis}
                  readOnly={!editable}
                  maxLength={10000}
                  rows={3}
                  onChange={(event) => setForm((current) => ({ ...current, basis: event.target.value }))}
                  className={cn('text-control', !editable && 'bg-muted/40')}
                />
              </FormField>
              <FormField label="工作内容" htmlFor="application-work-content" required className="md:col-span-2">
                <Textarea
                  id="application-work-content"
                  required={editable}
                  value={form.workContent}
                  readOnly={!editable}
                  maxLength={10000}
                  rows={3}
                  onChange={(event) => setForm((current) => ({ ...current, workContent: event.target.value }))}
                  className={cn('text-control', !editable && 'bg-muted/40')}
                />
              </FormField>
              <FormField label="资源分工" htmlFor="application-resources" required className="md:col-span-2">
                <Textarea
                  id="application-resources"
                  required={editable}
                  value={form.resources}
                  readOnly={!editable}
                  maxLength={10000}
                  rows={3}
                  onChange={(event) => setForm((current) => ({ ...current, resources: event.target.value }))}
                  className={cn('text-control', !editable && 'bg-muted/40')}
                />
              </FormField>
              <FormField label="技术要求" htmlFor="application-technical" required className="md:col-span-2">
                <Textarea
                  id="application-technical"
                  required={editable}
                  value={form.technicalRequirements}
                  readOnly={!editable}
                  maxLength={10000}
                  rows={3}
                  onChange={(event) => setForm((current) => ({ ...current, technicalRequirements: event.target.value }))}
                  className={cn('text-control', !editable && 'bg-muted/40')}
                />
              </FormField>
              <FormField label="时间要求" htmlFor="application-time" required className="md:col-span-2">
                <Textarea
                  id="application-time"
                  required={editable}
                  value={form.timeRequirements}
                  readOnly={!editable}
                  maxLength={10000}
                  rows={2}
                  onChange={(event) => setForm((current) => ({ ...current, timeRequirements: event.target.value }))}
                  className={cn('text-control', !editable && 'bg-muted/40')}
                />
              </FormField>
              <FormField label="安全要点" htmlFor="application-safety" required className="md:col-span-2">
                <Textarea
                  id="application-safety"
                  required={editable}
                  value={form.safetyPoints}
                  readOnly={!editable}
                  maxLength={10000}
                  rows={2}
                  onChange={(event) => setForm((current) => ({ ...current, safetyPoints: event.target.value }))}
                  className={cn('text-control', !editable && 'bg-muted/40')}
                />
              </FormField>
              <FormField label="其他事项" htmlFor="application-other" required className="md:col-span-2">
                <Textarea
                  id="application-other"
                  required={editable}
                  value={form.otherMatters}
                  readOnly={!editable}
                  maxLength={5000}
                  rows={2}
                  onChange={(event) => setForm((current) => ({ ...current, otherMatters: event.target.value }))}
                  className={cn('text-control', !editable && 'bg-muted/40')}
                />
              </FormField>
              {form.majorDecisionApplicable && (
                <FormField label="报批结论引用" htmlFor="application-major-decision" required className="md:col-span-2">
                  <Input
                    id="application-major-decision"
                    required={editable}
                    value={form.majorDecisionReference}
                    readOnly={!editable}
                    maxLength={1000}
                    onChange={(event) => setForm((current) => ({ ...current, majorDecisionReference: event.target.value }))}
                    className={cn('h-10 text-control', !editable && 'bg-muted/40')}
                  />
                </FormField>
              )}

              <fieldset className="grid gap-2 md:col-span-2" disabled={!editable}>
                <legend className={fieldLabelClass}>
                  关联来源材料 <span className="font-normal">可选</span>
                </legend>
                {materialReferenceResult?.key !== materialReferenceKey ? (
                  <p className="text-supporting text-muted-foreground">正在读取当前合同下可引用的材料…</p>
                ) : materialReferenceResult.failed ? (
                  <p className="text-supporting text-muted-foreground">暂时无法读取关联材料，请重试或稍后再保存。</p>
                ) : materialReferences.length ? (
                  <div className="divide-y divide-border/80 rounded-xl bg-surface-secondary/75">
                    {materialReferences.map((reference) => (
                      <div key={reference.id} className="flex items-start gap-2.5 px-3 py-2.5">
                        <Checkbox
                          id={`application-material-${reference.id}`}
                          checked={form.relatedMaterialIds.includes(reference.id)}
                          onCheckedChange={(checked) => setForm((current) => ({
                            ...current,
                            relatedMaterialIds: checked === true
                              ? [...new Set([...current.relatedMaterialIds, reference.id])]
                              : current.relatedMaterialIds.filter((id) => id !== reference.id),
                          }))}
                          className="mt-0.5"
                        />
                        <div className="min-w-0">
                          <Label
                            htmlFor={`application-material-${reference.id}`}
                            className="block cursor-pointer text-control font-medium leading-snug text-foreground"
                          >
                            {reference.materialNo} · {reference.name}
                          </Label>
                          <small className="mt-0.5 block text-supporting leading-relaxed text-muted-foreground">
                            {reference.currentFiles.length
                              ? reference.currentFiles.map((file) => `${file.name} · V${file.version}`).join('；')
                              : '暂未登记文件版本'}
                          </small>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-supporting text-muted-foreground">当前合同没有可关联材料，或当前身份没有查看权限。</p>
                )}
                <p className="text-supporting leading-relaxed text-muted-foreground">
                  提交时会将当前文件版本写入立项快照；材料授权仍按来源材料自身权限控制。
                </p>
              </fieldset>

              <fieldset className="grid gap-2 md:col-span-2" disabled={!editable}>
                <legend className={fieldLabelClass}>
                  发放范围 {requiredMark}
                </legend>
                <div className="flex flex-wrap gap-2">
                  {(globalData?.people ?? []).map((person) => (
                    <div key={person.id} className="flex items-center gap-2 rounded-xl bg-surface-secondary px-3 py-2">
                      <Checkbox
                        id={`application-distribution-${person.id}`}
                        checked={form.distributionIds.includes(person.id)}
                        onCheckedChange={(checked) => setForm((current) => ({
                          ...current,
                          distributionIds: checked === true
                            ? [...current.distributionIds, person.id]
                            : current.distributionIds.filter((id) => id !== person.id),
                        }))}
                      />
                      <Label
                        htmlFor={`application-distribution-${person.id}`}
                        className="cursor-pointer text-control font-normal leading-snug text-foreground"
                      >
                        {person.name} · {person.department}
                      </Label>
                    </div>
                  ))}
                </div>
              </fieldset>
            </div>
            </ScrollArea>

            {editable && (
              <div className="z-30 flex shrink-0 flex-wrap justify-end gap-2 border-t border-border bg-card/95 p-4 backdrop-blur-sm max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:shadow-float print:hidden">
                <Button type="button" variant="outline" className="h-10" disabled={busy} onClick={() => void saveDraft()}>
                  保存草稿
                </Button>
                <Button
                  type="submit"
                  disabled={busy}
                  className="h-10 gap-2 px-4"
                >
                  {busy ? '正在提交…' : application?.status === '退回' ? '修改并重提' : '提交审批'}
                </Button>
              </div>
            )}
          </form>
        </Panel>

        <ScrollArea as="aside" className="min-w-0 xl:min-h-0 max-xl:[&>[data-orientation=vertical]]:hidden" contentClassName="flex flex-col gap-4" viewportProps={{ className: "max-xl:overflow-y-visible!" }}>
          <Panel className="relative shrink-0 overflow-hidden">
            <div className="border-b border-border p-4">
              <SectionHeading title="当前处理" />
            </div>
            <div className="space-y-3 p-4">
              <Status value={application?.status ?? '草稿'} />
              <p className="break-words text-supporting leading-relaxed text-muted-foreground">
                {application?.contractSnapshot ?? '选择已核对的合同来源后，保存时会记录合同摘要快照。'}
              </p>
              {canDecide && (
                <div className="space-y-2.5 border-t border-border pt-3">
                  <FormField label="审批意见" htmlFor="application-opinion">
                    <Textarea
                    id="application-opinion"
                    value={opinion}
                    rows={3}
                    maxLength={2000}
                    onChange={(event) => setOpinion(event.target.value)}
                    placeholder="退回时必须填写意见"
                    className="text-control"
                  />
                  </FormField>
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="h-10"
                      disabled={busy || !opinion.trim()}
                      onClick={() => void act(() => decideApplication(application!.id, '退回', opinion), '申请已退回；原审批记录保留。')}
                    >
                      退回申请
                    </Button>
                    <Button
                      type="button"
                      className="h-10"
                      disabled={busy}
                      onClick={() => void act(() => decideApplication(application!.id, '同意', opinion), '审批意见已记录。')}
                    >
                      同意
                    </Button>
                  </div>
                </div>
              )}
              {canArchive && (
                <div className="space-y-2.5 border-t border-border pt-3">
                  <FormField label="统一工程编码" htmlFor="application-archive-code">
                    <Input
                    id="application-archive-code"
                    value={archiveCodeValue}
                    onChange={(event) => setArchiveCode(event.target.value)}
                    maxLength={50}
                    className="h-10 text-control"
                  />
                  </FormField>
                  <p className="text-supporting leading-relaxed text-muted-foreground">建议编码仅供演示；正式编号由经营合同岗位确认。</p>
                  <Button
                    type="button"
                    className="h-10"
                    disabled={busy || !archiveCodeValue.trim()}
                    onClick={() => void archive()}
                  >
                    确认建档
                  </Button>
                </div>
              )}
              {application?.status === '待审批' && application.applicantId === actorId && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-10"
                  disabled={busy || application.approvalSteps.some((step) => step.round === round && step.state !== '待处理')}
                  onClick={() => void withdraw()}
                >
                  撤回未处理申请
                </Button>
              )}
              {application?.projectId && (
                <Button asChild variant="link" size="sm" className="h-auto justify-start p-0 text-control">
                  <Link to={`/projects/${application.projectId}/stages/${globalData?.projects.find((project) => project.id === application.projectId)?.currentStageId}/overview`}>
                    查看已建档项目
                    <ArrowRight size={14} />
                  </Link>
                </Button>
              )}
              {application && !canDecide && !canArchive && !editable && application.status !== '已建档' && (
                <p className="text-supporting leading-relaxed text-muted-foreground">
                  当前环节由对应审批人或编码确认人办理，您当前可查看申请详情与审批记录。
                </p>
              )}
            </div>
          </Panel>
          {application && <ApprovalHistory application={application} people={globalData?.people ?? []} />}
        </ScrollArea>
      </ScrollArea>
    </PageLayout>
  )
}
