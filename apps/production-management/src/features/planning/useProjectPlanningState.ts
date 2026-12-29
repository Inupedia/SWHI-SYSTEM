import { useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { messageOf, notify } from '@swhi/system-ui'
import { useConfirm } from '@swhi/system-ui/patterns'
import { currentPublishedPlan, planVersionNodes } from '@/app/planning-utils'
import { exportCsvFile } from '@/app/utils'
import { hasProjectScopePermission } from '@/services/production'
import { usePlanning } from '@/stores/planning'
import { useProduction } from '@/stores/production'
import type { PlanNode } from '@/types/domain'
import { getPlanDiff, inheritedDiscipline, type PlanMeta, type StateUpdate, type ViewMode } from './planning-helpers'
import { createWbsTreeActions } from './useWbsTreeActions'
import { flattenWbs, wbsContext } from './wbs'

export function useProjectPlanningState() {
  const { projectId = '', stageId = '' } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const production = useProduction((state) => state.data)
  const actorId = useProduction((state) => state.actorId)
  const planning = usePlanning((state) => state.data)
  const versions = planning?.versions ?? []
  const createDraft = usePlanning((state) => state.createDraft)
  const saveDraft = usePlanning((state) => state.saveDraft)
  const confirmHandoff = usePlanning((state) => state.confirmHandoff)
  const submitForReview = usePlanning((state) => state.submitForReview)
  const recordReview = usePlanning((state) => state.recordReview)
  const resolveReview = usePlanning((state) => state.resolveReview)
  const finishReview = usePlanning((state) => state.finishReview)
  const decideApproval = usePlanning((state) => state.decideApproval)
  const publish = usePlanning((state) => state.publish)
  const attachSignInFile = usePlanning((state) => state.attachSignInFile)

  const requestedPlanId = searchParams.get('plan') ?? ''
  const [versionSelection, setVersionSelection] = useState<{ requested: string; id: string }>({
    requested: requestedPlanId,
    id: requestedPlanId,
  })
  const versionId =
    versionSelection.requested === requestedPlanId ? versionSelection.id : requestedPlanId
  const setVersionId = (nextId: string) =>
    setVersionSelection({ requested: requestedPlanId, id: nextId })

  const versionFilter = searchParams.get('versionStatus') ?? '全部版本'
  const setVersionFilter = (value: string) =>
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (value === '全部版本') next.delete('versionStatus')
        else next.set('versionStatus', value)
        return next
      },
      { replace: true },
    )

  const requestedViewParam = searchParams.get('view')
  const mode: ViewMode =
    requestedViewParam === 'gantt'
      ? '甘特视图'
      : requestedViewParam === 'publish'
        ? '编审发布'
        : '目录编制'
  function chooseMode(next: ViewMode) {
    setSearchParams(
      (current) => {
        const params = new URLSearchParams(current)
        if (next === '目录编制') params.delete('view')
        else params.set('view', next === '甘特视图' ? 'gantt' : 'publish')
        return params
      },
      { replace: true },
    )
  }

  const search = searchParams.get('q') ?? ''
  const setSearch = (value: string) =>
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (value) next.set('q', value)
        else next.delete('q')
        return next
      },
      { replace: true },
    )

  const [editor, setEditor] = useState<{ key: string; nodes: PlanNode[]; meta: PlanMeta }>({
    key: '',
    nodes: [],
    meta: { designScheme: '', reviewScope: '', riskAssessment: '', distributionIds: [] },
  })
  const [selectedNodeId, setSelectedNodeId] = useState('')
  const [pasteOpen, setPasteOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const confirm = useConfirm()
  const [reviewDrafts, setReviewDrafts] = useState<Record<string, string>>({})
  const [resolutionDrafts, setResolutionDrafts] = useState<Record<string, string>>({})
  const [handoffDrafts, setHandoffDrafts] = useState<Record<string, string>>({})
  const [approvalOpinion, setApprovalOpinion] = useState('')
  const [showDiff, setShowDiff] = useState(false)
  const [expandedState, setExpandedState] = useState<{
    planId: string
    searchKey: string
    ids: Set<string>
    initialized: boolean
  }>({ planId: '', searchKey: '', ids: new Set(), initialized: false })
  const [checkedState, setCheckedState] = useState<{ planId: string; ids: Set<string> }>({
    planId: '',
    ids: new Set(),
  })
  const [cachedCheckedCount, setCachedCheckedCount] = useState(0)

  const project = production?.projects.find((item) => item.id === projectId && item.accessible)
  const stage = production?.stages.find(
    (item) => item.id === stageId && item.projectId === projectId,
  )
  const stageVersions = versions.filter(
    (item) => item.projectId === projectId && item.stageId === stageId,
  )
  const currentPublished =
    project && stage ? currentPublishedPlan(planning, project.id, stage.id) : null
  const hasActiveVersion = stageVersions.some(
    (item) =>
      item.status !== '已发布' &&
      (item.basedOnVersionId ?? null) === (currentPublished?.id ?? null),
  )
  const filteredVersions = stageVersions.filter(
    (item) => versionFilter === '全部版本' || item.status === versionFilter,
  )
  const plan =
    filteredVersions.find((item) => item.id === versionId) ??
    filteredVersions.find((item) => item.status === '草稿' || item.status === '退回') ??
    filteredVersions.find((item) => item.status === '已发布') ??
    filteredVersions[0]
  const planNodes = planVersionNodes(planning, plan ?? null)
  const editorKey = plan ? `${plan.id}:${plan.revision}:${plan.status}` : ''
  const defaultMeta: PlanMeta = {
    designScheme: plan?.publishedSnapshot?.designScheme ?? plan?.designScheme ?? '',
    reviewScope: plan?.publishedSnapshot?.reviewScope ?? plan?.reviewScope ?? '',
    riskAssessment: plan?.publishedSnapshot?.riskAssessment ?? plan?.riskAssessment ?? '',
    distributionIds: [...(plan?.publishedSnapshot?.distributionIds ?? plan?.distributionIds ?? [])],
  }
  const draftNodes = editor.key === editorKey ? editor.nodes : planNodes
  const meta = editor.key === editorKey ? editor.meta : defaultMeta
  const setDraftNodes = (value: StateUpdate<PlanNode[]>) =>
    setEditor((current) => {
      const base =
        current.key === editorKey ? current : { key: editorKey, nodes: planNodes, meta: defaultMeta }
      return { ...base, nodes: typeof value === 'function' ? value(base.nodes) : value }
    })
  const setMeta = (value: StateUpdate<PlanMeta>) =>
    setEditor((current) => {
      const base =
        current.key === editorKey ? current : { key: editorKey, nodes: planNodes, meta: defaultMeta }
      return { ...base, meta: typeof value === 'function' ? value(base.meta) : value }
    })

  const isProjectLead = project?.leadId === actorId
  const hasDelegatedPlanEdit =
    !!project &&
    !!stage &&
    !isProjectLead &&
    hasProjectScopePermission(project.id, actorId, '策划草稿编辑', stage.id)
  const canEditProjectPlan = !!project && !!stage && (isProjectLead || hasDelegatedPlanEdit)
  const canManage =
    !!project &&
    !!stage &&
    (canEditProjectPlan ||
      (production?.teamAppointments ?? []).some(
        (item) =>
          item.projectId === project.id &&
          item.stageId === stage.id &&
          item.personId === actorId &&
          item.role === '专业负责人' &&
          item.active,
      ))
  const activeNodeId = draftNodes.some((item) => item.id === selectedNodeId)
    ? selectedNodeId
    : (draftNodes[0]?.id ?? '')
  const selectedNode = draftNodes.find((item) => item.id === activeNodeId)
  const projectPeople = production?.people ?? []
  const disciplines = production?.disciplines ?? []
  const participatingDisciplines = project?.participatingDisciplineIds?.length
    ? disciplines.filter((item) => project.participatingDisciplineIds?.includes(item.id))
    : disciplines
  const disciplineName = (id: string | null) => disciplines.find((item) => item.id === id)?.name ?? ''
  const personName = (id: string | null) => projectPeople.find((item) => item.id === id)?.name ?? ''

  const activePlanId = plan?.id ?? ''
  const normalizedSearch = search.trim().toLowerCase()
  const expandedInitialized = expandedState.planId === activePlanId && expandedState.initialized
  const expandedIds = (() => {
    const base =
      expandedState.planId === activePlanId && expandedState.initialized
        ? new Set(expandedState.ids)
        : (() => {
            if (!planNodes.length) return new Set<string>()
            const ctx = wbsContext(planNodes)
            return new Set(
              ctx.nodes
                .filter((node) => (ctx.children.get(node.id)?.length ?? 0) > 0)
                .map((node) => node.id),
            )
          })()
    if (normalizedSearch && expandedState.searchKey !== normalizedSearch) {
      const ctx = wbsContext(draftNodes)
      const matches = ctx.nodes.filter((node) =>
        `${node.name} ${node.scope} ${node.outputRequirement}`.toLowerCase().includes(normalizedSearch),
      )
      for (const match of matches) {
        let parentId = match.parentId
        while (parentId && !base.has(parentId)) {
          base.add(parentId)
          parentId = ctx.byId.get(parentId)?.parentId ?? null
        }
      }
    }
    return base
  })()
  const setExpandedIds = (next: Set<string>) =>
    setExpandedState({ planId: activePlanId, searchKey: normalizedSearch, ids: next, initialized: true })
  const checkedNodeIds = checkedState.planId === activePlanId ? checkedState.ids : new Set<string>()
  if (checkedNodeIds.size > 0 && checkedNodeIds.size !== cachedCheckedCount) {
    setCachedCheckedCount(checkedNodeIds.size)
  }
  const setCheckedNodeIds = (next: Set<string> | ((current: Set<string>) => Set<string>)) =>
    setCheckedState((current) => {
      const base = current.planId === activePlanId ? current.ids : new Set<string>()
      return { planId: activePlanId, ids: typeof next === 'function' ? next(base) : next }
    })

  const latestPlan = filteredVersions.find((item) => item.id === versionId) ?? plan
  const latestPlanStale =
    !!latestPlan &&
    latestPlan.status !== '已发布' &&
    (latestPlan.basedOnVersionId ?? null) !== (currentPublished?.id ?? null)
  const draftEditable =
    !!latestPlan && !latestPlanStale && (latestPlan.status === '草稿' || latestPlan.status === '退回')
  const isEditable = draftEditable && canManage
  const actorDisciplines = (production?.teamAppointments ?? [])
    .filter(
      (item) =>
        item.projectId === projectId &&
        item.stageId === stageId &&
        item.personId === actorId &&
        item.role === '专业负责人' &&
        item.active,
    )
    .map((item) => item.disciplineId)

  const canEditNode = (node: PlanNode | undefined) => {
    if (!node || !isEditable) return false
    const disciplineId = inheritedDiscipline(node, draftNodes)
    return canEditProjectPlan || (!!disciplineId && actorDisciplines.includes(disciplineId))
  }
  const baseVersion = latestPlan?.basedOnVersionId
    ? stageVersions.find((item) => item.id === latestPlan.basedOnVersionId)
    : null
  const baseNodes = baseVersion ? planVersionNodes(planning, baseVersion) : []
  const changedNodes = latestPlan ? getPlanDiff(baseNodes, draftNodes, baseVersion ?? null, meta) : []
  const milestoneCount = draftNodes.filter((node) => node.isMilestone).length
  const unsaved =
    !!latestPlan &&
    isEditable &&
    (JSON.stringify(draftNodes) !== JSON.stringify(planNodes) ||
      JSON.stringify(meta.designScheme) !== JSON.stringify(latestPlan.designScheme) ||
      JSON.stringify(meta.reviewScope) !== JSON.stringify(latestPlan.reviewScope) ||
      JSON.stringify(meta.riskAssessment) !== JSON.stringify(latestPlan.riskAssessment) ||
      JSON.stringify(meta.distributionIds) !== JSON.stringify(latestPlan.distributionIds))

  const treeActions = createWbsTreeActions({
    actorId,
    latestPlan,
    baseVersion,
    isEditable,
    canEditProjectPlan,
    actorDisciplines,
    draftNodes,
    setDraftNodes,
    selectedNodeId,
    setSelectedNodeId,
    expandedIds,
    setExpandedIds,
    checkedNodeIds,
    setCheckedNodeIds,
    canEditNode,
    confirm,
  })

  const guardUnsavedSwitch = async (onConfirm: () => void) => {
    if (!unsaved) {
      onConfirm()
      return
    }
    const ok = await confirm({
      title: '放弃未保存的策划草稿修改？',
      description: '当前版本存在尚未保存的目录或编审说明更改，切换后将丢失这些修改。',
      confirmLabel: '放弃并切换',
      tone: 'danger',
    })
    if (ok) onConfirm()
  }

  const runAction = async (action: () => Promise<unknown>, success: string) => {
    setBusy(true)
    try {
      await action()
      notify.success(success)
    } catch (error) {
      notify.error(messageOf(error, '操作未完成。'))
    } finally {
      setBusy(false)
    }
  }

  const handleSave = () =>
    latestPlan &&
    runAction(
      () => saveDraft(latestPlan.id, { ...meta, nodes: draftNodes }, actorId, latestPlan.revision),
      '草稿已保存。',
    )

  const handleCreate = () =>
    project &&
    stage &&
    runAction(async () => {
      const created = await createDraft(project.id, stage.id, actorId)
      setVersionId(created.id)
      setVersionFilter('全部版本')
      chooseMode('目录编制')
      return created
    }, '已创建新的策划版本。')

  const openCsv = () => {
    if (!project || !stage) return
    const headings = ['WBS', '目录名称', '层级', '专业', '负责人', '开始日期', '结束日期', '所需输入', '成果要求']
    const rows = flattenWbs(wbsContext(draftNodes)).map((row) => [
      row.wbs,
      row.node.name,
      String(row.depth),
      disciplineName(row.node.disciplineId),
      personName(row.node.ownerId),
      row.node.startDate,
      row.node.endDate,
      row.node.inputRefs,
      row.node.outputRequirement,
    ])
    exportCsvFile(`${project.code}-${stage.name}-${latestPlan?.versionNo ?? '计划'}.csv`, headings, rows)
    notify.info('已导出当前选择版本的目录 CSV。')
  }

  const uploadSignIn = (file?: File) => {
    if (file && latestPlan) {
      void runAction(
        () => attachSignInFile(latestPlan.id, actorId, file.name, file.size),
        '交底签到表已记录。',
      )
    }
  }

  return {
    projectId,
    stageId,
    production,
    actorId,
    project,
    stage,
    stageVersions,
    currentPublished,
    hasActiveVersion,
    filteredVersions,
    plan,
    latestPlan,
    latestPlanStale,
    baseVersion,
    baseNodes,
    changedNodes,
    draftNodes,
    meta,
    setMeta,
    mode,
    chooseMode,
    versionFilter,
    setVersionFilter,
    setVersionId,
    search,
    setSearch,
    activeNodeId,
    selectedNode,
    setSelectedNodeId,
    isProjectLead,
    canEditProjectPlan,
    canManage,
    isEditable,
    actorDisciplines,
    canEditNode,
    selectedNodeEditable: canEditNode(selectedNode),
    projectPeople,
    disciplines,
    participatingDisciplines,
    disciplineName,
    personName,
    expandedIds,
    expandedInitialized,
    setExpandedIds,
    checkedNodeIds,
    cachedCheckedCount,
    setCheckedNodeIds,
    milestoneCount,
    unsaved,
    pasteOpen,
    setPasteOpen,
    busy,
    reviewDrafts,
    setReviewDrafts,
    resolutionDrafts,
    setResolutionDrafts,
    handoffDrafts,
    setHandoffDrafts,
    approvalOpinion,
    setApprovalOpinion,
    showDiff,
    setShowDiff,
    actions: {
      confirmHandoff,
      submitForReview,
      recordReview,
      resolveReview,
      finishReview,
      decideApproval,
      publish,
      attachSignInFile,
    },
    ...treeActions,
    guardUnsavedSwitch,
    runAction,
    handleSave,
    handleCreate,
    openCsv,
    uploadSignIn,
  }
}
