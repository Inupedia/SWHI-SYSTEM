import { useState, type FormEvent, type RefObject } from 'react'
import {
  ArrowRight,
  Check,
  ClipboardCheck,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
} from '@swhi/system-ui/icons'
import { FormField } from '@swhi/system-ui/patterns/form'
import {
  Empty,
  Panel,
  SectionHeading,
  SelectControl,
  Status,
  ToneBadge,
} from '@swhi/system-ui/patterns/patterns'
import { Button } from '@swhi/system-ui/ui/button'
import { DatePicker } from '@swhi/system-ui/ui/date-picker'
import { Input } from '@swhi/system-ui/ui/input'
import { Textarea } from '@swhi/system-ui/ui/textarea'
import { dateText } from '@/app/utils'
import type { PlanningData } from '@/services/planning'
import type { PlanChangeInput, PlanChangeItemInput } from '@/services/progress'
import type { Discipline, Person, PlanChange, PlanNode, PlanVersion } from '@/types/domain'
import { defaultOpinion, disciplineName, inputFromNode } from './shared'

function StepIndex({ value }: { value: number }) {
  return (
    <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent text-supporting font-semibold text-accent-foreground">
      {value}
    </span>
  )
}

export interface ProgressChangeTabProps {
  projectId: string
  stageId: string
  actorId: string
  lead: boolean
  busy: boolean
  publishedPlan: PlanVersion | null
  planningData: PlanningData
  disciplines: Discipline[]
  packages: PlanNode[]
  nodeById: Map<string, PlanNode>
  personById: Map<string, Person>
  openChange?: PlanChange
  selectedChange?: PlanChange
  selectedChangeRef: RefObject<HTMLDivElement | null>
  changeReason: string | null
  setChangeReason: (value: string | null) => void
  changeItems: PlanChangeItemInput[] | null
  setChangeItems: (value: PlanChangeItemInput[] | null) => void
  setSelectedChangeId: (id: string) => void
  runAction: (action: () => unknown, success: string) => boolean
  onCreatePlanChange: (projectId: string, stageId: string, actorId: string, input: PlanChangeInput) => PlanChange
  onRevisePlanChange: (changeId: string, actorId: string, input: PlanChangeInput, revision: number) => PlanChange
  onReviewChangeImpact: (changeId: string, disciplineId: string, actorId: string, opinion: string) => PlanChange
  onSubmitChangeForApproval: (changeId: string, actorId: string) => PlanChange
  onDecideChangeApproval: (
    changeId: string,
    actorId: string,
    decision: '同意' | '退回',
    opinion: string,
  ) => PlanChange
  onPublishChange: (changeId: string, actorId: string) => PlanVersion
}

