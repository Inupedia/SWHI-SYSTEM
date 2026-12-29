import {
  Check,
  MessageSquareText,
  Send,
} from '@swhi/system-ui/icons'
import {
  Button,
  FeedbackModal,
  ScrollArea,
  Textarea,
} from '@swhi/system-ui'
import {
  Empty,
  FormField,
  SectionHeading,
  Status,
  TaskProgress,
} from '@swhi/system-ui/patterns'
import type {
  PlanNode,
  PlanReview,
  PlanVersion,
  Project,
  Stage,
  TeamAppointment,
} from '@/types/domain'
import { PlanMetaAndHandoffSections } from './PlanMetaAndHandoffSections'
import {
  PlanApprovalAndSignInSections,
  PlanVersionHistoryAside,
} from './PlanWorkflowSidebar'
import { personName, type PlanDiffItem, type PlanMeta } from './planning-helpers'

export interface PlanWorkflowPanelProps {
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
  meta: PlanMeta
  editable: boolean
  busy: boolean
  reviewDrafts: Record<string, string>
  resolutionDrafts: Record<string, string>
  handoffDrafts: Record<string, string>
  approvalOpinion: string
  setMeta: (update: (current: PlanMeta) => PlanMeta) => void
  setReviewDrafts: (update: (current: Record<string, string>) => Record<string, string>) => void
  setResolutionDrafts: (update: (current: Record<string, string>) => Record<string, string>) => void
  setHandoffDrafts: (update: (current: Record<string, string>) => Record<string, string>) => void
  setApprovalOpinion: (value: string) => void
  runAction: (action: () => Promise<unknown>, success: string) => Promise<void>
  actions: {
    confirmHandoff: (
      planId: string,
      disciplineId: string,
      actorId: string,
      opinion: string,
    ) => Promise<PlanVersion>
    submitForReview: (planId: string, actorId: string) => Promise<PlanVersion>
    recordReview: (
      planId: string,
      reviewId: string,
      actorId: string,
      opinion: string,
      hasIssue: boolean,
    ) => Promise<PlanVersion>
    resolveReview: (
      planId: string,
      reviewId: string,
      actorId: string,
      resolution: string,
    ) => Promise<PlanVersion>
    finishReview: (planId: string, actorId: string) => Promise<PlanVersion>
    decideApproval: (
      planId: string,
      actorId: string,
      decision: '同意' | '退回',
      opinion: string,
    ) => Promise<PlanVersion>
    publish: (planId: string, actorId: string) => Promise<PlanVersion>
    attachSignInFile: (
      planId: string,
      actorId: string,
      filename: string,
      size: number,
    ) => Promise<PlanVersion>
  }
  reviews: PlanReview[]
  approvals: PlanVersion['approvalSteps']
  onUploadSignIn: (file?: File) => void
  baseVersion: PlanVersion | null
  isStale: boolean
  currentPublishedVersionNo: string
  versionHistory: PlanVersion[]
  onSelectVersion: (id: string) => void
  diff: PlanDiffItem[]
  unsaved: boolean
  showDiff: boolean
  setShowDiff: (value: boolean) => void
}

