import {
  RowActions,
  TableViewport,
  WorkspaceSearch,
  WorkspaceSplit,
  WorkspaceToolbar,
} from '@swhi/system-ui/patterns/workspace'
import { SelectionList, SelectionListEmpty, SelectionRow } from '@swhi/system-ui/patterns/selection-list'
import { matchesWorkspaceSearch } from '@swhi/system-ui/lib/workspace-search'
import { useEffect, useState, type FormEvent } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { Plus, UserMinus, UserPlus, UserRoundCheck, Users, X } from '@swhi/system-ui/icons'
import {
  BackLink,
  Empty,
  Failure,
  Loading,
  PageCanvas,
  PageHeader,
  PageLayout,
  Panel,
  SectionHeading,
  Select,
  Status,
  ToneBadge,
} from '@swhi/system-ui/patterns/patterns'
import { useProduction } from '@/stores/production'
import { useProjectSetup } from '@/stores/project-setup'
import { canManageProject, canManageStageTeam } from '@/services/production'
import { TEAM_ROLES, type TeamAppointmentInput } from '@/services/team'
import { Checkbox } from '@swhi/system-ui/ui/checkbox'
import type { TeamRole } from '@/types/domain'
import { cn } from '@swhi/system-ui/lib/cn'
import { notify, messageOf } from '@swhi/system-ui/lib/feedback'
import { useConfirm } from '@swhi/system-ui/patterns/confirm-context'
import { Alert, AlertDescription } from '@swhi/system-ui/ui/alert'
import { DropdownMenuItem } from '@swhi/system-ui/ui/dropdown-menu'
import { FormField } from '@swhi/system-ui/patterns/form'
import { Avatar, AvatarFallback } from '@swhi/system-ui/ui/avatar'
import { Button } from '@swhi/system-ui/ui/button'
import { Input } from '@swhi/system-ui/ui/input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@swhi/system-ui/ui/dialog'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@swhi/system-ui/ui/table'

interface CandidateDraft {
  key: string
  role: TeamRole
  personId: string
  qualificationId: string
  responsibility: string
  commitmentNote: string
}

let candidateSequence = 0
function emptyCandidate(): CandidateDraft {
  return {
    key: `candidate-${++candidateSequence}`,
    role: '设计',
    personId: '',
    qualificationId: '',
    responsibility: '',
    commitmentNote: '',
  }
}

function currentDate() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date())
}