export function ProgressChangeTab({
  projectId,
  stageId,
  actorId,
  lead,
  busy,
  publishedPlan,
  planningData,
  disciplines,
  packages,
  nodeById,
  personById,
  openChange,
  selectedChange,
  selectedChangeRef,
  changeReason,
  setChangeReason,
  changeItems,
  setChangeItems,
  setSelectedChangeId,
  runAction,
  onCreatePlanChange,
  onRevisePlanChange,
  onReviewChangeImpact,
  onSubmitChangeForApproval,
  onDecideChangeApproval,
  onPublishChange,
}: ProgressChangeTabProps) {
  const [changeOpinion, setChangeOpinion] = useState(defaultOpinion)
  const [approvalOpinion, setApprovalOpinion] = useState('同意，按专业影响核对意见执行。')

  const editingChange =
    selectedChange && ['变更核对中', '变更退回'].includes(selectedChange.status) ? selectedChange : null
  const canEditChange = !selectedChange || Boolean(editingChange) || selectedChange.status === '已发布'
  const changeReasonValue = changeReason ?? editingChange?.reason ?? ''
  const defaultChangeItems = packages[0] ? [inputFromNode(packages[0])] : []
  const changeItemsValue = changeItems ?? editingChange?.items.map((item) => ({ ...item })) ?? defaultChangeItems

  function submitChange(event: FormEvent) {
    event.preventDefault()
    const input = { reason: changeReasonValue, items: changeItemsValue }
    if (selectedChange && ['变更核对中', '变更退回'].includes(selectedChange.status)) {
      runAction(
        () => onRevisePlanChange(selectedChange.id, actorId, input, selectedChange.revision),
        '变更修订已保存，受影响专业需要重新核对。',
      )
      setSelectedChangeId(selectedChange.id)
    } else {
      runAction(() => {
        const created = onCreatePlanChange(projectId, stageId, actorId, input)
        setSelectedChangeId(created.id)
        return created
      }, '变更申请已建立；现行批准基线保持不变。')
    }
  }

  function addChangeItem() {
    const used = new Set(changeItemsValue.map((item) => item.nodeId))
    const next = packages.find((node) => !used.has(node.id))
    if (next) setChangeItems([...changeItemsValue, inputFromNode(next)])
  }

  function updateChangeItem(index: number, field: keyof PlanChangeItemInput, value: string) {
    setChangeItems(
      changeItemsValue.map((item, current) => {
        if (current !== index) return item
        if (field === 'nodeId') {
          const node = nodeById.get(value)
          return node
            ? {
                ...inputFromNode(node),
                impactScope: item.impactScope,
                deliverableImpact: item.deliverableImpact,
              }
            : item
        }
        return { ...item, [field]: value }
      }),
    )
  }

  return (
    <Panel className="overflow-hidden">
      <div className="border-b border-border p-4">
        <SectionHeading
          icon={ClipboardCheck}
          title="计划变更"
          description={publishedPlan?.versionNo}
          actions={openChange ? <Status value={openChange.status} /> : <ToneBadge tone="neutral">无待处理变更</ToneBadge>}
        />
      </div>
      <div className="grid xl:grid-cols-[minmax(0,1.35fr)_minmax(0,0.65fr)]">
        <div className="min-w-0 p-4">
          {lead ? (
            <form className="space-y-4" onSubmit={submitChange}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-body font-semibold text-foreground">
                    {selectedChange && ['变更退回', '变更核对中'].includes(selectedChange.status)
                      ? '修订变更申请'
                      : '提出计划变更'}
                  </h3>
                  <p className="mt-1 text-supporting leading-relaxed text-muted-foreground">
                    仅设总可发起。发布前当前基线仍为 {publishedPlan?.versionNo ?? '—'}。
                  </p>
                </div>
                {selectedChange ? <Status value={selectedChange.status} /> : null}
              </div>
              {selectedChange && !canEditChange ? (
                <p className="flex items-start gap-1.5 rounded-lg border border-border bg-muted/40 px-3 py-2 text-supporting leading-relaxed text-muted-foreground">
                  <ShieldCheck size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                  申请已进入审批或待发布状态，变更内容已锁定；待完成本次流程后再基于新基线申请。
                </p>
              ) : null}
              <fieldset className="grid min-w-0 gap-4" disabled={!canEditChange}>
                <FormField label="变更原因" required>
                  <Textarea
                    required
                    maxLength={5000}
                    value={changeReasonValue}
                    onChange={(event) => setChangeReason(event.target.value)}
                    placeholder="说明导致工期、里程碑或交付要求变化的依据。"
                    className="min-h-20 text-control"
                    aria-label="变更原因"
                  />
                </FormField>
                {changeItemsValue.map((item, index) => {
                  const oldNode = nodeById.get(item.nodeId)
                  return (
                    <fieldset
                      className="min-w-0 rounded-xl border border-border bg-muted/20 p-3"
                      key={`${item.nodeId}-${index}`}
                    >
                      <legend className="px-1 text-supporting font-medium text-muted-foreground">
                        影响节点 {index + 1}
                      </legend>
                      <div className="grid gap-3">
                        <FormField label="专业工作包" required>
                          <SelectControl
                            label={`变更节点 ${index + 1}`}
                            value={item.nodeId}
                            onChange={(value) => updateChangeItem(index, 'nodeId', value)}
                            options={packages.map((node) => ({
                              value: node.id,
                              label: `${disciplineName(node.disciplineId, disciplines)} · ${node.name}`,
                            }))}
                          />
                        </FormField>
                        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-end">
                          <div className="rounded-lg border border-border bg-card p-2.5">
                            <p className="text-supporting text-muted-foreground">批准开始</p>
                            <p className="tabular text-control font-medium text-foreground">
                              {oldNode?.startDate ?? '—'}
                            </p>
                            <p className="mt-2 text-supporting text-muted-foreground">批准结束</p>
                            <p className="tabular text-control font-medium text-foreground">
                              {oldNode?.endDate ?? '—'}
                            </p>
                          </div>
                          <ArrowRight size={15} className="hidden text-muted-foreground sm:block" aria-hidden="true" />
                          <div className="grid gap-2">
                            <FormField label="拟改开始" required>
                              <DatePicker
                                required
                                value={item.proposedStartDate}
                                onChange={(nextDate) => updateChangeItem(index, 'proposedStartDate', nextDate)}
                                className="h-10 text-control"
                                aria-label="拟改开始"
                              />
                            </FormField>
                            <FormField label="拟改结束" required>
                              <DatePicker
                                required
                                value={item.proposedEndDate}
                                onChange={(nextDate) => updateChangeItem(index, 'proposedEndDate', nextDate)}
                                className="h-10 text-control"
                                aria-label="拟改结束"
                              />
                            </FormField>
                          </div>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <FormField label="拟改交接日期">
                            <DatePicker
                              value={item.proposedHandoffDate}
                              onChange={(nextDate) => updateChangeItem(index, 'proposedHandoffDate', nextDate)}
                              className="h-10 text-control"
                              aria-label="拟改交接日期"
                            />
                          </FormField>
                          <FormField label="拟改成果要求">
                            <Input
                              maxLength={1000}
                              value={item.proposedOutputRequirement}
                              onChange={(event) =>
                                updateChangeItem(index, 'proposedOutputRequirement', event.target.value)
                              }
                              className="h-10 text-control"
                              aria-label="拟改成果要求"
                            />
                          </FormField>
                        </div>
                        <FormField label="任务影响范围" required>
                          <Textarea
                            required
                            maxLength={2000}
                            value={item.impactScope}
                            onChange={(event) => updateChangeItem(index, 'impactScope', event.target.value)}
                            placeholder="说明对本专业及关联任务的影响。"
                            className="min-h-20 text-control"
                            aria-label="任务影响范围"
                          />
                        </FormField>
                        <FormField label="成果与交接影响" required>
                          <Textarea
                            required
                            maxLength={2000}
                            value={item.deliverableImpact}
                            onChange={(event) => updateChangeItem(index, 'deliverableImpact', event.target.value)}
                            placeholder="写明变化影响；如无影响请填写“无”。"
                            className="min-h-20 text-control"
                            aria-label="成果与交接影响"
                          />
                        </FormField>
                        {changeItemsValue.length > 1 ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-8 justify-self-start text-danger hover:text-danger"
                            onClick={() => setChangeItems(changeItemsValue.filter((_, row) => row !== index))}
                          >
                            移除此节点
                          </Button>
                        ) : null}
                      </div>
                    </fieldset>
                  )
                })}
                <Button
                  type="button"
                  variant="outline"
                  className="h-10 justify-self-start"
                  onClick={addChangeItem}
                  disabled={changeItemsValue.length >= packages.length}
                >
                  <Plus size={14} aria-hidden="true" />
                  增加受影响节点
                </Button>
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
                  <p className="max-w-[68%] text-supporting leading-relaxed text-muted-foreground">
                    日期、影响范围和成果交接说明会以原值／拟改值快照保存。
                  </p>
                  <Button
                    type="submit"
                    className="h-10"
                    disabled={busy || !publishedPlan || !canEditChange || !changeItemsValue.length}
                  >
                    <Send size={14} aria-hidden="true" />
                    {editingChange ? '保存并重新核对' : '发起变更核对'}
                  </Button>
                </div>
              </fieldset>
            </form>
          ) : (
            <div className="flex items-start gap-2.5 rounded-xl border border-dashed border-border bg-muted/30 px-3.5 py-3 text-muted-foreground">
              <ShieldCheck size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <strong className="block text-control font-semibold text-foreground">设总发起计划变更</strong>
                <p className="mt-1 text-supporting leading-relaxed">
                  当前演示身份可查看进度。切换到项目设总后，才能记录原因、影响对象及原值／拟改值。
                </p>
              </div>
            </div>
          )}
        </div>

        <aside className="min-w-0 border-t border-border p-4 xl:border-l xl:border-t-0" aria-label="变更审批流转">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-body font-semibold text-foreground">
              审批流转 · {selectedChange?.status ?? '等待变更申请'}
            </h3>
            <Sparkles size={17} className="text-muted-foreground" aria-hidden="true" />
          </div>
          {selectedChange ? (
            <div className="mt-3 space-y-3">
              <div
                ref={selectedChangeRef}
                tabIndex={-1}
                className="rounded-xl border border-primary/25 bg-accent/40 p-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <strong className="block text-control font-semibold text-foreground">本次变更申请</strong>
                <p className="mt-1 text-supporting leading-relaxed text-muted-foreground">{selectedChange.reason}</p>
                <p className="mt-1 text-supporting text-muted-foreground">
                  基线{' '}
                  {planningData.versions.find((version) => version.id === selectedChange.baseVersionId)?.versionNo ??
                    '历史版本'}{' '}
                  · {dateText(selectedChange.createdAt)}
                </p>
                <div className="mt-2 space-y-1">
                  {selectedChange.items.map((item) => (
                    <p key={item.nodeId} className="text-supporting leading-relaxed text-muted-foreground">
                      {nodeById.get(item.nodeId)?.name ?? '历史计划节点'} · {item.originalStartDate} 至{' '}
                      {item.originalEndDate} → {item.proposedStartDate} 至 {item.proposedEndDate}
                    </p>
                  ))}
                </div>
              </div>

              <div className="flex items-start justify-between gap-2 rounded-lg border border-border p-2.5">
                <div className="flex min-w-0 items-start gap-2">
                  <StepIndex value={1} />
                  <div className="min-w-0">
                    <strong className="block text-control font-semibold text-foreground">专业影响核对</strong>
                    <small className="mt-0.5 block text-supporting text-muted-foreground">
                      全部受影响专业完成意见后送审
                    </small>
                  </div>
                </div>
                <ToneBadge>
                  {selectedChange.impactReviews.filter((item) => item.status === '已核对').length}/
                  {selectedChange.impactReviews.length}
                </ToneBadge>
              </div>

              {selectedChange.impactReviews.map((review) => (
                <article className="rounded-lg border border-border p-2.5" key={review.id}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <strong className="block text-control font-semibold text-foreground">
                        {disciplineName(review.disciplineId, disciplines)} ·{' '}
                        {personById.get(review.reviewerId)?.name ?? '负责人'}
                      </strong>
                      <small className="mt-0.5 block text-supporting leading-relaxed text-muted-foreground">
                        {review.opinion || '等待专业负责人填写影响意见'}
                      </small>
                    </div>
                    <Status value={review.status} />
                  </div>
                  {review.reviewerId === actorId &&
                  review.status === '待核对' &&
                  selectedChange.status === '变更核对中' ? (
                    <div className="mt-2 flex flex-col gap-2">
                      <Textarea
                        aria-label={`${disciplineName(review.disciplineId, disciplines)}影响核对意见`}
                        value={changeOpinion}
                        onChange={(event) => setChangeOpinion(event.target.value)}
                        className="min-h-16 text-control"
                      />
                      <Button
                        type="button"
                        size="sm"
                        className="h-8 self-start"
                        disabled={busy}
                        onClick={() =>
                          runAction(
                            () =>
                              onReviewChangeImpact(selectedChange.id, review.disciplineId, actorId, changeOpinion),
                            '专业影响意见已记录。',
                          )
                        }
                      >
                        提交专业意见
                      </Button>
                    </div>
                  ) : null}
                </article>
              ))}

              {lead && selectedChange.status === '变更核对中' ? (
                <Button
                  type="button"
                  className="h-10 w-full"
                  disabled={busy || selectedChange.impactReviews.some((item) => item.status !== '已核对')}
                  onClick={() =>
                    runAction(
                      () => onSubmitChangeForApproval(selectedChange.id, actorId),
                      '专业影响已核对，变更已送审批。',
                    )
                  }
                >
                  <Send size={14} aria-hidden="true" />
                  送审批
                </Button>
              ) : null}

              <div className="flex items-start justify-between gap-2 rounded-lg border border-border p-2.5">
                <div className="flex min-w-0 items-start gap-2">
                  <StepIndex value={2} />
                  <div className="min-w-0">
                    <strong className="block text-control font-semibold text-foreground">变更审批</strong>
                    <small className="mt-0.5 block text-supporting text-muted-foreground">
                      审批结论不自动切换批准基线
                    </small>
                  </div>
                </div>
                {selectedChange.approvalSteps.at(-1)?.status ? (
                  <Status value={selectedChange.approvalSteps.at(-1)!.status} />
                ) : (
                  <ToneBadge tone="neutral">未送审</ToneBadge>
                )}
              </div>

              {selectedChange.status === '变更待审批' &&
              selectedChange.approvalSteps
                .filter((item) => item.status === '待审批')
                .some((item) => item.approverId === actorId) ? (
                <div className="grid gap-2 rounded-lg border border-border p-2.5">
                  <FormField label="审批意见" required>
                    <Textarea
                      value={approvalOpinion}
                      onChange={(event) => setApprovalOpinion(event.target.value)}
                      className="min-h-16 text-control"
                      aria-label="审批意见"
                    />
                  </FormField>
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8"
                      disabled={busy}
                      onClick={() =>
                        runAction(
                          () => onDecideChangeApproval(selectedChange.id, actorId, '退回', approvalOpinion),
                          '变更已退回设总修订。',
                        )
                      }
                    >
                      退回
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      className="h-8"
                      disabled={busy}
                      onClick={() =>
                        runAction(
                          () => onDecideChangeApproval(selectedChange.id, actorId, '同意', approvalOpinion),
                          '审批已完成；请设总检查后发布新版本。',
                        )
                      }
                    >
                      <Check size={14} aria-hidden="true" />
                      同意
                    </Button>
                  </div>
                </div>
              ) : null}

              {selectedChange.status === '批准待发布' ? (
                <div className="rounded-lg border border-success/20 bg-success-soft p-3">
                  <p className="flex items-start gap-1.5 text-supporting leading-relaxed text-success">
                    <ShieldCheck size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                    审批已通过。现行基线仍为 {publishedPlan?.versionNo ?? '—'}。
                  </p>
                  {lead ? (
                    <Button
                      type="button"
                      className="mt-2 h-10 w-full"
                      disabled={busy}
                      onClick={() => {
                        if (
                          runAction(
                            () => onPublishChange(selectedChange.id, actorId),
                            '新版计划已发布，当前基线已切换。',
                          )
                        ) {
                          setSelectedChangeId('')
                          setChangeReason(null)
                          setChangeItems(null)
                        }
                      }}
                    >
                      <Sparkles size={14} aria-hidden="true" />
                      发布新计划版本
                    </Button>
                  ) : null}
                </div>
              ) : null}

              {selectedChange.status === '变更退回' &&
              selectedChange.approvalSteps.some((item) => item.status === '已退回') ? (
                <div className="rounded-lg border border-danger/20 bg-danger-soft p-3 text-danger">
                  <strong className="block text-control font-semibold">退回意见</strong>
                  {selectedChange.approvalSteps
                    .filter((item) => item.status === '已退回')
                    .map((item) => (
                      <p key={item.id} className="mt-1 text-supporting leading-relaxed">
                        {personById.get(item.approverId)?.name}：{item.opinion}
                      </p>
                    ))}
                </div>
              ) : null}

              {selectedChange.publishedVersionId ? (
                <p className="flex items-center gap-1.5 text-supporting font-medium text-success">
                  <Check size={14} aria-hidden="true" />
                  已发布为{' '}
                  {planningData.versions.find((item) => item.id === selectedChange.publishedVersionId)?.versionNo ??
                    '新版本'}
                  。
                </p>
              ) : null}
            </div>
          ) : (
            <div className="mt-3">
              <Empty
                title="暂无变更申请"
                detail="先由设总记录变更原因和受影响节点，再启动专业核对。"
                className="min-h-[200px]"
              />
            </div>
          )}
          {!selectedChange ? (
            <div className="mt-3 flex items-start justify-between gap-2 rounded-lg border border-border p-2.5">
              <div className="flex min-w-0 items-start gap-2">
                <StepIndex value={3} />
                <div className="min-w-0">
                  <strong className="block text-control font-semibold text-foreground">设总发布新版本</strong>
                  <small className="mt-0.5 block text-supporting text-muted-foreground">
                    审批通过后才更新当前基线
                  </small>
                </div>
              </div>
              <Status value="未开始" />
            </div>
          ) : null}
        </aside>
      </div>
    </Panel>
  )
}
