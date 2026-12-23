import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import { Plus, UserMinus, Users } from '@swhi/system-ui/icons'
import {
  AppPage,
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  PageHeader,
  Panel,
  SelectControl,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  ToneBadge,
  messageOf,
  notify,
} from '@swhi/system-ui'
import {
  Empty,
  FormField,
  Loading,
  PageCanvas,
  SectionHeading,
  SelectionList,
  SelectionListEmpty,
  SelectionRow,
  TableViewport,
  WorkspaceSplit,
  useConfirm,
} from '@swhi/system-ui/patterns'
import { useProduction } from '@/stores/production'
import type { EnterpriseUserOption } from '@/services/enterprise-archiving'
import {
  TEAM_ROLE_TYPES,
  deleteRoleCandidate,
  loadCurrentTeam,
  loadRoleCandidates,
  loadSpecialtyOptions,
  loadTeamHistory,
  loadTeamUsers,
  saveProjectTeam,
  saveRoleCandidate,
  specialtyLabelOf,
  type SpecialtyOption,
} from '@/services/enterprise-team'
import type { PmProjectRoleCandidateVo, PmProjectSpecialtyVo, PmProjectTeamVo } from '@swhi/api-client/legacy/enterprise-pm'

interface DraftItem {
  specialtyValue: string
  leadUserId: string
}