export function Team() {
  const { projectId = '', stageId = '' } = useParams()
  const production = useProduction((state) => state.data)
  const actorId = useProduction((state) => state.actorId)
  const { data, loading, error, load, addTeamAppointments, endTeamAppointment, updateParticipatingDisciplines } = useProjectSetup()
  const [params, setParams] = useSearchParams()
  const search = params.get('q') ?? ''
  const setSearch = (value: string) => setParams((current) => {
    const next = new URLSearchParams(current)
    if (value) next.set('q', value)
    else next.delete('q')
    return next
  }, { replace: true })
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
  const stage = production?.stages.find((item) => item.id === stageId && item.projectId === projectId)
  const appointments = data?.teamAppointments.filter((item) => item.projectId === projectId && item.stageId === stageId) ?? []
  const allDisciplines = production?.disciplines ?? []
  const configuredDisciplineIds = project?.participatingDisciplineIds?.length
    ? project.participatingDisciplineIds
    : allDisciplines.map((item) => item.id)
  const disciplines = allDisciplines.filter((item) => configuredDisciplineIds.includes(item.id))
  const visibleDisciplines = disciplines.filter((item) => matchesWorkspaceSearch(search, item.name))
  const disciplineId = (selectedDiscipline && disciplines.some((item) => item.id === selectedDiscipline))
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
  const canManage = !!project && !!stage && canManageStageTeam(project.id, stage.id, disciplineId, actorId)
  const date = currentDate()

  function qualificationsFor(row: CandidateDraft) {
    if (!row.personId || (row.role !== '校核' && row.role !== '审查')) return []
    return qualifications.filter((item) =>
      item.personId === row.personId && item.role === row.role && item.validFrom <= date && item.validTo >= date,
    )
  }

  function updateCandidate(key: string, patch: Partial<CandidateDraft>) {
    setCandidateRows((rows) => rows.map((row) => row.key === key ? { ...row, ...patch } : row))
  }

  function removeCandidate(key: string) {
    setCandidateRows((rows) => rows.length > 1 ? rows.filter((row) => row.key !== key) : rows)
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
      <PageLayout>
        <PageCanvas>
          <Loading />
        </PageCanvas>
      </PageLayout>
    )
  }
  if (error && !data) {
    return (
      <PageLayout>
        <PageCanvas>
          <Failure error={error} retry={() => void load()} />
        </PageCanvas>
      </PageLayout>
    )
  }
  if (!project || !stage) {
    return (
      <PageLayout>
        <PageCanvas>
          <Empty
            title="项目或阶段不可用"
            detail="请从有权限的项目空间重新进入项目团队。"
            action={<BackLink to="/projects" label="返回全部项目" />}
          />
        </PageCanvas>
      </PageLayout>
    )
  }

  return (
    <PageLayout>
      <PageHeader
        title="项目团队"
        meta={
          <>
            <ToneBadge tone="brand">{disciplines.length} 个参与专业</ToneBadge>
            <ToneBadge tone="neutral">{appointments.filter((item) => item.active).length} 项有效任命</ToneBadge>
          </>
        }
      >
        {canConfigureDisciplines ? (
          <Dialog
            open={disciplinesDialogOpen}
            onOpenChange={(open) => {
              if (open) setSelectedParticipatingIds(configuredDisciplineIds)
              setDisciplinesDialogOpen(open)
            }}
          >
            <DialogTrigger asChild>
              <Button variant="outline" size="sm" className="h-9 gap-1.5" type="button">
                <Users size={14} />
                配置参与专业
              </Button>
            </DialogTrigger>
            <DialogContent
              className="sm:max-w-lg"
              footer={
                <DialogFooter>
                  <Button
                    type="button"
                    disabled={busy || !selectedParticipatingIds.length}
                    onClick={async () => {
                      setBusy(true)
                      try {
                        await updateParticipatingDisciplines(projectId, stageId, selectedParticipatingIds)
                        setDisciplinesDialogOpen(false)
                        notify.success(`已更新本项目参与专业（共 ${selectedParticipatingIds.length} 个）`)
                      } catch (caught) {
                        notify.error(messageOf(caught, '参与专业配置失败，请重试。'))
                      } finally {
                        setBusy(false)
                      }
                    }}
                  >
                    保存参与专业
                  </Button>
                </DialogFooter>
              }
            >
              <DialogHeader>
                <DialogTitle>配置本项目参与专业</DialogTitle>
                <DialogDescription>由项目设总勾选参与本项目策划与设计的专业；项目策划只能从已配置参与专业中选择。</DialogDescription>
              </DialogHeader>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {allDisciplines.map((item) => {
                  const checked = selectedParticipatingIds.includes(item.id)
                  const lead = appointments.find((a) => a.disciplineId === item.id && a.role === '专业负责人' && a.active)
                  const leadName = lead ? people.find((p) => p.id === lead.personId)?.name : undefined
                  return (
                    <label
                      key={item.id}
                      className={cn(
                        'flex cursor-pointer items-center justify-between gap-2 rounded-xl border p-3 transition-colors',
                        checked ? 'border-primary/40 bg-accent/40' : 'border-border bg-card hover:bg-muted/30',
                      )}
                    >
                      <span className="flex items-center gap-2 text-control font-medium text-foreground">
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(value) => {
                            setSelectedParticipatingIds((current) =>
                              value === true ? [...new Set([...current, item.id])] : current.filter((id) => id !== item.id),
                            )
                          }}
                        />
                        {item.name}
                      </span>
                      <span className="text-supporting text-muted-foreground">
                        {leadName ? `负责人：${leadName}` : '待配负责人'}
                      </span>
                    </label>
                  )
                })}
              </div>
            </DialogContent>
          </Dialog>
        ) : null}
      </PageHeader>

      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 px-0.5 text-supporting">
        <span className="inline-flex items-center gap-1.5 font-medium text-muted-foreground">
          <UserRoundCheck size={14} className="text-primary" aria-hidden="true" />
          项目设总
        </span>
        <strong className="text-control font-semibold text-foreground">{leader?.name ?? '待指定'}</strong>
        <span className="text-muted-foreground">{leader?.department ?? '立项记录中的负责人'}</span>
      </div>


        <WorkspaceToolbar
          standalone
          search={
            <WorkspaceSearch
              id="team-search"
              label="搜索项目专业"
              placeholder="专业名称"
              value={search}
              onChange={setSearch}
            />
          }
        />


      <WorkspaceSplit>
        <SelectionList
          title="已配置参与专业"
          count={`${visibleDisciplines.length} 个专业`}
          icon={<Users />}
          ariaLabel="选择参与专业"
          empty={
            visibleDisciplines.length ? undefined : (
              <SelectionListEmpty title="没有匹配的专业" detail="调整搜索条件后再试。" action={<Button type="button" variant="outline" size="sm" className="h-9" onClick={() => setSearch('')}>清除搜索</Button>} />
            )
          }
          footer="左侧仅展示本项目已配置的参与专业；每个专业维护一名有效负责人，变更自动留存交接历史。"
        >
          {visibleDisciplines.map((item) => {
            const count = appointments.filter((appointment) => appointment.disciplineId === item.id && appointment.active).length
            const activeLead = appointments.find((appointment) => appointment.disciplineId === item.id && appointment.role === '专业负责人' && appointment.active)
            const leadName = activeLead ? people.find((p) => p.id === activeLead.personId)?.name : undefined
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
                    <span className="tabular text-supporting text-muted-foreground">{count} 人</span>
                  ) : (
                    <ToneBadge tone="warning">待配负责人</ToneBadge>
                  )
                }
              />
            )
          })}
        </SelectionList>

        <Panel className="flex min-h-0 min-w-0 flex-col overflow-hidden">
          <div className="shrink-0 border-b border-border p-4">
            <SectionHeading
              title={`${discipline?.name ?? '专业'}团队配置`}
              actions={<ToneBadge tone="brand">{activeAppointments.length} 项有效</ToneBadge>}
            />
          </div>

          <TableViewport
            key={disciplineId}
            className="app-detail-view min-h-0 flex-1 rounded-none border-0"
            aria-label={`${discipline?.name ?? ''}团队成员`}
          >
            {activeAppointments.length ? (
              <Table containerProps={null} className="w-full text-control">
                <TableCaption className="sr-only">{discipline?.name ?? ''}团队候选人</TableCaption>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="whitespace-nowrap pl-4">岗位</TableHead>
                    <TableHead>人员</TableHead>
                    <TableHead className="hidden md:table-cell">职责与依据</TableHead>
                    <TableHead className="hidden md:table-cell">任命信息</TableHead>
                    <TableHead className="pr-4 text-right">
                      <span className="sr-only">操作</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {activeAppointments.map((appointment) => {
                    const person = people.find((item) => item.id === appointment.personId)
                    const qualification = qualifications.find((item) => item.id === appointment.qualificationId)
                    const qualificationCurrent = qualification && qualification.validFrom <= date && qualification.validTo >= date
                    return (
                      <TableRow key={appointment.id}>
                        <TableCell className="whitespace-nowrap pl-4 align-top">
                          <strong className="text-control font-semibold text-foreground">{appointment.role}</strong>
                        </TableCell>
                        <TableCell className="align-top">
                          <div className="flex items-start gap-2">
                            <Avatar className="size-7">
                              <AvatarFallback className="bg-accent text-supporting font-medium text-accent-foreground">
                                {person?.name.slice(0, 1) ?? '?'}
                              </AvatarFallback>
                            </Avatar>
                            <div className="min-w-0">
                              <p className="truncate text-control font-medium text-foreground">{person?.name ?? '未知人员'}</p>
                              <p className="truncate text-supporting text-muted-foreground">{person?.department ?? ''}</p>
                              <div className="mt-2 space-y-1 text-supporting leading-relaxed text-muted-foreground md:hidden">
                                <p className="text-balance">{appointment.responsibility}</p>
                                {appointment.qualificationRef ? <p>资格依据：{appointment.qualificationRef}</p> : null}
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                  <Status value="在任" />
                                  <span className="tabular">{appointment.effectiveFrom} 起</span>
                                </div>
                              </div>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="hidden max-w-[360px] whitespace-normal align-top md:table-cell">
                          <span className="block text-control leading-relaxed text-foreground">{appointment.responsibility}</span>
                          {appointment.qualificationRef ? (
                            <small className="mt-1 block text-supporting leading-relaxed text-muted-foreground">
                              资格依据：{appointment.qualificationRef}
                              {qualification ? ` · 有效至 ${qualification.validTo}` : ' · 资格记录待核对'}
                            </small>
                          ) : null}
                          {appointment.commitmentNote ? (
                            <small className="mt-1 block text-supporting leading-relaxed text-muted-foreground">
                              承诺说明：{appointment.commitmentNote}
                            </small>
                          ) : null}
                        </TableCell>
                        <TableCell className="hidden align-top md:table-cell">
                          <div className="grid justify-items-start gap-1">
                            <Status value="在任" />
                            {qualification ? (
                              <small
                                className={cn(
                                  'text-supporting',
                                  qualificationCurrent ? 'text-muted-foreground' : 'text-danger',
                                )}
                              >
                                {qualificationCurrent
                                  ? `资格有效至 ${qualification.validTo}`
                                  : `资格已过期（${qualification.validTo}）`}
                              </small>
                            ) : null}
                            <small className="tabular text-supporting text-muted-foreground">{appointment.effectiveFrom} 起</small>
                          </div>
                        </TableCell>
                        <TableCell className="pr-4 text-right align-top">
                          {canManage && appointment.personId !== project.leadId ? (
                            <RowActions
                              label={`${person?.name ?? '人员'}任命操作`}
                              className="ml-auto"
                            >
                              <DropdownMenuItem
                                disabled={busy}
                                className="text-danger focus:bg-danger-soft focus:text-danger"
                                onSelect={() => void endAppointment(appointment.id)}
                              >
                                <UserMinus size={14} aria-hidden="true" />
                                结束任命
                              </DropdownMenuItem>
                            </RowActions>
                          ) : null}
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            ) : (
              <div className="p-4">
                <Empty
                  title="此专业暂未配置候选人"
                  detail="设总或有权限的专业负责人可以在下方一次配置多名岗位候选人。"
                />
              </div>
            )}

            {historyAppointments.length > 0 ? (
              <div className="border-t border-border p-4">
                <SectionHeading
                  level={3}
                  title="已结束任命"
                />
                <div className="mt-3 space-y-2">
                  {historyAppointments.map((appointment) => (
                    <div
                      key={appointment.id}
                      className="grid gap-1 rounded-xl bg-surface-secondary px-3.5 py-2.5 sm:grid-cols-[minmax(0,120px)_72px_minmax(0,1fr)_auto] sm:items-baseline"
                    >
                      <span className="text-control font-medium text-foreground">
                        {people.find((person) => person.id === appointment.personId)?.name ?? '未知人员'}
                      </span>
                      <strong className="text-control font-medium text-muted-foreground">{appointment.role}</strong>
                      <span className="text-supporting leading-relaxed text-muted-foreground">{appointment.responsibility}</span>
                      <small className="tabular text-supporting text-muted-foreground">
                        {appointment.effectiveFrom} — {appointment.effectiveTo ?? '已结束'}
                      </small>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="border-t border-border p-4">
              <SectionHeading title="岗位与任务分派" />
              <p className="mt-2 text-control leading-relaxed text-muted-foreground">
                团队记录维护各专业的有效候选人；策划草稿为每个专业工作包指定唯一负责人并随批准版本发布。任务主办与协作人再于“任务分解与派工”中按岗位分别配置。任命结束后历史仍保留。
              </p>
            </div>
          </TableViewport>

          {canManage ? (
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border p-4">
              <p className="max-w-xl text-supporting leading-relaxed text-muted-foreground">
                整批校验后一次保存；同岗位可有多人
              </p>
              <Dialog
                open={formOpen}
                onOpenChange={(open) => {
                  setFormOpen(open)
                  setFormError('')
                  if (!open) setCandidateRows([emptyCandidate()])
                }}
              >
                <DialogTrigger asChild>
                  <Button type="button" className="h-10 gap-2 px-4">
                    <UserPlus size={15} aria-hidden="true" />
                    配置本专业候选人
                  </Button>
                </DialogTrigger>
                <DialogContent
                  className="max-h-[85vh] rounded-3xl sm:max-w-3xl"
                  footer={
                    <DialogFooter>
                      <Button type="submit" form="team-candidates-form" disabled={busy} className="gap-1.5">
                        <UserPlus size={15} />
                        {busy ? '正在保存…' : `保存 ${candidateRows.length} 项任命`}
                      </Button>
                    </DialogFooter>
                  }
                >
                  <DialogHeader>
                    <DialogTitle>配置本专业人员与候选人</DialogTitle>
                    <DialogDescription>
                      {candidateRows.some((row) => row.role === '专业负责人')
                        ? '专业负责人按唯一有效任命管理，变更后自动留存历史交接记录；设计、校核、审查等岗位可配置多名候选人。'
                        : '设计、校核、审查等岗位可一次配置多名候选人，具体主办和协作人员在任务派工中确定。'}
                    </DialogDescription>
                  </DialogHeader>
                  <form id="team-candidates-form" onSubmit={(event) => void saveCandidates(event)} className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-supporting text-muted-foreground">
                        {discipline?.name ?? '专业'} · 岗位与人员为必填项，岗位职责为选填
                      </p>
                      <Button
                        variant="outline"
                        size="sm"
                        type="button"
                        className="h-8"
                        onClick={() => setCandidateRows((rows) => [...rows, emptyCandidate()])}
                      >
                        <Plus size={14} />
                        添加一行
                      </Button>
                    </div>

                    <div className="space-y-3">
                      {candidateRows.map((row, index) => {
                        const availableQualifications = qualificationsFor(row)
                        const needsQualification = row.role === '校核' || row.role === '审查'
                        return (
                          <div key={row.key} className="rounded-xl border border-border bg-muted/25 p-3">
                            <div className="mb-2 flex items-center justify-between gap-2">
                              <span className="grid size-6 place-items-center rounded-md border border-border bg-card text-supporting font-semibold tabular text-muted-foreground">
                                {index + 1}
                              </span>
                              <Button
                                variant="ghost"
                                size="icon"
                                type="button"
                                className="size-7 text-muted-foreground"
                                aria-label={`移除第 ${index + 1} 行`}
                                title="移除本行"
                                disabled={candidateRows.length === 1}
                                onClick={() => removeCandidate(row.key)}
                              >
                                <X size={15} />
                              </Button>
                            </div>
                            <div className="grid gap-3 sm:grid-cols-2">
                              <Select
                                label="岗位"
                                size="standard"
                                value={row.role}
                                onChange={(value) => updateCandidate(row.key, { role: value as TeamRole, qualificationId: '' })}
                                options={TEAM_ROLES.map((value) => ({ value, label: value }))}
                              />
                              <Select
                                label="人员"
                                size="wide"
                                value={row.personId}
                                onChange={(value) => updateCandidate(row.key, { personId: value, qualificationId: '' })}
                                options={[
                                  { value: '', label: '请选择人员' },
                                  ...people.map((person) => ({ value: person.id, label: `${person.name} · ${person.department}` })),
                                ]}
                              />
                              {needsQualification ? (
                                <Select
                                  label="有效资格依据"
                                  size="wide"
                                  value={row.qualificationId}
                                  onChange={(value) => updateCandidate(row.key, { qualificationId: value })}
                                  disabled={!row.personId || !availableQualifications.length}
                                  options={[
                                    {
                                      value: '',
                                      label: availableQualifications.length
                                        ? '请选择有效资格'
                                        : row.personId
                                          ? '暂无有效资格记录'
                                          : '先选择人员',
                                    },
                                    ...availableQualifications.map((item) => ({
                                      value: item.id,
                                      label: `${item.reference} · 至 ${item.validTo}`,
                                    })),
                                  ]}
                                />
                              ) : (
                                <p className="self-end rounded-md border border-dashed border-border px-3 py-2 text-supporting text-muted-foreground">
                                  此岗位不要求校审资格
                                </p>
                              )}
                              <FormField
                                label="岗位职责（选填）"
                                htmlFor={`candidate-responsibility-${row.key}`}
                                className="sm:col-span-2"
                              >
                                <Input
                                  id={`candidate-responsibility-${row.key}`}
                                  maxLength={500}
                                  value={row.responsibility}
                                  onChange={(event) => updateCandidate(row.key, { responsibility: event.target.value })}
                                  placeholder="选填，例如：水工专业成果设计"
                                  className="h-10 text-control"
                                />
                              </FormField>
                              <FormField
                                label="承诺说明（如适用）"
                                htmlFor={`candidate-commitment-${row.key}`}
                                className="sm:col-span-2"
                              >
                                <Input
                                  id={`candidate-commitment-${row.key}`}
                                  maxLength={500}
                                  value={row.commitmentNote}
                                  onChange={(event) => updateCandidate(row.key, { commitmentNote: event.target.value })}
                                  placeholder="按适用制度填写"
                                  className="h-10 text-control"
                                />
                              </FormField>
                            </div>
                            {needsQualification && row.personId && !availableQualifications.length ? (
                              <p className="mt-2 text-supporting leading-relaxed text-warning">
                                此人员没有当前有效的{row.role}资格。可改选人员；过期记录不能用于新增任命。
                              </p>
                            ) : null}
                          </div>
                        )
                      })}
                    </div>

                    {formError ? (
                      <Alert variant="destructive" className="border-danger/20 bg-danger-soft px-3 py-2 text-danger">
                        <AlertDescription className="text-supporting leading-relaxed">{formError}</AlertDescription>
                      </Alert>
                    ) : null}

                    <p className="text-supporting leading-relaxed text-muted-foreground">
                      若任一行缺少有效资格或与现有人员重复，整批都会被拒绝。
                    </p>
                  </form>
                </DialogContent>
              </Dialog>
            </div>
          ) : (
            <p className="shrink-0 border-t border-border px-4 py-3 text-supporting leading-relaxed text-muted-foreground">
              当前仅可查看此专业；专业负责人可调整本人负责专业的候选人配置。
            </p>
          )}

        </Panel>
      </WorkspaceSplit>
    </PageLayout>
  )
}
