import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import { Plus } from '@swhi/system-ui/icons'
import {
  AppPage,
  Button,
  DatePicker,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  PageHeader,
  Panel,
  SegmentedControl,
  SelectControl,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
  ToneBadge,
  messageOf,
  notify,
} from '@swhi/system-ui'
import { Empty, FormField, Loading, PageCanvas, SectionHeading, TableViewport, useConfirm } from '@swhi/system-ui/patterns'
import { useProduction } from '@/stores/production'
import { loadCurrentTeam, loadSpecialtyOptions, type SpecialtyOption } from '@/services/enterprise-team'
import {
  PLAN_NODE_USAGES,
  addPlanNode,
  deletePlanNode,
  isPlanGroup,
  isPlanPackage,
  loadPlanGantt,
  loadPlanNodeDetail,
  loadPlanTree,
  savePlanPackage,
  savePlanTask,
  updatePlanNode,
  type PlanTreeRow,
} from '@/services/enterprise-planning'
import type { PmPlanNodeVo, PmTaskGanttRowVo } from '@swhi/api-client/legacy/enterprise-pm'

type EditorKind = 'node' | 'package' | 'task' | 'edit'

const emptyForm = {
  nodeName: '',
  nodeUsage: 'SUMMARY',
  specialtyValues: '',
  taskType: '设计',
  plannedStartDate: '',
  plannedEndDate: '',
  workContent: '',
  resultRequirement: '',
}

