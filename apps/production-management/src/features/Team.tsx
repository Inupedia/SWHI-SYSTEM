import { matchesWorkspaceSearch } from '@swhi/system-ui/lib/workspace-search'
import { useEffect, useState, type FormEvent } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { Users } from '@swhi/system-ui/icons'
import {
  AppPage,
  Button,
  ContentSurface,
  PageHeader,
  PageToolbar,
  SearchInput,
  ToneBadge,
  cn,
  messageOf,
  notify,
} from '@swhi/system-ui'
import {
  BackLink,
  Empty,
  Failure,
  Loading,
  SectionHeading,
  SelectionList,
  SelectionListEmpty,
  SelectionRow,
  TableViewport,
  useConfirm,
} from '@swhi/system-ui/patterns'
import { EnterpriseSessionGate } from '@/adapters/EnterpriseSessionGate'
import { usePmDataMode } from '@/adapters/data-mode'
import { canManageProject, canManageStageTeam } from '@/services/production'
import type { TeamAppointmentInput } from '@/services/team'
import { useProduction } from '@/stores/production'
import { useProjectSetup } from '@/stores/project-setup'
import { EnterpriseTeamWorkspace } from './team/EnterpriseTeamWorkspace'
import { TeamAppointmentsContent } from './team/TeamAppointmentsContent'
import {
  ParticipatingDisciplinesDialog,
  TeamCandidatesDialog,
} from './team/TeamConfigurationDialogs'
import { currentDate, emptyCandidate, type CandidateDraft } from './team/demo-team-helpers'

export function Team() {
  const { isEnterpriseHost } = usePmDataMode()
  if (isEnterpriseHost) {
    return (
      <EnterpriseSessionGate>
        <EnterpriseTeamWorkspace />
      </EnterpriseSessionGate>
    )
  }
  return <PreviewTeamWorkspace />
}

