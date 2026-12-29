import { notify } from '@swhi/system-ui'
import type { ConfirmOptions } from '@swhi/system-ui/patterns'
import type { PlanNode, PlanVersion } from '@/types/domain'
import { blankNode, childrenOf, normalizeOrders, type StateUpdate } from './planning-helpers'
import {
  deleteSubtree,
  descendantIds,
  duplicateSubtree,
  indentNode as indentNodeOp,
  isNodeDescendant,
  moveNode,
  outdentNode as outdentNodeOp,
  wbsContext,
} from './wbs'

export function createWbsTreeActions({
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
}: {
  actorId: string
  latestPlan?: PlanVersion
  baseVersion?: PlanVersion | null
  isEditable: boolean
  canEditProjectPlan: boolean
  actorDisciplines: string[]
  draftNodes: PlanNode[]
  setDraftNodes: (value: StateUpdate<PlanNode[]>) => void
  selectedNodeId: string
  setSelectedNodeId: (id: string) => void
  expandedIds: Set<string>
  setExpandedIds: (next: Set<string>) => void
  checkedNodeIds: Set<string>
  setCheckedNodeIds: (next: Set<string> | ((current: Set<string>) => Set<string>)) => void
  canEditNode: (node: PlanNode | undefined) => boolean
  confirm: (opts: ConfirmOptions) => Promise<boolean>
}) {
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
    if (!canEditNode(draftNodes.find((node) => node.id === id))) {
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
    if (!latestPlan || !canEditNode(draftNodes.find((node) => node.id === id))) {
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
    for (const id of roots) next = deleteSubtree(next, id).nodes
    setDraftNodes(next)
    if (roots.includes(selectedNodeId)) setSelectedNodeId(next[0]?.id ?? '')
    setCheckedNodeIds(new Set())
    notify.success(childCount ? `已删除「${name}」及 ${childCount} 个子项` : `已删除「${name}」`, {
      description: '保存草稿后生效。',
    })
  }

  const requestDeleteWbsNode = (id: string) => {
    if (!canEditNode(draftNodes.find((node) => node.id === id))) {
      notify.warning('当前身份无权删除该目录。')
      return
    }
    void requestDeleteWbsNodes([id])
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
    if (!canEditNode(draftNodes.find((node) => node.id === nodeId))) {
      notify.warning('当前身份无权编辑此目录。')
      return
    }
    setDraftNodes((current) =>
      current.map((node) => (node.id === nodeId ? { ...node, ...patch } : node)),
    )
    setSelectedNodeId(nodeId)
  }

  const applyGanttTree = (next: PlanNode[]) => {
    if (!canEditProjectPlan) {
      notify.warning('当前身份仅可编辑本专业节点，无法在甘特图中调整整体目录树。')
      return
    }
    setDraftNodes(next)
  }

  const applyPaste = (newNodes: PlanNode[]) => {
    setDraftNodes((current) => normalizeOrders([...current, ...newNodes], newNodes[0]?.parentId ?? null))
    setSelectedNodeId(newNodes[0]?.id ?? selectedNodeId)
    notify.success(`已加入 ${newNodes.length} 行`, { description: '保存草稿后写入版本。' })
  }

  return {
    revealWbsNode,
    addWbsNode,
    moveWbsNode,
    indentWbsNode,
    outdentWbsNode,
    duplicateWbsNode,
    checkedRoots,
    requestDeleteWbsNode,
    requestDeleteWbsNodes,
    copyCheckedNodes,
    editNode,
    applyGanttTree,
    applyPaste,
  }
}