export function HostedPlanning() {
  const { projectId = '' } = useParams()
  const project = useProduction((state) => state.data?.projects.find((item) => item.id === projectId))
  const confirm = useConfirm()
  const [tab, setTab] = useState<'tree' | 'gantt'>('tree')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [rows, setRows] = useState<PlanTreeRow[]>([])
  const [gantt, setGantt] = useState<PmTaskGanttRowVo[]>([])
  const [specialties, setSpecialties] = useState<SpecialtyOption[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [detail, setDetail] = useState<PmPlanNodeVo | null>(null)
  const [editor, setEditor] = useState<EditorKind | null>(null)
  const [form, setForm] = useState(emptyForm)
  const [busy, setBusy] = useState(false)
  const selected = rows.find((row) => row.id === selectedId) ?? rows[0]
  const selectedDetail = detail?.id === selected?.id ? detail : selected
  const specialtyOptions = useMemo(
    () => specialties.map((item) => ({ value: item.value, label: item.label })),
    [specialties],
  )

  async function reload() {
    setLoading(true)
    setError('')
    try {
      const [tree, ganttRows, team, dict] = await Promise.all([
        loadPlanTree(projectId),
        loadPlanGantt(projectId),
        loadCurrentTeam(projectId),
        loadSpecialtyOptions(),
      ])
      setRows(tree)
      setGantt(ganttRows)
      const teamSpecialties = (team.specialties ?? [])
        .map((item) => ({
          value: item.specialtyValue ?? '',
          label: item.specialtyLabel || item.specialtyValue || '',
        }))
        .filter((item) => item.value)
      setSpecialties(teamSpecialties.length ? teamSpecialties : dict)
      setSelectedId((current) => current || tree[0]?.id || '')
    } catch (cause) {
      setError(messageOf(cause, '项目策划加载失败，请稍后重试。'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void reload()
  }, [projectId])

  useEffect(() => {
    const nodeId = selected?.id
    if (!nodeId) {
      setDetail(null)
      return
    }
    let active = true
    void loadPlanNodeDetail(nodeId)
      .then((row) => {
        if (active) setDetail(row ?? selected)
      })
      .catch(() => {
        if (active) setDetail(selected)
      })
    return () => {
      active = false
    }
  }, [selected?.id])

  function openEditor(kind: EditorKind) {
    const current = selectedDetail ?? selected
    setEditor(kind)
    setForm({
      ...emptyForm,
      nodeName: kind === 'edit' ? current?.nodeName ?? '' : '',
      nodeUsage: kind === 'edit' ? current?.nodeUsage || 'SUMMARY' : 'SUMMARY',
      plannedStartDate: kind === 'edit' ? current?.plannedStartDate ?? '' : '',
      plannedEndDate: kind === 'edit' ? current?.plannedEndDate ?? '' : '',
      workContent: kind === 'edit' ? current?.workContent ?? '' : '',
      specialtyValues: specialties[0]?.value ?? '',
    })
  }

  async function submitEditor(event: FormEvent) {
    event.preventDefault()
    if (!editor) return
    setBusy(true)
    try {
      if (editor === 'node') {
        await addPlanNode({
          pmProjectId: projectId,
          nodeName: form.nodeName,
          nodeUsage: form.nodeUsage,
          parentId: selected && isPlanGroup(selected) ? selected.id : selected?.parentId,
          plannedStartDate: form.plannedStartDate,
          plannedEndDate: form.plannedEndDate,
          workContent: form.workContent,
        })
      } else if (editor === 'package') {
        if (!selected?.id) throw new Error('请先选择上级节点。')
        await savePlanPackage({
          pmProjectId: projectId,
          parentId: selected.id,
          nodeName: form.nodeName,
          specialtyValues: form.specialtyValues,
          taskType: form.taskType,
          plannedStartDate: form.plannedStartDate,
          plannedEndDate: form.plannedEndDate,
          resultRequirement: form.resultRequirement,
          workContent: form.workContent,
        })
      } else if (editor === 'task') {
        if (!selected?.id) throw new Error('请先选择工作包。')
        await savePlanTask({
          pmProjectId: projectId,
          parentId: selected.id,
          nodeName: form.nodeName,
          plannedStartDate: form.plannedStartDate,
          plannedEndDate: form.plannedEndDate,
          resultRequirement: form.resultRequirement,
          workContent: form.workContent,
        })
      } else if (selected?.id) {
        if (!isPlanGroup(selected)) throw new Error('工作包和设计子任务请走对应保存接口，不能按分组节点修改。')
        await updatePlanNode({
          id: selected.id,
          pmProjectId: projectId,
          nodeName: form.nodeName,
          nodeUsage: form.nodeUsage,
          parentId: selected.parentId,
          plannedStartDate: form.plannedStartDate,
          plannedEndDate: form.plannedEndDate,
          workContent: form.workContent,
        })
      }
      setEditor(null)
      notify.success('策划节点已保存')
      await reload()
    } catch (cause) {
      notify.error(messageOf(cause, '保存策划节点失败，请重试。'))
    } finally {
      setBusy(false)
    }
  }

  async function removeSelected() {
    if (!selected?.id) return
    const accepted = await confirm({
      title: '删除这个策划节点？',
      description: selected.nodeName || selected.id,
      confirmLabel: '删除',
      tone: 'danger',
    })
    if (!accepted) return
    setBusy(true)
    try {
      await deletePlanNode(selected.id)
      setSelectedId('')
      notify.success('策划节点已删除')
      await reload()
    } catch (cause) {
      notify.error(messageOf(cause, '删除策划节点失败，请重试。'))
    } finally {
      setBusy(false)
    }
  }

  if (!project) {
    return (
      <AppPage layout="viewport">
        <Empty fill title="项目不可用" detail="请从项目列表重新进入项目策划。" />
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
        <Empty fill title="项目策划加载失败" detail={error} action={<Button size="md" variant="outline" onClick={() => void reload()}>重试</Button>} />
      </AppPage>
    )
  }

  return (
    <AppPage layout="viewport">
      <PageHeader
        title="项目策划"
        meta={<ToneBadge tone="brand">{rows.length} 个节点</ToneBadge>}
        actions={
          <Button type="button" onClick={() => openEditor('node')}>
            <Plus size={14} />
            {rows.length ? '新增节点' : '创建第一个节点'}
          </Button>
        }
      />
      <div className="flex min-h-0 flex-1 flex-col gap-3">
        <SegmentedControl
          ariaLabel="策划内容"
          value={tab}
          onValueChange={(value) => setTab(value as 'tree' | 'gantt')}
          options={[
            { value: 'tree', label: '策划树' },
            { value: 'gantt', label: '甘特视图' },
          ]}
        />
        {tab === 'tree' ? (
          !rows.length ? (
            <Empty
              fill
              title="当前项目还没有策划节点"
              detail="先配置项目团队，再创建策划节点、工作包和设计子任务。"
              action={<Button type="button" onClick={() => openEditor('node')}>创建第一个节点</Button>}
            />
          ) : (
            <div className="grid min-h-0 flex-1 gap-3 xl:grid-cols-[minmax(0,1fr)_320px]">
              <Panel className="min-h-0 overflow-hidden">
                <TableViewport className="h-full rounded-none border-0" aria-label="策划树">
                  <Table containerProps={null}>
                    <TableHeader>
                      <TableRow>
                        <TableHead>节点</TableHead>
                        <TableHead>类型</TableHead>
                        <TableHead>计划日期</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rows.map((row) => (
                        <TableRow
                          key={row.id}
                          className={selected?.id === row.id ? 'bg-accent/40' : undefined}
                          onClick={() => setSelectedId(row.id ?? '')}
                        >
                          <TableCell style={{ paddingLeft: 16 + row.depth * 16 }}>{row.nodeName || row.id}</TableCell>
                          <TableCell>{row.nodeType || row.nodeUsage || '—'}</TableCell>
                          <TableCell>{[row.plannedStartDate, row.plannedEndDate].filter(Boolean).join(' ~ ') || '—'}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableViewport>
              </Panel>
              <Panel className="space-y-3 p-4">
                <SectionHeading title={selectedDetail?.nodeName || selected?.nodeName || '节点详情'} />
                <p className="text-supporting text-muted-foreground">{selectedDetail?.workContent || '暂无工作内容'}</p>
                <p className="text-caption text-muted-foreground">
                  {[selectedDetail?.nodeType || selected?.nodeType, selectedDetail?.specialtyValues, selectedDetail?.resultRequirement]
                    .filter(Boolean)
                    .join(' · ') || '分组节点'}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="md" variant="outline" onClick={() => openEditor('edit')} disabled={!selected || !isPlanGroup(selected)}>修改节点</Button>
                  <Button type="button" size="md" variant="outline" onClick={() => openEditor('package')} disabled={!selected || !isPlanGroup(selected)}>
                    保存工作包
                  </Button>
                  <Button type="button" size="md" variant="outline" onClick={() => openEditor('task')} disabled={!selected || !isPlanPackage(selected)}>
                    保存子任务
                  </Button>
                  <Button type="button" size="md" variant="outline" disabled={busy} onClick={() => void removeSelected()}>删除节点</Button>
                </div>
              </Panel>
            </div>
          )
        ) : (
          <Panel className="min-h-0 flex-1 overflow-hidden">
            {gantt.length ? (
              <TableViewport className="h-full rounded-none border-0" aria-label="策划甘特">
                <Table containerProps={null}>
                  <TableHeader>
                    <TableRow>
                      <TableHead>节点</TableHead>
                      <TableHead>状态</TableHead>
                      <TableHead>计划日期</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {gantt.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell>{row.nodeName || row.id}</TableCell>
                        <TableCell>{row.handleStatus || '—'}</TableCell>
                        <TableCell>{[row.plannedStartDate, row.plannedEndDate].filter(Boolean).join(' ~ ') || '—'}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableViewport>
            ) : (
              <Empty fill title="暂无甘特数据" detail="保存设计子任务后，可在这里查看分阶段甘特。" />
            )}
          </Panel>
        )}
      </div>

      <Dialog open={Boolean(editor)} onOpenChange={(open) => { if (!open) setEditor(null) }}>
        <DialogContent>
          <form className="space-y-3" onSubmit={(event) => void submitEditor(event)}>
            <DialogHeader>
              <DialogTitle>
                {editor === 'package' ? '保存工作包' : editor === 'task' ? '保存设计子任务' : editor === 'edit' ? '修改节点' : '新增策划节点'}
              </DialogTitle>
              <DialogDescription>分组节点、工作包和设计子任务分别提交到对应接口。</DialogDescription>
            </DialogHeader>
            <FormField label="名称" required>
              <Input value={form.nodeName} onChange={(event) => setForm((current) => ({ ...current, nodeName: event.target.value }))} />
            </FormField>
            {editor === 'node' || editor === 'edit' ? (
              <FormField label="节点用途">
                <SelectControl
                  label="节点用途"
                  width="full"
                  value={form.nodeUsage}
                  options={PLAN_NODE_USAGES.map((item) => ({ value: item.value, label: item.label }))}
                  onChange={(nodeUsage) => setForm((current) => ({ ...current, nodeUsage }))}
                />
              </FormField>
            ) : null}
            {editor === 'package' ? (
              <FormField label="所属专业" required>
                <SelectControl
                  label="所属专业"
                  width="full"
                  value={form.specialtyValues}
                  options={[{ value: '', label: '请选择专业' }, ...specialtyOptions]}
                  onChange={(specialtyValues) => setForm((current) => ({ ...current, specialtyValues }))}
                />
              </FormField>
            ) : null}
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="计划开始">
                <DatePicker value={form.plannedStartDate} onChange={(plannedStartDate) => setForm((current) => ({ ...current, plannedStartDate }))} />
              </FormField>
              <FormField label="计划结束">
                <DatePicker value={form.plannedEndDate} onChange={(plannedEndDate) => setForm((current) => ({ ...current, plannedEndDate }))} />
              </FormField>
            </div>
            <FormField label="工作内容">
              <Textarea value={form.workContent} onChange={(event) => setForm((current) => ({ ...current, workContent: event.target.value }))} />
            </FormField>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditor(null)}>取消</Button>
              <Button type="submit" disabled={busy}>保存</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </AppPage>
  )
}
