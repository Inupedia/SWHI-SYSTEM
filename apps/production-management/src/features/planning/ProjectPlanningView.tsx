import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import {
  AlertCircle,
  Copy,
  CopyPlus,
  Download,
  FileSpreadsheet,
  GanttChart,
  IndentDecrease,
  IndentIncrease,
  ListTree,
  MessageSquareText,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
} from '@swhi/system-ui/icons'
import {
  AppPage,
  Button,
  ControlSizeProvider,
  FloatingActionBar,
  IconButton,
  PageHeader,
  PageToolbar,
  Panel,
  ScrollArea,
  SearchInput,
  SelectControl,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  ToolbarFilterPopover,
  ToolbarGroup,
  cn,
  messageOf,
  notify,
} from '@swhi/system-ui'
import { Empty, Select, Status, useConfirm } from '@swhi/system-ui/patterns'
import { currentPublishedPlan, planVersionNodes } from '@/app/planning-utils'
import { dateText, exportCsvFile } from '@/app/utils'
import { hasProjectScopePermission } from '@/services/production'
import { usePlanning } from '@/stores/planning'
import { useProduction } from '@/stores/production'
import type { PlanNode, PlanVersion } from '@/types/domain'
import { PlanInspector } from './PlanInspector'
import { PlanPasteDialog } from './PlanPasteDialog'
import { PlanWorkflowPanel } from './PlanWorkflowPanel'
import { WbsGantt } from './WbsGantt'
import { WbsTree } from './WbsTree'
import {
  blankNode,
  childrenOf,
  getPlanDiff,
  inheritedDiscipline,
  normalizeOrders,
  type PlanMeta,
  type StateUpdate,
  type ViewMode,
} from './planning-helpers'
import {
  deleteSubtree,
  descendantIds,
  duplicateSubtree,
  flattenWbs,
  indentNode as indentNodeOp,
  isNodeDescendant,
  moveNode,
  outdentNode as outdentNodeOp,
  wbsContext,
} from './wbs'