export function PlanWorkflowPanel({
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
}: PlanWorkflowPanelProps) {
  const disciplineIds = [
    ...new Set(nodes.flatMap((node) => (node.disciplineId ? [node.disciplineId] : []))),
  ]
  const allReviewsResolved =
    reviews.length > 0 &&
    reviews.every((item) => item.status === '已处理' && item.resolution.trim())
  const historicalRounds = [...new Set(plan.reviews.map((item) => item.round))].sort(
    (a, b) => b - a,
  )
  const resolvedReviewCount = reviews.filter(
    (item) => item.status === '已处理' && item.resolution.trim(),
  ).length
  const reviewProgress = reviews.length
    ? Math.round((resolvedReviewCount / reviews.length) * 100)
    : 0

  return (
    <ScrollArea
      className="h-full min-h-0 xl:[&>[data-orientation=vertical]]:hidden"
      contentClassName="grid gap-4 xl:h-full xl:grid-cols-[minmax(0,1fr)_320px] xl:grid-rows-[minmax(0,1fr)]"
      viewportProps={{ className: 'xl:overflow-y-hidden!' }}
    >
      <ScrollArea
        className="min-w-0 xl:min-h-0 max-xl:[&>[data-orientation=vertical]]:hidden"
        contentClassName="space-y-4"
        viewportProps={{ className: 'max-xl:overflow-y-visible!' }}
      >
        <FeedbackModal
          open={isStale}
          resetKey={`${plan.id}:${currentPublishedVersionNo ?? ''}`}
          tone="warning"
          title="当前策划版本基线已过时"
          message={`该版本依据的批准基线已更新至 ${currentPublishedVersionNo ?? '最新版'}。历史交接、评审和审批记录保留查看，但不能继续办理；请新建策划版本后重新核对。`}
        />

        <PlanMetaAndHandoffSections
          plan={plan}
          meta={meta}
          setMeta={setMeta}
          editable={editable}
          canEditPlanContents={canEditPlanContents}
          people={people}
          disciplines={disciplines}
          disciplineIds={disciplineIds}
          teamAppointments={teamAppointments}
          actorId={actorId}
          busy={busy}
          handoffDrafts={handoffDrafts}
          setHandoffDrafts={setHandoffDrafts}
          onConfirmHandoff={(disciplineId, name) =>
            void runAction(
              () =>
                actions.confirmHandoff(
                  plan.id,
                  disciplineId,
                  actorId,
                  handoffDrafts[disciplineId] ?? '',
                ),
              `${name}交接已确认。`,
            )
          }
        />

        <section className="rounded-xl border border-border bg-card">
          <div className="border-b border-border p-4">
            <SectionHeading
              title="评审意见"
              icon={MessageSquareText}
              actions={
                reviews.length ? (
                  <div className="flex items-center gap-2 text-supporting text-muted-foreground">
                    <span className="tabular">
                      已处理 {resolvedReviewCount}/{reviews.length}
                    </span>
                    <TaskProgress
                      header={false}
                      value={reviewProgress}
                      ariaLabel={`评审已处理 ${resolvedReviewCount} / ${reviews.length} 项`}
                      className="w-20"
                    />
                  </div>
                ) : undefined
              }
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
                    {isStale
                      ? '此版本基于旧批准基线，请从当前基线新建版本。'
                      : unsaved
                        ? '请先保存当前编辑，再执行送审校验。'
                        : '校验目录、阶段工期、专业负责人、交接确认和策划书说明后，发起本轮评审。'}
                  </span>
                </div>
                <Button
                  type="button"
                  className="shrink-0"
                  disabled={isStale || !isProjectLead || busy || unsaved}
                  onClick={() =>
                    void runAction(
                      () => actions.submitForReview(plan.id, actorId),
                      '已送专业评审；当前批准版本仍然生效。',
                    )
                  }
                >
                  <Send size={14} />
                  送审
                </Button>
              </div>
            ) : null}

            {historicalRounds.length > 0 ? (
              historicalRounds.map((round) => (
                <div key={round} className="space-y-2">
                  <h3 className="text-control font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                    第 {round} 轮
                  </h3>
                  {plan.reviews
                    .filter((item) => item.round === round)
                    .map((review) => (
                      <div key={review.id} className="rounded-lg border border-border bg-card p-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <strong className="block truncate text-control font-semibold text-foreground">
                              {personName(review.reviewerId, people)}
                            </strong>
                            <span className="mt-0.5 block text-supporting text-muted-foreground">
                              {disciplines.find((item) => item.id === review.disciplineId)?.name ??
                                '专业评审'}
                            </span>
                          </div>
                          <Status value={review.status} />
                        </div>
                        {review.status === '待评审' &&
                        review.reviewerId === actorId &&
                        plan.status === '评审中' &&
                        !isStale ? (
                          <div className="mt-3 space-y-2">
                            <Textarea
                              rows={2}
                              className="min-h-16 text-control"
                              aria-label={`${personName(review.reviewerId, people)} 评审意见`}
                              value={reviewDrafts[review.id] ?? ''}
                              onChange={(event) =>
                                setReviewDrafts((current) => ({
                                  ...current,
                                  [review.id]: event.target.value,
                                }))
                              }
                              placeholder="记录评审意见；无异议也请明确填写"
                            />
                            <div className="flex flex-wrap gap-2">
                              <Button
                                variant="outline"
                                type="button"
                                disabled={busy || !(reviewDrafts[review.id] ?? '').trim()}
                                onClick={() =>
                                  void runAction(
                                    () =>
                                      actions.recordReview(
                                        plan.id,
                                        review.id,
                                        actorId,
                                        reviewDrafts[review.id] ?? '',
                                        false,
                                      ),
                                    '已记录无异议意见。',
                                  )
                                }
                              >
                                <Check size={13} />
                                无异议
                              </Button>
                              <Button
                                variant="outline"
                                type="button"
                                disabled={busy || !(reviewDrafts[review.id] ?? '').trim()}
                                onClick={() =>
                                  void runAction(
                                    () =>
                                      actions.recordReview(
                                        plan.id,
                                        review.id,
                                        actorId,
                                        reviewDrafts[review.id] ?? '',
                                        true,
                                      ),
                                    '评审意见已提交，等待设总处理。',
                                  )
                                }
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
                        {review.status === '待处理' &&
                        isProjectLead &&
                        plan.status === '评审中' &&
                        !isStale ? (
                          <div className="mt-3 space-y-2">
                            <FormField label="设总处理说明" htmlFor={`review-resolution-${review.id}`}>
                              <Textarea
                                id={`review-resolution-${review.id}`}
                                rows={2}
                                className="min-h-16 text-control"
                                value={resolutionDrafts[review.id] ?? ''}
                                onChange={(event) =>
                                  setResolutionDrafts((current) => ({
                                    ...current,
                                    [review.id]: event.target.value,
                                  }))
                                }
                                placeholder="说明如何采纳或处理该意见，并同步修订计划"
                              />
                            </FormField>
                            <Button
                              type="button"
                              disabled={busy || !(resolutionDrafts[review.id] ?? '').trim()}
                              onClick={() =>
                                void runAction(
                                  () =>
                                    actions.resolveReview(
                                      plan.id,
                                      review.id,
                                      actorId,
                                      resolutionDrafts[review.id] ?? '',
                                    ),
                                  '评审处理说明已记录。',
                                )
                              }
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
              ))
            ) : (
              <Empty
                title="尚未发起评审"
                detail="完成专业交接确认和策划目录校验后，可以提交评审。"
                className="min-h-[180px]"
              />
            )}

            {plan.status === '评审中' ? (
              <div className="flex flex-col gap-3 rounded-xl border border-border bg-muted/40 p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <strong className="block text-control font-semibold text-foreground">
                    完成评审并送审批
                  </strong>
                  <span className="mt-0.5 block text-supporting leading-relaxed text-muted-foreground">
                    {isStale
                      ? '此版本基于旧批准基线，需重新编制。'
                      : allReviewsResolved
                        ? '评审意见均已处理，可以送交计划审批。'
                        : '全部专业意见和处理说明完成后，设总可送审批。'}
                  </span>
                </div>
                <Button
                  type="button"
                  className="shrink-0"
                  disabled={isStale || !isProjectLead || !allReviewsResolved || busy}
                  onClick={() =>
                    void runAction(
                      () => actions.finishReview(plan.id, actorId),
                      '评审完成，已进入计划审批。',
                    )
                  }
                >
                  <Send size={14} />
                  送审批
                </Button>
              </div>
            ) : null}
          </div>
        </section>

        <PlanApprovalAndSignInSections
          plan={plan}
          people={people}
          actorId={actorId}
          isProjectLead={isProjectLead}
          busy={busy}
          isStale={isStale}
          currentPublishedVersionNo={currentPublishedVersionNo}
          approvals={approvals}
          approvalOpinion={approvalOpinion}
          setApprovalOpinion={setApprovalOpinion}
          onDecideApproval={(decision, opinion) =>
            void runAction(
              () => actions.decideApproval(plan.id, actorId, decision, opinion),
              decision === '退回' ? '计划已退回设总修订。' : '审批已通过；当前基线仍未变更。',
            )
          }
          onPublish={() =>
            void runAction(
              () => actions.publish(plan.id, actorId),
              '批准计划已发布，工作包来源已生成。',
            )
          }
          onUploadSignIn={onUploadSignIn}
        />
      </ScrollArea>

      <PlanVersionHistoryAside
        project={project}
        stage={stage}
        plan={plan}
        baseVersion={baseVersion}
        versionHistory={versionHistory}
        diff={diff}
        showDiff={showDiff}
        setShowDiff={setShowDiff}
        onSelectVersion={onSelectVersion}
      />
    </ScrollArea>
  )
}
