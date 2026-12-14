import {
  AlertCircle,
  Check,
  FileSpreadsheet,
  GitBranch,
  MessageSquareText,
  Send,
  ShieldCheck,
  Upload,
} from '@swhi/system-ui/icons'
import { cn } from '@swhi/system-ui/lib/cn'
import { TaskProgress } from '@swhi/system-ui/patterns/domain'
import { FormField } from '@swhi/system-ui/patterns/form'
import {
  Empty,
  SectionHeading,
  Status,
  ToneBadge,
} from '@swhi/system-ui/patterns/patterns'
import { WorkspaceChoice } from '@swhi/system-ui/patterns/workspace'
import { Button } from '@swhi/system-ui/ui/button'
import { Checkbox } from '@swhi/system-ui/ui/checkbox'
import { FileButton } from '@swhi/system-ui/ui/file-input'
import { Input } from '@swhi/system-ui/ui/input'
import { Label } from '@swhi/system-ui/ui/label'
import { ScrollArea } from '@swhi/system-ui/ui/scroll-area'
import { Textarea } from '@swhi/system-ui/ui/textarea'
import { dateText } from '@/app/utils'
import type { PlanNode, PlanReview, PlanVersion, Project, Stage, TeamAppointment } from '@/types/domain'
import { personName, todayDate, type PlanDiffItem, type PlanMeta } from './planning-helpers'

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
    confirmHandoff: (planId: string, disciplineId: string, actorId: string, opinion: string) => Promise<PlanVersion>
    submitForReview: (planId: string, actorId: string) => Promise<PlanVersion>
    recordReview: (
      planId: string,
      reviewId: string,
      actorId: string,
      opinion: string,
      hasIssue: boolean,
    ) => Promise<PlanVersion>
    resolveReview: (planId: string, reviewId: string, actorId: string, resolution: string) => Promise<PlanVersion>
    finishReview: (planId: string, actorId: string) => Promise<PlanVersion>
    decideApproval: (
      planId: string,
      actorId: string,
      decision: '同意' | '退回',
      opinion: string,
    ) => Promise<PlanVersion>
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
  const disciplineIds = [...new Set(nodes.flatMap((node) => (node.disciplineId ? [node.disciplineId] : [])))]
  const currentApprovalStep = approvals.find((item) => item.approverId === actorId && item.status === '待审批')
  const allReviewsResolved =
    reviews.length > 0 && reviews.every((item) => item.status === '已处理' && item.resolution.trim())
  const approvalName = approvals.find((item) => item.status === '待审批')?.approverId
  const historicalRounds = [...new Set(plan.reviews.map((item) => item.round))].sort((a, b) => b - a)
  const resolvedReviewCount = reviews.filter((item) => item.status === '已处理' && item.resolution.trim()).length
  const reviewProgress = reviews.length ? Math.round((resolvedReviewCount / reviews.length) * 100) : 0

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
        {isStale && (
          <div
            className="flex items-start gap-2 rounded-xl border border-warning/25 bg-warning-soft px-3 py-2.5 text-supporting leading-relaxed text-warning"
            role="alert"
          >
            <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>
              该版本依据的批准基线已更新至 {currentPublishedVersionNo}
              。历史交接、评审和审批记录保留查看，但不能继续办理；请新建策划版本后重新核对。
            </span>
          </div>
        )}

        <section className="rounded-2xl border border-border/90 bg-card shadow-card">
          <div className="border-b border-border p-4">
            <SectionHeading title="策划书说明" actions={<ToneBadge tone="brand">版本 {plan.versionNo}</ToneBadge>} />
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
              <ScrollArea
                className="max-h-56 rounded-lg border border-border bg-muted/20"
                contentClassName="grid gap-1.5 p-2 sm:grid-cols-2"
              >
                {people.map((person) => (
                  <div key={person.id} className="flex items-center gap-2 rounded-md bg-card px-2.5 py-2">
                    <Checkbox
                      id={`plan-distribution-${person.id}`}
                      disabled={!editable || !canEditPlanContents}
                      checked={meta.distributionIds.includes(person.id)}
                      onCheckedChange={(checked) =>
                        setMeta((current) => ({
                          ...current,
                          distributionIds:
                            checked === true
                              ? [...current.distributionIds, person.id]
                              : current.distributionIds.filter((id) => id !== person.id),
                        }))
                      }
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
              const leadId =
                teamAppointments.find(
                  (item) =>
                    item.disciplineId === disciplineId &&
                    item.role === '专业负责人' &&
                    item.active &&
                    item.effectiveFrom <= todayDate() &&
                    (!item.effectiveTo || item.effectiveTo >= todayDate()),
                )?.personId ?? null
              const handoff = plan.handoffs.find((item) => item.disciplineId === disciplineId)
              const actorMayConfirm = leadId === actorId
              return (
                <div
                  key={disciplineId}
                  className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between"
                >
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
                      <span className="min-w-0 text-supporting leading-relaxed text-muted-foreground">
                        {handoff.opinion}
                      </span>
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
                        onChange={(event) =>
                          setHandoffDrafts((current) => ({ ...current, [disciplineId]: event.target.value }))
                        }
                      />
                      <Button
                        type="button"
                        variant="outline"
                        className="h-10 shrink-0"
                        disabled={busy || !(handoffDrafts[disciplineId] ?? '').trim()}
                        onClick={() =>
                          void runAction(
                            () =>
                              actions.confirmHandoff(
                                plan.id,
                                disciplineId,
                                actorId,
                                handoffDrafts[disciplineId] ?? '',
                              ),
                            `${discipline?.name}交接已确认。`,
                          )
                        }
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
                  className="h-10 shrink-0"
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
                              {disciplines.find((item) => item.id === review.disciplineId)?.name ?? '专业评审'}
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
                                setReviewDrafts((current) => ({ ...current, [review.id]: event.target.value }))
                              }
                              placeholder="记录评审意见；无异议也请明确填写"
                            />
                            <div className="flex flex-wrap gap-2">
                              <Button
                                variant="outline"
                                size="sm"
                                type="button"
                                className="h-10"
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
                                size="sm"
                                type="button"
                                className="h-10"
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
                              className="h-10"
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
                  <strong className="block text-control font-semibold text-foreground">完成评审并送审批</strong>
                  <span className="mt-0.5 block text-supporting leading-relaxed text-muted-foreground">
                    {isStale
                      ? '此版本基于旧批准基线，需重新编制。'
                      : allReviewsResolved
                        ? '评审意见均已处理，可以进入演示审批。'
                        : '全部专业意见和处理说明完成后，设总可送审批。'}
                  </span>
                </div>
                <Button
                  type="button"
                  className="h-10 shrink-0"
                  disabled={isStale || !isProjectLead || !allReviewsResolved || busy}
                  onClick={() =>
                    void runAction(() => actions.finishReview(plan.id, actorId), '评审完成，已进入演示审批。')
                  }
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
                        {step.status === '待审批'
                          ? '待办理'
                          : step.processedAt
                            ? dateText(step.processedAt.slice(0, 10))
                            : '演示审批'}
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
                      onClick={() =>
                        void runAction(
                          () => actions.decideApproval(plan.id, actorId, '退回', approvalOpinion),
                          '计划已退回设总修订。',
                        )
                      }
                    >
                      退回
                    </Button>
                    <Button
                      type="button"
                      className="h-10"
                      disabled={busy || !approvalOpinion.trim()}
                      onClick={() =>
                        void runAction(
                          () => actions.decideApproval(plan.id, actorId, '同意', approvalOpinion),
                          '审批已通过；当前基线仍未变更。',
                        )
                      }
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
                      {isStale
                        ? `现行基线为 ${currentPublishedVersionNo}，请基于最新计划重新编制。`
                        : '审批已通过。发布前仍由当前设总确认，现行基线保持不变。'}
                    </span>
                  </div>
                  <Button
                    type="button"
                    disabled={isStale || !isProjectLead || busy}
                    onClick={() =>
                      void runAction(
                        () => actions.publish(plan.id, actorId),
                        '批准计划已发布，工作包来源已生成。',
                      )
                    }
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
                  {plan.publishedAt
                    ? new Date(plan.publishedAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })
                    : '发布时间待补'}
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
                          {(file.size / 1024).toFixed(0)} KB · {personName(file.uploadedBy, people)} ·{' '}
                          {dateText(file.uploadedAt.slice(0, 10))}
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

      <ScrollArea
        as="aside"
        className="min-w-0 xl:min-h-0 max-xl:[&>[data-orientation=vertical]]:hidden"
        contentClassName="space-y-4"
        viewportProps={{ className: 'max-xl:overflow-y-visible!', 'aria-label': '版本信息' }}
      >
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
              <dd className="tabular text-right text-foreground">
                {dateText(stage.start)} – {dateText(stage.end)}
              </dd>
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
            {[...versionHistory]
              .sort((a, b) => a.versionNo.localeCompare(b.versionNo, 'zh-CN', { numeric: true }))
              .map((item) => (
                <WorkspaceChoice
                  key={item.id}
                  selected={item.id === plan.id}
                  className={cn(
                    'flex w-full items-center justify-between gap-2 rounded-md border border-transparent px-2 py-1.5 text-left text-control transition-colors hover:bg-muted/60',
                    item.id === plan.id && 'border-primary/25 bg-accent/60',
                  )}
                  onClick={() => onSelectVersion(item.id)}
                >
                  <span
                    className={cn(
                      'tabular',
                      item.id === plan.id ? 'font-semibold text-foreground' : 'text-muted-foreground',
                    )}
                  >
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
