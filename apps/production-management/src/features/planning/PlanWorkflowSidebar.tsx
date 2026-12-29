import { Check, FileSpreadsheet, ShieldCheck, Upload } from '@swhi/system-ui/icons'
import { Button, ScrollArea, Textarea, ToneBadge, cn } from '@swhi/system-ui'
import { FormField, SectionHeading, Status, WorkspaceChoice } from '@swhi/system-ui/patterns'
import { FileButton } from '@swhi/system-ui/ui/file-input'
import { dateText } from '@/app/utils'
import type { PlanVersion, Project, Stage } from '@/types/domain'
import { personName, type PlanDiffItem } from './planning-helpers'

export function PlanApprovalAndSignInSections({
  plan,
  people,
  actorId,
  isProjectLead,
  busy,
  isStale,
  currentPublishedVersionNo,
  approvals,
  approvalOpinion,
  setApprovalOpinion,
  onDecideApproval,
  onPublish,
  onUploadSignIn,
}: {
  plan: PlanVersion
  people: { id: string; name: string; department: string }[]
  actorId: string
  isProjectLead: boolean
  busy: boolean
  isStale: boolean
  currentPublishedVersionNo: string
  approvals: PlanVersion['approvalSteps']
  approvalOpinion: string
  setApprovalOpinion: (value: string) => void
  onDecideApproval: (decision: '同意' | '退回', opinion: string) => void
  onPublish: () => void
  onUploadSignIn: (file?: File) => void
}) {
  const currentApprovalStep = approvals.find(
    (item) => item.approverId === actorId && item.status === '待审批',
  )
  const approvalName = approvals.find((item) => item.status === '待审批')?.approverId

  return (
    <>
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
                          : '已处理'}
                    </small>
                  </div>
                  <Status value={step.status} />
                </div>
                {step.opinion ? (
                  <p className="mt-2 text-supporting leading-relaxed text-muted-foreground">
                    {step.opinion}
                  </p>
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
                    disabled={busy || !approvalOpinion.trim()}
                    onClick={() => onDecideApproval('退回', approvalOpinion)}
                  >
                    退回
                  </Button>
                  <Button
                    type="button"
                    disabled={busy || !approvalOpinion.trim()}
                    onClick={() => onDecideApproval('同意', approvalOpinion)}
                  >
                    <Check size={13} />
                    同意
                  </Button>
                </div>
              </div>
            )}

            {plan.status === '待审批' && !currentApprovalStep ? (
              <p className="rounded-lg border border-dashed border-border bg-muted/20 px-3 py-2 text-supporting leading-relaxed text-muted-foreground">
                当前审批人为 {personName(approvalName ?? null, people)}；请由对应审批人办理。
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
                  onClick={onPublish}
                  className="shrink-0 gap-1.5 px-4"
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
              <strong className="block text-control font-semibold text-foreground">
                {plan.versionNo} 已发布
              </strong>
              <span className="mt-0.5 block text-supporting text-muted-foreground">
                {plan.publishedAt
                  ? new Date(plan.publishedAt).toLocaleString('zh-CN', {
                      timeZone: 'Asia/Shanghai',
                    })
                  : '发布时间待补'}
              </span>
            </div>
          </div>
          <p className="mt-2 text-supporting leading-relaxed text-muted-foreground">
            已生成 {plan.workPackageSourceIds?.length ?? 0}{' '}
            个专业工作包来源引用；后续由专业负责人从批准策划承接任务。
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
                    <div
                      key={file.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                    >
                      <span className="inline-flex min-w-0 items-center gap-2 text-supporting font-medium text-foreground">
                        <FileSpreadsheet
                          size={14}
                          className="shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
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
    </>
  )
}

export function PlanVersionHistoryAside({
  project,
  stage,
  plan,
  baseVersion,
  versionHistory,
  diff,
  showDiff,
  setShowDiff,
  onSelectVersion,
}: {
  project: Project
  stage: Stage
  plan: PlanVersion
  baseVersion: PlanVersion | null
  versionHistory: PlanVersion[]
  diff: PlanDiffItem[]
  showDiff: boolean
  setShowDiff: (value: boolean) => void
  onSelectVersion: (id: string) => void
}) {
  return (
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
            size="xs"
            className="px-1.5 text-primary"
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
                <div
                  key={item.id}
                  className="flex items-start gap-2 rounded-md border border-border/70 px-2 py-1.5"
                >
                  <ToneBadge
                    tone={
                      item.kind === '新增'
                        ? 'success'
                        : item.kind === '删除'
                          ? 'danger'
                          : 'info'
                    }
                  >
                    {item.kind}
                  </ToneBadge>
                  <div className="min-w-0">
                    <strong className="block truncate text-control font-medium text-foreground">
                      {item.name}
                    </strong>
                    <small className="block text-supporting text-muted-foreground">
                      {item.detail}
                    </small>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-supporting text-muted-foreground">
              目录与上一批准版本一致。
            </p>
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
                    item.id === plan.id
                      ? 'font-semibold text-foreground'
                      : 'text-muted-foreground',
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
  )
}