function PreviewTeamWorkspace() {
  const { projectId = '', stageId = '' } = useParams()
  const production = useProduction((state) => state.data)
  const actorId = useProduction((state) => state.actorId)
  const {
    data,
    loading,
    error,
    load,
    addTeamAppointments,
    endTeamAppointment,
    updateParticipatingDisciplines,
  } = useProjectSetup()
  const [params, setParams] = useSearchParams()
  const search = params.get('q') ?? ''
  const setSearch = (value: string) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (value) next.set('q', value)
        else next.delete('q')
        return next
      },
      { replace: true },
    )
  const [selectedDiscipline, setSelectedDiscipline] = useState('')
  const [candidateRows, setCandidateRows] = useState<CandidateDraft[]>([emptyCandidate()])
  const [formOpen, setFormOpen] = useState(false)
  const [disciplinesDialogOpen, setDisciplinesDialogOpen] = useState(false)
  const [selectedParticipatingIds, setSelectedParticipatingIds] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState('')
  const confirm = useConfirm()

  useEffect(() => {
    if (!data) void load()
  }, [data, load])

  const project = production?.projects.find((item) => item.id === projectId && item.accessible)
  const stage = production?.stages.find(
    (item) => item.id === stageId && item.projectId === projectId,
  )
  const appointments =
    data?.teamAppointments.filter(
      (item) => item.projectId === projectId && item.stageId === stageId,
    ) ?? []
  const allDisciplines = production?.disciplines ?? []
  const configuredDisciplineIds = project?.participatingDisciplineIds?.length
    ? project.participatingDisciplineIds
    : allDisciplines.map((item) => item.id)
  const disciplines = allDisciplines.filter((item) => configuredDisciplineIds.includes(item.id))
  const visibleDisciplines = disciplines.filter((item) => matchesWorkspaceSearch(search, item.name))
  const disciplineId =
    selectedDiscipline && disciplines.some((item) => item.id === selectedDiscipline)
      ? selectedDiscipline
      : (disciplines[0]?.id || '')
  const discipline = disciplines.find((item) => item.id === disciplineId)
  const currentAppointments = appointments.filter((item) => item.disciplineId === disciplineId)
  const activeAppointments = currentAppointments.filter((item) => item.active)
  const historyAppointments = currentAppointments.filter((item) => !item.active)
  const people = production?.people ?? []
  const qualifications = production?.qualifications ?? []
  const leader = people.find((person) => person.id === project?.leadId)
  const canConfigureDisciplines = !!project && !!stage && canManageProject(project.id, actorId)
  const canManage =
    !!project && !!stage && canManageStageTeam(project.id, stage.id, disciplineId, actorId)
  const date = currentDate()

  function qualificationsFor(row: CandidateDraft) {
    if (!row.personId || (row.role !== '校核' && row.role !== '审查')) return []
    return qualifications.filter(
      (item) =>
        item.personId === row.personId &&
        item.role === row.role &&
        item.validFrom <= date &&
        item.validTo >= date,
    )
  }

  function updateCandidate(key: string, patch: Partial<CandidateDraft>) {
    setCandidateRows((rows) => rows.map((row) => (row.key === key ? { ...row, ...patch } : row)))
  }

  function removeCandidate(key: string) {
    setCandidateRows((rows) => (rows.length > 1 ? rows.filter((row) => row.key !== key) : rows))
  }

  async function saveCandidates(event: FormEvent) {
    event.preventDefault()
    setFormError('')
    if (candidateRows.some((row) => !row.personId)) {
      setFormError('请为本批次每一行选择岗位和人员；不完整行不会部分保存。')
      return
    }
    const inputs: TeamAppointmentInput[] = candidateRows.map((row) => ({
      projectId,
      stageId,
      disciplineId,
      personId: row.personId,
      role: row.role,
      responsibility: row.responsibility.trim(),
      ...(row.qualificationId ? { qualificationId: row.qualificationId } : {}),
      ...(row.commitmentNote.trim() ? { commitmentNote: row.commitmentNote.trim() } : {}),
    }))
    setBusy(true)
    try {
      await addTeamAppointments(inputs)
      setCandidateRows([emptyCandidate()])
      setFormOpen(false)
      notify.success(`已保存 ${inputs.length} 项岗位任命`, {
        description: '本次保存采用整批校验，不会出现只成功一部分。',
      })
    } catch (caught) {
      notify.error(messageOf(caught, '岗位任命保存失败，请重试。'))
    } finally {
      setBusy(false)
    }
  }

  async function endAppointment(id: string) {
    const confirmed = await confirm({
      title: '结束这项任命？',
      description: '结束后该人员不再承接新任务，此项操作不可撤销。',
      details: '人员的历史任务、签署及处理记录仍保留。',
      confirmLabel: '结束任命',
      tone: 'danger',
    })
    if (!confirmed) return
    setBusy(true)
    try {
      await endTeamAppointment(id)
      notify.success('任命已结束', { description: '人员的历史任务、签署及处理记录仍保留。' })
    } catch (caught) {
      notify.error(messageOf(caught, '结束任命失败，请重试。'))
    } finally {
      setBusy(false)
    }
  }

  if (!production || (loading && !data)) {
    return (
      <AppPage layout="viewport">
        <Loading />
      </AppPage>
    )
  }
  if (error && !data) {
    return (
      <AppPage layout="viewport">
        <Empty
          fill
          title="项目团队加载失败"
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
  if (!project || !stage) {
    return (
      <AppPage layout="viewport">
        <Empty
          fill
          title="项目或阶段不可用"
          detail="请从有权限的项目空间重新进入项目团队。"
          action={<BackLink to="/projects" label="返回全部项目" />}
        />
      </AppPage>
    )
  }

  return (
    <AppPage layout="viewport">
      <PageHeader
        title="项目团队"
        meta={
          <>
            <ToneBadge tone="brand">{disciplines.length} 个参与专业</ToneBadge>
            <ToneBadge tone="neutral">
              {appointments.filter((item) => item.active).length} 项有效任命
            </ToneBadge>
          </>
        }
        description={`项目设总：${leader?.name ?? '待指定'}${leader?.department ? `（${leader.department}）` : ''}`}
        actions={
          canConfigureDisciplines ? (
            <ParticipatingDisciplinesDialog
              projectId={projectId}
              stageId={stageId}
              open={disciplinesDialogOpen}
              onOpenChange={setDisciplinesDialogOpen}
              configuredDisciplineIds={configuredDisciplineIds}
              allDisciplines={allDisciplines}
              appointments={appointments}
              people={people}
              selectedParticipatingIds={selectedParticipatingIds}
              setSelectedParticipatingIds={setSelectedParticipatingIds}
              busy={busy}
              setBusy={setBusy}
              onUpdateParticipatingDisciplines={updateParticipatingDisciplines}
            />
          ) : undefined
        }
      />

      <ContentSurface variant="card" className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <PageToolbar
          variant="attached"
          search={
            <SearchInput
              id="team-search"
              aria-label="搜索项目专业"
              shortcut="/"
              placeholder="专业名称"
              value={search}
              onChange={setSearch}
            />
          }
        />

        <div className="grid min-h-0 flex-1 overflow-hidden lg:grid-cols-[280px_minmax(0,1fr)]">
          <SelectionList
            title="已配置参与专业"
            count={`${visibleDisciplines.length} 个专业`}
            icon={<Users />}
            ariaLabel="选择参与专业"
            className="rounded-none border-0 border-b border-border lg:border-b-0 lg:border-r"
            empty={
              visibleDisciplines.length ? undefined : (
                <SelectionListEmpty
                  title="没有匹配的专业"
                  detail="调整搜索条件后再试。"
                  action={
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setSearch('')}
                    >
                      清除搜索
                    </Button>
                  }
                />
              )
            }
          >
            {visibleDisciplines.map((item) => {
              const count = appointments.filter(
                (appointment) => appointment.disciplineId === item.id && appointment.active,
              ).length
              const activeLead = appointments.find(
                (appointment) =>
                  appointment.disciplineId === item.id &&
                  appointment.role === '专业负责人' &&
                  appointment.active,
              )
              const leadName = activeLead
                ? people.find((p) => p.id === activeLead.personId)?.name
                : undefined
              return (
                <SelectionRow
                  key={item.id}
                  selected={disciplineId === item.id}
                  onClick={() => {
                    setSelectedDiscipline(item.id)
                    setFormError('')
                  }}
                  leading={
                    <span
                      className={cn(
                        'grid size-9 place-items-center rounded-lg transition-colors',
                        disciplineId === item.id
                          ? 'bg-accent text-accent-foreground'
                          : 'bg-surface-secondary text-muted-foreground group-hover:bg-card',
                      )}
                    >
                      <Users size={16} strokeWidth={1.75} aria-hidden="true" />
                    </span>
                  }
                  title={item.name}
                  meta={leadName ? `专业负责人：${leadName}` : '尚未配置专业负责人'}
                  status={
                    leadName ? (
                      <span className="tabular text-supporting text-muted-foreground">
                        {count} 人
                      </span>
                    ) : (
                      <ToneBadge tone="warning">待配负责人</ToneBadge>
                    )
                  }
                />
              )
            })}
          </SelectionList>

          <div className="flex min-h-0 min-w-0 flex-col overflow-hidden bg-card">
            <div className="shrink-0 border-b border-border p-4">
              <SectionHeading
                title={`${discipline?.name ?? '专业'}团队配置`}
                actions={
                  <div className="flex items-center gap-2">
                    <ToneBadge tone="brand">{activeAppointments.length} 项有效</ToneBadge>
                    {canManage ? (
                      <TeamCandidatesDialog
                        open={formOpen}
                        onOpenChange={setFormOpen}
                        disciplineName={discipline?.name ?? '专业'}
                        people={people}
                        candidateRows={candidateRows}
                        setCandidateRows={setCandidateRows}
                        qualificationsFor={qualificationsFor}
                        updateCandidate={updateCandidate}
                        removeCandidate={removeCandidate}
                        busy={busy}
                        formError={formError}
                        setFormError={setFormError}
                        onSave={saveCandidates}
                      />
                    ) : null}
                  </div>
                }
              />
            </div>

            <TableViewport
              key={disciplineId}
              className="app-detail-view min-h-0 flex-1 rounded-none border-0"
              aria-label={`${discipline?.name ?? ''}团队成员`}
            >
              <TeamAppointmentsContent
                disciplineName={discipline?.name ?? ''}
                projectLeadId={project.leadId}
                activeAppointments={activeAppointments}
                historyAppointments={historyAppointments}
                people={people}
                qualifications={qualifications}
                date={date}
                canManage={canManage}
                busy={busy}
                onEndAppointment={(id) => void endAppointment(id)}
              />
            </TableViewport>
          </div>
        </div>
      </ContentSurface>
    </AppPage>
  )
}
