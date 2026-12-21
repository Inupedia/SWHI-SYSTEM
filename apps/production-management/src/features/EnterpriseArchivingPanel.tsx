import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { EnterpriseProjectDetails } from './EnterpriseProjectDetails'
import {
  Button,
  Checkbox,
  ContentSurface,
  DatePicker,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FeedbackModal,
  Input,
  PageToolbar,
  Panel,
  SearchInput,
  SelectControl,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  ToneBadge,
  ToolbarGroup,
  messageOf,
  notify,
} from '@swhi/system-ui'
import {
  Empty,
  FormField,
  KeyValue,
  Loading,
  Pager,
  RecordTableRow,
  SectionHeading,
  TableViewport,
} from '@swhi/system-ui/patterns'
import {
  Building2,
  Eye,
  FolderKanban,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from '@swhi/system-ui/icons'
import { EnterpriseAttachmentField } from '@/components/EnterpriseAttachmentField'
import { useSystemHostStatus } from '@/integration/host-status'
import {
  ENTERPRISE_DICT_TYPES,
  type EngineeringArchiveInput,
  type EngineeringArchiveRecord,
  type EnterpriseDeptUserNode,
  type EnterpriseUserOption,
  type ProjectArchiveInput,
  type ProjectArchiveRecord,
} from '@/services/enterprise-archiving'
import { useEnterpriseArchiving } from '@/stores/enterprise-archiving'
import { ENGINEERING_SUB_TYPES } from '@/types/dictionaries'

function emptyEngineeringForm(): EngineeringArchiveInput {
  return {
    engineeringName: '',
    engineeringType: '水库工程',
    engineeringSubTypes: [],
    engineeringGrade: '待确定',
    engineeringScale: '待确定',
    constructionNature: '新建',
    location: '',
    ownerName: '',
    ossIds: [],
  }
}

function emptyProjectForm(engineeringId: string): ProjectArchiveInput {
  return {
    engineeringId,
    projectName: '',
    chiefUserId: '',
    constructionStage: '可行性研究',
    engineeringType: '',
    engineeringSubTypes: [],
    engineeringGrade: '',
    engineeringScale: '',
    constructionNature: '',
    contractNo: '',
    contractAmount: '',
    plannedStartDate: '',
    plannedEndDate: '',
    ossIds: [],
  }
}

function collectDirectoryUsers(
  users: readonly EnterpriseUserOption[],
  deptUserTree: readonly EnterpriseDeptUserNode[],
): EnterpriseUserOption[] {
  const byId = new Map<string, EnterpriseUserOption>()
  for (const user of users) {
    if (user.userId) byId.set(user.userId, user)
  }
  for (const dept of deptUserTree) {
    for (const user of dept.users) {
      const existing = byId.get(user.userId)
      byId.set(user.userId, {
        userId: user.userId,
        userName: user.userName || existing?.userName || '',
        nickName: user.nickName || existing?.nickName || user.userId,
        deptId: user.deptId || existing?.deptId || dept.deptId,
        deptName: user.deptName || existing?.deptName || dept.deptName,
      })
    }
  }
  return [...byId.values()]
}

function leaderOptionLabel(user: EnterpriseUserOption) {
  return user.deptName ? `${user.nickName}（${user.deptName}）` : user.nickName
}

export function EnterpriseArchivingPanel() {
  const {
    mode,
    statusKind,
    statusMessage,
    engineerings,
    engineeringTotal,
    engineeringPage,
    engineeringPageSize,
    engineeringSearch,
    engineeringLoading,
    selectedEngineeringId,
    selectedEngineering,
    projects,
    projectTotal,
    projectPage,
    projectPageSize,
    projectSearch,
    projectLoading,
    selectedProject,
    referenceSource,
    dictionaries,
    users,
    deptUserTree,
    loadEngineerings,
    loadEngineeringDetail,
    createEngineering,
    updateEngineering,
    selectEngineering,
    loadProjects,
    loadProjectDetail,
    createProject,
    updateProject,
    loadSystemReferenceData,
  } = useEnterpriseArchiving()

  const hosted = useSystemHostStatus((state) => state.hosted)
  const businessAuth = useSystemHostStatus((state) => state.businessAuth)
  const waitingHostAuth = hosted && businessAuth === 'idle'
  const canWriteEnterprise = hosted ? businessAuth === 'authenticated' : mode === 'enterprise'

  const [engSearchDraft, setEngSearchDraft] = useState(engineeringSearch)
  const [projSearchDraft, setProjSearchDraft] = useState(projectSearch)
  const [deptFilterId, setDeptFilterId] = useState('')

  const [engDialogOpen, setEngDialogOpen] = useState(false)
  const [editingEngId, setEditingEngId] = useState<string | null>(null)
  const [engForm, setEngForm] = useState<EngineeringArchiveInput>(emptyEngineeringForm)
  const [engSaving, setEngSaving] = useState(false)

  const [projDialogOpen, setProjDialogOpen] = useState(false)
  const [editingProjId, setEditingProjId] = useState<string | null>(null)
  const [projForm, setProjForm] = useState<ProjectArchiveInput>(() => emptyProjectForm(''))
  const [projSaving, setProjSaving] = useState(false)

  const [detailKind, setDetailKind] = useState<'engineering' | 'project' | null>(null)

  useEffect(() => {
    if (waitingHostAuth) {
      return
    }
    const forceReferenceRefresh = businessAuth === 'authenticated'
    void loadSystemReferenceData(forceReferenceRefresh)
    void loadProjects({ engineeringId: null, page: 1 })
    void loadEngineerings({ page: 1, selectSoleEngineering: true })
  }, [waitingHostAuth, businessAuth, loadEngineerings, loadProjects, loadSystemReferenceData])

  const typeOptions = useMemo(
    () =>
      (dictionaries[ENTERPRISE_DICT_TYPES.engineeringType] ?? []).map((item) => ({
        value: item.value,
        label: item.label,
      })),
    [dictionaries],
  )
  const gradeOptions = useMemo(
    () =>
      (dictionaries[ENTERPRISE_DICT_TYPES.engineeringGrade] ?? []).map((item) => ({
        value: item.value,
        label: item.label,
      })),
    [dictionaries],
  )
  const scaleOptions = useMemo(
    () =>
      (dictionaries[ENTERPRISE_DICT_TYPES.engineeringScale] ?? []).map((item) => ({
        value: item.value,
        label: item.label,
      })),
    [dictionaries],
  )
  const natureOptions = useMemo(
    () =>
      (dictionaries[ENTERPRISE_DICT_TYPES.constructionNature] ?? []).map((item) => ({
        value: item.value,
        label: item.label,
      })),
    [dictionaries],
  )
  const stageOptions = useMemo(
    () =>
      (dictionaries[ENTERPRISE_DICT_TYPES.designStage] ?? []).map((item) => ({
        value: item.value,
        label: item.label,
      })),
    [dictionaries],
  )

  const deptOptions = useMemo(
    () => [
      { value: '', label: '全部部门' },
      ...deptUserTree.map((dept) => ({
        value: dept.deptId,
        label: dept.deptName,
      })),
    ],
    [deptUserTree],
  )

  const directoryUsers = useMemo(
    () => collectDirectoryUsers(users, deptUserTree),
    [deptUserTree, users],
  )

  const filteredLeaderOptions = useMemo(() => {
    const candidates = deptFilterId
      ? (deptUserTree.find((d) => d.deptId === deptFilterId)?.users ??
          directoryUsers.filter((u) => u.deptId === deptFilterId))
      : directoryUsers
    const options = [
      { value: '', label: '暂未指定设总' },
      ...candidates.map((user) => ({
        value: user.userId,
        label: leaderOptionLabel(user),
      })),
    ]
    const currentChiefId = projForm.chiefUserId?.trim() ?? ''
    if (currentChiefId && !options.some((option) => option.value === currentChiefId)) {
      const currentChief = directoryUsers.find((user) => user.userId === currentChiefId)
      options.push({
        value: currentChiefId,
        label: currentChief
          ? leaderOptionLabel(currentChief)
          : projects.find((project) => project.chiefUserId === currentChiefId)?.chiefUserName ||
            `用户 ${currentChiefId}`,
      })
    }
    return options
  }, [deptFilterId, deptUserTree, directoryUsers, projForm.chiefUserId, projects])

  function openCreateEngineering() {
    setEditingEngId(null)
    setEngForm(emptyEngineeringForm())
    setEngDialogOpen(true)
  }

  function openEditEngineering(record: EngineeringArchiveRecord) {
    setEditingEngId(record.id)
    setEngForm({
      engineeringName: record.engineeringName,
      engineeringType: record.engineeringType || record.engineeringTypeName || '水库工程',
      engineeringSubTypes: record.engineeringSubTypes,
      engineeringGrade: record.engineeringGrade || '待确定',
      engineeringScale: record.engineeringScale || '待确定',
      constructionNature: record.constructionNature || '新建',
      location: record.location,
      ownerName: record.ownerName,
      longitude: record.longitude,
      latitude: record.latitude,
      ossIds: record.ossIds,
    })
    setEngDialogOpen(true)
  }

  async function handleSubmitEngineering(event: FormEvent) {
    event.preventDefault()
    if (!engForm.engineeringName.trim()) {
      notify.error('请填写工程名称。')
      return
    }
    setEngSaving(true)
    try {
      if (editingEngId) {
        await updateEngineering(editingEngId, engForm)
        notify.success('工程建档信息已更新')
      } else {
        await createEngineering(engForm)
        notify.success('已新建工程档案')
      }
      setEngDialogOpen(false)
    } catch (error) {
      notify.error(messageOf(error, '保存工程建档信息失败，请重试。'))
    } finally {
      setEngSaving(false)
    }
  }

  function openCreateProject(defaultEngineeringId?: string) {
    const targetEngId = defaultEngineeringId || selectedEngineeringId || engineerings[0]?.id || ''
    setEditingProjId(null)
    setDeptFilterId('')
    setProjForm(emptyProjectForm(targetEngId))
    setProjDialogOpen(true)
  }

  async function openEditProject(record: ProjectArchiveRecord) {
    let current = record
    try {
      const detail = await loadProjectDetail(record.id)
      if (detail) current = detail
    } catch {
      current = record
    }
    const chiefUserId = current.chiefUserId.trim()
    const chief = directoryUsers.find((user) => user.userId === chiefUserId)
    setEditingProjId(current.id)
    setDeptFilterId(chief?.deptId ?? '')
    setProjForm({
      engineeringId: current.engineeringId,
      projectName: current.projectName,
      chiefUserId,
      constructionStage: current.constructionStage || '可行性研究',
      engineeringType: current.engineeringType || current.engineeringTypeName,
      engineeringSubTypes: current.engineeringSubTypes,
      engineeringGrade: current.engineeringGrade,
      engineeringScale: current.engineeringScale,
      constructionNature: current.constructionNature,
      contractNo: current.contractNo,
      contractAmount: current.contractAmount,
      plannedStartDate: current.plannedStartDate,
      plannedEndDate: current.plannedEndDate,
      longitude: current.longitude,
      latitude: current.latitude,
      ossIds: current.ossIds,
    })
    setProjDialogOpen(true)
  }

  async function handleSubmitProject(event: FormEvent) {
    event.preventDefault()
    if (!projForm.engineeringId) {
      notify.error('请先选择所属工程。')
      return
    }
    if (!projForm.projectName.trim()) {
      notify.error('请填写项目名称。')
      return
    }
    setProjSaving(true)
    try {
      if (editingProjId) {
        await updateProject(editingProjId, projForm)
        notify.success('项目建档信息已更新')
      } else {
        await createProject(projForm)
        notify.success('已新建项目档案')
      }
      setProjDialogOpen(false)
    } catch (error) {
      notify.error(messageOf(error, '保存项目建档信息失败，请重试。'))
    } finally {
      setProjSaving(false)
    }
  }

  async function handleInspectEngineering(record: EngineeringArchiveRecord) {
    try {
      await loadEngineeringDetail(record.id)
      setDetailKind('engineering')
    } catch (error) {
      notify.error(messageOf(error, '获取工程详情失败。'))
    }
  }

  async function handleInspectProject(record: ProjectArchiveRecord) {
    try {
      const project = await loadProjectDetail(record.id)
      if (!project) return
      setDetailKind('project')
    } catch (error) {
      notify.error(messageOf(error, '获取项目详情失败。'))
    }
  }

  const isMultiTypeEng =
    engForm.engineeringType === '90' || engForm.engineeringType === '多类型组合'

  if (waitingHostAuth) {
    return (
      <div
        className="flex min-h-0 flex-1 flex-col gap-3"
        data-enterprise-mode={mode}
        data-enterprise-auth-waiting="true"
      >
        <ContentSurface variant="card" className="min-h-0 flex-1 p-4" aria-label="正在等待企业会话握手">
          <Loading />
        </ContentSurface>
      </div>
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" data-enterprise-mode={mode}>
      <FeedbackModal
        open={Boolean(statusMessage)}
        tone={statusKind === 'locked' || statusKind === 'unauthorized' ? 'forbidden' : statusKind === 'error' ? 'error' : 'info'}
        title={statusKind === 'locked' || statusKind === 'unauthorized' ? '企业会话受限' : '企业建档连接提示'}
        message={statusMessage ?? ''}
        retryLabel="重新探测连接"
        onRetry={() => {
          void loadSystemReferenceData(true)
          void loadEngineerings({ page: engineeringPage })
          void loadProjects({ engineeringId: selectedEngineeringId, page: projectPage })
        }}
      />

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-2">
        {/* Left: Engineering Archiving */}
        <ContentSurface variant="card" className="flex min-h-0 flex-col" aria-label="工程建档列表">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
            <SectionHeading
              title="工程建档"
              icon={Building2}
              actions={
                <div className="flex items-center gap-2">
                  <ToneBadge tone={mode === 'enterprise' ? 'success' : 'neutral'}>
                    {mode === 'enterprise' ? '企业实连' : '本地降级'}
                  </ToneBadge>
                  <Button
                    type="button"
                    size="sm"
                    disabled={!canWriteEnterprise}
                    onClick={openCreateEngineering}
                  >
                    <Plus size={14} aria-hidden="true" />
                    新建工程
                  </Button>
                </div>
              }
            />
          </div>

          <PageToolbar
            variant="attached"
            aria-label="工程建档筛选"
            search={
              <SearchInput
                id="enterprise-engineering-search"
                aria-label="搜索工程名称"
                placeholder="搜索工程名称"
                value={engSearchDraft}
                onChange={setEngSearchDraft}
                onSubmit={() => void loadEngineerings({ page: 1, search: engSearchDraft })}
              />
            }
            end={
              <ToolbarGroup>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void loadEngineerings({ page: engineeringPage, search: engSearchDraft })}
                  disabled={engineeringLoading}
                >
                  <RefreshCw size={13} className={engineeringLoading ? 'animate-spin' : ''} aria-hidden="true" />
                  刷新
                </Button>
              </ToolbarGroup>
            }
          />

          <div className="min-h-0 flex-1">
            {engineeringLoading ? (
              <Loading />
            ) : engineerings.length === 0 ? (
              <Empty
                fill
                title="暂无工程档案"
                detail="可点击右上角“新建工程”发起企业工程建档，或调整搜索条件。"
              />
            ) : (
              <TableViewport className="h-full rounded-none border-0" aria-label="工程档案表">
                <Table containerProps={null} className="min-w-[520px]">
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>工程编码 / 名称</TableHead>
                      <TableHead>类型 / 等别</TableHead>
                      <TableHead className="text-right">操作</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {engineerings.map((eng) => {
                      const active = selectedEngineeringId === eng.id
                      return (
                        <RecordTableRow
                          key={eng.id}
                          data-selected={active ? 'true' : undefined}
                          className={active ? 'bg-accent/40' : undefined}
                        >
                          <TableCell>
                            <div className="space-y-0.5">
                              <p className="text-control font-medium text-foreground">
                                {eng.engineeringName}
                              </p>
                              <p className="text-caption text-muted-foreground tabular">
                                {eng.engineeringCode || '待生成编码'} · ID: {eng.id}
                              </p>
                            </div>
                          </TableCell>
                          <TableCell className="text-supporting text-muted-foreground">
                            <div>{eng.engineeringTypeName || eng.engineeringType || '未设置'}</div>
                            <div className="text-caption">
                              {[eng.engineeringGrade, eng.engineeringScale].filter(Boolean).join(' · ') || '—'}
                            </div>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="inline-flex items-center gap-1">
                              <Button
                                type="button"
                                variant={active ? 'default' : 'outline'}
                                size="sm"
                                onClick={() =>
                                  void selectEngineering(active ? null : eng.id)
                                }
                              >
                                {active ? '查看全部' : `项目 (${eng.projectCount || '0'})`}
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                aria-label={`查看工程 ${eng.engineeringName} 详情`}
                                onClick={() => void handleInspectEngineering(eng)}
                              >
                                <Eye size={14} aria-hidden="true" />
                              </Button>
                              {mode === 'enterprise' && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  aria-label={`编辑工程 ${eng.engineeringName}`}
                                  onClick={() => openEditEngineering(eng)}
                                >
                                  <Pencil size={14} aria-hidden="true" />
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </RecordTableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </TableViewport>
            )}
          </div>

          <div className="border-t border-border px-3 py-2">
            <Pager
              page={engineeringPage}
              size={engineeringPageSize}
              total={engineeringTotal}
              onPage={(nextPage) => void loadEngineerings({ page: nextPage })}
              onSize={(nextSize) => void loadEngineerings({ page: 1, pageSize: nextSize })}
            />
          </div>
        </ContentSurface>

        {/* Right: Project Archiving under Selected Engineering */}
        <ContentSurface variant="card" className="flex min-h-0 flex-col" aria-label="项目建档列表">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
            <SectionHeading
              title={selectedEngineeringId ? '工程下项目建档' : '全部项目建档'}
              icon={FolderKanban}
              actions={
                <div className="flex items-center gap-2">
                  <ToneBadge tone={referenceSource === 'enterprise' ? 'info' : 'neutral'}>
                    字典/人员：{referenceSource === 'enterprise' ? '企业只读' : '本地内置'}
                  </ToneBadge>
                  <Button
                    type="button"
                    size="sm"
                    disabled={!canWriteEnterprise || !selectedEngineeringId}
                    title={selectedEngineeringId ? '在所选工程下新建项目' : '请先在左侧工程建档中选择工程'}
                    onClick={() => openCreateProject(selectedEngineeringId ?? undefined)}
                  >
                    <Plus size={14} aria-hidden="true" />
                    新建项目
                  </Button>
                </div>
              }
            />
          </div>

          <PageToolbar
            variant="attached"
            aria-label="项目建档筛选"
            search={
              <SearchInput
                id="enterprise-project-search"
                aria-label="搜索项目名称"
                placeholder="搜索项目名称"
                value={projSearchDraft}
                onChange={setProjSearchDraft}
                onSubmit={() => void loadProjects({ page: 1, search: projSearchDraft })}
              />
            }
            end={
              <ToolbarGroup>
                {selectedEngineeringId && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void selectEngineering(null)}
                  >
                    清除工程筛选
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void loadProjects({ page: projectPage, search: projSearchDraft })}
                  disabled={projectLoading}
                >
                  <RefreshCw size={13} className={projectLoading ? 'animate-spin' : ''} aria-hidden="true" />
                  刷新
                </Button>
              </ToolbarGroup>
            }
          />

          <div className="min-h-0 flex-1">
            {projectLoading ? (
              <Loading />
            ) : projects.length === 0 ? (
              <Empty
                fill
                title="暂无项目档案"
                detail="可选择左侧工程后点击“新建项目”完成项目建档。"
              />
            ) : (
              <TableViewport className="h-full rounded-none border-0" aria-label="项目档案表">
                <Table containerProps={null} className="min-w-[520px]">
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>项目编码 / 名称</TableHead>
                      <TableHead>建设阶段 / 设总</TableHead>
                      <TableHead className="text-right">操作</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {projects.map((proj) => (
                      <RecordTableRow key={proj.id}>
                        <TableCell>
                          <div className="space-y-0.5">
                            <p className="text-control font-medium text-foreground">
                              {proj.projectName}
                            </p>
                            <p className="text-caption text-muted-foreground tabular">
                              {proj.projectCode || '待生成编码'} · ID: {proj.id}
                            </p>
                          </div>
                        </TableCell>
                        <TableCell className="text-supporting text-muted-foreground">
                          <div>{proj.constructionStage || '未设置阶段'}</div>
                          <div className="text-caption">
                            {proj.chiefUserName || (proj.chiefUserId ? `用户 ${proj.chiefUserId}` : '未指派设总')}
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              aria-label={`查看项目 ${proj.projectName} 详情`}
                              onClick={() => void handleInspectProject(proj)}
                            >
                              <Eye size={14} aria-hidden="true" />
                            </Button>
                            {mode === 'enterprise' && (
                              <>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  aria-label={`编辑项目 ${proj.projectName}`}
                                  onClick={() => void openEditProject(proj)}
                                >
                                  <Pencil size={14} aria-hidden="true" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  aria-label={`删除项目 ${proj.projectName}`}
                                  disabled
                                  title="企业接口标注本期不支持项目删除"
                                >
                                  <Trash2 size={14} aria-hidden="true" />
                                </Button>
                              </>
                            )}
                          </div>
                        </TableCell>
                      </RecordTableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableViewport>
            )}
          </div>

          <div className="border-t border-border px-3 py-2">
            <Pager
              page={projectPage}
              size={projectPageSize}
              total={projectTotal}
              onPage={(nextPage) => void loadProjects({ page: nextPage })}
              onSize={(nextSize) => void loadProjects({ page: 1, pageSize: nextSize })}
            />
          </div>
        </ContentSurface>
      </div>

      {/* Create / Edit Engineering Dialog */}
      <Dialog open={engDialogOpen} onOpenChange={setEngDialogOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editingEngId ? '编辑工程档案' : '新建工程档案'}</DialogTitle>
            {editingEngId ? (
              <DialogDescription>
                {`正在修改工程（ID: ${editingEngId}），工程编码由服务端锁定不可修改。`}
              </DialogDescription>
            ) : (
              <DialogDescription className="sr-only">填写工程档案信息后提交建档。</DialogDescription>
            )}
          </DialogHeader>
          <form className="space-y-4" onSubmit={(event) => void handleSubmitEngineering(event)}>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="工程名称" htmlFor="eng-form-name" required>
                <Input
                  id="eng-form-name"
                  required
                  value={engForm.engineeringName}
                  onChange={(event) => setEngForm({ ...engForm, engineeringName: event.target.value })}
                />
              </FormField>
              <FormField label="工程类型">
                <SelectControl
                  label="工程类型"
                  value={engForm.engineeringType}
                  onChange={(engineeringType) =>
                    setEngForm({
                      ...engForm,
                      engineeringType,
                      engineeringSubTypes:
                        engineeringType === '90' || engineeringType === '多类型组合'
                          ? (engForm.engineeringSubTypes ?? [])
                          : [],
                    })
                  }
                  options={typeOptions}
                />
              </FormField>
              <FormField label="工程等别">
                <SelectControl
                  label="工程等别"
                  value={engForm.engineeringGrade ?? ''}
                  onChange={(engineeringGrade) => setEngForm({ ...engForm, engineeringGrade })}
                  options={gradeOptions}
                />
              </FormField>
              <FormField label="工程规模">
                <SelectControl
                  label="工程规模"
                  value={engForm.engineeringScale ?? ''}
                  onChange={(engineeringScale) => setEngForm({ ...engForm, engineeringScale })}
                  options={scaleOptions}
                />
              </FormField>
              <FormField label="建设性质">
                <SelectControl
                  label="建设性质"
                  value={engForm.constructionNature ?? ''}
                  onChange={(constructionNature) => setEngForm({ ...engForm, constructionNature })}
                  options={natureOptions}
                />
              </FormField>
              <FormField label="建设单位 / 业主" htmlFor="eng-form-owner">
                <Input
                  id="eng-form-owner"
                  value={engForm.ownerName ?? ''}
                  onChange={(event) => setEngForm({ ...engForm, ownerName: event.target.value })}
                />
              </FormField>
              <FormField label="工程所在地" htmlFor="eng-form-location" className="sm:col-span-2">
                <Input
                  id="eng-form-location"
                  value={engForm.location ?? ''}
                  onChange={(event) => setEngForm({ ...engForm, location: event.target.value })}
                />
              </FormField>
            </div>

            {isMultiTypeEng && (
              <div className="space-y-2 rounded-xl border border-border bg-muted/20 p-3">
                <span className="block text-control font-medium text-foreground">多类型组合子类型</span>
                <div className="grid gap-2 sm:grid-cols-3">
                  {ENGINEERING_SUB_TYPES.map((item) => {
                    const checked = (engForm.engineeringSubTypes ?? []).includes(item.label)
                    return (
                      <label key={item.code} className="flex items-center gap-2 text-supporting text-foreground">
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(value) => {
                            const current = engForm.engineeringSubTypes ?? []
                            setEngForm({
                              ...engForm,
                              engineeringSubTypes:
                                value === true
                                  ? [...new Set([...current, item.label])]
                                  : current.filter((v) => v !== item.label),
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

            <EnterpriseAttachmentField ossIds={engForm.ossIds ?? []} onChange={(ossIds) => setEngForm((prev) => ({ ...prev, ossIds }))} category="approval" businessType="pm.engineering.archive" businessId={editingEngId ?? undefined} disabled={engSaving} />

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEngDialogOpen(false)}>
                取消
              </Button>
              <Button type="submit" disabled={engSaving}>
                {engSaving ? '正在提交…' : editingEngId ? '保存修改' : '确认建档'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Create / Edit Project Dialog */}
      <Dialog open={projDialogOpen} onOpenChange={setProjDialogOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editingProjId ? '编辑项目档案' : '工程下新建项目'}</DialogTitle>
            <DialogDescription className="sr-only">
              {editingProjId ? '修改当前项目档案后保存。' : '填写项目档案信息后提交建档。'}
            </DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={(event) => void handleSubmitProject(event)}>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="所属工程" required>
                <SelectControl
                  label="所属工程"
                  disabled={Boolean(editingProjId)}
                  value={projForm.engineeringId}
                  onChange={(engineeringId) => setProjForm({ ...projForm, engineeringId })}
                  options={engineerings.map((eng) => ({
                    value: eng.id,
                    label: `${eng.engineeringCode ? `${eng.engineeringCode} · ` : ''}${eng.engineeringName}`,
                  }))}
                />
              </FormField>
              <FormField label="项目名称" htmlFor="proj-form-name" required>
                <Input
                  id="proj-form-name"
                  required
                  value={projForm.projectName}
                  onChange={(event) => setProjForm({ ...projForm, projectName: event.target.value })}
                />
              </FormField>
              <FormField label="建设阶段">
                <SelectControl
                  label="建设阶段"
                  value={projForm.constructionStage}
                  onChange={(constructionStage) => setProjForm({ ...projForm, constructionStage })}
                  options={stageOptions}
                />
              </FormField>
              <FormField label="按部门筛选设总">
                <SelectControl
                  label="部门筛选"
                  value={deptFilterId}
                  onChange={setDeptFilterId}
                  options={deptOptions}
                />
              </FormField>
              <FormField label="项目设总（负责人）">
                <SelectControl
                  label="项目设总"
                  value={projForm.chiefUserId ?? ''}
                  onChange={(chiefUserId) => setProjForm({ ...projForm, chiefUserId })}
                  options={filteredLeaderOptions}
                />
              </FormField>
              <FormField label="合同编号" htmlFor="proj-form-contract">
                <Input
                  id="proj-form-contract"
                  value={projForm.contractNo ?? ''}
                  onChange={(event) => setProjForm({ ...projForm, contractNo: event.target.value })}
                />
              </FormField>
              <FormField label="计划开始日期">
                <DatePicker
                  aria-label="计划开始日期"
                  value={projForm.plannedStartDate ?? ''}
                  onChange={(plannedStartDate) => setProjForm({ ...projForm, plannedStartDate })}
                />
              </FormField>
              <FormField label="计划结束日期">
                <DatePicker
                  aria-label="计划结束日期"
                  value={projForm.plannedEndDate ?? ''}
                  onChange={(plannedEndDate) => setProjForm({ ...projForm, plannedEndDate })}
                />
              </FormField>
            </div>

            <EnterpriseAttachmentField ossIds={projForm.ossIds ?? []} onChange={(ossIds) => setProjForm((prev) => ({ ...prev, ossIds }))} projectId={editingProjId ?? undefined} projectName={projForm.projectName || undefined} category="approval" businessType="pm.project.approval" businessId={editingProjId ?? undefined} disabled={projSaving} />

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setProjDialogOpen(false)}>
                取消
              </Button>
              <Button type="submit" disabled={projSaving}>
                {projSaving ? '正在提交…' : editingProjId ? '保存修改' : '确认建档'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Detail Dialog */}
      <Dialog open={detailKind !== null} onOpenChange={(open) => !open && setDetailKind(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>
              {detailKind === 'engineering'
                ? selectedEngineering?.engineeringName ?? '工程详情'
                : selectedProject?.projectName ?? '项目详情'}
            </DialogTitle>
            <DialogDescription>
              {detailKind === 'engineering'
                ? `工程 ID: ${selectedEngineering?.id ?? '—'}`
                : `项目 ID: ${selectedProject?.id ?? '—'} · 所属工程 ID: ${selectedProject?.engineeringId ?? '—'}`}
            </DialogDescription>
          </DialogHeader>
          {detailKind === 'engineering' && selectedEngineering && (
            <div className="space-y-4">
              <Panel className="p-4">
                <dl className="grid gap-3 sm:grid-cols-2">
                  <KeyValue label="工程编码">{selectedEngineering.engineeringCode || '—'}</KeyValue>
                  <KeyValue label="工程类型">{selectedEngineering.engineeringTypeName || '—'}</KeyValue>
                  <KeyValue label="工程等别">{selectedEngineering.engineeringGrade || '—'}</KeyValue>
                  <KeyValue label="工程规模">{selectedEngineering.engineeringScale || '—'}</KeyValue>
                  <KeyValue label="建设性质">{selectedEngineering.constructionNature || '—'}</KeyValue>
                  <KeyValue label="业主单位">{selectedEngineering.ownerName || '—'}</KeyValue>
                  <KeyValue label="工程所在地" className="sm:col-span-2">
                    {selectedEngineering.location || '—'}
                  </KeyValue>
                </dl>
              </Panel>
              <EnterpriseAttachmentField ossIds={selectedEngineering.ossIds} readOnly />
            </div>
          )}
          {detailKind === 'project' && selectedProject && (
            <div className="space-y-4">
              <Panel className="p-4">
                <dl className="grid gap-3 sm:grid-cols-2">
                  <KeyValue label="项目编码">{selectedProject.projectCode || '—'}</KeyValue>
                  <KeyValue label="所属工程">{selectedProject.engineeringName || selectedProject.engineeringId || '—'}</KeyValue>
                  <KeyValue label="建设阶段">{selectedProject.constructionStage || '—'}</KeyValue>
                  <KeyValue label="项目设总">
                    {selectedProject.chiefUserName || selectedProject.chiefUserId || '—'}
                  </KeyValue>
                  <KeyValue label="合同编号">{selectedProject.contractNo || '—'}</KeyValue>
                  <KeyValue label="合同金额">{selectedProject.contractAmount || '—'}</KeyValue>
                  <KeyValue label="计划起止" className="sm:col-span-2">
                    {selectedProject.plannedStartDate || selectedProject.plannedEndDate
                      ? `${selectedProject.plannedStartDate || '—'} 至 ${selectedProject.plannedEndDate || '—'}`
                      : '—'}
                  </KeyValue>
                </dl>
              </Panel>
              {mode === 'enterprise' && <EnterpriseProjectDetails key={selectedProject.id} projectId={selectedProject.id} engineeringId={selectedProject.engineeringId} />}
              <EnterpriseAttachmentField ossIds={selectedProject.ossIds} projectId={selectedProject.id} projectName={selectedProject.projectName} projectCode={selectedProject.projectCode} category="approval" readOnly />
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDetailKind(null)}>
              关闭
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
