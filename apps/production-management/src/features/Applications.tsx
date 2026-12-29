import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import {
  AppPage,
  Button,
  ContentSurface,
  PageHeader,
  ScrollArea,
  messageOf,
  notify,
} from '@swhi/system-ui'
import { BackLink, Empty, Failure, Loading, Status, useConfirm } from '@swhi/system-ui/patterns'
import { ApplicationActionSidebar } from '@/features/applications/ApplicationActionSidebar'
import { ApplicationFormCard } from '@/features/applications/ApplicationFormFields'
import type {
  ApplicationDraftInput,
  ApplicationMaterialReference,
} from '@/services/applications'
import { useProduction } from '@/stores/production'
import { useProjectSetup } from '@/stores/project-setup'
import type { ProjectApplication } from '@/types/domain'

export { Applications } from '@/features/applications/ApplicationsIndex'

function blankDraft(defaultContractId = ''): ApplicationDraftInput {
  return {
    contractId: defaultContractId,
    projectName: '',
    projectType: '',
    projectSubTypes: [],
    engineeringGrade: '',
    engineeringScale: '',
    constructionNature: '',
    stageName: '',
    leadId: '',
    planStart: '',
    planEnd: '',
    basis: '',
    workContent: '',
    resources: '',
    technicalRequirements: '',
    timeRequirements: '',
    safetyPoints: '',
    otherMatters: '',
    distributionIds: [],
    majorDecisionApplicable: null,
    majorDecisionReference: '',
    relatedMaterialIds: [],
  }
}