export function HostedTeam() {
  const { projectId = '' } = useParams()
  const project = useProduction((state) => state.data?.projects.find((item) => item.id === projectId))
  const actorId = useProduction((state) => state.actorId)
  const confirm = useConfirm()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [team, setTeam] = useState<PmProjectTeamVo>({ specialties: [] })
  const [history, setHistory] = useState<PmProjectSpecialtyVo[]>([])
  const [candidates, setCandidates] = useState<PmProjectRoleCandidateVo[]>([])
  const [specialties, setSpecialties] = useState<SpecialtyOption[]>([])
  const [users, setUsers] = useState<EnterpriseUserOption[]>([])
  const [selected, setSelected] = useState('')
  const [configOpen, setConfigOpen] = useState(false)
  const [draft, setDraft] = useState<DraftItem[]>([])
  const [candidateOpen, setCandidateOpen] = useState(false)
  const [candidateRole, setCandidateRole] = useState<(typeof TEAM_ROLE_TYPES)[number]>('设计')
  const [candidateUserId, setCandidateUserId] = useState('')
  const [busy, setBusy] = useState(false)

  const currentSpecialties = team.specialties ?? []
  const selectedSpecialty = currentSpecialties.find((item) => item.specialtyValue === selected) ?? currentSpecialties[0]
  const selectedValue = selectedSpecialty?.specialtyValue ?? ''
  const selectedCandidates = candidates.filter((item) => item.specialtyValue === selectedValue)
  const canManage = Boolean(project && (project.leadId === actorId || team.chiefUserId === actorId || !team.chiefUserId))
  const userOptions = useMemo(
    () => users.map((user) => ({ value: user.userId, label: user.nickName || user.userName || user.userId })),
    [users],
  )

  async function reload() {
    setLoading(true)
    setError('')
    try {
      const [nextTeam, nextHistory, nextCandidates, nextSpecialties, nextUsers] = await Promise.all([
        loadCurrentTeam(projectId),
        loadTeamHistory(projectId),
        loadRoleCandidates(projectId),
        loadSpecialtyOptions(),
        loadTeamUsers(),
      ])
      setTeam(nextTeam)
      setHistory(nextHistory)
      setCandidates(nextCandidates)
      setSpecialties(nextSpecialties)
      setUsers(nextUsers)
      setSelected((current) => current || nextTeam.specialties?.[0]?.specialtyValue || '')
    } catch (cause) {
      setError(messageOf(cause, '项目团队加载失败，请稍后重试。'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void reload()
  }, [projectId])

  function openConfig() {
    const existing = new Map((team.specialties ?? []).map((item) => [item.specialtyValue ?? '', item.leadUserId ?? '']))
    setDraft(
      specialties.map((item) => ({
        specialtyValue: item.value,
        leadUserId: existing.get(item.value) ?? '',
      })),
    )
    setConfigOpen(true)
  }

  async function saveConfig(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    try {
      await saveProjectTeam(
        projectId,
        draft.filter((item) => item.leadUserId).map((item) => ({
          specialtyValue: item.specialtyValue,
          leadUserId: item.leadUserId,
        })),
      )
      setConfigOpen(false)
      notify.success('项目团队已保存')
      await reload()
    } catch (cause) {
      notify.error(messageOf(cause, '保存项目团队失败，请重试。'))
    } finally {
      setBusy(false)
    }
  }

  async function saveCandidate(event: FormEvent) {
    event.preventDefault()
    if (!selectedValue) return
    setBusy(true)
    try {
      await saveRoleCandidate({
        pmProjectId: projectId,
        specialtyValue: selectedValue,
        roleType: candidateRole,
        userId: candidateUserId,
      })
      setCandidateOpen(false)
      setCandidateUserId('')
      notify.success('岗位候选人已保存')
      await reload()
    } catch (cause) {
      notify.error(messageOf(cause, '保存岗位候选人失败，请重试。'))
    } finally {
      setBusy(false)
    }
  }

  async function removeCandidate(row: PmProjectRoleCandidateVo) {
    if (!row.id) return
    const accepted = await confirm({
      title: '移除这名岗位候选人？',
      description: `${row.userName || row.userId || '该人员'} 将不再作为本专业${row.roleType || ''}候选人。`,
      confirmLabel: '移除',
      tone: 'danger',
    })
    if (!accepted) return
    setBusy(true)
    try {
      await deleteRoleCandidate(projectId, row.id)
      notify.success('岗位候选人已移除')
      await reload()
    } catch (cause) {
      notify.error(messageOf(cause, '移除岗位候选人失败，请重试。'))
    } finally {
      setBusy(false)
    }
  }

  if (!project) {
    return (
      <AppPage layout="viewport">
        <Empty fill title="项目不可用" detail="请从项目列表重新进入项目团队。" />
      </AppPage>
    )
  }
  if (loading) {
    return (
      <AppPage layout="viewport">
        <PageCanvas>
          <Loading />
        </PageCanvas>
      </AppPage>
    )
  }
  if (error) {
    return (
      <AppPage layout="viewport">
        <Empty fill title="项目团队加载失败" detail={error} action={<Button size="sm" variant="outline" onClick={() => void reload()}>重试</Button>} />
      </AppPage>
    )
  }

  return (
    <AppPage layout="viewport">
      <PageHeader
        title="项目团队"
        meta={
          <>
            <ToneBadge tone="brand">{currentSpecialties.length} 个专业</ToneBadge>
            <ToneBadge tone="neutral">{candidates.length} 名岗位候选人</ToneBadge>
          </>
        }
        actions={
          canManage ? (
            <Button type="button" onClick={openConfig}>
              <Users size={14} />
              配置专业与负责人
            </Button>
          ) : undefined
        }
      />
      <p className="text-supporting text-muted-foreground">
        项目设总：{team.chiefUserName || project.leadId || '待指定'}。先保存专业负责人，再为各专业配置设计、校核、审查候选人。
      </p>

      {!currentSpecialties.length ? (
        <Empty
          fill
          title="尚未配置项目团队"
          detail="新建项目后需要先选择参与专业，并为每个专业指定一名负责人。"
          action={canManage ? <Button type="button" onClick={openConfig}>配置专业与负责人</Button> : undefined}
        />
      ) : (
        <WorkspaceSplit>
          <SelectionList
            title="已配置专业"
            count={`${currentSpecialties.length} 个专业`}
            icon={<Users />}
            ariaLabel="选择项目专业"
            empty={<SelectionListEmpty title="没有专业" detail="请先配置专业与负责人。" />}
          >
            {currentSpecialties.map((item) => (
              <SelectionRow
                key={item.specialtyValue || item.id}
                selected={selectedValue === item.specialtyValue}
                onClick={() => setSelected(item.specialtyValue ?? '')}
                title={specialtyLabelOf(item.specialtyValue ?? '', specialties, item.specialtyLabel)}
                meta={item.leadUserName ? `专业负责人：${item.leadUserName}` : '尚未配置专业负责人'}
              />
            ))}
          </SelectionList>
          <Panel className="flex min-h-0 min-w-0 flex-col overflow-hidden">
            <div className="shrink-0 border-b border-border p-4">
              <SectionHeading
                title={`${specialtyLabelOf(selectedValue, specialties, selectedSpecialty?.specialtyLabel)}团队配置`}
                actions={
                  canManage ? (
                    <Button type="button" size="sm" onClick={() => setCandidateOpen(true)}>
                      <Plus size={14} />
                      添加候选人
                    </Button>
                  ) : undefined
                }
              />
            </div>
            <TableViewport className="min-h-0 flex-1 rounded-none border-0" aria-label="岗位候选人">
              {selectedCandidates.length ? (
                <Table containerProps={null}>
                  <TableHeader>
                    <TableRow>
                      <TableHead>岗位</TableHead>
                      <TableHead>人员</TableHead>
                      <TableHead>职责</TableHead>
                      <TableHead className="text-right">操作</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {selectedCandidates.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell>{row.roleType || '—'}</TableCell>
                        <TableCell>{row.userName || row.userId || '—'}</TableCell>
                        <TableCell>{row.dutyDesc || '—'}</TableCell>
                        <TableCell className="text-right">
                          {canManage ? (
                            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void removeCandidate(row)}>
                              <UserMinus size={14} />
                              移除
                            </Button>
                          ) : null}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <div className="p-4">
                  <Empty title="此专业暂未配置候选人" detail="保存专业负责人后，可继续添加设计、校核、审查候选人。" />
                </div>
              )}
            </TableViewport>
            {history.length ? (
              <div className="border-t border-border p-4">
                <SectionHeading level={3} title="任命历史" />
                <div className="mt-3 space-y-2">
                  {history.map((item) => (
                    <p key={item.id} className="text-supporting text-muted-foreground">
                      {specialtyLabelOf(item.specialtyValue ?? '', specialties, item.specialtyLabel)} · {item.leadUserName || item.leadUserId || '未指定'}
                      {item.inUse === '0' ? ' · 已离任' : ''}
                    </p>
                  ))}
                </div>
              </div>
            ) : null}
          </Panel>
        </WorkspaceSplit>
      )}

      <Dialog open={configOpen} onOpenChange={setConfigOpen}>
        <DialogContent className="sm:max-w-lg">
          <form className="space-y-3" onSubmit={(event) => void saveConfig(event)}>
            <DialogHeader>
              <DialogTitle>配置专业与负责人</DialogTitle>
              <DialogDescription>勾选专业后必须指定负责人。保存会覆盖当前完整名单。</DialogDescription>
            </DialogHeader>
            <div className="grid max-h-[50vh] gap-2 overflow-auto">
              {draft.map((item, index) => {
                const option = specialties.find((row) => row.value === item.specialtyValue)
                const checked = Boolean(item.leadUserId)
                return (
                  <div key={item.specialtyValue} className="grid gap-2 rounded-xl border border-border p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                    <label className="flex items-center gap-2 text-control">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={(value) => {
                          setDraft((rows) =>
                            rows.map((row, rowIndex) =>
                              rowIndex === index ? { ...row, leadUserId: value === true ? row.leadUserId || users[0]?.userId || '' : '' } : row,
                            ),
                          )
                        }}
                      />
                      {option?.label || item.specialtyValue}
                    </label>
                    <SelectControl
                      label="专业负责人"
                      width="full"
                      value={item.leadUserId}
                      options={[{ value: '', label: '请选择负责人' }, ...userOptions]}
                      onChange={(leadUserId) => {
                        setDraft((rows) => rows.map((row, rowIndex) => (rowIndex === index ? { ...row, leadUserId } : row)))
                      }}
                    />
                  </div>
                )
              })}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setConfigOpen(false)}>取消</Button>
              <Button type="submit" disabled={busy}>保存团队</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={candidateOpen} onOpenChange={setCandidateOpen}>
        <DialogContent>
          <form className="space-y-3" onSubmit={(event) => void saveCandidate(event)}>
            <DialogHeader>
              <DialogTitle>添加岗位候选人</DialogTitle>
              <DialogDescription>为当前专业配置设计、校核或审查候选人。</DialogDescription>
            </DialogHeader>
            <FormField label="岗位" required>
              <SelectControl
                label="岗位"
                width="full"
                value={candidateRole}
                options={TEAM_ROLE_TYPES.map((value) => ({ value, label: value }))}
                onChange={(value) => setCandidateRole(value as (typeof TEAM_ROLE_TYPES)[number])}
              />
            </FormField>
            <FormField label="人员" required>
              <SelectControl
                label="人员"
                width="full"
                value={candidateUserId}
                options={[{ value: '', label: '请选择人员' }, ...userOptions]}
                onChange={setCandidateUserId}
              />
            </FormField>
            <Input className="hidden" value={selectedValue} readOnly />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCandidateOpen(false)}>取消</Button>
              <Button type="submit" disabled={busy || !candidateUserId}>保存候选人</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </AppPage>
  )
}