export function ProjectPlanning() {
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
  const versionId = versionSelection.requested === requestedPlanId ? versionSelection.id : requestedPlanId
  const setVersionId = (nextId: string) => setVersionSelection({ requested: requestedPlanId, id: nextId })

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
    requestedViewParam === 'gantt' ? '甘特视图' : requestedViewParam === 'publish' ? '编审发布' : '目录编制'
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
  }>({
    planId: '',
    searchKey: '',
    ids: new Set(),
    initialized: false,
  })
  const [checkedState, setCheckedState] = useState<{ planId: string; ids: Set<string> }>({
    planId: '',
    ids: new Set(),
  })
  const [cachedCheckedCount, setCachedCheckedCount] = useState(0)

  const project = production?.projects.find((item) => item.id === projectId && item.accessible)
  const stage = production?.stages.find((item) => item.id === stageId && item.projectId === projectId)
  const stageVersions = versions.filter((item) => item.projectId === projectId && item.stageId === stageId)
  const currentPublished = project && stage ? currentPublishedPlan(planning, project.id, stage.id) : null
  const hasActiveVersion = stageVersions.some(
    (item) => item.status !== '已发布' && (item.basedOnVersionId ?? null) === (currentPublished?.id ?? null),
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
      const base = current.key === editorKey ? current : { key: editorKey, nodes: planNodes, meta: defaultMeta }
      return { ...base, nodes: typeof value === 'function' ? value(base.nodes) : value }
    })
  const setMeta = (value: StateUpdate<PlanMeta>) =>
    setEditor((current) => {
      const base = current.key === editorKey ? current : { key: editorKey, nodes: planNodes, meta: defaultMeta }
      return { ...base, meta: typeof value === 'function' ? value(base.meta) : value }
    })

  const isProjectLead = project?.leadId === actorId
  const hasDelegatedPlanEdit =
    !!project && !!stage && !isProjectLead && hasProjectScopePermission(project.id, actorId, '策划草稿编辑', stage.id)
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

  if (!production || !project || !stage) {
    return (
      <AppPage layout="viewport">
        <Empty
          fill
          title="项目或阶段不存在"
          detail="请从有权限的项目空间重新进入。"
          action={
            <Button asChild>
              <Link to="/projects">返回全部项目</Link>
            </Button>
          }
        />
      </AppPage>
    )
  }

  const latestPlan = filteredVersions.find((item) => item.id === versionId) ?? plan
  const latestPlanStale =
    !!latestPlan &&
    latestPlan.status !== '已发布' &&
    (latestPlan.basedOnVersionId ?? null) !== (currentPublished?.id ?? null)
  const draftEditable = !!latestPlan && !latestPlanStale && (latestPlan.status === '草稿' || latestPlan.status === '退回')
  const isEditable = draftEditable && canManage
  const actorDisciplines = production.teamAppointments
    .filter(
      (item) =>
        item.projectId === project.id &&
        item.stageId === stage.id &&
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
  const selectedNodeEditable = canEditNode(selectedNode)
  const statusChoices = ['全部版本', '草稿', '评审中', '待审批', '退回', '批准待发布', '已发布']
  const versionChoices = filteredVersions.map((item) => ({
    value: item.id,
    label: `${item.versionNo} · ${item.status}`,
  }))
  const latestReviewRound = Math.max(0, ...(latestPlan?.reviews ?? []).map((item) => item.round))
  const currentReviews = latestPlan?.reviews.filter((item) => item.round === latestReviewRound) ?? []
  const latestApprovalRound = Math.max(0, ...(latestPlan?.approvalSteps ?? []).map((item) => item.round))
  const currentApprovals = latestPlan?.approvalSteps.filter((item) => item.round === latestApprovalRound) ?? []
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

  const revealWbsNode = (id: string) => {
    const ctx = wbsContext(draftNodes)
    const next = new Set(expandedIds)
    let current = ctx.byId.get(id)
    const seen = new Set<string>()
    while (current?.parentId && !seen.has(current.parentId)) {
      seen.add(current.parentId)
      next.add(current.parentId)
      current = ctx.byId.get(current.parentId)
    }
    setExpandedIds(next)
  }

  const applyWbsMutation = (result: { nodes: PlanNode[]; error: string | null }, success: string) => {
    if (result.error) {
      notify.warning(result.error)
      return
    }
    setDraftNodes(result.nodes)
    notify.success(success)
  }

  const addWbsNode = (parentId: string | null) => {
    if (!latestPlan || !isEditable) return
    const parent = parentId ? draftNodes.find((node) => node.id === parentId) : null
    if (parent && !canEditNode(parent)) {
      notify.warning('当前身份仅可在本专业目录范围内新增子目录。')
      return
    }
    if (!parent && !canEditProjectPlan && actorDisciplines.length !== 1) {
      notify.warning('仅设总或具备策划编辑授权人员可新增顶层目录。')
      return
    }
    if (parent?.isMilestone) {
      notify.warning('里程碑是末级节点，不能包含子目录。')
      return
    }
    const node = blankNode(latestPlan.id, parentId, childrenOf(draftNodes, parentId).length)
    if (!canEditProjectPlan && actorDisciplines.length === 1) {
      node.disciplineId = actorDisciplines[0]
      node.ownerId = actorId
    }
    setDraftNodes((current) => [...current, node])
    if (parentId) {
      const next = new Set(expandedIds)
      next.add(parentId)
      setExpandedIds(next)
    }
    setSelectedNodeId(node.id)
    notify.info('已新增目录，保存草稿后生效。')
  }

  const moveWbsNode = (id: string, parentId: string | null, index: number) => {
    const targetNode = draftNodes.find((node) => node.id === id)
    if (!canEditNode(targetNode)) {
      notify.warning('当前身份无权调整该目录的层级。')
      return
    }
    const result = moveNode(draftNodes, id, parentId, index)
    applyWbsMutation(result, '目录层级与顺序已更新，保存后生效。')
    if (!result.error) {
      const next = new Set(expandedIds)
      if (parentId) next.add(parentId)
      setExpandedIds(next)
      setSelectedNodeId(id)
    }
  }

  const indentWbsNode = (id: string) => {
    if (!canEditNode(draftNodes.find((node) => node.id === id))) {
      notify.warning('当前身份无权调整该目录。')
      return
    }
    const result = indentNodeOp(draftNodes, id)
    applyWbsMutation(result, '目录已缩进为上一项的子级，保存后生效。')
    if (!result.error) {
      const moved = result.nodes.find((item) => item.id === id)
      if (moved?.parentId) {
        const next = new Set(expandedIds)
        next.add(moved.parentId)
        setExpandedIds(next)
      }
      setSelectedNodeId(id)
    }
  }

  const outdentWbsNode = (id: string) => {
    if (!canEditNode(draftNodes.find((node) => node.id === id))) {
      notify.warning('当前身份无权调整该目录。')
      return
    }
    const result = outdentNodeOp(draftNodes, id)
    applyWbsMutation(result, '目录已提升一级，保存后生效。')
    if (!result.error) setSelectedNodeId(id)
  }

  const duplicateWbsNode = (id: string) => {
    if (!latestPlan) return
    if (!canEditNode(draftNodes.find((node) => node.id === id))) {
      notify.warning('当前身份无权复制该目录。')
      return
    }
    const result = duplicateSubtree(draftNodes, id, latestPlan.id)
    if (result.error) {
      notify.warning(result.error)
      return
    }
    setDraftNodes(result.nodes)
    if (result.newId) {
      setSelectedNodeId(result.newId)
      revealWbsNode(result.newId)
    }
    notify.success('已复制目录及子树', { description: '保存草稿后生效。' })
  }

  const checkedRoots = () => {
    const ctx = wbsContext(draftNodes)
    return [...checkedNodeIds].filter(
      (id) =>
        checkedNodeIds.size === 1 ||
        ![...checkedNodeIds].some((other) => other !== id && isNodeDescendant(ctx, other, id)),
    )
  }

  const requestDeleteWbsNode = (id: string) => {
    if (!canEditNode(draftNodes.find((node) => node.id === id))) {
      notify.warning('当前身份无权删除该目录。')
      return
    }
    void requestDeleteWbsNodes([id])
  }

  const requestDeleteWbsNodes = async (roots: string[]) => {
    if (!roots.length || !isEditable) return
    const ctx = wbsContext(draftNodes)
    const all = new Set<string>()
    for (const id of roots) {
      all.add(id)
      descendantIds(ctx, id).forEach((childId) => all.add(childId))
    }
    const referenced = [...all].find((id) => baseVersion?.workPackageSourceIds?.includes(id))
    if (referenced) {
      const node = ctx.byId.get(referenced)
      notify.warning(`目录「${node?.name ?? referenced}」已被工作包引用，不能删除。`)
      return
    }
    const name = roots.length === 1 ? (ctx.byId.get(roots[0])?.name ?? '目录') : `${roots.length} 个目录`
    const childCount = all.size - roots.length
    const confirmed = await confirm({
      title: '删除目录及子树？',
      description: `将删除「${name}」${childCount ? `及其 ${childCount} 个子项` : ''}。`,
      details: '保存草稿后才会从版本中移除；已被工作包引用的节点会被服务端拦截。',
      confirmLabel: `删除 ${all.size} 项`,
      tone: 'danger',
    })
    if (!confirmed) return
    let next = draftNodes
    for (const id of roots) {
      next = deleteSubtree(next, id).nodes
    }
    setDraftNodes(next)
    if (roots.includes(selectedNodeId)) setSelectedNodeId(next[0]?.id ?? '')
    setCheckedNodeIds(new Set())
    notify.success(childCount ? `已删除「${name}」及 ${childCount} 个子项` : `已删除「${name}」`, {
      description: '保存草稿后生效。',
    })
  }

  const copyCheckedNodes = () => {
    if (!latestPlan || !isEditable) return
    const roots = checkedRoots()
    if (!roots.length) return
    let next = draftNodes
    const copies: string[] = []
    for (const id of roots) {
      const result = duplicateSubtree(next, id, latestPlan.id)
      if (!result.error && result.newId) {
        next = result.nodes
        copies.push(result.newId)
      }
    }
    if (!copies.length) return
    setDraftNodes(next)
    setSelectedNodeId(copies.at(-1) ?? selectedNodeId)
    setCheckedNodeIds(new Set())
    notify.success(`已复制 ${copies.length} 个目录及其子树`, { description: '保存草稿后生效。' })
  }

  const editNode = (nodeId: string, patch: Partial<PlanNode>) => {
    const target = draftNodes.find((node) => node.id === nodeId)
    if (!canEditNode(target)) {
      notify.warning('当前身份无权编辑此目录。')
      return
    }
    setDraftNodes((current) => current.map((node) => (node.id === nodeId ? { ...node, ...patch } : node)))
    setSelectedNodeId(nodeId)
  }

  const applyGanttTree = (next: PlanNode[]) => {
    if (!canEditProjectPlan) {
      notify.warning('当前身份仅可编辑本专业节点，无法在甘特图中调整整体目录树。')
      return
    }
    setDraftNodes(next)
  }

  const updateGanttDates = (id: string, dates: { startDate: string; endDate: string }) => {
    editNode(id, dates)
  }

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
    runAction(() => saveDraft(latestPlan.id, { ...meta, nodes: draftNodes }, actorId, latestPlan.revision), '草稿已保存。')

  const editableBanner = () => (
    <FloatingActionBar
      open={isEditable && checkedNodeIds.size > 0}
      variant="docked"
      controlSize="md"
      ariaLabel="WBS 批量操作"
      testId="planning-selection-bar"
      className="mb-2 shrink-0 rounded-lg border border-primary/20 bg-accent/55 px-2.5 py-1.5 text-accent-foreground shadow-none"
    >
      <span className="tabular">已选 {checkedNodeIds.size > 0 ? checkedNodeIds.size : cachedCheckedCount} 项</span>
      <div className="flex items-center gap-1">
        <Button type="button" variant="ghost" size="md" className="gap-1 px-2" onClick={copyCheckedNodes}>
          <Copy size={12} aria-hidden="true" />
          复制
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="md"
          className="gap-1 px-2 text-danger hover:bg-danger-soft hover:text-danger"
          onClick={() => requestDeleteWbsNodes(checkedRoots())}
        >
          <Trash2 size={12} aria-hidden="true" />
          删除
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="md"
          className="px-2"
          onClick={() => setCheckedNodeIds(new Set())}
        >
          清除
        </Button>
      </div>
    </FloatingActionBar>
  )

  const handleCreate = () =>
    runAction(async () => {
      const created = await createDraft(project.id, stage.id, actorId)
      setVersionId(created.id)
      setVersionFilter('全部版本')
      chooseMode('目录编制')
      return created
    }, '已创建新的策划版本。')

  const openCsv = () => {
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
        '签到表元数据已记录；文件未上传到服务器。',
      )
    }
  }

  const inspector = (
    <PlanInspector
      node={selectedNode}
      nodes={draftNodes}
      editable={selectedNodeEditable}
      disciplines={participatingDisciplines}
      people={projectPeople}
      appointments={production.teamAppointments.filter(
        (item) => item.projectId === project.id && item.stageId === stage.id,
      )}
      onChange={(patch) => selectedNode && editNode(selectedNode.id, patch)}
    />
  )

  return (
    <AppPage layout="viewport">
      <PageHeader
        title="项目策划"
        actions={
          <>
            <Button type="button" variant="outline" onClick={openCsv} disabled={!latestPlan}>
              <Download size={14} aria-hidden="true" />
              导出 CSV
            </Button>
            {canManage && !hasActiveVersion ? (
              <Button type="button" disabled={busy} onClick={() => void handleCreate()}>
                <Plus size={15} />
                新建策划版本
              </Button>
            ) : null}
          </>
        }
      />

      <div className={cn('shrink-0', !latestPlanStale && '[@media(max-height:840px)]:hidden')}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-0.5 text-supporting text-muted-foreground">
          <span className="inline-flex shrink-0 items-center gap-1.5 text-foreground">
            <ShieldCheck size={14} className="text-primary" aria-hidden="true" />
            现行基线
            <strong className="font-semibold tabular">{currentPublished?.versionNo ?? '尚无'}</strong>
          </span>
          {currentPublished?.publishedAt ? (
            <span>{dateText(currentPublished.publishedAt.slice(0, 10))} 发布</span>
          ) : null}
          {latestPlan && latestPlan.id !== currentPublished?.id ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-card px-2 py-0.5">
              查看 <strong className="font-semibold text-foreground">{latestPlan.versionNo}</strong>
              <span aria-hidden="true">·</span>
              {latestPlan.status}
            </span>
          ) : null}
          {latestPlanStale ? (
            <span role="alert" className="inline-flex min-w-0 items-center gap-1.5 text-warning">
              <AlertCircle size={13} className="shrink-0" aria-hidden="true" />
              此版本基于 {baseVersion?.versionNo ?? '首次编制'}，基线已更新至 {currentPublished?.versionNo ?? '无'}
              ；请新建版本继续编辑。
            </span>
          ) : (
            <span className="ml-auto inline-flex items-center gap-1.5">
              <span className="hidden sm:inline">草稿与审批中版本不改变现行基线</span>
            </span>
          )}
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex min-h-0 flex-1 flex-col">
          <Tabs
            value={mode}
            onValueChange={(value) => chooseMode(value as ViewMode)}
            className="flex min-h-0 flex-1 flex-col gap-3"
          >
            <PageToolbar
              variant="standalone"
              collapseBelow={920}
              aria-label="策划计划筛选与视图"
              start={
                <TabsList aria-label="策划计划视图">
                  <TabsTrigger value="目录编制" className="gap-1.5">
                    <ListTree size={14} aria-hidden="true" />
                    WBS 目录
                  </TabsTrigger>
                  <TabsTrigger value="甘特视图" className="gap-1.5">
                    <GanttChart size={14} aria-hidden="true" />
                    甘特图
                  </TabsTrigger>
                  <TabsTrigger value="编审发布" className="gap-1.5">
                    <MessageSquareText size={14} aria-hidden="true" />
                    编审发布
                  </TabsTrigger>
                </TabsList>
              }
              search={
                mode !== '编审发布' ? (
                  <SearchInput
                    id="planning-search"
                    aria-label="搜索计划目录"
                    shortcut="/"
                    placeholder="目录、成果或负责人"
                    value={search}
                    onChange={setSearch}
                  />
                ) : undefined
              }
              end={({ isCompact }) =>
                !isCompact ? (
                  <ToolbarGroup>
                    <SelectControl
                      label="版本状态"
                      width="narrow"
                      value={versionFilter}
                      onChange={(nextValue) => void guardUnsavedSwitch(() => setVersionFilter(nextValue))}
                      options={statusChoices.map((status) => ({ value: status, label: status }))}
                    />
                    {!!filteredVersions.length && (
                      <SelectControl
                        label="查看版本"
                        width="standard"
                        value={plan?.id ?? ''}
                        onChange={(nextId) => void guardUnsavedSwitch(() => setVersionId(nextId))}
                        options={versionChoices}
                      />
                    )}
                  </ToolbarGroup>
                ) : (
                  <ToolbarFilterPopover
                    label={plan?.versionNo ? `版本 · ${plan.versionNo}` : '版本'}
                    title="策划版本切换"
                    activeCount={versionFilter !== '全部版本' ? 1 : 0}
                    onReset={() => void guardUnsavedSwitch(() => setVersionFilter('全部版本'))}
                  >
                    <Select
                      label="版本状态"
                      value={versionFilter}
                      onChange={(nextValue) => void guardUnsavedSwitch(() => setVersionFilter(nextValue))}
                      options={statusChoices.map((status) => ({ value: status, label: status }))}
                    />
                    {!!filteredVersions.length && (
                      <Select
                        label="查看版本"
                        value={plan?.id ?? ''}
                        onChange={(nextId) => void guardUnsavedSwitch(() => setVersionId(nextId))}
                        options={versionChoices}
                      />
                    )}
                  </ToolbarFilterPopover>
                )
              }
            />

            <ControlSizeProvider value="md">
              <div className="empty:hidden flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-border/80 bg-card px-3 py-1.5">
                <div className="empty:hidden flex flex-wrap items-center gap-2 text-supporting text-muted-foreground">
                  {isEditable && mode !== '编审发布' ? (
                    <div className="flex items-center gap-0.5" role="group" aria-label="WBS 结构操作">
                      <IconButton
                        type="button"
                        variant="ghost"
                        aria-label="新增同级目录"
                        tooltip="新增同级"
                        onClick={() => addWbsNode(selectedNode?.parentId ?? null)}
                      >
                        <Plus size={14} aria-hidden="true" />
                      </IconButton>
                      <IconButton
                        type="button"
                        variant="ghost"
                        aria-label="新增子级目录"
                        tooltip="新增子级"
                        disabled={!selectedNode || selectedNode.isMilestone}
                        onClick={() => addWbsNode(selectedNode?.id ?? null)}
                      >
                        <CopyPlus size={14} aria-hidden="true" />
                      </IconButton>
                      <IconButton
                        type="button"
                        variant="ghost"
                        aria-label="缩进一级"
                        tooltip="缩进一级"
                        disabled={!selectedNode}
                        onClick={() => selectedNode && indentWbsNode(selectedNode.id)}
                      >
                        <IndentIncrease size={14} aria-hidden="true" />
                      </IconButton>
                      <IconButton
                        type="button"
                        variant="ghost"
                        aria-label="提升一级"
                        tooltip="提升一级"
                        disabled={!selectedNode?.parentId}
                        onClick={() => selectedNode && outdentWbsNode(selectedNode.id)}
                      >
                        <IndentDecrease size={14} aria-hidden="true" />
                      </IconButton>
                      <IconButton
                        type="button"
                        variant="ghost"
                        aria-label="复制目录及子树"
                        tooltip="复制目录及子树"
                        disabled={!selectedNode}
                        onClick={() => selectedNode && duplicateWbsNode(selectedNode.id)}
                      >
                        <Copy size={14} aria-hidden="true" />
                      </IconButton>
                      <IconButton
                        type="button"
                        variant="ghost"
                        className="text-muted-foreground hover:bg-danger-soft hover:text-danger"
                        aria-label="删除目录及子树"
                        tooltip="删除目录及子树"
                        disabled={!selectedNode}
                        onClick={() => selectedNode && requestDeleteWbsNode(selectedNode.id)}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </IconButton>
                    </div>
                  ) : null}
                  {latestPlan && (
                    <>
                      <Status value={latestPlan.status} />
                      <span className="inline-flex items-center gap-1 tabular">{draftNodes.length} 个目录</span>
                      <span className="inline-flex items-center gap-1 tabular">{milestoneCount} 个里程碑</span>
                    </>
                  )}
                </div>
                {isEditable && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant="outline" type="button" onClick={() => setPasteOpen(true)}>
                      <FileSpreadsheet size={14} />
                      批量粘贴
                    </Button>
                    <Button
                      type="button"
                      disabled={busy || !unsaved}
                      onClick={() => void handleSave()}
                    >
                      <Save size={14} />
                      {busy ? '保存中…' : '保存草稿'}
                    </Button>
                  </div>
                )}
              </div>
            </ControlSizeProvider>

            {!filteredVersions.length ? (
              <ScrollArea className="min-h-0 flex-1" contentClassName="p-4">
                <Empty
                  fill
                  title={versionFilter === '全部版本' ? '当前阶段还没有策划计划' : `没有“${versionFilter}”版本`}
                  detail={
                    versionFilter === '全部版本'
                      ? '创建策划草稿后，可在目录表中逐级细化专业工作包。'
                      : '请调整版本状态筛选。'
                  }
                  action={
                    versionFilter === '全部版本' && canManage ? (
                      <Button type="button" disabled={busy} onClick={() => void handleCreate()}>
                        <Plus size={15} />
                        创建第一份策划
                      </Button>
                    ) : undefined
                  }
                />
              </ScrollArea>
            ) : !latestPlan ? (
              <ScrollArea className="min-h-0 flex-1" contentClassName="p-4">
                <Empty fill title="当前筛选下没有计划" detail="切换版本状态，或选择其他阶段。" />
              </ScrollArea>
            ) : (
              <>
                <TabsContent value="目录编制" aria-label="WBS 目录" className="m-0 min-h-0 flex-1 overflow-hidden">
                  <ScrollArea
                    className="h-full xl:[&>[data-orientation=vertical]]:hidden"
                    contentClassName="grid min-h-full gap-4 xl:h-full xl:grid-cols-[minmax(0,1fr)_330px] xl:grid-rows-[minmax(0,1fr)]"
                    viewportProps={{ className: 'xl:overflow-y-hidden!' }}
                  >
                    <div className="flex h-full min-h-[420px] min-w-0 flex-col xl:min-h-0">
                      {editableBanner()}
                      <Panel className="flex min-h-0 flex-1 flex-col overflow-hidden">
                        <WbsTree
                          key={latestPlan?.id ?? 'no-plan'}
                          nodes={draftNodes}
                          selectedId={activeNodeId}
                          onSelect={(id) => {
                            setSelectedNodeId(id)
                            revealWbsNode(id)
                          }}
                          editable={isEditable}
                          canEditNode={canEditNode}
                          canAddRoot={canEditProjectPlan || actorDisciplines.length === 1}
                          expandedIds={expandedIds}
                          expandedInitialized={expandedInitialized}
                          onExpandedChange={(ids) => setExpandedIds(ids)}
                          checkedIds={checkedNodeIds}
                          onToggleChecked={(id, checked) =>
                            setCheckedNodeIds((current) => {
                              const next = new Set(current)
                              if (checked) next.add(id)
                              else next.delete(id)
                              return next
                            })
                          }
                          onMove={moveWbsNode}
                          onAdd={(parentId) => addWbsNode(parentId)}
                          onIndent={indentWbsNode}
                          onOutdent={outdentWbsNode}
                          onDuplicate={duplicateWbsNode}
                          onDelete={requestDeleteWbsNode}
                          onRename={(id, name) => editNode(id, { name })}
                          disciplineName={disciplineName}
                          personName={personName}
                          search={search}
                        />
                      </Panel>
                    </div>
                    <div
                      key={activeNodeId ?? 'empty'}
                      className="app-detail-view min-h-[420px] xl:min-h-0 xl:overflow-hidden"
                    >
                      {inspector}
                    </div>
                  </ScrollArea>
                </TabsContent>

                <TabsContent value="甘特视图" aria-label="甘特图" className="m-0 min-h-0 flex-1 overflow-hidden">
                  <ScrollArea
                    className="h-full xl:[&>[data-orientation=vertical]]:hidden"
                    contentClassName="grid min-h-full gap-4 xl:h-full xl:grid-cols-[minmax(0,1fr)_330px] xl:grid-rows-[minmax(0,1fr)]"
                    viewportProps={{ className: 'xl:overflow-y-hidden!' }}
                  >
                    <div className="flex h-full min-h-[420px] min-w-0 flex-col xl:min-h-0">
                      <WbsGantt
                        nodes={draftNodes}
                        baselineNodes={baseNodes}
                        stageStart={stage.start}
                        stageEnd={stage.end}
                        editable={isEditable}
                        selectedId={activeNodeId}
                        onSelect={(id) => {
                          setSelectedNodeId(id)
                          revealWbsNode(id)
                        }}
                        onDateChange={updateGanttDates}
                        onResourceTreeChange={applyGanttTree}
                        onFeedback={(message) => {
                          if (message.includes('不能') || message.includes('需要')) notify.warning(message)
                          else notify.info(message)
                        }}
                        disciplineName={disciplineName}
                      />
                    </div>
                    <div
                      key={activeNodeId ?? 'empty'}
                      className="app-detail-view min-h-[420px] xl:min-h-0 xl:overflow-hidden"
                    >
                      {inspector}
                    </div>
                  </ScrollArea>
                </TabsContent>

                <TabsContent value="编审发布" aria-label="编审发布" className="m-0 min-h-0 flex-1 overflow-hidden">
                  <PlanWorkflowPanel
                    project={project}
                    stage={stage}
                    plan={latestPlan}
                    nodes={draftNodes}
                    people={projectPeople}
                    disciplines={disciplines}
                    teamAppointments={production.teamAppointments.filter(
                      (item) => item.projectId === project.id && item.stageId === stage.id,
                    )}
                    actorId={actorId}
                    isProjectLead={!!isProjectLead}
                    canEditPlanContents={canEditProjectPlan}
                    meta={meta}
                    editable={isEditable}
                    busy={busy}
                    reviewDrafts={reviewDrafts}
                    resolutionDrafts={resolutionDrafts}
                    handoffDrafts={handoffDrafts}
                    approvalOpinion={approvalOpinion}
                    setMeta={setMeta}
                    setReviewDrafts={setReviewDrafts}
                    setResolutionDrafts={setResolutionDrafts}
                    setHandoffDrafts={setHandoffDrafts}
                    setApprovalOpinion={setApprovalOpinion}
                    runAction={runAction}
                    actions={{
                      confirmHandoff,
                      submitForReview,
                      recordReview,
                      resolveReview,
                      finishReview,
                      decideApproval,
                      publish,
                      attachSignInFile,
                    }}
                    reviews={currentReviews}
                    approvals={currentApprovals}
                    onUploadSignIn={uploadSignIn}
                    baseVersion={baseVersion ?? null}
                    isStale={latestPlanStale}
                    currentPublishedVersionNo={currentPublished?.versionNo ?? '无'}
                    versionHistory={stageVersions}
                    onSelectVersion={(id) =>
                      void guardUnsavedSwitch(() => {
                        setVersionFilter('全部版本')
                        setVersionId(id)
                      })
                    }
                    diff={changedNodes}
                    unsaved={unsaved}
                    showDiff={showDiff}
                    setShowDiff={setShowDiff}
                  />
                </TabsContent>
              </>
            )}
          </Tabs>
        </div>
      </div>

      <PlanPasteDialog
        open={pasteOpen}
        plan={
          latestPlan ??
          ({
            id: '',
            projectId,
            stageId,
            versionNo: '',
            status: '草稿',
            revision: 0,
            basedOnVersionId: null,
            designScheme: '',
            reviewScope: '',
            riskAssessment: '',
            distributionIds: [],
            handoffs: [],
            reviews: [],
            approvalSteps: [],
            signInFiles: [],
          } as PlanVersion)
        }
        nodes={draftNodes}
        selectedNode={selectedNode}
        stageStart={stage.start}
        stageEnd={stage.end}
        disciplines={disciplines}
        people={projectPeople}
        onClose={() => setPasteOpen(false)}
        onApply={(newNodes) => {
          setDraftNodes((current) => normalizeOrders([...current, ...newNodes], newNodes[0]?.parentId ?? null))
          setSelectedNodeId(newNodes[0]?.id ?? selectedNodeId)
          notify.success(`已加入 ${newNodes.length} 行`, { description: '保存草稿后写入版本。' })
        }}
      />
    </AppPage>
  )
}