function currentRound(application: ProjectApplication) {
  return Math.max(0, ...application.submissionSnapshots.map((item) => item.round))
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

export function ApplicationDetail() {
  const { applicationId = 'new' } = useParams()
  const { data, loading, error, load, openApplication } = useProjectSetup()
  const isNew = applicationId === 'new'
  const application = data?.applications.find((item) => item.id === applicationId)

  useEffect(() => {
    if (!data) void load()
  }, [data, load])

  const setupReady = Boolean(data)
  useEffect(() => {
    if (!isNew && setupReady) void openApplication(applicationId).catch(() => undefined)
  }, [applicationId, setupReady, isNew, openApplication])

  if (loading && !data) {
    return (
      <AppPage layout="viewport">
        <ContentSurface variant="card" className="p-4">
          <Loading />
        </ContentSurface>
      </AppPage>
    )
  }

  if (error && !data) {
    return (
      <AppPage layout="viewport">
        <Empty
          fill
          title="申请详情加载失败"
          detail={error.message}
          action={
            <Button size="sm" variant="outline" onClick={() => void load()}>
              重试
            </Button>
          }
        />
        <Failure error={error} retry={() => void load()} />
      </AppPage>
    )
  }

  if (!isNew && !application) {
    return (
      <AppPage layout="viewport">
        <div className="shrink-0">
          <BackLink to="/applications" label="返回立项申请" />
        </div>
        <ContentSurface variant="card" className="min-h-0 flex-1 p-4">
          <Empty
            fill
            title="没有找到这条立项申请"
            detail="申请可能已被移除，请返回申请列表重新打开。"
            action={
              <Button asChild>
                <Link to="/applications">返回立项申请</Link>
              </Button>
            }
          />
        </ContentSurface>
      </AppPage>
    )
  }

  return <ApplicationEditor key={applicationId} application={application ?? null} isNew={isNew} />
}

function ApplicationEditor({
  application,
  isNew,
}: {
  application: ProjectApplication | null
  isNew: boolean
}) {
  const navigate = useNavigate()
  const location = useLocation()
  const from = location.state?.from
  const backTo =
    typeof from === 'string' && /^\/(applications|workbench)([?#]|$)/.test(from)
      ? from
      : '/applications'
  const backLabel = backTo.startsWith('/workbench') ? '返回我的工作台' : '返回立项申请'
  const actorId = useProduction((state) => state.actorId)
  const globalData = useProduction((state) => state.data)
  const {
    data,
    saveApplication,
    submitApplication,
    withdrawApplication,
    decideApplication,
    archiveApplication,
    listApplicationMaterialReferences,
    rememberApplicationProject,
  } = useProjectSetup()
  const defaultContractId = data?.contracts[0]?.id ?? ''
  const [form, setForm] = useState<ApplicationDraftInput>(() =>
    application ? toDraftInput(application) : blankDraft(defaultContractId),
  )
  const [leadLabel, setLeadLabel] = useState('')
  const [stageLocked, setStageLocked] = useState(false)
  const applicationStamp = application
    ? [
        application.id,
        application.updatedAt,
        application.status,
        application.basis,
        application.workContent,
        application.resources,
        application.technicalRequirements,
        application.timeRequirements,
        application.safetyPoints,
        application.otherMatters,
      ].join('\0')
    : ''

  /* oxlint-disable react/set-state-in-effect -- Sync form when contract/application record finishes loading. */
  useEffect(() => {
    if (isNew && !form.contractId && defaultContractId) {
      setForm((current) =>
        current.contractId ? current : { ...current, contractId: defaultContractId },
      )
    }
  }, [defaultContractId, form.contractId, isNew])

  useEffect(() => {
    if (!application || isNew) return
    setForm(toDraftInput(application))
  }, [application, applicationStamp, isNew])
  /* oxlint-enable react/set-state-in-effect */

  const leadOptions = useMemo(() => {
    const options = (globalData?.people ?? []).map((person) => ({
      value: person.id,
      label: person.department ? `${person.name} · ${person.department}` : person.name,
    }))
    if (!form.leadId || options.some((option) => option.value === form.leadId)) return options
    return [{ value: form.leadId, label: leadLabel || form.leadId }, ...options]
  }, [form.leadId, globalData?.people, leadLabel])

  const [materialReferenceResult, setMaterialReferenceResult] = useState<{
    key: string
    items: ApplicationMaterialReference[]
    failed: boolean
  } | null>(null)
  const confirm = useConfirm()
  const [busy, setBusy] = useState(false)
  const [opinion, setOpinion] = useState('')
  const suggestedArchiveCode = `XM-2026-${String((globalData?.projects.length ?? 0) + 1).padStart(3, '0')}`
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
    return () => {
      active = false
    }
  }, [actorId, form.contractId, listApplicationMaterialReferences, materialReferenceKey])

  const materialReferences =
    materialReferenceResult?.key === materialReferenceKey ? materialReferenceResult.items : []

  const contractOptions = (data?.contracts ?? []).map((contract) => ({
    value: contract.id,
    label: `${contract.code} · ${contract.owner}`,
  }))
  const editable =
    isNew ||
    (!!application &&
      application.applicantId === actorId &&
      ['草稿', '退回'].includes(application.status))
  const round = application ? currentRound(application) : 0
  const currentStep = application?.approvalSteps
    .filter((step) => step.round === round)
    .sort((a, b) => a.order - b.order)
    .find((step) => step.state === '待处理')
  const canDecide =
    !!application && application.status === '待审批' && currentStep?.approverId === actorId
  const canArchive =
    !!application && application.status === '待建档' && application.archiveActorId === actorId
  const actor = globalData?.people.find((person) => person.id === actorId)
  const applicantName =
    globalData?.people.find((person) => person.id === application?.applicantId)?.name ??
    actor?.name ??
    '当前申请人'
  const applicationName = isNew
    ? '新建立项申请'
    : application?.projectName.trim() || application?.applicationNo || '立项申请'

  async function saveDraft() {
    setBusy(true)
    try {
      const saved = await saveApplication(
        form,
        isNew ? undefined : application?.id,
        application?.revision,
      )
      notify.success('草稿已保存')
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
      const saved = await saveApplication(
        form,
        isNew ? undefined : application?.id,
        application?.revision,
      )
      savedId = saved.id
      await submitApplication(saved.id)
      notify.success('立项申请已提交审批')
      navigate(`/applications/${saved.id}`, { replace: true, state: { from: backTo } })
    } catch (caught) {
      const description = messageOf(caught, '提交失败，请检查必填项后重试。')
      if (savedId) {
        notify.error('已保存草稿，提交未完成', { description })
        if (isNew) {
          navigate(`/applications/${savedId}`, { replace: true, state: { from: backTo } })
        }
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
      details: '建档后申请进入已建档状态；重复确认不会重复创建项目。',
      confirmLabel: '确认建档',
    })
    if (!confirmed) return
    await act(() => archiveApplication(application.id, archiveCodeValue), '项目建档已完成')
  }

  async function withdraw() {
    if (!application) return
    const confirmed = await confirm({
      title: '撤回这项立项申请？',
      description: '撤回后本次审批流程终止，申请人可修改后重新提交。',
      details: '已产生的审批意见保留在审批历史中。',
      confirmLabel: '撤回申请',
      tone: 'danger',
    })
    if (!confirmed) return
    await act(() => withdrawApplication(application.id), '申请已撤回，历史审批意见已保留。')
  }

  return (
    <AppPage layout="viewport">
      <div className="shrink-0">
        <BackLink to={backTo} label={backLabel} />
      </div>
      <PageHeader
        title={applicationName}
        description={application?.applicationNo}
        meta={application ? <Status value={application.status} /> : undefined}
      />

      <ScrollArea
        className="min-h-0 flex-1 xl:[&>[data-orientation=vertical]]:hidden"
        contentClassName="grid gap-4 max-lg:pb-28 xl:grid-rows-[minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_360px] xl:h-full"
        viewportProps={{ className: 'xl:overflow-y-hidden!' }}
      >
        <ApplicationFormCard
          application={application}
          isNew={isNew}
          editable={editable}
          busy={busy}
          applicantName={applicantName}
          form={form}
          setForm={setForm}
          people={globalData?.people ?? []}
          contractOptions={contractOptions}
          leadOptions={leadOptions}
          stageLocked={stageLocked}
          setLeadLabel={setLeadLabel}
          setStageLocked={setStageLocked}
          materialReferenceKey={materialReferenceKey}
          materialReferenceResult={materialReferenceResult}
          materialReferences={materialReferences}
          onRememberProjectId={rememberApplicationProject}
          onSaveDraft={() => void saveDraft()}
          onSubmit={(event) => void submit(event)}
        />

        <ApplicationActionSidebar
          application={application}
          actorId={actorId}
          round={round}
          editable={editable}
          canDecide={canDecide}
          canArchive={canArchive}
          busy={busy}
          opinion={opinion}
          setOpinion={setOpinion}
          archiveCodeValue={archiveCodeValue}
          setArchiveCode={setArchiveCode}
          projects={globalData?.projects ?? []}
          people={globalData?.people ?? []}
          onDecide={(decision) =>
            void act(
              () => decideApplication(application!.id, decision, opinion),
              decision === '退回' ? '申请已退回，原审批记录保留。' : '审批意见已记录。',
            )
          }
          onArchive={() => void archive()}
          onWithdraw={() => void withdraw()}
        />
      </ScrollArea>
    </AppPage>
  )
}
