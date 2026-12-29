import { matchesWorkspaceSearch } from '@swhi/system-ui/lib/workspace-search'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import { Plus, UserMinus, Users } from '@swhi/system-ui/icons'
import {
  AppPage,
  Button,
  ContentSurface,
  PageHeader,
  PageToolbar,
  SearchInput,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  ToneBadge,
  cn,
  messageOf,
  notify,
} from '@swhi/system-ui'
import {
  Empty,
  Loading,
  SectionHeading,
  SelectionList,
  SelectionListEmpty,
  SelectionRow,
  TableViewport,
  useConfirm,
} from '@swhi/system-ui/patterns'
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
import { useProduction } from '@/stores/production'
import type {
  PmProjectRoleCandidateVo,
  PmProjectSpecialtyVo,
  PmProjectTeamVo,
} from '@swhi/api-client/legacy/enterprise-pm'
import { EnterpriseTeamDialogs, type TeamDraftItem } from './EnterpriseTeamDialogs'

export function EnterpriseTeamWorkspace() {
  const { projectId = '' } = useParams()
  const project = useProduction((state) =>
    state.data?.projects.find((item) => item.id === projectId),
  )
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
  const [search, setSearch] = useState('')
  const [configOpen, setConfigOpen] = useState(false)
  const [draft, setDraft] = useState<TeamDraftItem[]>([])
  const [candidateOpen, setCandidateOpen] = useState(false)
  const [candidateRole, setCandidateRole] = useState<(typeof TEAM_ROLE_TYPES)[number]>('设计')
  const [candidateUserId, setCandidateUserId] = useState('')
  const [busy, setBusy] = useState(false)

  const currentSpecialties = useMemo(() => team.specialties ?? [], [team.specialties])
  const visibleSpecialties = useMemo(
    () =>
      currentSpecialties.filter((item) =>
        matchesWorkspaceSearch(
          search,
          specialtyLabelOf(item.specialtyValue ?? '', specialties, item.specialtyLabel),
          item.leadUserName ?? '',
        ),
      ),
    [currentSpecialties, search, specialties],
  )
  const selectedSpecialty =
    currentSpecialties.find((item) => item.specialtyValue === selected) ?? currentSpecialties[0]
  const selectedValue = selectedSpecialty?.specialtyValue ?? ''
  const selectedCandidates = candidates.filter((item) => item.specialtyValue === selectedValue)
  const canManage = Boolean(
    project && (project.leadId === actorId || team.chiefUserId === actorId || !team.chiefUserId),
  )
  const userOptions = useMemo(
    () =>
      users.map((user) => ({
        value: user.userId,
        label: user.nickName || user.userName || user.userId,
      })),
    [users],
  )

  async function reload() {
    setLoading(true)
    setError('')
    try {
      const [nextTeam, nextHistory, nextCandidates, nextSpecialties, nextUsers] =
        await Promise.all([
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId])

  function openConfig() {
    const existing = new Map(
      (team.specialties ?? []).map((item) => [item.specialtyValue ?? '', item.leadUserId ?? '']),
    )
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
        draft
          .filter((item) => item.leadUserId)
          .map((item) => ({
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
        <Loading />
      </AppPage>
    )
  }
  if (error) {
    return (
      <AppPage layout="viewport">
        <Empty
          fill
          title="项目团队加载失败"
          detail={error}
          action={
            <Button size="sm" variant="outline" onClick={() => void reload()}>
              重试
            </Button>
          }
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
            <ToneBadge tone="brand">{currentSpecialties.length} 个参与专业</ToneBadge>
            <ToneBadge tone="neutral">{candidates.length} 名岗位候选人</ToneBadge>
          </>
        }
        description={`项目设总：${team.chiefUserName || project.leadId || '待指定'}`}
        actions={
          canManage ? (
            <Button type="button" variant="outline" onClick={openConfig}>
              <Users size={14} />
              配置专业与负责人
            </Button>
          ) : undefined
        }
      />

      {!currentSpecialties.length ? (
        <ContentSurface variant="card" className="min-h-0 flex-1">
          <Empty
            fill
            title="尚未配置项目团队"
            detail="新建项目后需要先选择参与专业，并为每个专业指定一名负责人。"
            action={
              canManage ? (
                <Button type="button" onClick={openConfig}>
                  配置专业与负责人
                </Button>
              ) : undefined
            }
          />
        </ContentSurface>
      ) : (
        <ContentSurface variant="card" className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <PageToolbar
            variant="attached"
            search={
              <SearchInput
                id="enterprise-team-search"
                aria-label="搜索项目专业"
                placeholder="专业名称或负责人"
                value={search}
                onChange={setSearch}
              />
            }
          />
          <div className="grid min-h-0 flex-1 overflow-hidden lg:grid-cols-[280px_minmax(0,1fr)]">
            <SelectionList
              title="已配置参与专业"
              count={`${visibleSpecialties.length} 个专业`}
              icon={<Users />}
              ariaLabel="选择项目专业"
              className="rounded-none border-0 border-b border-border lg:border-b-0 lg:border-r"
              empty={
                <SelectionListEmpty
                  title="没有匹配的专业"
                  detail={search ? '调整搜索条件后再试。' : '请先配置专业与负责人。'}
                />
              }
            >
              {visibleSpecialties.map((item) => {
                const isSelected = selectedValue === item.specialtyValue
                const label = specialtyLabelOf(
                  item.specialtyValue ?? '',
                  specialties,
                  item.specialtyLabel,
                )
                return (
                  <SelectionRow
                    key={item.specialtyValue || item.id}
                    selected={isSelected}
                    onClick={() => setSelected(item.specialtyValue ?? '')}
                    leading={
                      <span
                        className={cn(
                          'grid size-9 place-items-center rounded-lg transition-colors',
                          isSelected
                            ? 'bg-accent text-accent-foreground'
                            : 'bg-surface-secondary text-muted-foreground group-hover:bg-card',
                        )}
                      >
                        <Users size={16} strokeWidth={1.75} aria-hidden="true" />
                      </span>
                    }
                    title={label}
                    meta={
                      item.leadUserName ? `专业负责人：${item.leadUserName}` : '尚未配置专业负责人'
                    }
                  />
                )
              })}
            </SelectionList>

            <div className="flex min-h-0 min-w-0 flex-col overflow-hidden bg-card">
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
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="pl-4">岗位</TableHead>
                        <TableHead>人员</TableHead>
                        <TableHead>职责</TableHead>
                        <TableHead className="pr-4 text-right">操作</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {selectedCandidates.map((row) => (
                        <TableRow key={row.id}>
                          <TableCell className="pl-4 font-medium">{row.roleType || '—'}</TableCell>
                          <TableCell>{row.userName || row.userId || '—'}</TableCell>
                          <TableCell className="text-muted-foreground">{row.dutyDesc || '—'}</TableCell>
                          <TableCell className="pr-4 text-right">
                            {canManage ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={busy}
                                onClick={() => void removeCandidate(row)}
                              >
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
                  <Empty
                    fill
                    title="此专业暂未配置候选人"
                    detail="保存专业负责人后，可继续添加设计、校核、审查候选人。"
                  />
                )}
              </TableViewport>
              {history.length ? (
                <div className="border-t border-border p-4">
                  <SectionHeading level={3} title="任命历史" />
                  <div className="mt-3 space-y-1.5">
                    {history.map((item) => (
                      <p key={item.id} className="text-supporting text-muted-foreground">
                        {specialtyLabelOf(item.specialtyValue ?? '', specialties, item.specialtyLabel)}{' '}
                        · {item.leadUserName || item.leadUserId || '未指定'}
                        {item.inUse === '0' ? ' · 已离任' : ''}
                      </p>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </ContentSurface>
      )}

      <EnterpriseTeamDialogs
        configOpen={configOpen}
        setConfigOpen={setConfigOpen}
        draft={draft}
        setDraft={setDraft}
        specialties={specialties}
        users={users}
        userOptions={userOptions}
        busy={busy}
        onSaveConfig={saveConfig}
        candidateOpen={candidateOpen}
        setCandidateOpen={setCandidateOpen}
        candidateRole={candidateRole}
        setCandidateRole={setCandidateRole}
        candidateUserId={candidateUserId}
        setCandidateUserId={setCandidateUserId}
        onSaveCandidate={saveCandidate}
      />
    </AppPage>
  )
}
