import { useState, type FormEvent, type RefObject } from 'react'
import {
  ArrowRight,
  ClipboardCheck,
  Plus,
  Send,
  ShieldCheck,
} from '@swhi/system-ui/icons'
import { Button, DatePicker, Input, Panel, SelectControl, Textarea, ToneBadge } from '@swhi/system-ui'
import { FormField, SectionHeading, Status } from '@swhi/system-ui/patterns'
import type { PlanningData } from '@/services/planning'
import type { PlanChangeInput, PlanChangeItemInput } from '@/services/progress'
import type { Discipline, Person, PlanChange, PlanNode, PlanVersion } from '@/types/domain'
import { ProgressChangeApprovalAside } from './ProgressChangeApprovalAside'
import { defaultOpinion, disciplineName, inputFromNode } from './shared'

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
  onCreatePlanChange: (
    projectId: string,
    stageId: string,
    actorId: string,
    input: PlanChangeInput,
  ) => PlanChange
  onRevisePlanChange: (
    changeId: string,
    actorId: string,
    input: PlanChangeInput,
    revision: number,
  ) => PlanChange
  onReviewChangeImpact: (
    changeId: string,
    disciplineId: string,
    actorId: string,
    opinion: string,
  ) => PlanChange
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
    selectedChange && ['变更核对中', '变更退回'].includes(selectedChange.status)
      ? selectedChange
      : null
  const canEditChange =
    !selectedChange || Boolean(editingChange) || selectedChange.status === '已发布'
  const changeReasonValue = changeReason ?? editingChange?.reason ?? ''
  const defaultChangeItems = packages[0] ? [inputFromNode(packages[0])] : []
  const changeItemsValue =
    changeItems ?? editingChange?.items.map((item) => ({ ...item })) ?? defaultChangeItems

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

  function updateChangeItem(
    index: number,
    field: keyof PlanChangeItemInput,
    value: string,
  ) {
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
          actions={
            openChange ? (
              <Status value={openChange.status} />
            ) : (
              <ToneBadge tone="neutral">无待处理变更</ToneBadge>
            )
          }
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
                          <ArrowRight
                            size={15}
                            className="hidden text-muted-foreground sm:block"
                            aria-hidden="true"
                          />
                          <div className="grid gap-2">
                            <FormField label="拟改开始" required>
                              <DatePicker
                                required
                                value={item.proposedStartDate}
                                onChange={(nextDate) =>
                                  updateChangeItem(index, 'proposedStartDate', nextDate)
                                }
                                aria-label="拟改开始"
                              />
                            </FormField>
                            <FormField label="拟改结束" required>
                              <DatePicker
                                required
                                value={item.proposedEndDate}
                                onChange={(nextDate) =>
                                  updateChangeItem(index, 'proposedEndDate', nextDate)
                                }
                                aria-label="拟改结束"
                              />
                            </FormField>
                          </div>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <FormField label="拟改交接日期">
                            <DatePicker
                              value={item.proposedHandoffDate}
                              onChange={(nextDate) =>
                                updateChangeItem(index, 'proposedHandoffDate', nextDate)
                              }
                              aria-label="拟改交接日期"
                            />
                          </FormField>
                          <FormField label="拟改成果要求">
                            <Input
                              maxLength={1000}
                              value={item.proposedOutputRequirement}
                              onChange={(event) =>
                                updateChangeItem(
                                  index,
                                  'proposedOutputRequirement',
                                  event.target.value,
                                )
                              }
                              aria-label="拟改成果要求"
                            />
                          </FormField>
                        </div>
                        <FormField label="任务影响范围" required>
                          <Textarea
                            required
                            maxLength={2000}
                            value={item.impactScope}
                            onChange={(event) =>
                              updateChangeItem(index, 'impactScope', event.target.value)
                            }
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
                            onChange={(event) =>
                              updateChangeItem(index, 'deliverableImpact', event.target.value)
                            }
                            placeholder="写明变化影响；如无影响请填写“无”。"
                            className="min-h-20 text-control"
                            aria-label="成果与交接影响"
                          />
                        </FormField>
                        {changeItemsValue.length > 1 ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            className="justify-self-start text-danger hover:text-danger"
                            onClick={() =>
                              setChangeItems(
                                changeItemsValue.filter((_, row) => row !== index),
                              )
                            }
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
                  className="justify-self-start"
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
                    disabled={
                      busy || !publishedPlan || !canEditChange || !changeItemsValue.length
                    }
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
                <strong className="block text-control font-semibold text-foreground">
                  设总发起计划变更
                </strong>
                <p className="mt-1 text-supporting leading-relaxed">
                  当前身份可查看进度与变更记录；项目设总可发起变更申请并维护影响范围。
                </p>
              </div>
            </div>
          )}
        </div>

        <ProgressChangeApprovalAside
          actorId={actorId}
          lead={lead}
          busy={busy}
          publishedPlan={publishedPlan}
          planningData={planningData}
          disciplines={disciplines}
          nodeById={nodeById}
          personById={personById}
          selectedChange={selectedChange}
          selectedChangeRef={selectedChangeRef}
          changeOpinion={changeOpinion}
          setChangeOpinion={setChangeOpinion}
          approvalOpinion={approvalOpinion}
          setApprovalOpinion={setApprovalOpinion}
          onClearDraft={() => {
            setSelectedChangeId('')
            setChangeReason(null)
            setChangeItems(null)
          }}
          runAction={runAction}
          onReviewChangeImpact={onReviewChangeImpact}
          onSubmitChangeForApproval={onSubmitChangeForApproval}
          onDecideChangeApproval={onDecideChangeApproval}
          onPublishChange={onPublishChange}
        />
      </div>
    </Panel>
  )
}
