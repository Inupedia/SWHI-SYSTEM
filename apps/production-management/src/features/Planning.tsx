import { ScrollArea } from '@swhi/system-ui/ui/scroll-area'
import {
  TableViewport,
  WorkspaceChoice,
  WorkspaceSearch,
  WorkspaceTabs,
  WorkspaceToolbar,
} from '@swhi/system-ui/patterns/workspace'
import { useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import {
  AlertCircle,
  Check,
  CopyPlus,
  Download,
  FileSpreadsheet,
  Flag,
  GitBranch,
  IndentDecrease,
  IndentIncrease,
  ListTree,
  GanttChart,
  Copy,
  MessageSquareText,
  Plus,
  Save,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from '@swhi/system-ui/icons'
import {
  DetailPlaceholder,
  Empty,
  PageHeader,
  PageLayout,
  Panel,
  SectionHeading,
  Select,
  SelectControl,
  Status,
  ToneBadge,
} from '@swhi/system-ui/patterns/patterns'
import { useProduction } from '@/stores/production'
import { usePlanning } from '@/stores/planning'
import { notify, messageOf } from '@swhi/system-ui/lib/feedback'
import { useConfirm } from '@swhi/system-ui/patterns/confirm-context'
import { currentPublishedPlan, planVersionNodes } from '@/app/planning-utils'
import { aggregateProgress, wbsContext, deleteSubtree, descendantIds, duplicateSubtree, flattenWbs, isNodeDescendant, indentNode as indentNodeOp, moveNode, outdentNode as outdentNodeOp } from './planning/wbs'
import { WbsTree } from './planning/WbsTree'
import { WbsGantt } from './planning/WbsGantt'
import { dateText, exportCsvFile } from '@/app/utils'
import { hasProjectScopePermission } from '@/services/production'
import type { PlanNode, PlanReview, PlanVersion, Project, Stage, TeamAppointment } from '@/types/domain'
import { cn } from '@swhi/system-ui/lib/cn'
import { Button } from '@swhi/system-ui/ui/button'
import { FormField } from '@swhi/system-ui/patterns/form'
import { Checkbox } from '@swhi/system-ui/ui/checkbox'
import { DatePicker } from '@swhi/system-ui/ui/date-picker'
import { Input } from '@swhi/system-ui/ui/input'
import { FileButton } from '@swhi/system-ui/ui/file-input'
import { Label } from '@swhi/system-ui/ui/label'
import { Textarea } from '@swhi/system-ui/ui/textarea'
import { TaskProgress } from '@swhi/system-ui/patterns/domain'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@swhi/system-ui/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@swhi/system-ui/ui/table'
import { Tabs, TabsContent, TabsTrigger } from '@swhi/system-ui/ui/tabs'

type ViewMode = '目录编制' | '甘特视图' | '编审发布'
type PlanMeta = { designScheme: string; reviewScope: string; riskAssessment: string; distributionIds: string[] }
type StateUpdate<T> = T | ((current: T) => T)

const blankNode = (planId: string, parentId: string | null, order: number): PlanNode => ({
  id: `node-${crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`}`,
  planVersionId: planId,
  parentId,
  order,
  name: '新建目录',
  disciplineId: null,
  ownerId: null,
  scope: '',
  startDate: '',
  endDate: '',
  inputRefs: '',
  outputRequirement: '',
  predecessorIds: [],
  handoffDate: '',
  isMilestone: false,
  note: '',
  done: false,
})

function childrenOf(nodes: PlanNode[], parentId: string | null) {
  return nodes.filter((node) => node.parentId === parentId).sort((a, b) => a.order - b.order)
}

function inheritedDiscipline(node: PlanNode, nodes: PlanNode[]) {
  let current: PlanNode | undefined = node
  const seen = new Set<string>()
  while (current && !seen.has(current.id)) {
    seen.add(current.id)
    if (current.disciplineId) return current.disciplineId
    current = current.parentId ? nodes.find((item) => item.id === current?.parentId) : undefined
  }
  return null
}


function normalizeOrders(nodes: PlanNode[], parentId: string | null) {
  const siblings = childrenOf(nodes, parentId)
  return nodes.map((node) => {
    const order = siblings.findIndex((item) => item.id === node.id)
    return node.parentId === parentId && order >= 0 ? { ...node, order } : node
  })
}

function isValidIsoDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [y, m, d] = value.split('-').map(Number)
  const parsed = new Date(Date.UTC(y, m - 1, d))
  return parsed.getUTCFullYear() === y && parsed.getUTCMonth() + 1 === m && parsed.getUTCDate() === d
}

function todayDate() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date())
}

function PlanPasteDialog({
  open,
  plan,
  nodes,
  selectedNode,
  stageStart,
  stageEnd,
  disciplines,
  people,
  onClose,
  onApply,
}: {
  open: boolean
  plan: PlanVersion
  nodes: PlanNode[]
  selectedNode: PlanNode | undefined
  stageStart: string
  stageEnd: string
  disciplines: { id: string; name: string }[]
  people: { id: string; name: string }[]
  onClose: () => void
  onApply: (nodes: PlanNode[]) => void
}) {
  const [text, setText] = useState('')
  const parentId = selectedNode?.id ?? null
  const preview = useMemo(() => {
    const lines = text.split(/\r?\n/).filter((line) => line.trim())
    const usefulLines = lines[0]?.split('\t')[0]?.includes('目录名称') ? lines.slice(1) : lines
    return usefulLines.map((line, index) => {
      const cells = line.split('\t')
      const [name = '', scope = '', disciplineName = '', ownerName = '', startDate = '', endDate = '', inputRefs = '', outputRequirement = ''] = cells
      const discipline = disciplines.find((item) => item.name.trim() === disciplineName.trim())
      const owner = people.find((item) => item.name.trim() === ownerName.trim())
      const trimmedStart = startDate.trim()
      const trimmedEnd = endDate.trim()
      const errors: string[] = []
      if (cells.length > 8) errors.push('列数超过 8 列')
      if (selectedNode?.isMilestone) errors.push('里程碑目录不能作为其他工作的上级目录')
      if (!name.trim()) errors.push('目录名称为空')
      if (trimmedStart && !isValidIsoDate(trimmedStart)) errors.push('开始日期格式须为 YYYY-MM-DD')
      if (trimmedEnd && !isValidIsoDate(trimmedEnd)) errors.push('结束日期格式须为 YYYY-MM-DD')
      if (trimmedStart && trimmedEnd && isValidIsoDate(trimmedStart) && isValidIsoDate(trimmedEnd) && trimmedStart > trimmedEnd) errors.push('结束日期早于开始日期')
      if ((trimmedStart && isValidIsoDate(trimmedStart) && trimmedStart < stageStart) || (trimmedEnd && isValidIsoDate(trimmedEnd) && trimmedEnd > stageEnd)) errors.push('日期超出阶段工期')
      if (disciplineName.trim() && !discipline) errors.push(`未找到专业“${disciplineName.trim()}”`)
      if (ownerName.trim() && !owner) errors.push(`未找到人员“${ownerName.trim()}”`)
      if (discipline && !owner) errors.push('专业目录需要填写负责人')
      const siblings = childrenOf(nodes, parentId)
      const node = blankNode(plan.id, parentId, siblings.length + index)
      Object.assign(node, {
        name: name.trim(), scope: scope.trim(), disciplineId: discipline?.id ?? null,
        ownerId: owner?.id ?? null, startDate: startDate.trim(), endDate: endDate.trim(),
        inputRefs: inputRefs.trim(), outputRequirement: outputRequirement.trim(),
        isMilestone: !discipline && startDate.trim() !== '' && startDate.trim() === endDate.trim(),
      })
      return { row: index + 1, node, errors }
    })
  }, [disciplines, nodes, parentId, people, plan.id, selectedNode, stageEnd, stageStart, text])
  const hasErrors = preview.some((item) => item.errors.length)

  if (!open) return null
  const close = () => { setText(''); onClose() }
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) close() }}>
      <DialogContent
        scrollContentClassName="gap-0"
        className="max-h-[90vh] rounded-3xl border-border bg-card p-5 shadow-modal sm:max-w-2xl [&>button]:hidden"
        footer={
          <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
            <Button variant="outline" type="button" className="h-10" onClick={close}>
              取消
            </Button>
            <Button
              type="button"
              className="h-10"
              disabled={!preview.length || hasErrors}
              onClick={() => { onApply(preview.map((item) => item.node)); close() }}
            >
              应用 {preview.length} 行
            </Button>
          </div>
        }
      >
        <DialogHeader className="relative space-y-1 pr-10 text-left">
          <DialogTitle id="paste-dialog-title" className="text-detail-title font-semibold">
            从 Excel 粘贴目录
          </DialogTitle>
          <DialogDescription className="text-supporting leading-relaxed text-muted-foreground">
            按“目录名称、工程对象、专业、负责人、开始日期、结束日期、所需输入、成果要求”排列 8 列。
          </DialogDescription>
          <DialogClose asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="absolute right-0 top-0 size-8 text-muted-foreground"
              aria-label="关闭粘贴窗口"
            >
              <X size={17} />
            </Button>
          </DialogClose>
        </DialogHeader>

        <FormField label="粘贴单元格内容" htmlFor="planning-paste-area" className="mt-4">
          <Textarea
            id="planning-paste-area"
            className="min-h-28 font-mono text-control leading-relaxed"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={'水工方案与计算\t溢洪道及泄洪建筑物\t水工\t陈文远\t2026-09-10\t2026-10-20\t合同范围摘要、地形测量\t设计说明与计算书'}
            autoFocus
          />
        </FormField>
        <p className="mt-2 text-supporting leading-relaxed text-muted-foreground">
          粘贴为当前选中目录的子项；不写入前先预览全部行。目录 ID 会在统一应用后保持稳定。
        </p>

        {!!preview.length && (
          <TableViewport
            className="mt-3"
            aria-label="粘贴内容预览"
          >
            <Table containerProps={null} className="min-w-[560px] text-supporting">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="h-9 px-3">行</TableHead>
                  <TableHead className="h-9 px-3">目录名称</TableHead>
                  <TableHead className="h-9 px-3">专业／负责人</TableHead>
                  <TableHead className="h-9 px-3">计划日期</TableHead>
                  <TableHead className="h-9 px-3">校验</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {preview.map((item) => (
                  <TableRow key={item.node.id}>
                    <TableCell className="px-3 py-2 tabular">{item.row}</TableCell>
                    <TableCell className="px-3 py-2">{item.node.name || '未填写'}</TableCell>
                    <TableCell className="px-3 py-2">
                      {disciplines.find((d) => d.id === item.node.disciplineId)?.name ?? '项目节点'}／
                      {people.find((p) => p.id === item.node.ownerId)?.name ?? '—'}
                    </TableCell>
                    <TableCell className="px-3 py-2 tabular">
                      {item.node.startDate || '—'} 至 {item.node.endDate || '—'}
                    </TableCell>
                    <TableCell className="px-3 py-2">
                      {item.errors.length ? (
                        <span className="text-danger">{item.errors.join('；')}</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-success">
                          <Check size={13} aria-hidden="true" /> 可应用
                        </span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableViewport>
        )}

      </DialogContent>
    </Dialog>
  )
}

function PlanInspector({
  node,
  nodes,
  editable,
  disciplines,
  people,
  appointments,
  onChange,
}: {
  node: PlanNode | undefined
  nodes: PlanNode[]
  editable: boolean
  disciplines: { id: string; name: string }[]
  people: { id: string; name: string }[]
  appointments: TeamAppointment[]
  onChange: (patch: Partial<PlanNode>) => void
}) {
  if (!node) {
    return (
      <Panel as="aside" className="flex h-full min-h-0 flex-col overflow-hidden">
        <DetailPlaceholder
          icon={<ListTree size={22} strokeWidth={1.5} aria-hidden="true" />}
          title="选择一个目录"
          detail="从左侧 WBS 目录选择节点，查看日期、负责人、成果要求和资料交接安排。"
          items={[
            {
              icon: <Flag size={15} aria-hidden="true" />,
              title: '节点属性',
              detail: '核对专业、负责人、里程碑和完成反馈。',
            },
            {
              icon: <GitBranch size={15} aria-hidden="true" />,
              title: '层级与依赖',
              detail: '查看前置工作、成果要求和交接记录。',
            },
          ]}
        />
      </Panel>
    )
  }
  const ctx = wbsContext(nodes)
  const wbs = ctx.wbs.get(node.id) ?? ''
  const depth = ctx.depth.get(node.id) ?? 1
  const children = ctx.children.get(node.id) ?? []
  const hasChildren = children.length > 0
  const dependencies = nodes.filter((item) => item.id !== node.id)
  const fieldId = (suffix: string) => `plan-${node.id}-${suffix}`
  const ownerOptions = [...new Map(appointments
    .filter((item) => item.active && item.disciplineId === node.disciplineId)
    .map((item) => [item.personId, { value: item.personId, label: `${people.find((person) => person.id === item.personId)?.name ?? item.personId} · ${item.role}` }])).values()]
  const computedProgress = aggregateProgress(ctx, node)

  return (
    <Panel as="aside" className="flex h-full min-h-0 flex-col overflow-hidden">
      <div className="shrink-0 border-b border-border p-3.5">
        <SectionHeading
          title="目录详情"
          description={`WBS ${wbs} · ${node.id.slice(-8).toUpperCase()}`}
          actions={<ToneBadge tone="neutral">{depth} 级</ToneBadge>}
        />
      </div>
      <ScrollArea className="min-h-0 flex-1" contentClassName="space-y-3.5 p-3.5">
        <FormField label="目录名称" htmlFor={fieldId('name')}>
          <Input
            id={fieldId('name')}
            className="h-9 text-control"
            value={node.name}
            disabled={!editable}
            onChange={(event) => onChange({ name: event.target.value })}
          />
        </FormField>

        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
          <FormField label="责任专业">
            <SelectControl
              label={`${node.name} 责任专业`}
              value={node.disciplineId ?? ''}
              disabled={!editable}
              className="h-9 w-full text-control"
              onChange={(value) => onChange({ disciplineId: value || null, ownerId: null })}
              options={[{ value: '', label: '项目节点' }, ...disciplines.map((item) => ({ value: item.id, label: item.name }))]}
            />
          </FormField>
          <FormField label={hasChildren ? '汇总负责人' : '节点负责人'}>
            <SelectControl
              label={`${node.name} 负责人`}
              value={node.ownerId ?? ''}
              disabled={!editable || !node.disciplineId}
              className="h-9 w-full text-control"
              onChange={(value) => onChange({ ownerId: value || null })}
              options={[{ value: '', label: '待指定' }, ...ownerOptions]}
            />
          </FormField>
        </div>

        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
          <FormField label="计划开始" htmlFor={fieldId('start')}>
            <DatePicker
              id={fieldId('start')}
              className="h-9 text-control"
              value={hasChildren ? node.startDate : node.startDate}
              disabled={!editable || hasChildren}
              onChange={(nextDate) => onChange({
                startDate: nextDate,
                endDate: node.isMilestone ? nextDate : node.endDate,
              })}
            />
          </FormField>
          <FormField label="计划结束" htmlFor={fieldId('end')}>
            <DatePicker
              id={fieldId('end')}
              className="h-9 text-control"
              value={hasChildren ? node.endDate : node.endDate}
              disabled={!editable || hasChildren || node.isMilestone}
              onChange={(nextDate) => onChange({ endDate: nextDate })}
            />
          </FormField>
        </div>
        {hasChildren ? <p className="-mt-1 text-supporting text-muted-foreground">父级日期由子项自动汇总，拖动甘特条形只调整末级工作。</p> : null}

        <div className="grid grid-cols-[1fr_auto] items-end gap-3 rounded-xl bg-surface-secondary p-3">
          <FormField label="计划完成反馈" htmlFor={fieldId('progress')}>
            <div className="flex items-center gap-2">
              <Input
                id={fieldId('progress')}
                type="number"
                min={0}
                max={100}
                className="h-8 w-20 text-control tabular"
                value={computedProgress}
                disabled={!editable || hasChildren}
                onChange={(event) => {
                  const parsed = Number(event.target.value)
                  if (Number.isFinite(parsed)) {
                    onChange({ progress: Math.max(0, Math.min(100, Math.round(parsed))) })
                  }
                }}
              />
              <span className="text-supporting text-muted-foreground">%</span>
            </div>
          </FormField>
          <div className="flex items-center gap-1.5 pb-1">
            <Checkbox
              id={fieldId('milestone')}
              checked={node.isMilestone}
              disabled={!editable || hasChildren}
              onCheckedChange={(checked) => onChange({
                isMilestone: checked === true,
                endDate: checked === true ? node.startDate : node.endDate,
              })}
            />
            <Label htmlFor={fieldId('milestone')} className="flex items-center gap-1 text-control font-normal text-foreground">
              <Flag size={12} aria-hidden="true" />里程碑
            </Label>
          </div>
        </div>

        <FormField label="工程对象／适用范围" htmlFor={fieldId('scope')}>
          <Textarea
            id={fieldId('scope')}
            rows={2}
            className="min-h-14 text-control"
            value={node.scope}
            disabled={!editable}
            onChange={(event) => onChange({ scope: event.target.value })}
          />
        </FormField>
        <FormField label="所需输入" htmlFor={fieldId('inputs')}>
          <Textarea
            id={fieldId('inputs')}
            rows={2}
            className="min-h-14 text-control"
            value={node.inputRefs}
            disabled={!editable}
            onChange={(event) => onChange({ inputRefs: event.target.value })}
            placeholder="资料名称、版本或待具备条件"
          />
        </FormField>
        <FormField label="成果要求" htmlFor={fieldId('output')}>
          <Textarea
            id={fieldId('output')}
            rows={2}
            className="min-h-14 text-control"
            value={node.outputRequirement}
            disabled={!editable}
            onChange={(event) => onChange({ outputRequirement: event.target.value })}
            placeholder="文件类型、范围、深度或交付物"
          />
        </FormField>

        <fieldset className="grid gap-1.5">
          <legend className="text-supporting font-medium text-muted-foreground">前置工作（完成后开始）</legend>
          {!dependencies.length ? (
            <p className="text-supporting text-muted-foreground">先添加其他目录，再设置前置关系。</p>
          ) : (
            <div className="space-y-1">
              {dependencies.map((item) => (
                <label
                  key={item.id}
                  htmlFor={fieldId(`predecessor-${item.id}`)}
                  className="flex cursor-pointer items-start gap-2 rounded-md border border-border/70 bg-muted/25 px-2 py-1.5"
                >
                  <Checkbox
                    id={fieldId(`predecessor-${item.id}`)}
                    className="mt-0.5"
                    disabled={!editable}
                    checked={node.predecessorIds.includes(item.id)}
                    onCheckedChange={(checked) => onChange({
                      predecessorIds: checked === true
                        ? [...node.predecessorIds, item.id]
                        : node.predecessorIds.filter((id) => id !== item.id),
                    })}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-supporting leading-tight text-foreground">{ctx.wbs.get(item.id)} {item.name}</span>
                    <span className="mt-0.5 block truncate text-supporting text-muted-foreground">{disciplines.find((d) => d.id === item.disciplineId)?.name ?? '项目节点'}</span>
                  </span>
                </label>
              ))}
            </div>
          )}
        </fieldset>

        {node.predecessorIds.length > 0 ? (
          <FormField label="资料交接日期" htmlFor={fieldId('handoff')}>
            <DatePicker
              id={fieldId('handoff')}
              className="h-9 text-control"
              value={node.handoffDate}
              disabled={!editable}
              onChange={(nextDate) => onChange({ handoffDate: nextDate })}
            />
          </FormField>
        ) : null}

        <FormField label="备注" htmlFor={fieldId('note')}>
          <Textarea
            id={fieldId('note')}
            rows={2}
            className="min-h-14 text-control"
            value={node.note}
            disabled={!editable}
            onChange={(event) => onChange({ note: event.target.value })}
          />
        </FormField>
      </ScrollArea>
    </Panel>
  )
}

export function ProjectPlanning() {
  const { projectId = '', stageId = '' } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const production = useProduction((state) => state.data)!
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
  const setVersionFilter = (value: string) => setSearchParams((current) => {
    const next = new URLSearchParams(current)
    if (value === '全部版本') next.delete('versionStatus')
    else next.set('versionStatus', value)
    return next
  }, { replace: true })
  const requestedViewParam = searchParams.get('view')
  const mode: ViewMode =
    requestedViewParam === 'gantt' ? '甘特视图' : requestedViewParam === 'publish' ? '编审发布' : '目录编制'
  function chooseMode(next: ViewMode) {
    setSearchParams((current) => {
      const params = new URLSearchParams(current)
      if (next === '目录编制') params.delete('view')
      else params.set('view', next === '甘特视图' ? 'gantt' : 'publish')
      return params
    }, { replace: true })
  }
  const search = searchParams.get('q') ?? ''
  const setSearch = (value: string) => setSearchParams((current) => {
    const next = new URLSearchParams(current)
    if (value) next.set('q', value)
    else next.delete('q')
    return next
  }, { replace: true })
  const [editor, setEditor] = useState<{ key: string; nodes: PlanNode[]; meta: PlanMeta }>({
    key: '', nodes: [], meta: { designScheme: '', reviewScope: '', riskAssessment: '', distributionIds: [] },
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
  const [expandedState, setExpandedState] = useState<{ planId: string; searchKey: string; ids: Set<string>; initialized: boolean }>({
    planId: '',
    searchKey: '',
    ids: new Set(),
    initialized: false,
  })
  const [checkedState, setCheckedState] = useState<{ planId: string; ids: Set<string> }>({
    planId: '',
    ids: new Set(),
  })

  const project = production.projects.find((item) => item.id === projectId && item.accessible)
  const stage = production.stages.find((item) => item.id === stageId && item.projectId === projectId)
  const stageVersions = versions.filter((item) => item.projectId === projectId && item.stageId === stageId)
  const currentPublished = project && stage ? currentPublishedPlan(planning, project.id, stage.id) : null
  const hasActiveVersion = stageVersions.some((item) =>
    item.status !== '已发布' && (item.basedOnVersionId ?? null) === (currentPublished?.id ?? null),
  )
  const filteredVersions = stageVersions.filter((item) => versionFilter === '全部版本' || item.status === versionFilter)
  const plan = filteredVersions.find((item) => item.id === versionId) ??
    filteredVersions.find((item) => item.status === '草稿' || item.status === '退回') ??
    filteredVersions.find((item) => item.status === '已发布') ?? filteredVersions[0]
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
  const setDraftNodes = (value: StateUpdate<PlanNode[]>) => setEditor((current) => {
    const base = current.key === editorKey ? current : { key: editorKey, nodes: planNodes, meta: defaultMeta }
    return { ...base, nodes: typeof value === 'function' ? value(base.nodes) : value }
  })
  const setMeta = (value: StateUpdate<PlanMeta>) => setEditor((current) => {
    const base = current.key === editorKey ? current : { key: editorKey, nodes: planNodes, meta: defaultMeta }
    return { ...base, meta: typeof value === 'function' ? value(base.meta) : value }
  })
  const isProjectLead = project?.leadId === actorId
  const hasDelegatedPlanEdit = !!project && !!stage && !isProjectLead &&
    hasProjectScopePermission(project.id, actorId, '策划草稿编辑', stage.id)
  const canEditProjectPlan = !!project && !!stage && (
    isProjectLead || hasDelegatedPlanEdit
  )
  const canManage = !!project && !!stage && (canEditProjectPlan || production.teamAppointments.some((item) =>
    item.projectId === project.id && item.stageId === stage.id && item.personId === actorId && item.role === '专业负责人' && item.active,
  ))
  const activeNodeId = draftNodes.some((item) => item.id === selectedNodeId) ? selectedNodeId : draftNodes[0]?.id ?? ''
  const selectedNode = draftNodes.find((item) => item.id === activeNodeId)
  const projectPeople = production.people
  const disciplines = production.disciplines
  const disciplineName = (id: string | null) => disciplines.find((item) => item.id === id)?.name ?? ''
  const personName = (id: string | null) => projectPeople.find((item) => item.id === id)?.name ?? ''

  const activePlanId = plan?.id ?? ''
  const normalizedSearch = search.trim().toLowerCase()
  const expandedInitialized = expandedState.planId === activePlanId && expandedState.initialized
  const expandedIds = (() => {
    const base = expandedState.planId === activePlanId && expandedState.initialized
      ? new Set(expandedState.ids)
      : (() => {
          if (!planNodes.length) return new Set<string>()
          const ctx = wbsContext(planNodes)
          return new Set(ctx.nodes
            .filter((node) => (ctx.children.get(node.id)?.length ?? 0) > 0)
            .map((node) => node.id))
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
  const setCheckedNodeIds = (next: Set<string> | ((current: Set<string>) => Set<string>)) =>
    setCheckedState((current) => {
      const base = current.planId === activePlanId ? current.ids : new Set<string>()
      return { planId: activePlanId, ids: typeof next === 'function' ? next(base) : next }
    })

  if (!project || !stage) {
    return (
      <PageLayout>
        <Empty
          title="项目或阶段不存在"
          detail="请从有权限的项目空间重新进入。"
          action={
            <Button asChild className="h-10">
              <Link to="/projects">返回全部项目</Link>
            </Button>
          }
        />
      </PageLayout>
    )
  }

  const latestPlan = filteredVersions.find((item) => item.id === versionId) ?? plan
  const latestPlanStale = !!latestPlan && latestPlan.status !== '已发布' &&
    (latestPlan.basedOnVersionId ?? null) !== (currentPublished?.id ?? null)
  const draftEditable = !!latestPlan && !latestPlanStale && (latestPlan.status === '草稿' || latestPlan.status === '退回')
  const isEditable = draftEditable && canManage
  const actorDisciplines = production.teamAppointments.filter((item) =>
    item.projectId === project.id && item.stageId === stage.id && item.personId === actorId &&
    item.role === '专业负责人' && item.active,
  ).map((item) => item.disciplineId)
  const canEditNode = (node: PlanNode | undefined) => {
    if (!node || !isEditable) return false
    const disciplineId = inheritedDiscipline(node, draftNodes)
    return canEditProjectPlan || (!!disciplineId && actorDisciplines.includes(disciplineId))
  }
  const selectedNodeEditable = canEditNode(selectedNode)
  const statusChoices = ['全部版本', '草稿', '评审中', '待审批', '退回', '批准待发布', '已发布']
  const versionChoices = filteredVersions.map((item) => ({ value: item.id, label: `${item.versionNo} · ${item.status}` }))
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
  const unsaved = !!latestPlan && isEditable && (
    JSON.stringify(draftNodes) !== JSON.stringify(planNodes) ||
    JSON.stringify(meta.designScheme) !== JSON.stringify(latestPlan.designScheme) ||
    JSON.stringify(meta.reviewScope) !== JSON.stringify(latestPlan.reviewScope) ||
    JSON.stringify(meta.riskAssessment) !== JSON.stringify(latestPlan.riskAssessment) ||
    JSON.stringify(meta.distributionIds) !== JSON.stringify(latestPlan.distributionIds)
  )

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
    return [...checkedNodeIds].filter((id) =>
      checkedNodeIds.size === 1 || ![...checkedNodeIds].some((other) => other !== id && isNodeDescendant(ctx, other, id)),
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

  const editNode = (nodeId: string, patch: Partial<PlanNode>) => {
    const target = draftNodes.find((node) => node.id === nodeId)
    if (!canEditNode(target)) {
      notify.warning('当前身份无权编辑此目录。')
      return
    }
    setDraftNodes((current) => current.map((node) => node.id === nodeId ? { ...node, ...patch } : node))
    setSelectedNodeId(nodeId)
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

  const handleSave = () => latestPlan && runAction(() => saveDraft(latestPlan.id, { ...meta, nodes: draftNodes }, actorId, latestPlan.revision), '草稿已保存。')

  const editableBanner = () => (
    <div className="mb-2 flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/20 bg-accent/55 px-2.5 py-1.5 text-control text-accent-foreground">
      <span className="tabular">已选 {checkedNodeIds.size} 项</span>
      <div className="flex items-center gap-1">
        <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 px-2 text-control" onClick={copyCheckedNodes}>
          <Copy size={12} aria-hidden="true" />复制
        </Button>
        <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 px-2 text-control text-danger hover:bg-danger-soft hover:text-danger" onClick={() => requestDeleteWbsNodes(checkedRoots())}>
          <Trash2 size={12} aria-hidden="true" />删除
        </Button>
        <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-control" onClick={() => setCheckedNodeIds(new Set())}>
          清除
        </Button>
      </div>
    </div>
  )
  const handleCreate = () => runAction(async () => {
    const created = await createDraft(project.id, stage.id, actorId)
    setVersionId(created.id)
    setVersionFilter('全部版本')
    chooseMode('目录编制')
    return created
  }, '已创建新的策划版本。')

  const openCsv = () => {
    const headings = ['WBS', '目录名称', '层级', '专业', '负责人', '开始日期', '结束日期', '所需输入', '成果要求']
    const rows = flattenWbs(wbsContext(draftNodes)).map((row) => [
      row.wbs, row.node.name, String(row.depth), disciplineName(row.node.disciplineId), personName(row.node.ownerId),
      row.node.startDate, row.node.endDate, row.node.inputRefs, row.node.outputRequirement,
    ])
    exportCsvFile(`${project.code}-${stage.name}-${latestPlan?.versionNo ?? '计划'}.csv`, headings, rows)
    notify.info('已导出当前选择版本的目录 CSV。')
  }

  const uploadSignIn = (file?: File) => {
    if (file && latestPlan) void runAction(() => attachSignInFile(latestPlan.id, actorId, file.name, file.size), '签到表元数据已记录；文件未上传到服务器。')
  }

  const inspector = (
    <PlanInspector
      node={selectedNode}
      nodes={draftNodes}
      editable={selectedNodeEditable}
      disciplines={disciplines}
      people={projectPeople}
      appointments={production.teamAppointments.filter((item) => item.projectId === project.id && item.stageId === stage.id)}
      onChange={(patch) => selectedNode && editNode(selectedNode.id, patch)}
    />
  )

  return (
    <PageLayout>
      <PageHeader
        title="项目策划与计划"
      >
        <ToneBadge tone="neutral">演示审批配置</ToneBadge>
        {canManage && !hasActiveVersion && (
          <Button type="button" size="sm" className="h-9" disabled={busy} onClick={() => void handleCreate()}>
            <Plus size={15} />
            新建策划版本
          </Button>
        )}
      </PageHeader>

      <div className={cn('shrink-0', !latestPlanStale && '[@media(max-height:840px)]:hidden')}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-0.5 text-supporting text-muted-foreground">
          <span className="inline-flex shrink-0 items-center gap-1.5 text-foreground">
            <ShieldCheck size={14} className="text-primary" aria-hidden="true" />
            现行基线
            <strong className="font-semibold tabular">{currentPublished?.versionNo ?? '尚无'}</strong>
          </span>
          {currentPublished?.publishedAt ? <span>{dateText(currentPublished.publishedAt.slice(0, 10))} 发布</span> : null}
          {latestPlan && latestPlan.id !== currentPublished?.id ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-card px-2 py-0.5">
              查看 <strong className="font-semibold text-foreground">{latestPlan.versionNo}</strong>
              <span aria-hidden="true">·</span>{latestPlan.status}
            </span>
          ) : null}
          {latestPlanStale ? (
            <span role="alert" className="inline-flex min-w-0 items-center gap-1.5 text-warning">
              <AlertCircle size={13} className="shrink-0" aria-hidden="true" />
              此版本基于 {baseVersion?.versionNo ?? '首次编制'}，基线已更新至 {currentPublished?.versionNo ?? '无'}；请新建版本继续编辑。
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
            <WorkspaceToolbar
              standalone
              compactViewsLabel={
                mode === '目录编制' ? 'WBS 目录' : mode === '甘特视图' ? '甘特图' : '编审发布'
              }
              views={
                <WorkspaceTabs aria-label="策划计划视图">
                  <TabsTrigger
                    value="目录编制"
                    className="h-8 gap-1.5 px-3 text-control"
                  >
                    <ListTree size={14} aria-hidden="true" />
                    WBS 目录
                  </TabsTrigger>
                  <TabsTrigger
                    value="甘特视图"
                    className="h-8 gap-1.5 px-3 text-control"
                  >
                    <GanttChart size={14} aria-hidden="true" />
                    甘特图
                  </TabsTrigger>
                  <TabsTrigger
                    value="编审发布"
                    className="h-8 gap-1.5 px-3 text-control"
                  >
                    <MessageSquareText size={14} aria-hidden="true" />
                    编审发布
                  </TabsTrigger>
                </WorkspaceTabs>
              }
              search={
                mode !== '编审发布' && (
                  <WorkspaceSearch
                    id="planning-search"
                    label="搜索计划目录"
                    placeholder="目录、成果或负责人"
                    value={search}
                    onChange={setSearch}
                  />
                )
              }
              filters={
                <>
                  <Select
                    label="版本状态"
                    size="compact"
                    value={versionFilter}
                    onChange={(nextValue) => void guardUnsavedSwitch(() => setVersionFilter(nextValue))}
                    options={statusChoices.map((status) => ({ value: status, label: status }))}
                  />
                  {!!filteredVersions.length && (
                    <Select
                      label="查看版本"
                      size="wide"
                      value={plan?.id ?? ''}
                      onChange={(nextId) => void guardUnsavedSwitch(() => setVersionId(nextId))}
                      options={versionChoices}
                      className="max-w-full"
                    />
                  )}
                </>
              }
              filterCount={versionFilter === '全部版本' ? 0 : 1}
              onResetFilters={() => setVersionFilter('全部版本')}
              filterActions={
                <Button type="button" variant="outline" onClick={openCsv} disabled={!latestPlan}>
                  <Download size={14} aria-hidden="true" />
                  导出 CSV
                </Button>
              }
            />
            <div className="empty:hidden flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-border/80 bg-card px-3 py-1.5">
              <div className="empty:hidden flex flex-wrap items-center gap-2 text-supporting text-muted-foreground">
                {isEditable && mode !== '编审发布' ? (
                  <div className="flex items-center gap-0.5" role="group" aria-label="WBS 结构操作">
                    <Button type="button" variant="ghost" size="icon" className="size-7" aria-label="新增同级目录" title="新增同级" onClick={() => addWbsNode(selectedNode?.parentId ?? null)}>
                      <Plus size={14} aria-hidden="true" />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" className="size-7" aria-label="新增子级目录" title="新增子级" disabled={!selectedNode || selectedNode.isMilestone} onClick={() => addWbsNode(selectedNode?.id ?? null)}>
                      <CopyPlus size={14} aria-hidden="true" />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" className="size-7" aria-label="缩进一级" title="缩进一级" disabled={!selectedNode} onClick={() => selectedNode && indentWbsNode(selectedNode.id)}>
                      <IndentIncrease size={14} aria-hidden="true" />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" className="size-7" aria-label="提升一级" title="提升一级" disabled={!selectedNode?.parentId} onClick={() => selectedNode && outdentWbsNode(selectedNode.id)}>
                      <IndentDecrease size={14} aria-hidden="true" />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" className="size-7" aria-label="复制目录及子树" title="复制目录及子树" disabled={!selectedNode} onClick={() => selectedNode && duplicateWbsNode(selectedNode.id)}>
                      <Copy size={14} aria-hidden="true" />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" className="size-7 text-muted-foreground hover:bg-danger-soft hover:text-danger" aria-label="删除目录及子树" title="删除目录及子树" disabled={!selectedNode} onClick={() => selectedNode && requestDeleteWbsNode(selectedNode.id)}>
                      <Trash2 size={14} aria-hidden="true" />
                    </Button>
                  </div>
                ) : null}
                {latestPlan && (
                  <>
                    <Status value={latestPlan.status} />
                    <span className="inline-flex items-center gap-1 tabular">
                      {draftNodes.length} 个目录
                    </span>
                    <span className="inline-flex items-center gap-1 tabular">
                      {milestoneCount} 个里程碑
                    </span>
                  </>
                )}
              </div>
              {isEditable && (
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="outline" size="sm" type="button" className="h-8" onClick={() => setPasteOpen(true)}>
                    <FileSpreadsheet size={14} />
                    批量粘贴
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="h-8"
                    disabled={busy || !unsaved}
                    onClick={() => void handleSave()}
                  >
                    <Save size={14} />
                    {busy ? '保存中…' : '保存草稿'}
                  </Button>
                </div>
              )}
            </div>

            {!filteredVersions.length ? (
              <ScrollArea className="min-h-0 flex-1" contentClassName="p-4">
                <Empty fill
                  title={versionFilter === '全部版本' ? '当前阶段还没有策划计划' : `没有“${versionFilter}”版本`}
                  detail={versionFilter === '全部版本' ? '创建策划草稿后，可在目录表中逐级细化专业工作包。' : '请调整版本状态筛选。'}
                  action={versionFilter === '全部版本' && canManage ? (
                    <Button type="button" className="h-10" disabled={busy} onClick={() => void handleCreate()}>
                      <Plus size={15} />
                      创建第一份策划
                    </Button>
                  ) : undefined}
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
                      {isEditable && checkedNodeIds.size > 0 && editableBanner()}
                      <Panel className="flex min-h-0 flex-1 flex-col overflow-hidden">
                        <WbsTree
                          key={latestPlan?.id ?? 'no-plan'}
                          nodes={draftNodes}
                          selectedId={activeNodeId}
                          onSelect={(id) => { setSelectedNodeId(id); revealWbsNode(id) }}
                          editable={isEditable}
                          canEditNode={canEditNode}
                          canAddRoot={canEditProjectPlan || actorDisciplines.length === 1}
                          expandedIds={expandedIds}
                          expandedInitialized={expandedInitialized}
                          onExpandedChange={(ids) => { setExpandedIds(ids) }}
                          checkedIds={checkedNodeIds}
                          onToggleChecked={(id, checked) => setCheckedNodeIds((current) => {
                            const next = new Set(current)
                            if (checked) next.add(id)
                            else next.delete(id)
                            return next
                          })}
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
                    <div key={activeNodeId ?? 'empty'} className="app-detail-view min-h-[420px] xl:min-h-0 xl:overflow-hidden">{inspector}</div>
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
                        onSelect={(id) => { setSelectedNodeId(id); revealWbsNode(id) }}
                        onDateChange={updateGanttDates}
                        onResourceTreeChange={applyGanttTree}
                        onFeedback={(message) => {
                          if (message.includes('不能') || message.includes('需要')) notify.warning(message)
                          else notify.info(message)
                        }}
                        disciplineName={disciplineName}
                      />
                    </div>
                    <div key={activeNodeId ?? 'empty'} className="app-detail-view min-h-[420px] xl:min-h-0 xl:overflow-hidden">{inspector}</div>
                  </ScrollArea>
                </TabsContent>

                <TabsContent value="编审发布" aria-label="编审发布" className="m-0 min-h-0 flex-1 overflow-hidden">
                  <PlanWorkflow
                    project={project}
                    stage={stage}
                    plan={latestPlan}
                    nodes={draftNodes}
                    people={projectPeople}
                    disciplines={disciplines}
                    teamAppointments={production.teamAppointments.filter((item) => item.projectId === project.id && item.stageId === stage.id)}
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
                    actions={{ confirmHandoff, submitForReview, recordReview, resolveReview, finishReview, decideApproval, publish, attachSignInFile }}
                    reviews={currentReviews}
                    approvals={currentApprovals}
                    onUploadSignIn={uploadSignIn}
                    baseVersion={baseVersion ?? null}
                    isStale={latestPlanStale}
                    currentPublishedVersionNo={currentPublished?.versionNo ?? '无'}
                    versionHistory={stageVersions}
                    onSelectVersion={(id) => void guardUnsavedSwitch(() => { setVersionFilter('全部版本'); setVersionId(id) })}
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
        plan={latestPlan ?? ({ id: '', projectId, stageId, versionNo: '', status: '草稿', revision: 0, basedOnVersionId: null, designScheme: '', reviewScope: '', riskAssessment: '', distributionIds: [], handoffs: [], reviews: [], approvalSteps: [], signInFiles: [] } as PlanVersion)}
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
    </PageLayout>
  )
}

function PlanWorkflow({
  project,
  stage,
  plan,
  nodes,
  people,
  disciplines,
  teamAppointments,
  actorId,
  isProjectLead,
  canEditPlanContents,
  meta,
  editable,
  busy,
  reviewDrafts,
  resolutionDrafts,
  handoffDrafts,
  approvalOpinion,
  setMeta,
  setReviewDrafts,
  setResolutionDrafts,
  setHandoffDrafts,
  setApprovalOpinion,
  runAction,
  actions,
  reviews,
  approvals,
  onUploadSignIn,
  baseVersion,
  isStale,
  currentPublishedVersionNo,
  versionHistory,
  onSelectVersion,
  diff,
  unsaved,
  showDiff,
  setShowDiff,
}: {
  project: Project
  stage: Stage
  plan: PlanVersion
  nodes: PlanNode[]
  people: { id: string; name: string; department: string }[]
  disciplines: { id: string; name: string }[]
  teamAppointments: TeamAppointment[]
  actorId: string
  isProjectLead: boolean
  canEditPlanContents: boolean
  meta: { designScheme: string; reviewScope: string; riskAssessment: string; distributionIds: string[] }
  editable: boolean
  busy: boolean
  reviewDrafts: Record<string, string>
  resolutionDrafts: Record<string, string>
  handoffDrafts: Record<string, string>
  approvalOpinion: string
  setMeta: (update: (current: { designScheme: string; reviewScope: string; riskAssessment: string; distributionIds: string[] }) => { designScheme: string; reviewScope: string; riskAssessment: string; distributionIds: string[] }) => void
  setReviewDrafts: (update: (current: Record<string, string>) => Record<string, string>) => void
  setResolutionDrafts: (update: (current: Record<string, string>) => Record<string, string>) => void
  setHandoffDrafts: (update: (current: Record<string, string>) => Record<string, string>) => void
  setApprovalOpinion: (value: string) => void
  runAction: (action: () => Promise<unknown>, success: string) => Promise<void>
  actions: {
    confirmHandoff: (planId: string, disciplineId: string, actorId: string, opinion: string) => Promise<PlanVersion>
    submitForReview: (planId: string, actorId: string) => Promise<PlanVersion>
    recordReview: (planId: string, reviewId: string, actorId: string, opinion: string, hasIssue: boolean) => Promise<PlanVersion>
    resolveReview: (planId: string, reviewId: string, actorId: string, resolution: string) => Promise<PlanVersion>
    finishReview: (planId: string, actorId: string) => Promise<PlanVersion>
    decideApproval: (planId: string, actorId: string, decision: '同意' | '退回', opinion: string) => Promise<PlanVersion>
    publish: (planId: string, actorId: string) => Promise<PlanVersion>
    attachSignInFile: (planId: string, actorId: string, filename: string, size: number) => Promise<PlanVersion>
  }
  reviews: PlanReview[]
  approvals: PlanVersion['approvalSteps']
  onUploadSignIn: (file?: File) => void
  baseVersion: PlanVersion | null
  isStale: boolean
  currentPublishedVersionNo: string
  versionHistory: PlanVersion[]
  onSelectVersion: (id: string) => void
  diff: { id: string; name: string; kind: '新增' | '删除' | '修改'; detail: string }[]
  unsaved: boolean
  showDiff: boolean
  setShowDiff: (value: boolean) => void
}) {
  const disciplineIds = [...new Set(nodes.flatMap((node) => node.disciplineId ? [node.disciplineId] : []))]
  const currentApprovalStep = approvals.find((item) => item.approverId === actorId && item.status === '待审批')
  const allReviewsResolved = reviews.length > 0 && reviews.every((item) => item.status === '已处理' && item.resolution.trim())
  const approvalName = approvals.find((item) => item.status === '待审批')?.approverId
  const historicalRounds = [...new Set(plan.reviews.map((item) => item.round))].sort((a, b) => b - a)
  const resolvedReviewCount = reviews.filter((item) => item.status === '已处理' && item.resolution.trim()).length
  const reviewProgress = reviews.length ? Math.round((resolvedReviewCount / reviews.length) * 100) : 0

  return (
    <ScrollArea className="h-full min-h-0 xl:[&>[data-orientation=vertical]]:hidden" contentClassName="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px] xl:grid-rows-[minmax(0,1fr)] xl:h-full" viewportProps={{ className: "xl:overflow-y-hidden!" }}>
      <ScrollArea className="min-w-0 xl:min-h-0 max-xl:[&>[data-orientation=vertical]]:hidden" contentClassName="space-y-4" viewportProps={{ className: "max-xl:overflow-y-visible!" }}>
        {isStale && (
          <div
            className="flex items-start gap-2 rounded-xl border border-warning/25 bg-warning-soft px-3 py-2.5 text-supporting leading-relaxed text-warning"
            role="alert"
          >
            <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>该版本依据的批准基线已更新至 {currentPublishedVersionNo}。历史交接、评审和审批记录保留查看，但不能继续办理；请新建策划版本后重新核对。</span>
          </div>
        )}

        <section className="rounded-2xl border border-border/90 bg-card shadow-card">
          <div className="border-b border-border p-4">
            <SectionHeading
              title="策划书说明"
              actions={<ToneBadge tone="brand">版本 {plan.versionNo}</ToneBadge>}
            />
          </div>
          <div className="grid gap-3 p-4 md:grid-cols-2">
            <FormField label="设计方案" htmlFor="plan-design-scheme">
              <Textarea
                id="plan-design-scheme"
                rows={3}
                className="min-h-20 text-control"
                value={meta.designScheme}
                disabled={!editable || !canEditPlanContents}
                onChange={(event) => setMeta((current) => ({ ...current, designScheme: event.target.value }))}
                placeholder="说明拟采用的总体设计方案与技术路线"
              />
            </FormField>
            <FormField label="公司级评审范围" htmlFor="plan-review-scope">
              <Textarea
                id="plan-review-scope"
                rows={3}
                className="min-h-20 text-control"
                value={meta.reviewScope}
                disabled={!editable || !canEditPlanContents}
                onChange={(event) => setMeta((current) => ({ ...current, reviewScope: event.target.value }))}
                placeholder="列出需组织公司级评审的成果范围"
              />
            </FormField>
            <FormField label="风险评价" htmlFor="plan-risk-assessment" className="md:col-span-2">
              <Textarea
                id="plan-risk-assessment"
                rows={3}
                className="min-h-20 text-control"
                value={meta.riskAssessment}
                disabled={!editable || !canEditPlanContents}
                onChange={(event) => setMeta((current) => ({ ...current, riskAssessment: event.target.value }))}
                placeholder="记录关键风险、影响范围和需持续核对的条件"
              />
            </FormField>
            <fieldset className="grid gap-2 md:col-span-2">
              <legend className="text-supporting font-medium tracking-wide text-muted-foreground">计划发放范围</legend>
              <ScrollArea className="max-h-56 rounded-lg border border-border bg-muted/20" contentClassName="grid gap-1.5 p-2 sm:grid-cols-2">
                {people.map((person) => (
                  <div key={person.id} className="flex items-center gap-2 rounded-md bg-card px-2.5 py-2">
                    <Checkbox
                      id={`plan-distribution-${person.id}`}
                      disabled={!editable || !canEditPlanContents}
                      checked={meta.distributionIds.includes(person.id)}
                      onCheckedChange={(checked) => setMeta((current) => ({
                        ...current,
                        distributionIds: checked === true
                          ? [...current.distributionIds, person.id]
                          : current.distributionIds.filter((id) => id !== person.id),
                      }))}
                    />
                    <Label
                      htmlFor={`plan-distribution-${person.id}`}
                      className="min-w-0 flex-1 text-control font-normal"
                    >
                      <span className="block truncate text-foreground">{person.name}</span>
                      <small className="block truncate text-supporting text-muted-foreground">{person.department}</small>
                    </Label>
                  </div>
                ))}
              </ScrollArea>
            </fieldset>
          </div>
        </section>

        <section className="rounded-xl border border-border bg-card">
          <div className="border-b border-border p-4">
            <SectionHeading
              title="专业交接确认"
              description="送审前须由对应专业负责人确认"
              icon={GitBranch}
              actions={<ToneBadge tone="neutral">{disciplineIds.length} 个专业</ToneBadge>}
            />
          </div>
          <div className="divide-y divide-border">
            {disciplineIds.map((disciplineId) => {
              const discipline = disciplines.find((item) => item.id === disciplineId)
              const leadId = teamAppointments.find((item) => item.disciplineId === disciplineId && item.role === '专业负责人' &&
                item.active && item.effectiveFrom <= todayDate() && (!item.effectiveTo || item.effectiveTo >= todayDate()))?.personId ?? null
              const handoff = plan.handoffs.find((item) => item.disciplineId === disciplineId)
              const actorMayConfirm = leadId === actorId
              return (
                <div key={disciplineId} className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-border bg-muted/40 text-muted-foreground">
                      <GitBranch size={14} aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <strong className="block truncate text-control font-semibold text-foreground">
                        {discipline?.name ?? '未配置专业'}
                      </strong>
                      <small className="mt-0.5 block truncate text-supporting text-muted-foreground">
                        {personName(leadId, people)} · 专业负责人
                      </small>
                    </div>
                  </div>
                  {handoff ? (
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <Status value="已确认" />
                      <span className="min-w-0 text-supporting leading-relaxed text-muted-foreground">{handoff.opinion}</span>
                    </div>
                  ) : (
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <ToneBadge tone="warning">待确认</ToneBadge>
                      <span className="min-w-0 text-supporting leading-relaxed text-muted-foreground">
                        {actorMayConfirm ? '请确认本专业输入、成果和交接日期。' : `待 ${personName(leadId, people)} 确认`}
                      </span>
                    </div>
                  )}
                  {!handoff && editable && actorMayConfirm && (
                    <div className="flex w-full items-center gap-2 sm:w-auto">
                      <Input
                        className="h-10 min-w-[140px] flex-1 text-control"
                        aria-label={`${discipline?.name}交接确认意见`}
                        placeholder="确认本专业交接安排"
                        value={handoffDrafts[disciplineId] ?? ''}
                        onChange={(event) => setHandoffDrafts((current) => ({ ...current, [disciplineId]: event.target.value }))}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        className="h-10 shrink-0"
                        disabled={busy || !(handoffDrafts[disciplineId] ?? '').trim()}
                        onClick={() => void runAction(() => actions.confirmHandoff(plan.id, disciplineId, actorId, handoffDrafts[disciplineId] ?? ''), `${discipline?.name}交接已确认。`)}
                      >
                        <Check size={13} />
                        确认
                      </Button>
                    </div>
                  )}
                </div>
              )
            })}
            {!disciplineIds.length && (
              <p className="px-4 py-4 text-supporting text-muted-foreground">目录中尚未配置专业工作包。</p>
            )}
          </div>
        </section>

        <section className="rounded-xl border border-border bg-card">
          <div className="border-b border-border p-4">
            <SectionHeading
              title="评审意见"
              icon={MessageSquareText}
              actions={reviews.length ? (
                <div className="flex items-center gap-2 text-supporting text-muted-foreground">
                  <span className="tabular">已处理 {resolvedReviewCount}/{reviews.length}</span>
                  <TaskProgress
                    header={false}
                    value={reviewProgress}
                    ariaLabel={`评审已处理 ${resolvedReviewCount} / ${reviews.length} 项`}
                    className="w-20"
                  />
                </div>
              ) : undefined}
            />
          </div>
          <div className="space-y-3 p-4">
            {plan.status === '草稿' || plan.status === '退回' ? (
              <div className="flex flex-col gap-3 rounded-xl border border-border bg-muted/40 p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <strong className="block text-control font-semibold text-foreground">
                    {plan.status === '退回' ? '退回修订' : '提交评审'}
                  </strong>
                  <span className="mt-0.5 block text-supporting leading-relaxed text-muted-foreground">
                    {isStale ? '此版本基于旧批准基线，请从当前基线新建版本。' : unsaved ? '请先保存当前编辑，再执行送审校验。' : '校验目录、阶段工期、专业负责人、交接确认和策划书说明后，发起本轮评审。'}
                  </span>
                </div>
                <Button
                  type="button"
                  className="h-10 shrink-0"
                  disabled={isStale || !isProjectLead || busy || unsaved}
                  onClick={() => void runAction(() => actions.submitForReview(plan.id, actorId), '已送专业评审；当前批准版本仍然生效。')}
                >
                  <Send size={14} />
                  送审
                </Button>
              </div>
            ) : null}

            {historicalRounds.length > 0 ? historicalRounds.map((round) => (
              <div key={round} className="space-y-2">
                <h3 className="text-control font-semibold uppercase tracking-[0.12em] text-muted-foreground">第 {round} 轮</h3>
                {plan.reviews.filter((item) => item.round === round).map((review) => (
                  <div key={review.id} className="rounded-lg border border-border bg-card p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <strong className="block truncate text-control font-semibold text-foreground">
                          {personName(review.reviewerId, people)}
                        </strong>
                        <span className="mt-0.5 block text-supporting text-muted-foreground">
                          {disciplines.find((item) => item.id === review.disciplineId)?.name ?? '专业评审'}
                        </span>
                      </div>
                      <Status value={review.status} />
                    </div>
                    {review.status === '待评审' && review.reviewerId === actorId && plan.status === '评审中' && !isStale ? (
                      <div className="mt-3 space-y-2">
                        <Textarea
                          rows={2}
                          className="min-h-16 text-control"
                          aria-label={`${personName(review.reviewerId, people)} 评审意见`}
                          value={reviewDrafts[review.id] ?? ''}
                          onChange={(event) => setReviewDrafts((current) => ({ ...current, [review.id]: event.target.value }))}
                          placeholder="记录评审意见；无异议也请明确填写"
                        />
                        <div className="flex flex-wrap gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            type="button"
                            className="h-10"
                            disabled={busy || !(reviewDrafts[review.id] ?? '').trim()}
                            onClick={() => void runAction(() => actions.recordReview(plan.id, review.id, actorId, reviewDrafts[review.id] ?? '', false), '已记录无异议意见。')}
                          >
                            <Check size={13} />
                            无异议
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            type="button"
                            className="h-10"
                            disabled={busy || !(reviewDrafts[review.id] ?? '').trim()}
                            onClick={() => void runAction(() => actions.recordReview(plan.id, review.id, actorId, reviewDrafts[review.id] ?? '', true), '评审意见已提交，等待设总处理。')}
                          >
                            提出意见
                          </Button>
                        </div>
                      </div>
                    ) : review.opinion ? (
                      <p className="mt-2 rounded-md bg-muted/40 px-2.5 py-2 text-supporting leading-relaxed text-foreground">
                        {review.opinion}
                      </p>
                    ) : null}
                    {review.status === '待处理' && isProjectLead && plan.status === '评审中' && !isStale ? (
                      <div className="mt-3 space-y-2">
                        <FormField label="设总处理说明" htmlFor={`review-resolution-${review.id}`}>
                          <Textarea
                            id={`review-resolution-${review.id}`}
                            rows={2}
                            className="min-h-16 text-control"
                            value={resolutionDrafts[review.id] ?? ''}
                            onChange={(event) => setResolutionDrafts((current) => ({ ...current, [review.id]: event.target.value }))}
                            placeholder="说明如何采纳或处理该意见，并同步修订计划"
                          />
                        </FormField>
                        <Button
                          type="button"
                          className="h-10"
                          disabled={busy || !(resolutionDrafts[review.id] ?? '').trim()}
                          onClick={() => void runAction(() => actions.resolveReview(plan.id, review.id, actorId, resolutionDrafts[review.id] ?? ''), '评审处理说明已记录。')}
                        >
                          记录处理
                        </Button>
                      </div>
                    ) : review.resolution ? (
                      <p className="mt-2 inline-flex items-start gap-1.5 text-supporting leading-relaxed text-success">
                        <Check size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
                        处理说明：{review.resolution}
                      </p>
                    ) : null}
                    {review.status === '待评审' && review.reviewerId !== actorId ? (
                      <p className="mt-2 text-supporting text-muted-foreground">
                        等待 {personName(review.reviewerId, people)} 提交意见。
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            )) : (
              <Empty
                title="尚未发起评审"
                detail="完成专业交接确认和策划目录校验后，可以提交评审。"
                className="min-h-[180px]"
              />
            )}

            {plan.status === '评审中' ? (
              <div className="flex flex-col gap-3 rounded-xl border border-border bg-muted/40 p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <strong className="block text-control font-semibold text-foreground">完成评审并送审批</strong>
                  <span className="mt-0.5 block text-supporting leading-relaxed text-muted-foreground">
                    {isStale ? '此版本基于旧批准基线，需重新编制。' : allReviewsResolved ? '评审意见均已处理，可以进入演示审批。' : '全部专业意见和处理说明完成后，设总可送审批。'}
                  </span>
                </div>
                <Button
                  type="button"
                  className="h-10 shrink-0"
                  disabled={isStale || !isProjectLead || !allReviewsResolved || busy}
                  onClick={() => void runAction(() => actions.finishReview(plan.id, actorId), '评审完成，已进入演示审批。')}
                >
                  <Send size={14} />
                  送审批
                </Button>
              </div>
            ) : null}
          </div>
        </section>

        {(plan.status === '待审批' || plan.status === '批准待发布' || approvals.length > 0) && (
          <section className="rounded-xl border border-border bg-card">
            <div className="border-b border-border p-4">
              <SectionHeading title="审批记录" icon={ShieldCheck} />
            </div>
            <div className="space-y-3 p-4">
              {approvals.map((step) => (
                <div key={step.id} className="rounded-lg border border-border bg-muted/20 p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <strong className="block text-control font-semibold text-foreground">
                        {personName(step.approverId, people)}
                      </strong>
                      <small className="mt-0.5 block text-supporting text-muted-foreground">
                        {step.status === '待审批' ? '待办理' : step.processedAt ? dateText(step.processedAt.slice(0, 10)) : '演示审批'}
                      </small>
                    </div>
                    <Status value={step.status} />
                  </div>
                  {step.opinion ? (
                    <p className="mt-2 text-supporting leading-relaxed text-muted-foreground">{step.opinion}</p>
                  ) : null}
                </div>
              ))}

              {plan.status === '待审批' && currentApprovalStep && !isStale && (
                <div className="grid gap-2 rounded-lg border border-border bg-muted/20 p-3">
                  <FormField label="审批意见" htmlFor="plan-approval-opinion">
                    <Textarea
                      id="plan-approval-opinion"
                      rows={2}
                      className="min-h-16 text-control"
                      value={approvalOpinion}
                      onChange={(event) => setApprovalOpinion(event.target.value)}
                      placeholder="同意或退回时填写意见"
                    />
                  </FormField>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      type="button"
                      className="h-10"
                      disabled={busy || !approvalOpinion.trim()}
                      onClick={() => void runAction(() => actions.decideApproval(plan.id, actorId, '退回', approvalOpinion), '计划已退回设总修订。')}
                    >
                      退回
                    </Button>
                    <Button
                      type="button"
                      className="h-10"
                      disabled={busy || !approvalOpinion.trim()}
                      onClick={() => void runAction(() => actions.decideApproval(plan.id, actorId, '同意', approvalOpinion), '审批已通过；当前基线仍未变更。')}
                    >
                      <Check size={13} />
                      同意
                    </Button>
                  </div>
                </div>
              )}

              {plan.status === '待审批' && !currentApprovalStep ? (
                <p className="rounded-lg border border-dashed border-border bg-muted/20 px-3 py-2 text-supporting leading-relaxed text-muted-foreground">
                  当前演示审批人为 {personName(approvalName ?? null, people)}；请切换到该身份办理，真实审批配置待业务确认。
                </p>
              ) : null}

              {plan.status === '批准待发布' ? (
                <div className="flex flex-col gap-3 rounded-xl border border-border bg-muted/40 p-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <strong className="block text-control font-semibold text-foreground">
                      {isStale ? '此版本已过期' : '批准待发布'}
                    </strong>
                    <span className="mt-0.5 block text-supporting leading-relaxed text-muted-foreground">
                      {isStale ? `现行基线为 ${currentPublishedVersionNo}，请基于最新计划重新编制。` : '审批已通过。发布前仍由当前设总确认，现行基线保持不变。'}
                    </span>
                  </div>
                  <Button
                    type="button"
                    disabled={isStale || !isProjectLead || busy}
                    onClick={() => void runAction(() => actions.publish(plan.id, actorId), '批准计划已发布，工作包来源已生成。')}
                    className="h-10 shrink-0 gap-1.5 px-4"
                  >
                    <Upload size={14} />
                    发布批准计划
                  </Button>
                </div>
              ) : null}
            </div>
          </section>
        )}

        {plan.status === '已发布' && (
          <section className="rounded-xl border border-success/20 bg-success-soft p-4">
            <div className="flex items-start gap-2.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-success/20 bg-card text-success">
                <ShieldCheck size={18} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <strong className="block text-control font-semibold text-foreground">{plan.versionNo} 已发布</strong>
                <span className="mt-0.5 block text-supporting text-muted-foreground">
                  {plan.publishedAt ? new Date(plan.publishedAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }) : '发布时间待补'}
                </span>
              </div>
            </div>
            <p className="mt-2 text-supporting leading-relaxed text-muted-foreground">
              已生成 {plan.workPackageSourceIds?.length ?? 0} 个专业工作包来源引用；后续由专业负责人从批准策划承接任务。
            </p>
          </section>
        )}

        <section className="rounded-xl border border-border bg-card">
          <div className="border-b border-border p-4">
            <SectionHeading title="交底签到" icon={Upload} />
          </div>
          <div className="space-y-3 p-4">
            {plan.status !== '已发布' ? (
              <p className="rounded-lg border border-dashed border-border bg-muted/20 px-3 py-2 text-supporting text-muted-foreground">
                计划发布后可补交签到表；当前版本状态下暂不接收附件。
              </p>
            ) : (
              <>
                {!plan.signInFiles.length && (
                  <p className="rounded-lg border border-dashed border-border bg-muted/20 px-3 py-2 text-supporting leading-relaxed text-muted-foreground">
                    项目关闭前须补齐交底签到表。
                  </p>
                )}
                {!!plan.signInFiles.length && (
                  <div className="divide-y divide-border rounded-lg border border-border">
                    {plan.signInFiles.map((file) => (
                      <div key={file.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                        <span className="inline-flex min-w-0 items-center gap-2 text-supporting font-medium text-foreground">
                          <FileSpreadsheet size={14} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                          <span className="truncate">{file.filename}</span>
                        </span>
                        <small className="text-supporting text-muted-foreground">
                          {(file.size / 1024).toFixed(0)} KB · {personName(file.uploadedBy, people)} · {dateText(file.uploadedAt.slice(0, 10))}
                        </small>
                      </div>
                    ))}
                  </div>
                )}
                {isProjectLead && (
                  <FileButton
                    variant="outline"
                    size="sm"
                    className="h-10"
                    accept=".pdf,.png,.jpg,.jpeg,.xlsx,.xls"
                    onSelect={(files) => onUploadSignIn(files[0])}
                  >
                    <Upload size={13} />
                    选择签到表
                  </FileButton>
                )}
              </>
            )}
          </div>
        </section>
      </ScrollArea>

      <ScrollArea as="aside" className="min-w-0 xl:min-h-0 max-xl:[&>[data-orientation=vertical]]:hidden" contentClassName="space-y-4" viewportProps={{ className: "max-xl:overflow-y-visible!", "aria-label": "版本信息" }}>
        <section className="rounded-xl border border-border bg-card p-4">
          <h3 className="text-control font-semibold text-foreground">版本来源</h3>
          <dl className="mt-3 space-y-2 text-supporting">
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted-foreground">当前编审版本</dt>
              <dd className="tabular font-semibold text-foreground">{plan.versionNo}</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted-foreground">基于已发布版本</dt>
              <dd className="font-medium text-foreground">{baseVersion?.versionNo ?? '首次编制'}</dd>
            </div>
            <div className="flex items-start justify-between gap-3">
              <dt className="shrink-0 text-muted-foreground">阶段工期</dt>
              <dd className="tabular text-right text-foreground">{dateText(stage.start)} – {dateText(stage.end)}</dd>
            </div>
          </dl>
          <p className="mt-3 text-supporting text-muted-foreground">{project.name}</p>
        </section>

        <section className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-control font-semibold text-foreground">版本差异</h3>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-1.5 text-primary"
              disabled={!baseVersion}
              onClick={() => setShowDiff(!showDiff)}
            >
              {showDiff ? '收起' : '查看'}
            </Button>
          </div>
          {!baseVersion ? (
            <p className="mt-2 text-supporting text-muted-foreground">首次编制没有历史版本。</p>
          ) : showDiff ? (
            diff.length ? (
              <div className="mt-3 space-y-2">
                {diff.map((item) => (
                  <div key={item.id} className="flex items-start gap-2 rounded-md border border-border/70 px-2 py-1.5">
                    <ToneBadge tone={item.kind === '新增' ? 'success' : item.kind === '删除' ? 'danger' : 'info'}>
                      {item.kind}
                    </ToneBadge>
                    <div className="min-w-0">
                      <strong className="block truncate text-control font-medium text-foreground">{item.name}</strong>
                      <small className="block text-supporting text-muted-foreground">{item.detail}</small>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-supporting text-muted-foreground">目录与上一批准版本一致。</p>
            )
          ) : (
            <p className="mt-2 text-supporting leading-relaxed text-muted-foreground">
              对比 {baseVersion.versionNo} → {plan.versionNo} 的目录、日期、专业、交接和成果要求。
            </p>
          )}
        </section>

        <section className="rounded-xl border border-border bg-card p-4">
          <h3 className="text-control font-semibold text-foreground">历史版本</h3>
          <div className="mt-3 space-y-1.5">
            {[...versionHistory].sort((a, b) => a.versionNo.localeCompare(b.versionNo, 'zh-CN', { numeric: true })).map((item) => (
              <WorkspaceChoice
                key={item.id}
                selected={item.id === plan.id}
                className={cn(
                  'flex w-full items-center justify-between gap-2 rounded-md border border-transparent px-2 py-1.5 text-left text-control transition-colors hover:bg-muted/60',
                  item.id === plan.id && 'border-primary/25 bg-accent/60',
                )}
                onClick={() => onSelectVersion(item.id)}
              >
                <span className={cn('tabular', item.id === plan.id ? 'font-semibold text-foreground' : 'text-muted-foreground')}>
                  {item.versionNo}
                </span>
                <Status value={item.status} />
              </WorkspaceChoice>
            ))}
          </div>
        </section>
      </ScrollArea>
    </ScrollArea>
  )
}

function personName(id: string | null, people: { id: string; name: string }[]) {
  return people.find((person) => person.id === id)?.name ?? '待指定'
}

function getPlanDiff(baseNodes: PlanNode[], nextNodes: PlanNode[], baseVersion: PlanVersion | null, nextMeta: PlanMeta) {
  const base = new Map(baseNodes.map((node) => [node.id, node]))
  const next = new Map(nextNodes.map((node) => [node.id, node]))
  const changed: { id: string; name: string; kind: '新增' | '删除' | '修改'; detail: string }[] = []
  for (const node of nextNodes) {
    const previous = base.get(node.id)
    if (!previous) changed.push({ id: node.id, name: node.name, kind: '新增', detail: '新增目录节点' })
    else {
      const parts: string[] = []
      if (previous.name !== node.name) parts.push('名称')
      if (previous.startDate !== node.startDate || previous.endDate !== node.endDate) parts.push('计划日期')
      if (previous.disciplineId !== node.disciplineId || previous.ownerId !== node.ownerId) parts.push('专业／负责人')
      if (previous.inputRefs !== node.inputRefs) parts.push('所需输入')
      if (previous.outputRequirement !== node.outputRequirement) parts.push('成果要求')
      if (previous.parentId !== node.parentId || previous.order !== node.order) parts.push('层级／顺序')
      if (previous.isMilestone !== node.isMilestone) parts.push('里程碑标记')
      if ((previous.progress ?? (previous.done ? 100 : 0)) !== (node.progress ?? (node.done ? 100 : 0))) parts.push('完成反馈')
      if (parts.length) changed.push({ id: node.id, name: node.name, kind: '修改', detail: parts.join('、') })
    }
  }
  for (const node of baseNodes) if (!next.has(node.id)) changed.push({ id: node.id, name: node.name, kind: '删除', detail: '从新版本移除' })
  if (baseVersion) {
    const baseMeta = baseVersion.publishedSnapshot ?? baseVersion
    if (baseMeta.designScheme !== nextMeta.designScheme) changed.push({ id: 'meta-design', name: '设计方案', kind: '修改', detail: '策划书说明已调整' })
    if (baseMeta.reviewScope !== nextMeta.reviewScope) changed.push({ id: 'meta-review', name: '公司级评审范围', kind: '修改', detail: '评审范围已调整' })
    if (baseMeta.riskAssessment !== nextMeta.riskAssessment) changed.push({ id: 'meta-risk', name: '风险评价', kind: '修改', detail: '风险评价已调整' })
    if (JSON.stringify(baseMeta.distributionIds) !== JSON.stringify(nextMeta.distributionIds)) changed.push({ id: 'meta-distribution', name: '计划发放范围', kind: '修改', detail: '接收人员范围已调整' })
  }
  return changed
}
