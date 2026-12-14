import {
  WorkspaceSearch,
  WorkspaceSplit,
  WorkspaceTabs,
  WorkspaceToolbar,
} from '@swhi/system-ui/patterns/workspace'
import { SelectionList, SelectionListEmpty, SelectionRow } from '@swhi/system-ui/patterns/selection-list'
import { matchesWorkspaceSearch } from '@swhi/system-ui/lib/workspace-search'
import { notify, messageOf } from '@swhi/system-ui/lib/feedback'
import { useConfirm } from '@swhi/system-ui/patterns/confirm-context'
import { useState, type FormEvent } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  Archive,
  ArrowDownToLine,
  Building2,
  Check,
  Layers,
  Plus,
  RotateCcw,
  Send,
  ShieldCheck,
} from '@swhi/system-ui/icons'
import { useShallow } from 'zustand/react/shallow'
import {
  DetailPlaceholder,
  Empty,
  PageHeader,
  PageLayout,
  Panel,
  SectionHeading,
  SegmentedControl,
  SelectControl,
  Status,
  ToneBadge,
} from '@swhi/system-ui/patterns/patterns'
import { Button } from '@swhi/system-ui/ui/button'
import { FormField } from '@swhi/system-ui/patterns/form'
import { DatePicker } from '@swhi/system-ui/ui/date-picker'
import { Input } from '@swhi/system-ui/ui/input'
import { Label } from '@swhi/system-ui/ui/label'
import { Textarea } from '@swhi/system-ui/ui/textarea'
import { Checkbox } from '@swhi/system-ui/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@swhi/system-ui/ui/dialog'
import { ScrollArea } from '@swhi/system-ui/ui/scroll-area'
import { DeliverableWorkPackagesPanel } from './delivery/DeliverableWorkPackagesPanel'
import { ScrollableTabsContent, Tabs, TabsTrigger } from '@swhi/system-ui/ui/tabs'
import { useS8 } from '@/stores/s8'
import { canAccessProjectStage } from '@/services/production'
import { useProduction } from '@/stores/production'
import { exportCsvFile } from '@/app/utils'
import type { CloseoutCheck, DeliveryBatch, Role } from '@/types/domain'
import { cn } from '@swhi/system-ui/lib/cn'

const signatureRoles: Role[] = ['设计主办', '校核主办', '审查主办']
const formatTime = (value: string) => value.slice(0, 16).replace('T', ' ')

const closeoutTabs = [
  ['delivery', '成果交付'],
  ['archive', '档案移交'],
  ['closing', '收尾与关闭'],
  ['visits', '回访'],
  ['evaluation', '后评价'],
] as const
const validCloseoutTabIds = new Set<string>(closeoutTabs.map(([id]) => id))

const emptyReceipt = { receiptDate: '', evidenceName: '', note: '' }
type RecipientDraft = Partial<Pick<DeliveryBatch, 'recipientUnit' | 'recipientUserId' | 'recipientPerson' | 'method'>>
const emptyArchive = { archiveNo: '', evidenceName: '', note: '' }

