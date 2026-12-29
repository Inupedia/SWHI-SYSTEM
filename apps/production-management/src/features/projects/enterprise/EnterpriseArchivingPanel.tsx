import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { ContentSurface, FeedbackModal, messageOf, notify } from '@swhi/system-ui'
import { Loading } from '@swhi/system-ui/patterns'
import { usePmDataMode } from '@/adapters/data-mode'
import {
  ENTERPRISE_DICT_TYPES,
  type EngineeringArchiveInput,
  type EngineeringArchiveRecord,
  type ProjectArchiveInput,
  type ProjectArchiveRecord,
} from '@/services/enterprise-archiving'
import { useEnterpriseArchiving } from '@/stores/enterprise-archiving'
import {
  ArchiveDetailDialog,
  EngineeringEditorDialog,
  ProjectEditorDialog,
} from './EnterpriseArchivingDialogs'
import { EngineeringArchiveCard, ProjectArchiveCard } from './EnterpriseArchivingTables'
import {
  collectDirectoryUsers,
  emptyEngineeringForm,
  emptyProjectForm,
  leaderOptionLabel,
} from './enterprise-archiving-helpers'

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

  const { isEnterpriseHost: hosted, businessAuth, enterpriseSessionReady } = usePmDataMode()
  const waitingHostAuth = hosted && businessAuth === 'idle'
  const canWriteEnterprise = hosted ? enterpriseSessionReady : mode === 'enterprise'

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
    if (waitingHostAuth) return
    const forceReferenceRefresh = businessAuth === 'authenticated'
    void loadSystemReferenceData(forceReferenceRefresh)
    void loadProjects({ engineeringId: null, page: 1 })
    void loadEngineerings({ page: 1, selectSoleEngineering: true })
  }, [waitingHostAuth, businessAuth, loadEngineerings, loadProjects, loadSystemReferenceData])

  const typeOptions = useMemo(
    () => (dictionaries[ENTERPRISE_DICT_TYPES.engineeringType] ?? []).map((i) => ({ value: i.value, label: i.label })),
    [dictionaries],
  )
  const gradeOptions = useMemo(
    () => (dictionaries[ENTERPRISE_DICT_TYPES.engineeringGrade] ?? []).map((i) => ({ value: i.value, label: i.label })),
    [dictionaries],
  )
  const scaleOptions = useMemo(
    () => (dictionaries[ENTERPRISE_DICT_TYPES.engineeringScale] ?? []).map((i) => ({ value: i.value, label: i.label })),
    [dictionaries],
  )
  const natureOptions = useMemo(
    () => (dictionaries[ENTERPRISE_DICT_TYPES.constructionNature] ?? []).map((i) => ({ value: i.value, label: i.label })),
    [dictionaries],
  )
  const stageOptions = useMemo(
    () => (dictionaries[ENTERPRISE_DICT_TYPES.designStage] ?? []).map((i) => ({ value: i.value, label: i.label })),
    [dictionaries],
  )
  const deptOptions = useMemo(
    () => [
      { value: '', label: '全部部门' },
      ...deptUserTree.map((dept) => ({ value: dept.deptId, label: dept.deptName })),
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
      ...candidates.map((user) => ({ value: user.userId, label: leaderOptionLabel(user) })),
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

  if (waitingHostAuth) {
    return (
      <div
        className="flex min-h-0 flex-1 flex-col gap-3"
        data-enterprise-mode={mode}
        data-enterprise-auth-waiting="true"
      >
        <ContentSurface
          variant="card"
          className="min-h-0 flex-1 p-4"
          aria-label="正在等待企业会话握手"
        >
          <Loading />
        </ContentSurface>
      </div>
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" data-enterprise-mode={mode}>
      <FeedbackModal
        open={Boolean(statusMessage)}
        tone={
          statusKind === 'locked' || statusKind === 'unauthorized'
            ? 'forbidden'
            : statusKind === 'error'
              ? 'error'
              : 'info'
        }
        title={
          statusKind === 'locked' || statusKind === 'unauthorized'
            ? '企业会话受限'
            : '企业建档连接提示'
        }
        message={statusMessage ?? ''}
        retryLabel="重新探测连接"
        onRetry={() => {
          void loadSystemReferenceData(true)
          void loadEngineerings({ page: engineeringPage })
          void loadProjects({ engineeringId: selectedEngineeringId, page: projectPage })
        }}
      />

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-2">
        <EngineeringArchiveCard
          mode={mode}
          canWriteEnterprise={canWriteEnterprise}
          engSearchDraft={engSearchDraft}
          setEngSearchDraft={setEngSearchDraft}
          engineeringLoading={engineeringLoading}
          engineerings={engineerings}
          selectedEngineeringId={selectedEngineeringId}
          engineeringPage={engineeringPage}
          engineeringPageSize={engineeringPageSize}
          engineeringTotal={engineeringTotal}
          onSearch={() => void loadEngineerings({ page: 1, search: engSearchDraft })}
          onRefresh={() => void loadEngineerings({ page: engineeringPage, search: engSearchDraft })}
          onCreate={openCreateEngineering}
          onSelectEngineering={(id) => void selectEngineering(id)}
          onInspect={(eng) => void handleInspectEngineering(eng)}
          onEdit={openEditEngineering}
          onPage={(nextPage) => void loadEngineerings({ page: nextPage })}
          onPageSize={(nextSize) => void loadEngineerings({ page: 1, pageSize: nextSize })}
        />

        <ProjectArchiveCard
          mode={mode}
          referenceSource={referenceSource}
          canWriteEnterprise={canWriteEnterprise}
          selectedEngineeringId={selectedEngineeringId}
          projSearchDraft={projSearchDraft}
          setProjSearchDraft={setProjSearchDraft}
          projectLoading={projectLoading}
          projects={projects}
          projectPage={projectPage}
          projectPageSize={projectPageSize}
          projectTotal={projectTotal}
          onSearch={() => void loadProjects({ page: 1, search: projSearchDraft })}
          onClearEngineering={() => void selectEngineering(null)}
          onRefresh={() => void loadProjects({ page: projectPage, search: projSearchDraft })}
          onCreate={() => openCreateProject(selectedEngineeringId ?? undefined)}
          onInspect={(proj) => void handleInspectProject(proj)}
          onEdit={(proj) => void openEditProject(proj)}
          onPage={(nextPage) => void loadProjects({ page: nextPage })}
          onPageSize={(nextSize) => void loadProjects({ page: 1, pageSize: nextSize })}
        />
      </div>

      <EngineeringEditorDialog
        open={engDialogOpen}
        onOpenChange={setEngDialogOpen}
        editingEngId={editingEngId}
        engForm={engForm}
        setEngForm={setEngForm}
        engSaving={engSaving}
        typeOptions={typeOptions}
        gradeOptions={gradeOptions}
        scaleOptions={scaleOptions}
        natureOptions={natureOptions}
        onSubmit={(event) => void handleSubmitEngineering(event)}
      />

      <ProjectEditorDialog
        open={projDialogOpen}
        onOpenChange={setProjDialogOpen}
        editingProjId={editingProjId}
        projForm={projForm}
        setProjForm={setProjForm}
        projSaving={projSaving}
        engineerings={engineerings}
        stageOptions={stageOptions}
        deptFilterId={deptFilterId}
        setDeptFilterId={setDeptFilterId}
        deptOptions={deptOptions}
        filteredLeaderOptions={filteredLeaderOptions}
        onSubmit={(event) => void handleSubmitProject(event)}
      />

      <ArchiveDetailDialog
        detailKind={detailKind}
        onClose={() => setDetailKind(null)}
        selectedEngineering={selectedEngineering}
        selectedProject={selectedProject}
        isEnterpriseMode={mode === 'enterprise'}
      />
    </div>
  )
}
