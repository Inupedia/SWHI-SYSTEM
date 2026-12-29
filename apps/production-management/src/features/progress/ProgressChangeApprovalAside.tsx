import type { RefObject } from 'react'
import { Check, Send, ShieldCheck, Sparkles } from '@swhi/system-ui/icons'
import { Button, Textarea, ToneBadge } from '@swhi/system-ui'
import { Empty, FormField, Status } from '@swhi/system-ui/patterns'
import { dateText } from '@/app/utils'
import type { PlanningData } from '@/services/planning'
import type { Discipline, Person, PlanChange, PlanNode, PlanVersion } from '@/types/domain'
import { disciplineName } from './shared'

function StepIndex({ value }: { value: number }) {
  return (
    <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent text-supporting font-semibold text-accent-foreground">
      {value}
    </span>
  )
}

export function ProgressChangeApprovalAside({
  actorId,
  lead,
  busy,
  publishedPlan,
  planningData,
  disciplines,
  nodeById,
  personById,
  selectedChange,
  selectedChangeRef,
  changeOpinion,
  setChangeOpinion,
  approvalOpinion,
  setApprovalOpinion,
  onClearDraft,
  runAction,
  onReviewChangeImpact,
  onSubmitChangeForApproval,
  onDecideChangeApproval,
  onPublishChange,
}: {
  actorId: string
  lead: boolean
  busy: boolean
  publishedPlan: PlanVersion | null
  planningData: PlanningData
  disciplines: Discipline[]
  nodeById: Map<string, PlanNode>
  personById: Map<string, Person>
  selectedChange?: PlanChange
  selectedChangeRef: RefObject<HTMLDivElement | null>
  changeOpinion: string
  setChangeOpinion: (val: string) => void
  approvalOpinion: string
  setApprovalOpinion: (val: string) => void
  onClearDraft: () => void
  runAction: (action: () => unknown, success: string) => boolean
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
}) {
  return (
    <aside
      className="min-w-0 border-t border-border p-4 xl:border-l xl:border-t-0"
      aria-label="变更审批流转"
    >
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
            <strong className="block text-control font-semibold text-foreground">
              本次变更申请
            </strong>
            <p className="mt-1 text-supporting leading-relaxed text-muted-foreground">
              {selectedChange.reason}
            </p>
            <p className="mt-1 text-supporting text-muted-foreground">
              基线{' '}
              {planningData.versions.find(
                (version) => version.id === selectedChange.baseVersionId,
              )?.versionNo ?? '历史版本'}{' '}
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
                <strong className="block text-control font-semibold text-foreground">
                  专业影响核对
                </strong>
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
                    size="xs"
                    className="self-start"
                    disabled={busy}
                    onClick={() =>
                      runAction(
                        () =>
                          onReviewChangeImpact(
                            selectedChange.id,
                            review.disciplineId,
                            actorId,
                            changeOpinion,
                          ),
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
              className="w-full"
              disabled={
                busy || selectedChange.impactReviews.some((item) => item.status !== '已核对')
              }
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
                <strong className="block text-control font-semibold text-foreground">
                  变更审批
                </strong>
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
                  size="xs"
                  disabled={busy}
                  onClick={() =>
                    runAction(
                      () =>
                        onDecideChangeApproval(
                          selectedChange.id,
                          actorId,
                          '退回',
                          approvalOpinion,
                        ),
                      '变更已退回设总修订。',
                    )
                  }
                >
                  退回
                </Button>
                <Button
                  type="button"
                  size="xs"
                  disabled={busy}
                  onClick={() =>
                    runAction(
                      () =>
                        onDecideChangeApproval(
                          selectedChange.id,
                          actorId,
                          '同意',
                          approvalOpinion,
                        ),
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
                  className="mt-2 w-full"
                  disabled={busy}
                  onClick={() => {
                    if (
                      runAction(
                        () => onPublishChange(selectedChange.id, actorId),
                        '新版计划已发布，当前基线已切换。',
                      )
                    ) {
                      onClearDraft()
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
              {planningData.versions.find(
                (item) => item.id === selectedChange.publishedVersionId,
              )?.versionNo ?? '新版本'}
              。
            </p>
          ) : null}
        </div>
      ) : (
        <>
          <div className="mt-3">
            <Empty
              title="暂无变更申请"
              detail="先由设总记录变更原因和受影响节点，再启动专业核对。"
              className="min-h-[200px]"
            />
          </div>
          <div className="mt-3 flex items-start justify-between gap-2 rounded-lg border border-border p-2.5">
            <div className="flex min-w-0 items-start gap-2">
              <StepIndex value={3} />
              <div className="min-w-0">
                <strong className="block text-control font-semibold text-foreground">
                  设总发布新版本
                </strong>
                <small className="mt-0.5 block text-supporting text-muted-foreground">
                  审批通过后才更新当前基线
                </small>
              </div>
            </div>
            <Status value="未开始" />
          </div>
        </>
      )}
    </aside>
  )
}