export function DeliveryCloseout() {
  const { projectId = '', stageId = '' } = useParams()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const production = useProduction((state) => state.data)
  const actorId = useProduction((state) => state.actorId)
  const data = useS8((state) => state.data)
  const actions = useS8(useShallow((state) => ({
    createDeliveryDraft: state.createDeliveryDraft, setDeliveryRecipient: state.setDeliveryRecipient, recordProductQuality: state.recordProductQuality,
    addSignatureEvidence: state.addSignatureEvidence, submitDelivery: state.submitDelivery, processDeliveryReceipt: state.processDeliveryReceipt,
    createDeliveryResubmission: state.createDeliveryResubmission, createArchiveTransfer: state.createArchiveTransfer, processArchive: state.processArchive,
    getCloseoutReadiness: state.getCloseoutReadiness, requestClose: state.requestClose, decideClose: state.decideClose,
    requestReopen: state.requestReopen, decideReopen: state.decideReopen, updateFollowup: state.updateFollowup,
    createVisit: state.createVisit, registerVisitFeedback: state.registerVisitFeedback, respondVisit: state.respondVisit, confirmVisit: state.confirmVisit,
    saveEvaluation: state.saveEvaluation, submitEvaluation: state.submitEvaluation, reviewEvaluation: state.reviewEvaluation,
  })))
  const confirm = useConfirm()
  const project = production?.projects.find((item) => item.id === projectId && item.accessible)
  const stage = production?.stages.find((item) => item.id === stageId && item.projectId === projectId)
  const people = production?.people ?? []
  const disciplines = production?.disciplines ?? []
  const rawTab = params.get('tab')
  const tab = rawTab && validCloseoutTabIds.has(rawTab) ? rawTab : 'delivery'
  const focusedCloseoutId = params.get('record')
  const focusedArchiveId = params.get('archive')
  const focusedVisitId = params.get('visit')
  const focusedEvaluationId = params.get('evaluation')
  const setTab = (value: string) => setParams((current) => {
    const next = new URLSearchParams(current)
    next.set('tab', value)
    return next
  }, { replace: true })
  const search = params.get('q') ?? ''
  const setSearch = (value: string) => setParams((current) => {
    const next = new URLSearchParams(current)
    if (value) next.set('q', value)
    else next.delete('q')
    return next
  }, { replace: true })
  const [composerOpen, setComposerOpen] = useState(() => Boolean(params.get('task')))
  const [taskIds, setTaskIds] = useState<string[]>(() => {
    const linkedTaskId = params.get('task')
    return linkedTaskId ? [linkedTaskId] : []
  })
  const [rules, setRules] = useState<Record<string, { level: 'A' | 'B' | 'C'; code: string; roles: Role[] }>>({})
  const [recipientDrafts, setRecipientDrafts] = useState<Record<string, RecipientDraft>>({})
  const [fileByKey, setFileByKey] = useState<Record<string, string>>({})
  const [qualityById, setQualityById] = useState<Record<string, { result: '质量通过' | '不通过'; evidence: string; note: string }>>({})
  const [receipts, setReceipts] = useState<Record<string, typeof emptyReceipt>>({})
  const [archiveReceiver, setArchiveReceiver] = useState(() => people.find((p) => p.id === 'person-sun')?.id ?? people[0]?.id ?? '')
  const [archiveInputs, setArchiveInputs] = useState<Record<string, typeof emptyArchive>>({})
  const [scope, setScope] = useState<'阶段' | '工程'>('阶段')
  const [closeReason, setCloseReason] = useState('')
  const [followups, setFollowups] = useState<Array<{ title: string; ownerId: string; dueDate: string; evidence: string }>>([])
  const [reopen, setReopen] = useState({ reason: '', scope: '' })
  const [visitDraft, setVisitDraft] = useState({ plannedDate: '', ownerId: actorId, focus: '' })
  const [visitAction, setVisitAction] = useState<Record<string, { feedback: string; disciplineId: string; assigneeId: string; response: string; confirmation: string }>>({})
  const [evaluationDraft, setEvaluationDraft] = useState({ reportName: '', conclusion: '', knowledgeRef: '', evidenceName: '', reviewerId: '' })
  const batches = (data?.batches ?? []).filter((item) => item.projectId === projectId && item.stageId === stageId)
  const visibleBatches = batches.filter((item) => matchesWorkspaceSearch(search, String(item.batchNo), item.recipientUnit, ...item.items.map((product) => product.productName)))
  const archives = (data?.archives ?? []).filter((item) => item.projectId === projectId && item.stageId === stageId)
  const selectedBatch = batches.find((item) => item.id === params.get('batch')) ?? batches[0]
  const resubmittedFrom = batches.find((item) => item.id === selectedBatch?.resubmitsBatchId)
  const receipt = (selectedBatch && receipts[selectedBatch.id]) ?? emptyReceipt
  const recipientDraft = selectedBatch ? recipientDrafts[selectedBatch.id] ?? {} : {}
  const recipient = {
    unit: recipientDraft.recipientUnit ?? selectedBatch?.recipientUnit ?? '',
    userId: recipientDraft.recipientUserId ?? selectedBatch?.recipientUserId ?? '',
    person: recipientDraft.recipientPerson ?? selectedBatch?.recipientPerson ?? '',
    method: recipientDraft.method ?? selectedBatch?.method ?? '电子',
  }

  function patchRecipient(patch: RecipientDraft) {
    if (!selectedBatch) return
    setRecipientDrafts((current) => ({
      ...current,
      [selectedBatch.id]: { ...(current[selectedBatch.id] ?? {}), ...patch },
    }))
  }

  function clearRecipientDraft(batchId: string) {
    setRecipientDrafts((current) => {
      const next = { ...current }
      delete next[batchId]
      return next
    })
  }

  function patchReceipt(batchId: string, patch: Partial<typeof receipt>) {
    setReceipts((current) => ({ ...current, [batchId]: { ...(current[batchId] ?? emptyReceipt), ...patch } }))
  }

  function patchArchive(archiveId: string, patch: Partial<typeof emptyArchive>) {
    setArchiveInputs((current) => ({ ...current, [archiveId]: { ...(current[archiveId] ?? emptyArchive), ...patch } }))
  }
  const tasks = production?.tasks.filter((item) => item.projectId === projectId && item.stageId === stageId) ?? []
  const completedTasks = tasks.filter((item) => item.state === '已完成')
  const closeouts = (data?.closeouts ?? []).filter((item) => item.projectId === projectId)
  const visits = (data?.visits ?? []).filter((item) => item.projectId === projectId)
  const evaluations = (data?.evaluations ?? []).filter((item) => item.projectId === projectId)
  const activeConfig = [...(data?.releases ?? [])].filter((item) => item.status === '已发布').sort((a, b) => b.version - a.version)[0]
  const isLead = project?.leadId === actorId
  const isQualityReviewer = activeConfig?.approvalRoutes.find((item) => item.process === '产品质量核对')?.approverIds.includes(actorId) ?? false
  let readiness: CloseoutCheck[] = []
  if (project) {
    try { readiness = actions.getCloseoutReadiness(project.id, scope, scope === '阶段' ? stageId : undefined) }
    catch { readiness = [] }
  }
  const run = (command: () => unknown, message: string): boolean => {
    try {
      command()
      notify.success(message)
      return true
    } catch (cause) {
      notify.error(messageOf(cause, '操作失败，请检查后重试。'))
      return false
    }
  }
  const finishAssignedWork = (command: () => unknown, message: string) => {
    run(() => {
      command()
      if (!canAccessProjectStage(projectId, stageId, actorId)) navigate('/workbench#workbench-queue', { replace: true })
    }, message)
  }
  const createDelivery = (event: FormEvent) => {
    event.preventDefault()
    if (!project || !stage) return
    run(() => {
      const created = actions.createDeliveryDraft(actorId, project.id, stage.id, taskIds, {
        productLevelByTask: Object.fromEntries(taskIds.map((id) => [id, rules[id]?.level ?? 'C'])),
        productCodeByTask: Object.fromEntries(taskIds.map((id) => [id, rules[id]?.code ?? ''])),
        signatureRequirementsByTask: Object.fromEntries(taskIds.map((id) => [id, rules[id]?.roles ?? []])),
      })
      setParams({ tab: 'delivery', batch: created.id })
      setTaskIds([])
      setComposerOpen(false)
    }, '交付草稿已建立；当前成果版本已经锁定。')
  }
  const exportDelivery = () => {
    exportCsvFile(
      '交付归档清单.csv',
      ['批次', '状态', '产品', '成果版本', '质量结论', '签署要求', '接收单位', '回执日期', '档号'],
      batches.flatMap((batch) => batch.items.map((item) => [
        String(batch.batchNo),
        batch.status,
        item.productName,
        production?.taskSubmissions.find((sub) => sub.id === item.submissionId)?.versionNo ?? '',
        item.qualityResult,
        item.signatureRequirements.join('、'),
        batch.recipientUnit,
        batch.receiptDate ?? '',
        archives.find((archive) => archive.deliveryBatchId === batch.id)?.archiveNo ?? '',
      ])),
    )
    notify.info('已导出交付归档清单 CSV。')
  }
  if (!production || !data || !project || !stage) return (
    <PageLayout>
      <Panel>
        <div className="p-4">
          <Empty title="项目阶段不可用" detail="请从有权项目的阶段空间重新打开成果交付与收尾工作区。" />
        </div>
      </Panel>
    </PageLayout>
  )

  return (
    <PageLayout>
      <PageHeader
        title="成果交付与项目收尾"
      >
        {isLead && completedTasks.length > 0 ? (
          <Button size="sm" className="h-9" type="button" onClick={() => setComposerOpen(true)}>
            <Plus size={14} aria-hidden="true" />
            编制交付清单
          </Button>
        ) : null}
        <Button variant="outline" size="sm" className="h-9" type="button" onClick={exportDelivery}>
          <ArrowDownToLine size={14} aria-hidden="true" />
          导出清单
        </Button>
      </PageHeader>

      <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col gap-3">
        <WorkspaceToolbar
          standalone
          compactViewsLabel={closeoutTabs.find(([id]) => id === tab)?.[1]}
          views={
            <WorkspaceTabs aria-label="交付和收尾模块">
              {closeoutTabs.map(([id, label]) => (
                <TabsTrigger key={id} value={id} className="h-8 px-3 text-control">
                  {label}
                </TabsTrigger>
              ))}
            </WorkspaceTabs>
          }
          search={
            tab === 'delivery' && (
              <WorkspaceSearch
                id="delivery-batch-search"
                label="搜索交付批次"
                placeholder="批次、产品或接收单位"
                value={search}
                onChange={setSearch}
              />
            )
          }
        />

        <ScrollableTabsContent value="delivery" aria-label="成果交付" tabIndex={0} className="m-0 min-h-0 flex-1 focus-visible:outline-none" contentClassName="min-h-full xl:h-full" viewportClassName="xl:overflow-y-hidden!">
          {isLead && completedTasks.length > 0 ? (
            <Dialog open={composerOpen} onOpenChange={setComposerOpen}>
              <DialogContent
                className="sm:max-w-3xl"
                footer={
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="text-supporting leading-relaxed text-muted-foreground">
                      产品签署规则由质量归口按表022核对；未选中的岗位不会被系统擅自推定为适用。
                    </span>
                    <Button type="submit" form="delivery-composer-form" disabled={!taskIds.length}>
                      <Plus size={14} aria-hidden="true" />
                      建立交付草稿
                    </Button>
                  </div>
                }
              >
                <DialogHeader>
                  <DialogTitle>编制交付清单</DialogTitle>
                  <DialogDescription>
                    只选已完成任务，系统锁定当前成果版本；适用签署人按产品要求人工指定。
                  </DialogDescription>
                </DialogHeader>
                <form id="delivery-composer-form" className="space-y-4" onSubmit={createDelivery}>
                <div className="space-y-3">
                  {completedTasks.map((task) => {
                    const checked = taskIds.includes(task.id)
                    const taskAssignments = production.assignments.filter((item) => item.taskId === task.id && item.confirmed && signatureRoles.includes(item.role))
                    const rule = rules[task.id] ?? { level: 'C' as const, code: '', roles: [] as Role[] }
                    return (
                      <article key={task.id} className="rounded-xl border border-border">
                        <div className="flex flex-wrap items-start justify-between gap-2 p-3">
                          <div className="flex items-start gap-2.5">
                            <Checkbox
                              id={`delivery-task-${task.id}`}
                              checked={checked}
                              className="mt-0.5"
                              onCheckedChange={(value) => setTaskIds((current) => value === true ? [...current, task.id] : current.filter((id) => id !== task.id))}
                            />
                            <div className="min-w-0">
                              <Label htmlFor={`delivery-task-${task.id}`} className="block cursor-pointer text-control font-medium text-foreground">
                                {task.title}
                              </Label>
                              <span className="mt-0.5 block text-supporting text-muted-foreground">
                                {task.version} · {task.deliverable}
                              </span>
                            </div>
                          </div>
                          <ToneBadge tone="neutral">质量归口核对后可交付</ToneBadge>
                        </div>
                        {checked ? (
                          <div className="grid gap-3 border-t border-border bg-muted/30 p-3 sm:grid-cols-2 lg:grid-cols-[160px_minmax(0,1fr)_minmax(0,1.4fr)]">
                            <FormField label="产品级别">
                              <SelectControl
                                label={`${task.title} 产品级别`}
                                value={rule.level}
                                onChange={(value) => setRules((current) => ({ ...current, [task.id]: { ...rule, level: value as 'A' | 'B' | 'C' } }))}
                                options={['A', 'B', 'C'].map((value) => ({ value, label: `${value} 级` }))}
                              />
                            </FormField>
                            <FormField label="产品编码" htmlFor={`delivery-code-${task.id}`}>
                              <Input
                                id={`delivery-code-${task.id}`}
                                value={rule.code}
                                onChange={(event) => setRules((current) => ({ ...current, [task.id]: { ...rule, code: event.target.value } }))}
                                placeholder="项目产品编码"
                                className="h-10 text-control"
                              />
                            </FormField>
                            <fieldset className="min-w-0">
                              <legend className="text-supporting font-medium tracking-wide text-muted-foreground">本产品适用签署</legend>
                              <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-2">
                                {signatureRoles.map((role) => {
                                  const assigned = taskAssignments.some((item) => item.role === role)
                                  return (
                                    <div key={role} className="flex items-center gap-1.5">
                                      <Checkbox
                                        id={`delivery-role-${task.id}-${role}`}
                                        checked={rule.roles.includes(role)}
                                        disabled={!assigned}
                                        onCheckedChange={(value) => setRules((current) => ({ ...current, [task.id]: { ...rule, roles: value === true ? [...rule.roles, role] : rule.roles.filter((item) => item !== role) } }))}
                                      />
                                      <Label
                                        htmlFor={`delivery-role-${task.id}-${role}`}
                                        className={cn('text-control font-normal', assigned ? 'cursor-pointer' : 'cursor-not-allowed text-foreground')}
                                      >
                                        {role}{!assigned ? '（未配置任命）' : ''}
                                      </Label>
                                    </div>
                                  )
                                })}
                              </div>
                            </fieldset>
                          </div>
                        ) : null}
                      </article>
                    )
                  })}
                </div>
                </form>
              </DialogContent>
            </Dialog>
          ) : null}


            <div className="mb-4">
              <DeliverableWorkPackagesPanel
                projectId={projectId}
                stageId={stageId}
                actorId={actorId}
                disciplines={production.disciplines}
                people={people}
              />
            </div>

            <WorkspaceSplit className="min-h-0 xl:h-full">
              <SelectionList
                title="交付批次"
                count={`${visibleBatches.length} 项`}
                icon={<Layers />}
                ariaLabel="交付批次列表"
                scrollClassName="max-h-[660px] xl:max-h-none"
                empty={
                  visibleBatches.length ? undefined : (
                    <SelectionListEmpty
                      title={search.trim() ? '没有匹配的交付批次' : '当前阶段没有交付批次'}
                      detail="使用页头「编制交付清单」选择已完成任务，建立锁定成果版本的新批次。"
                    />
                  )
                }
              >
                {visibleBatches.map((batch) => (
                  <SelectionRow
                    key={batch.id}
                    selected={selectedBatch?.id === batch.id}
                    onClick={() => setParams((current) => {
                      const next = new URLSearchParams(current)
                      next.set('tab', tab)
                      next.set('batch', batch.id)
                      return next
                    }, { replace: true })}
                    title={
                      <>
                        第 <span className="tabular">{batch.batchNo}</span> 批 ·{' '}
                        <span className="tabular">{batch.items.length}</span> 件
                      </>
                    }
                    status={<Status value={batch.status} />}
                    meta={batch.items.map((item) => item.productName).join('、')}
                    footer={<span className="tabular">{formatTime(batch.updatedAt)}</span>}
                  />
                ))}
              </SelectionList>

              {selectedBatch ? (
                <Panel key={selectedBatch.id} className="app-detail-view min-w-0 xl:flex xl:min-h-0 xl:flex-col xl:overflow-hidden">
                <ScrollArea className="xl:min-h-0 xl:flex-1" contentClassName="space-y-4 p-4">
                  <header className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="text-detail-title font-semibold wrap-anywhere text-foreground">
                        第 <span className="tabular">{selectedBatch.batchNo}</span> 批成果清单
                      </h2>
                      <p className="mt-1 text-control leading-relaxed text-muted-foreground">
                        {selectedBatch.recipientUnit || '接收单位待填写'} · {selectedBatch.method} ·{' '}
                        {resubmittedFrom ? `补充自第 ${resubmittedFrom.batchNo} 批` : '独立交付批次'}
                      </p>
                    </div>
                    <Status value={selectedBatch.status} />
                  </header>

                  <div className="divide-y divide-border/80">
                    {selectedBatch.items.map((item) => (
                      <article key={item.id} className="space-y-2.5 py-4 first:pt-0">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <strong className="block text-control font-semibold text-foreground">{item.productName}</strong>
                            <span className="mt-0.5 block text-supporting text-muted-foreground">
                              {item.productCode || '产品编码待补'} · {item.productLevel} 级
                            </span>
                          </div>
                          <ToneBadge tone="neutral">
                            {production.taskSubmissions.find((submission) => submission.id === item.submissionId)?.versionNo ?? '成果版本缺失'}
                          </ToneBadge>
                        </div>
                        <div className="space-y-2">
                          <p className="text-control leading-relaxed text-foreground">
                            质量结论：<b className="font-semibold">{item.qualityResult}</b>
                            {item.qualityEvidence && ` · ${item.qualityEvidence.filename}`}
                          </p>
                          <p className="text-control leading-relaxed text-foreground">
                            适用签署：{item.signatureRequirements.length ? item.signatureRequirements.join('、') : '本批次未登记适用签署要求'}
                          </p>
                          <div className="space-y-2 rounded-xl bg-surface-secondary p-3">
                            {item.signatureRequirements.map((role) => {
                              const assigned = production.assignments.find((entry) => entry.taskId === item.taskId && entry.role === role && entry.confirmed)
                              const ownEvidence = item.signatureEvidence.find((entry) => entry.requirement === role)
                              const key = `${item.id}:${role}`
                              return (
                                <div key={role} className="flex flex-wrap items-center gap-2">
                                  <span className="min-w-0 flex-1">
                                    <strong className="block text-control font-medium text-foreground">{role}</strong>
                                    <small className="block text-supporting text-muted-foreground">
                                      {assigned ? people.find((person) => person.id === assigned.personId)?.name : '未配置任命'} · {ownEvidence?.file.filename ?? '证据缺失'}
                                    </small>
                                  </span>
                                  {assigned?.personId === actorId && !ownEvidence && selectedBatch.status === '草稿' ? (
                                    <form
                                      className="flex w-full items-center gap-2 sm:w-auto"
                                      onSubmit={(event) => {
                                        event.preventDefault()
                                        run(() => actions.addSignatureEvidence(selectedBatch.id, item.id, actorId, role, fileByKey[key] ?? ''), `${role}签署证据引用已留存。`)
                                      }}
                                    >
                                      <Input
                                        aria-label={`${role}签署证据文件名`}
                                        value={fileByKey[key] ?? ''}
                                        onChange={(event) => setFileByKey((current) => ({ ...current, [key]: event.target.value }))}
                                        placeholder="证据文件名 / 受控引用"
                                        className="h-8 text-control sm:w-[180px]"
                                      />
                                      <Button variant="outline" size="sm" className="h-8" type="submit">
                                        登记证据
                                      </Button>
                                    </form>
                                  ) : null}
                                </div>
                              )
                            })}
                          </div>

                          {isQualityReviewer && ['草稿', '退回补充'].includes(selectedBatch.status) ? (
                            <div className="grid gap-2 rounded-xl bg-surface-secondary p-3 sm:grid-cols-2 lg:grid-cols-[150px_minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-end">
                              <FormField label="质量核对结论">
                                <SelectControl
                                  label="产品质量核对结论"
                                  value={(qualityById[item.id]?.result ?? '质量通过')}
                                  onChange={(value) => setQualityById((current) => ({ ...current, [item.id]: { ...(current[item.id] ?? { evidence: '', note: '' }), result: value as '质量通过' | '不通过' } }))}
                                  options={['质量通过', '不通过'].map((value) => ({ value, label: value }))}
                                />
                              </FormField>
                              <FormField label="质量凭据引用" htmlFor={`delivery-quality-evidence-${item.id}`}>
                                <Input
                                  id={`delivery-quality-evidence-${item.id}`}
                                  value={qualityById[item.id]?.evidence ?? ''}
                                  onChange={(event) => setQualityById((current) => ({ ...current, [item.id]: { result: current[item.id]?.result ?? '质量通过', evidence: event.target.value, note: current[item.id]?.note ?? '' } }))}
                                  className="h-10 text-control"
                                />
                              </FormField>
                              <FormField label="核对意见" htmlFor={`delivery-quality-note-${item.id}`}>
                                <Input
                                  id={`delivery-quality-note-${item.id}`}
                                  value={qualityById[item.id]?.note ?? ''}
                                  onChange={(event) => setQualityById((current) => ({ ...current, [item.id]: { result: current[item.id]?.result ?? '质量通过', evidence: current[item.id]?.evidence ?? '', note: event.target.value } }))}
                                  className="h-10 text-control"
                                />
                              </FormField>
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-10"
                                type="button"
                                onClick={() => run(() => actions.recordProductQuality(selectedBatch.id, item.id, actorId, qualityById[item.id]?.result ?? '质量通过', qualityById[item.id]?.evidence ?? '', qualityById[item.id]?.note ?? ''), '产品质量核对结果及凭据已记录。')}
                              >
                                保存质量核对
                              </Button>
                            </div>
                          ) : null}
                        </div>
                      </article>
                    ))}
                  </div>

                  {['草稿', '退回补充'].includes(selectedBatch.status) && isLead ? (
                    <section className="space-y-3 rounded-xl border border-border p-4">
                      <SectionHeading level={3} title="接收对象与正式提交" />
                      <div className="grid gap-3 sm:grid-cols-2">
                        <FormField label="接收单位" htmlFor="delivery-recipient-unit">
                          <Input
                            id="delivery-recipient-unit"
                            value={recipient.unit}
                            onChange={(event) => patchRecipient({ recipientUnit: event.target.value })}
                            className="h-10 text-control"
                          />
                        </FormField>
                        <FormField label="接收人员身份">
                          <SelectControl
                            label="交付接收人员"
                            value={recipient.userId}
                            onChange={(value) => patchRecipient({ recipientUserId: value })}
                            options={[{ value: '', label: '选择接收人员' }, ...people.map((person) => ({ value: person.id, label: `${person.name} · ${person.department}` }))]}
                          />
                        </FormField>
                        <FormField label="接收人称谓" htmlFor="delivery-recipient-person">
                          <Input
                            id="delivery-recipient-person"
                            value={recipient.person}
                            onChange={(event) => patchRecipient({ recipientPerson: event.target.value })}
                            placeholder="收件岗位 / 联系人"
                            className="h-10 text-control"
                          />
                        </FormField>
                        <FormField label="交接方式">
                          <SelectControl
                            label="交付方式"
                            value={recipient.method}
                            onChange={(value) => patchRecipient({ method: value as DeliveryBatch['method'] })}
                            options={['电子', '纸质', '现场交接'].map((value) => ({ value, label: value }))}
                          />
                        </FormField>
                      </div>
                      <div className="flex flex-wrap justify-end gap-2">
                        <Button
                          variant="outline"
                          type="button"
                          onClick={() => { if (run(() => actions.setDeliveryRecipient(selectedBatch.id, actorId, { unit: recipient.unit, userId: recipient.userId, person: recipient.person, method: recipient.method }), '接收对象已保存。')) clearRecipientDraft(selectedBatch.id) }}
                        >
                          保存接收对象
                        </Button>
                        <Button
                          type="button"
                          onClick={() => { if (run(() => actions.submitDelivery(selectedBatch.id, actorId, { unit: recipient.unit, userId: recipient.userId, person: recipient.person, method: recipient.method }), '正式交接已提交指定接收人；归档状态仍独立。')) clearRecipientDraft(selectedBatch.id) }}
                        >
                          <Send size={14} aria-hidden="true" />
                          提交正式交接
                        </Button>
                      </div>
                    </section>
                  ) : null}

                  {selectedBatch.status === '待接收' && selectedBatch.recipientUserId === actorId ? (
                    <section className="space-y-3 rounded-xl border border-border p-4">
                      <SectionHeading level={3} title="客户接收凭证" />
                      <div className="grid gap-3 sm:grid-cols-2">
                        <FormField label="实际接收日期" htmlFor="delivery-receipt-date">
                          <DatePicker
                            id="delivery-receipt-date"
                            value={receipt.receiptDate}
                            onChange={(nextDate) => patchReceipt(selectedBatch.id, { receiptDate: nextDate })}
                            className="h-10 text-control"
                          />
                        </FormField>
                        <FormField label="回执文件 / 编号" htmlFor="delivery-receipt-evidence">
                          <Input
                            id="delivery-receipt-evidence"
                            value={receipt.evidenceName}
                            onChange={(event) => patchReceipt(selectedBatch.id, { evidenceName: event.target.value })}
                            className="h-10 text-control"
                          />
                        </FormField>
                        <FormField label="接收意见 / 退回缺项" htmlFor="delivery-receipt-note" className="sm:col-span-2">
                          <Textarea
                            id="delivery-receipt-note"
                            rows={2}
                            value={receipt.note}
                            onChange={(event) => patchReceipt(selectedBatch.id, { note: event.target.value })}
                            className="min-h-16 text-control"
                          />
                        </FormField>
                      </div>
                      <div className="flex flex-wrap justify-end gap-2">
                        <Button variant="outline" type="button" onClick={() => finishAssignedWork(() => actions.processDeliveryReceipt(selectedBatch.id, actorId, '退回', receipt), '交付批次已退回补充；原批次和意见保留。')}>
                          退回补充
                        </Button>
                        <Button type="button" onClick={() => finishAssignedWork(() => actions.processDeliveryReceipt(selectedBatch.id, actorId, '接收', receipt), '实际接收凭据已登记。')}>
                          <Check size={14} aria-hidden="true" />
                          确认接收
                        </Button>
                      </div>
                    </section>
                  ) : null}

                  {selectedBatch.status === '已交付' ? (
                    <section className="space-y-3 border-t border-border/80 pt-4">
                      <SectionHeading level={3} title="客户回执" />
                      <p className="text-control leading-relaxed text-foreground">
                        {selectedBatch.recipientUnit} · {selectedBatch.recipientPerson} · <span className="tabular">{selectedBatch.receiptDate}</span>
                      </p>
                      <small className="block text-supporting leading-relaxed text-muted-foreground">
                        {selectedBatch.receipt?.filename} · 实际客户接收已记录；尚不代表完成档案归档。
                      </small>
                      {isLead && !archives.some((archive) => archive.deliveryBatchId === selectedBatch.id && archive.status !== '补充中') ? (
                        <div className="flex flex-wrap items-end gap-2">
                          <FormField label="档案接收人员">
                            <SelectControl
                              label="档案接收岗"
                              value={archiveReceiver}
                              onChange={setArchiveReceiver}
                              options={people.map((person) => ({ value: person.id, label: `${person.name} · ${person.department}` }))}
                            />
                          </FormField>
                          <Button type="button" onClick={() => run(() => actions.createArchiveTransfer(selectedBatch.id, actorId, archiveReceiver), '已建立独立归档移交，等待档案接收岗登记正式档号。')}>
                            <Archive size={14} aria-hidden="true" />
                            提交档案移交
                          </Button>
                        </div>
                      ) : null}
                    </section>
                  ) : null}

                  {selectedBatch.status === '退回补充' && isLead ? (
                    <section className="space-y-3 border-t border-border/80 pt-4">
                      <SectionHeading level={3} title="退回意见" />
                      <p className="text-control leading-relaxed text-foreground">{selectedBatch.returnNote}</p>
                      <div className="flex justify-start">
                        <Button
                          variant="outline"
                          type="button"
                          onClick={() => run(() => { const next = actions.createDeliveryResubmission(selectedBatch.id, actorId); setParams({ tab: 'delivery', batch: next.id }) }, '已建立新补充批次；原批次及回执保留。')}
                        >
                          <RotateCcw size={14} aria-hidden="true" />
                          另建补充批次
                        </Button>
                      </div>
                    </section>
                  ) : null}

                  <section className="space-y-2.5 border-t border-border/80 pt-4">
                    <SectionHeading level={3} title="交付批次留痕" />
                    <div className="space-y-2.5 rounded-xl bg-surface-secondary p-3.5">
                      {selectedBatch.events.map((event) => (
                        <article key={event.id}>
                          <strong className="block text-control font-medium text-foreground">{event.action}</strong>
                          <p className="mt-0.5 text-supporting leading-relaxed text-muted-foreground">{event.detail}</p>
                          <small className="mt-0.5 block text-supporting text-muted-foreground">
                            {people.find((person) => person.id === event.actorId)?.name} · {formatTime(event.createdAt)}
                          </small>
                        </article>
                      ))}
                    </div>
                  </section>
                </ScrollArea>
                </Panel>
              ) : (
                <Panel as="div" className="flex min-h-0 flex-col overflow-hidden">
                  <DetailPlaceholder
                    icon={<Layers size={22} strokeWidth={1.5} aria-hidden="true" />}
                    title="选择交付批次"
                    detail="从左侧选择已有批次，或使用页头「编制交付清单」建立锁定成果版本的新批次。"
                    items={[
                      {
                        icon: <Archive size={15} aria-hidden="true" />,
                        title: '批次成果',
                        detail: '查看本批次锁定的成果版本和签署岗位。',
                      },
                      {
                        icon: <ShieldCheck size={15} aria-hidden="true" />,
                        title: '质量与签署',
                        detail: '核对质量结论、签署规则和提交留痕。',
                      },
                      {
                        icon: <Send size={15} aria-hidden="true" />,
                        title: '接收与回执',
                        detail: '完成正式提交后跟踪客户接收和回执。',
                      },
                    ]}
                  />
                </Panel>
              )}
            </WorkspaceSplit>

        </ScrollableTabsContent>

        <ScrollableTabsContent value="archive" aria-label="档案移交" tabIndex={0} className="m-0 min-h-0 flex-1 focus-visible:outline-none">
          <Panel className="overflow-hidden">
            <div className="border-b border-border p-4">
              <SectionHeading
                title="档案接收"
                description="只移交已取得客户实际回执的交付批次；档案接收是独立确认。"
                actions={<ToneBadge tone="neutral">{archives.filter((item) => item.status === '已归档').length} 已归档</ToneBadge>}
              />
            </div>
            <div className="divide-y divide-border">
              {archives.map((archive) => (
                <article key={archive.id} className="space-y-2 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <strong className="block text-control font-semibold text-foreground">
                        {batches.find((batch) => batch.id === archive.deliveryBatchId)?.items.map((item) => item.productName).join('、') ?? archive.deliveryBatchId}
                      </strong>
                      <span className="mt-0.5 block text-supporting text-muted-foreground">
                        移交 {formatTime(archive.createdAt)} · 接收岗 {people.find((person) => person.id === archive.receiverId)?.name}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Status value={archive.status} />
                      {focusedArchiveId === archive.id ? <ToneBadge tone="brand">当前待办</ToneBadge> : null}
                    </div>
                  </div>
                  {archive.status === '已归档' ? (
                    <p className="text-control leading-relaxed text-foreground">
                      正式档号：<b className="font-semibold">{archive.archiveNo}</b> · {archive.evidence?.filename} ·{' '}
                      {archive.receivedAt ? formatTime(archive.receivedAt) : ''}
                    </p>
                  ) : (
                    <p className="text-control leading-relaxed text-muted-foreground">
                      {archive.note || '等待档案接收岗确认正式档号和回执。'}
                    </p>
                  )}
                  {archive.receiverId === actorId && ['待档案接收', '补充中'].includes(archive.status) ? (
                    <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-3">
                      <div className="grid gap-2 sm:grid-cols-3">
                        <FormField label="档号" htmlFor={`archive-no-${archive.id}`}>
                          <Input
                            id={`archive-no-${archive.id}`}
                            value={archiveInputs[archive.id]?.archiveNo ?? ''}
                            onChange={(event) => patchArchive(archive.id, { archiveNo: event.target.value })}
                            className="h-10 text-control"
                          />
                        </FormField>
                        <FormField label="档案接收回执" htmlFor={`archive-evidence-${archive.id}`}>
                          <Input
                            id={`archive-evidence-${archive.id}`}
                            value={archiveInputs[archive.id]?.evidenceName ?? ''}
                            onChange={(event) => patchArchive(archive.id, { evidenceName: event.target.value })}
                            className="h-10 text-control"
                          />
                        </FormField>
                        <FormField label="核对意见 / 缺项说明" htmlFor={`archive-note-${archive.id}`}>
                          <Input
                            id={`archive-note-${archive.id}`}
                            value={archiveInputs[archive.id]?.note ?? ''}
                            onChange={(event) => patchArchive(archive.id, { note: event.target.value })}
                            className="h-10 text-control"
                          />
                        </FormField>
                      </div>
                      <div className="flex flex-wrap justify-end gap-2">
                        <Button variant="outline" type="button" onClick={() => finishAssignedWork(() => actions.processArchive(archive.id, actorId, '补充', archiveInputs[archive.id] ?? emptyArchive), '档案记录已退回补充。')}>
                          退回补充
                        </Button>
                        <Button type="button" onClick={() => finishAssignedWork(() => actions.processArchive(archive.id, actorId, '接收', archiveInputs[archive.id] ?? emptyArchive), '档案岗已确认正式档号及接收凭据。')}>
                          确认已归档
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </article>
              ))}
              {!archives.length ? (
                <div className="p-4">
                  <Empty title="还没有归档移交" detail="先在成果交付页确认客户实际接收，再单独提交档案移交。" />
                </div>
              ) : null}
            </div>
          </Panel>
        </ScrollableTabsContent>

        <ScrollableTabsContent value="closing" aria-label="收尾与关闭" tabIndex={0} className="m-0 min-h-0 flex-1 focus-visible:outline-none">
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
            <Panel className="overflow-hidden">
              <div className="border-b border-border p-4">
                <SectionHeading
                  title="关闭条件检查"
                  actions={<ToneBadge tone={readiness.length ? 'danger' : 'success'}>{readiness.length} 项阻断</ToneBadge>}
                />
              </div>
              <div className="space-y-3 p-4">
                <SegmentedControl
                  label="关闭范围"
                  value={scope}
                  onChange={setScope}
                  options={[
                    ['阶段', '当前阶段', Layers],
                    ['工程', '整个工程', Building2],
                  ]}
                  layoutId="closeout-scope-indicator"
                />
                {scope === '阶段' && stage.status === '已关闭' ? (
                  <p className="rounded-lg border border-warning/20 bg-warning-soft px-3 py-2 text-supporting leading-relaxed text-warning">
                    本阶段当前已关闭；需更改冻结业务时，在关闭记录中提出指定范围的重开申请。
                  </p>
                ) : null}
                {readiness.map((check) => (
                  <div key={check.id} className="flex items-start gap-2.5 rounded-lg border border-danger/20 bg-danger-soft/40 p-2.5">
                    <span className="grid size-7 shrink-0 place-items-center rounded-md bg-danger-soft text-danger">
                      <ShieldCheck size={15} aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <strong className="block text-control font-medium text-foreground">{check.title}</strong>
                      <small className="mt-0.5 block text-supporting leading-relaxed text-muted-foreground">{check.basis}</small>
                    </div>
                    <ToneBadge tone="danger">阻断</ToneBadge>
                  </div>
                ))}
                {!readiness.length ? (
                  <p className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-supporting leading-relaxed text-muted-foreground">
                    当前源业务未发现阻断项。未完尾款、保证金等需作为非阻断遗留登记责任人和期限。
                  </p>
                ) : null}

                {isLead ? (
                  <form onSubmit={(event) => { event.preventDefault(); setFollowups((current) => [...current, { title: '', ownerId: '', dueDate: '', evidence: '' }]) }}>
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-border px-3 py-2">
                      <div className="min-w-0">
                        <h3 className="text-control font-semibold text-foreground">非阻断跟踪项</h3>
                        <p className="mt-0.5 text-supporting leading-relaxed text-muted-foreground">
                          尾款和保证金默认不阻断关闭；仅按合同明确要求由配置列为阻断。
                        </p>
                      </div>
                      <Button variant="outline" size="sm" className="h-8" type="submit">
                        <Plus size={13} aria-hidden="true" />
                        添加遗留事项
                      </Button>
                    </div>
                  </form>
                ) : null}

                {followups.map((item, index) => (
                  <div key={index} className="grid gap-2 rounded-lg border border-border p-2.5 sm:grid-cols-3">
                    <FormField label="事项" htmlFor={`closeout-followup-title-${index}`}>
                      <Input
                        id={`closeout-followup-title-${index}`}
                        value={item.title}
                        onChange={(event) => setFollowups((current) => current.map((row, i) => i === index ? { ...row, title: event.target.value } : row))}
                        className="h-10 text-control"
                      />
                    </FormField>
                    <FormField label="责任人">
                      <SelectControl
                        label={`遗留项责任人 ${index + 1}`}
                        value={item.ownerId}
                        onChange={(value) => setFollowups((current) => current.map((row, i) => i === index ? { ...row, ownerId: value } : row))}
                        options={[{ value: '', label: '指定责任人' }, ...people.map((person) => ({ value: person.id, label: person.name }))]}
                      />
                    </FormField>
                    <FormField label="跟踪期限" htmlFor={`closeout-followup-due-${index}`}>
                      <DatePicker
                        id={`closeout-followup-due-${index}`}
                        value={item.dueDate}
                        onChange={(nextDate) => setFollowups((current) => current.map((row, i) => i === index ? { ...row, dueDate: nextDate } : row))}
                        className="h-10 text-control"
                      />
                    </FormField>
                  </div>
                ))}

                <FormField label="关闭申请说明" htmlFor="closeout-close-reason">
                  <Textarea
                    id="closeout-close-reason"
                    rows={2}
                    value={closeReason}
                    onChange={(event) => setCloseReason(event.target.value)}
                    className="min-h-16 text-control"
                  />
                </FormField>
                <div className="flex justify-end">
                  <Button
                    type="button"
                    disabled={!isLead || readiness.length > 0}
                    onClick={() => {
                      if (run(() => actions.requestClose(actorId, { projectId, scope, stageId: scope === '阶段' ? stageId : undefined, checks: [...readiness, ...followups.map((item, index): CloseoutCheck => ({ id: `followup-${index}`, title: item.title, ownerId: item.ownerId, dueDate: item.dueDate, evidence: item.evidence, blocking: false, status: '跟踪中', basis: '关闭后继续跟踪' }))], reason: closeReason }), '关闭申请已提交配置审批人；当前业务尚未冻结。')) {
                        setCloseReason('')
                        setFollowups([])
                      }
                    }}
                  >
                    提交关闭审批
                  </Button>
                </div>
              </div>
            </Panel>

            <Panel className="overflow-hidden">
              <div className="border-b border-border p-4">
                <SectionHeading
                  title="关闭与重开记录"
                  actions={<ToneBadge tone="neutral">{closeouts.length} 条</ToneBadge>}
                />
              </div>
              <div className="divide-y divide-border">
                {closeouts.map((record) => (
                  <article key={record.id} className="space-y-2.5 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <strong className="block text-control font-semibold text-foreground">
                          {record.scope === '工程' ? '整个工程' : production.stages.find((item) => item.id === record.stageId)?.name}
                        </strong>
                        <small className="mt-0.5 block text-supporting text-muted-foreground">
                          {formatTime(record.updatedAt)} · 审批人 {people.find((person) => person.id === record.approverId)?.name}
                        </small>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Status value={record.status} />
                        {focusedCloseoutId === record.id ? <ToneBadge tone="brand">当前待办</ToneBadge> : null}
                      </div>
                    </div>
                    <p className="text-control leading-relaxed text-foreground">{record.requestReason || record.reopenScope}</p>
                    {record.decisionNote ? (
                      <small className="block text-supporting leading-relaxed text-muted-foreground">最近意见：{record.decisionNote}</small>
                    ) : null}

                    {record.status === '关闭待审批' && record.approverId === actorId ? (
                      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/30 p-2">
                        <Input
                          aria-label="关闭审批意见"
                          value={fileByKey[`close:${record.id}`] ?? ''}
                          onChange={(event) => setFileByKey((current) => ({ ...current, [`close:${record.id}`]: event.target.value }))}
                          placeholder="关闭审批意见"
                          className="h-9 min-w-[160px] flex-1 text-control"
                        />
                        <Button variant="outline" size="sm" className="h-9" type="button" onClick={() => run(() => actions.decideClose(record.id, actorId, '退回', fileByKey[`close:${record.id}`] ?? ''), '关闭申请已退回补充。')}>
                          退回
                        </Button>
                        <Button
                          size="sm"
                          className="h-9"
                          type="button"
                          onClick={() => {
                            void confirm({
                              title: `确认批准关闭${record.scope === '工程' ? '整个工程' : '当前阶段'}？`,
                              description: '批准关闭后将冻结该范围内所有任务、工时与协同业务修改，后续需重新审批方可恢复。',
                              confirmLabel: '批准关闭',
                              tone: 'danger',
                            }).then((ok) => {
                              if (!ok) return
                              if (run(() => actions.decideClose(record.id, actorId, '同意', fileByKey[`close:${record.id}`] ?? ''), '审批通过；指定范围已冻结。')) {
                                setFileByKey((current) => ({ ...current, [`close:${record.id}`]: '' }))
                              }
                            })
                          }}
                        >
                          批准关闭
                        </Button>
                      </div>
                    ) : null}

                    {record.status === '重开待审批' && record.approverId === actorId ? (
                      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/30 p-2">
                        <Input
                          aria-label="重开审批意见"
                          value={fileByKey[`reopen:${record.id}`] ?? ''}
                          onChange={(event) => setFileByKey((current) => ({ ...current, [`reopen:${record.id}`]: event.target.value }))}
                          placeholder="重开审批意见"
                          className="h-9 min-w-[160px] flex-1 text-control"
                        />
                        <Button variant="outline" size="sm" className="h-9" type="button" onClick={() => run(() => actions.decideReopen(record.id, actorId, '退回', fileByKey[`reopen:${record.id}`] ?? ''), '重开申请已驳回；范围继续保持关闭。')}>
                          驳回
                        </Button>
                        <Button size="sm" className="h-9" type="button" onClick={() => run(() => actions.decideReopen(record.id, actorId, '同意', fileByKey[`reopen:${record.id}`] ?? ''), '重开申请获批；指定范围已恢复办理。')}>
                          批准重开
                        </Button>
                      </div>
                    ) : null}

                    {record.status === '已关闭' && isLead ? (
                      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/30 p-2">
                        <Input
                          aria-label="重开原因"
                          value={reopen.reason}
                          onChange={(event) => setReopen((current) => ({ ...current, reason: event.target.value }))}
                          placeholder="申请重开的原因"
                          className="h-9 min-w-[140px] flex-1 text-control"
                        />
                        <Input
                          aria-label="重开范围"
                          value={reopen.scope}
                          onChange={(event) => setReopen((current) => ({ ...current, scope: event.target.value }))}
                          placeholder="明确恢复的业务范围"
                          className="h-9 min-w-[140px] flex-1 text-control"
                        />
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-9"
                          type="button"
                          onClick={() => {
                            if (run(() => actions.requestReopen(record.id, actorId, reopen.reason, reopen.scope), '重开申请已提交配置审批人。')) {
                              setReopen({ reason: '', scope: '' })
                            }
                          }}
                        >
                          申请重开
                        </Button>
                      </div>
                    ) : null}

                    {record.checks.filter((check) => !check.blocking).map((check) => (
                      <FollowupItem
                        key={check.id}
                        check={check}
                        recordId={record.id}
                        actorId={actorId}
                        isLead={isLead ?? false}
                        people={people}
                        onUpdate={(status, evidence) => run(() => actions.updateFollowup(record.id, check.id, actorId, { status, evidence }), '非阻断遗留跟踪状态已更新。')}
                      />
                    ))}

                    <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-2.5">
                      {record.events.map((event) => (
                        <article key={event.id}>
                          <strong className="block text-control font-medium text-foreground">{event.action}</strong>
                          <p className="mt-0.5 text-supporting leading-relaxed text-muted-foreground">{event.detail}</p>
                          <small className="mt-0.5 block text-supporting text-muted-foreground">
                            {people.find((person) => person.id === event.actorId)?.name} · {formatTime(event.createdAt)}
                          </small>
                        </article>
                      ))}
                    </div>
                  </article>
                ))}
                {!closeouts.length ? (
                  <div className="p-4">
                    <Empty title="尚无关闭申请" detail="通过实时阻断检查后，可建立阶段或工程关闭申请。" />
                  </div>
                ) : null}
              </div>
            </Panel>
          </div>
        </ScrollableTabsContent>

        <ScrollableTabsContent value="visits" aria-label="回访" tabIndex={0} className="m-0 min-h-0 flex-1 focus-visible:outline-none">
          <Panel className="overflow-hidden">
            <div className="border-b border-border p-4">
              <SectionHeading title="回访计划与意见" />
            </div>
            <div className="space-y-4 p-4">
              {isLead ? (
                <form
                  className="space-y-3 rounded-xl border border-border bg-muted/30 p-3"
                  onSubmit={(event) => {
                    event.preventDefault()
                    if (run(() => actions.createVisit(actorId, { projectId, ...visitDraft }), '回访计划已保存。')) {
                      setVisitDraft({ plannedDate: '', ownerId: actorId, focus: '' })
                    }
                  }}
                >
                  <div className="grid gap-3 sm:grid-cols-2">
                    <FormField label="计划日期" htmlFor="visit-planned-date">
                      <DatePicker
                        id="visit-planned-date"
                        value={visitDraft.plannedDate}
                        onChange={(nextDate) => setVisitDraft((current) => ({ ...current, plannedDate: nextDate }))}
                        className="h-10 text-control"
                      />
                    </FormField>
                    <FormField label="责任人">
                      <SelectControl
                        label="回访责任人"
                        value={visitDraft.ownerId}
                        onChange={(value) => setVisitDraft((current) => ({ ...current, ownerId: value }))}
                        options={people.map((person) => ({ value: person.id, label: person.name }))}
                      />
                    </FormField>
                    <FormField label="回访重点" htmlFor="visit-focus" className="sm:col-span-2">
                      <Input
                        id="visit-focus"
                        value={visitDraft.focus}
                        onChange={(event) => setVisitDraft((current) => ({ ...current, focus: event.target.value }))}
                        className="h-10 text-control"
                      />
                    </FormField>
                  </div>
                  <div className="flex justify-end">
                    <Button type="submit">保存回访计划</Button>
                  </div>
                </form>
              ) : null}

              {visits.map((visit) => {
                const value = visitAction[visit.id] ?? { feedback: visit.feedback, disciplineId: visit.assignedDisciplineId ?? '', assigneeId: visit.assignedPersonId ?? '', response: '', confirmation: '' }
                return (
                  <article key={visit.id} className="space-y-3 rounded-xl border border-border p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <strong className="block text-control font-semibold text-foreground">
                          <span className="tabular">{visit.plannedDate}</span> · {visit.focus}
                        </strong>
                        <small className="mt-0.5 block text-supporting text-muted-foreground">
                          责任人 {people.find((person) => person.id === visit.ownerId)?.name}
                        </small>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Status value={visit.status} />
                        {focusedVisitId === visit.id ? <ToneBadge tone="brand">当前待办</ToneBadge> : null}
                      </div>
                    </div>

                    {isLead && ['计划中', '处理中'].includes(visit.status) ? (
                      <div className="grid gap-3 rounded-lg border border-border bg-muted/30 p-3 sm:grid-cols-2">
                        <FormField label="顾客意见" className="sm:col-span-2" htmlFor={`visit-feedback-${visit.id}`}>
                          <Textarea
                            id={`visit-feedback-${visit.id}`}
                            rows={2}
                            value={value.feedback}
                            onChange={(event) => setVisitAction((current) => ({ ...current, [visit.id]: { ...value, feedback: event.target.value } }))}
                            className="min-h-16 text-control"
                          />
                        </FormField>
                        <FormField label="责任专业">
                          <SelectControl
                            label="回访责任专业"
                            value={value.disciplineId}
                            onChange={(next) => setVisitAction((current) => ({ ...current, [visit.id]: { ...value, disciplineId: next, assigneeId: '' } }))}
                            options={[
                              { value: '', label: '选择专业' },
                              ...disciplines
                                .filter((discipline) => production.teamAppointments.some((item) => item.projectId === projectId && item.disciplineId === discipline.id && item.active))
                                .map((discipline) => ({ value: discipline.id, label: discipline.name })),
                            ]}
                          />
                        </FormField>
                        <FormField label="处理责任人">
                          <SelectControl
                            label="回访处理人"
                            value={value.assigneeId}
                            onChange={(next) => setVisitAction((current) => ({ ...current, [visit.id]: { ...value, assigneeId: next } }))}
                            options={[
                              { value: '', label: '选择任命人员' },
                              ...production.teamAppointments
                                .filter((item) => item.projectId === projectId && item.disciplineId === value.disciplineId && item.active)
                                .map((item) => ({ value: item.personId, label: people.find((person) => person.id === item.personId)?.name ?? '未知人员' })),
                            ]}
                          />
                        </FormField>
                        {!['已销项', '待反馈确认'].includes(visit.status) ? (
                          <div className="flex justify-end sm:col-span-2">
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-9"
                              type="button"
                              onClick={() => run(() => actions.registerVisitFeedback(visit.id, actorId, { feedback: value.feedback, disciplineId: value.disciplineId, assigneeId: value.assigneeId }), '顾客意见已分派到责任专业。')}
                            >
                              保存意见并分派
                            </Button>
                          </div>
                        ) : null}
                      </div>
                    ) : null}

                    {visit.status === '处理中' && visit.assignedPersonId === actorId ? (
                      <FormField label="专业处理方案" className="rounded-lg border border-border bg-muted/30 p-3" htmlFor={`visit-response-${visit.id}`}>
                        <Textarea
                          id={`visit-response-${visit.id}`}
                          rows={2}
                          value={value.response}
                          onChange={(event) => setVisitAction((current) => ({ ...current, [visit.id]: { ...value, response: event.target.value } }))}
                          className="min-h-16 text-control"
                        />
                        <div className="flex justify-end">
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-9"
                            type="button"
                            onClick={() => run(() => actions.respondVisit(visit.id, actorId, value.response), '处理方案已提交设总确认。')}
                          >
                            提交处理方案
                          </Button>
                        </div>
                      </FormField>
                    ) : null}

                    {visit.status === '待反馈确认' && isLead ? (
                      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/30 p-2">
                        <Input
                          aria-label="反馈确认意见"
                          value={value.confirmation}
                          onChange={(event) => setVisitAction((current) => ({ ...current, [visit.id]: { ...value, confirmation: event.target.value } }))}
                          placeholder="记录反馈确认意见"
                          className="h-9 min-w-[180px] flex-1 text-control"
                        />
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-9"
                          type="button"
                          onClick={() => run(() => actions.confirmVisit(visit.id, actorId, '退回处理中', value.confirmation), '顾客意见已退回责任专业继续处理。')}
                        >
                          退回
                        </Button>
                        <Button
                          size="sm"
                          className="h-9"
                          type="button"
                          onClick={() => run(() => actions.confirmVisit(visit.id, actorId, '已销项', value.confirmation), '回访意见已确认销项。')}
                        >
                          确认销项
                        </Button>
                      </div>
                    ) : null}

                    {visit.feedback ? (
                      <p className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-supporting leading-relaxed text-muted-foreground">
                        顾客意见：{visit.feedback}
                        {visit.response ? ` · 处理方案：${visit.response}` : ''}
                        {visit.confirmation ? ` · 确认：${visit.confirmation}` : ''}
                      </p>
                    ) : null}
                  </article>
                )
              })}

              {!visits.length ? (
                <Empty title="没有回访计划" detail="按合同或服务安排建立回访计划，范围不默认强制。" />
              ) : null}
            </div>
          </Panel>
        </ScrollableTabsContent>

        <ScrollableTabsContent value="evaluation" aria-label="后评价" tabIndex={0} className="m-0 min-h-0 flex-1 focus-visible:outline-none">
          <Panel className="overflow-hidden">
            <div className="border-b border-border p-4">
              <SectionHeading title="项目后评价" />
            </div>
            <div className="space-y-4 p-4">
              {isLead ? (
                <form
                  className="space-y-3 rounded-xl border border-border bg-muted/30 p-3"
                  onSubmit={(event) => {
                    event.preventDefault()
                    const defaultReviewerId =
                      activeConfig?.approvalRoutes.find((item) => item.process === '后评价审议')?.approverIds[0] ?? ''
                    const effectiveReviewerId = evaluationDraft.reviewerId || defaultReviewerId
                    if (run(() => {
                      const report = actions.saveEvaluation(actorId, {
                        projectId,
                        ...evaluationDraft,
                        reviewerId: effectiveReviewerId,
                      })
                      actions.submitEvaluation(report.id, actorId)
                    }, '后评价报告已提交配置审议人。')) {
                      setEvaluationDraft({ reportName: '', conclusion: '', knowledgeRef: '', evidenceName: '', reviewerId: '' })
                    }
                  }}
                >
                  <div className="grid gap-3 sm:grid-cols-2">
                    <FormField label="报告名称" htmlFor="evaluation-report-name">
                      <Input
                        id="evaluation-report-name"
                        value={evaluationDraft.reportName}
                        onChange={(event) => setEvaluationDraft((current) => ({ ...current, reportName: event.target.value }))}
                        className="h-10 text-control"
                      />
                    </FormField>
                    <FormField label="审议人">
                      <SelectControl
                        label="后评价审议人"
                        value={evaluationDraft.reviewerId || activeConfig?.approvalRoutes.find((item) => item.process === '后评价审议')?.approverIds[0] || ''}
                        onChange={(value) => setEvaluationDraft((current) => ({ ...current, reviewerId: value }))}
                        options={(activeConfig?.approvalRoutes.find((item) => item.process === '后评价审议')?.approverIds ?? []).map((id) => ({ value: id, label: people.find((person) => person.id === id)?.name ?? id }))}
                      />
                    </FormField>
                    <FormField label="评价结论" htmlFor="evaluation-conclusion" className="sm:col-span-2">
                      <Textarea
                        id="evaluation-conclusion"
                        rows={3}
                        value={evaluationDraft.conclusion}
                        onChange={(event) => setEvaluationDraft((current) => ({ ...current, conclusion: event.target.value }))}
                        className="min-h-20 text-control"
                      />
                    </FormField>
                    <FormField label="报告文件引用" htmlFor="evaluation-evidence">
                      <Input
                        id="evaluation-evidence"
                        value={evaluationDraft.evidenceName}
                        onChange={(event) => setEvaluationDraft((current) => ({ ...current, evidenceName: event.target.value }))}
                        className="h-10 text-control"
                      />
                    </FormField>
                    <FormField label="知识系统引用（可选）" htmlFor="evaluation-knowledge">
                      <Input
                        id="evaluation-knowledge"
                        value={evaluationDraft.knowledgeRef}
                        onChange={(event) => setEvaluationDraft((current) => ({ ...current, knowledgeRef: event.target.value }))}
                        className="h-10 text-control"
                      />
                    </FormField>
                  </div>
                  <div className="flex justify-end">
                    <Button type="submit">提交后评价审议</Button>
                  </div>
                </form>
              ) : null}

              {evaluations.map((report) => (
                <article key={report.id} className="space-y-2 rounded-xl border border-border p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <strong className="block text-control font-semibold text-foreground">{report.reportName}</strong>
                      <small className="mt-0.5 block text-supporting text-muted-foreground">
                        {people.find((person) => person.id === report.authorId)?.name} · 审议人 {people.find((person) => person.id === report.reviewerId)?.name}
                      </small>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Status value={report.status} />
                      {focusedEvaluationId === report.id ? <ToneBadge tone="brand">当前待办</ToneBadge> : null}
                    </div>
                  </div>
                  <p className="text-control leading-relaxed text-foreground">
                    {report.conclusion || '报告结论待编制'} · {report.evidenceName || '报告引用待补'}
                  </p>
                  {report.reviewNote ? (
                    <small className="block text-supporting leading-relaxed text-muted-foreground">审议意见：{report.reviewNote}</small>
                  ) : null}
                  {report.status === '待审议' && report.reviewerId === actorId ? (
                    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/30 p-2">
                      <Input
                        aria-label="后评价审议意见"
                        value={fileByKey[`evaluation:${report.id}`] ?? ''}
                        onChange={(event) => setFileByKey((current) => ({ ...current, [`evaluation:${report.id}`]: event.target.value }))}
                        placeholder="审议意见"
                        className="h-9 min-w-[160px] flex-1 text-control"
                      />
                      <Button variant="outline" size="sm" className="h-9" type="button" onClick={() => run(() => actions.reviewEvaluation(report.id, actorId, '退回', fileByKey[`evaluation:${report.id}`] ?? ''), '后评价报告已退回修订。')}>
                        退回
                      </Button>
                      <Button size="sm" className="h-9" type="button" onClick={() => run(() => actions.reviewEvaluation(report.id, actorId, '通过', fileByKey[`evaluation:${report.id}`] ?? ''), '后评价审议完成。')}>
                        确认报告
                      </Button>
                    </div>
                  ) : null}
                </article>
              ))}

              {!evaluations.length ? (
                <Empty title="尚无后评价报告" detail="后评价按项目合同或服务安排执行，不作为所有项目关闭的必经条件。" />
              ) : null}
            </div>
          </Panel>
        </ScrollableTabsContent>
      </Tabs>

    </PageLayout>
  )
}

function FollowupItem({ check, recordId, actorId, isLead, people, onUpdate }: { check: CloseoutCheck; recordId: string; actorId: string; isLead: boolean; people: Array<{ id: string; name: string }>; onUpdate: (status: CloseoutCheck['status'], evidence: string) => void }) {
  const [status, setStatus] = useState(check.status)
  const [evidence, setEvidence] = useState(check.evidence)
  const [show, setShow] = useState(false)
  return (
    <div className="rounded-lg border border-border p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <strong className="block text-control font-medium text-foreground">{check.title}</strong>
          <small className="mt-0.5 block text-supporting text-muted-foreground">
            {people.find((person) => person.id === check.ownerId)?.name ?? '未指派'} · 截止 {check.dueDate} · {check.status}
          </small>
        </div>
        {check.ownerId === actorId || isLead ? (
          <Button variant="ghost" size="sm" className="h-8 px-2 text-control" type="button" onClick={() => setShow((value) => !value)}>
            更新跟踪
          </Button>
        ) : null}
      </div>
      {show ? (
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <FormField label="跟踪状态">
            <SelectControl
              label={`跟踪状态 ${recordId}`}
              value={status}
              onChange={(value) => setStatus(value as CloseoutCheck['status'])}
              options={['跟踪中', '已完成'].map((value) => ({ value, label: value }))}
              size="compact"
            />
          </FormField>
          <Input
            aria-label="处理凭据 / 结果"
            value={evidence}
            onChange={(event) => setEvidence(event.target.value)}
            placeholder="处理凭据 / 结果"
            className="h-10 min-w-[160px] flex-1 text-control"
          />
          <Button variant="outline" size="sm" className="h-10" type="button" onClick={() => onUpdate(status, evidence)}>
            保存
          </Button>
        </div>
      ) : null}
    </div>
  )
}
