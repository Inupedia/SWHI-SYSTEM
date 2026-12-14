import { useState } from 'react'
import { Activity, ArrowDownRight, Check, ClipboardCheck, ListChecks } from '@swhi/system-ui/icons'
import { cn } from '@swhi/system-ui/lib/cn'
import {
  Empty,
  KeyValue,
  Panel,
  SectionHeading,
  SelectControl,
  Status,
  ToneBadge,
} from '@swhi/system-ui/patterns/patterns'
import { TableViewport, WorkspaceChoice } from '@swhi/system-ui/patterns/workspace'
import { Button } from '@swhi/system-ui/ui/button'
import { Label } from '@swhi/system-ui/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@swhi/system-ui/ui/table'
import { Textarea } from '@swhi/system-ui/ui/textarea'
import { planVersionNodes } from '@/app/planning-utils'
import { dateText } from '@/app/utils'
import type { PlanningData } from '@/services/planning'
import type { Discipline, Person, PlanNode, ProgressReport, Stage } from '@/types/domain'
import { disciplineName, initials, latestByTime, progressTones, progressWidth } from './shared'

export interface ProgressFeedbackTabProps {
  stage: Stage
  actorId: string
  planningData: PlanningData
  disciplines: Discipline[]
  appointedDisciplines: string[]
  packages: PlanNode[]
  visiblePackages: PlanNode[]
  currentReports: ProgressReport[]
  pendingReviews: ProgressReport[]
  nodeById: Map<string, PlanNode>
  personById: Map<string, Person>
  activeSelectedNodeId: string
  activeWorkForActor: boolean
  linkedReportId: string
  onClearLinkedReport: () => void
  disciplineFilter: string
  setDisciplineFilter: (value: string) => void
  showDelayedOnly: boolean
  setShowDelayedOnly: (value: boolean) => void
  onSelectReportNode: (nodeId: string) => void
  busy: boolean
  runAction: (action: () => unknown, success: string) => boolean
  onReviewProgress: (reportId: string, actorId: string, result: '已核对' | '退回', note: string) => unknown
}

export function ProgressFeedbackTab({
  stage,
  actorId,
  planningData,
  disciplines,
  appointedDisciplines,
  packages,
  visiblePackages,
  currentReports,
  pendingReviews,
  nodeById,
  personById,
  activeSelectedNodeId,
  activeWorkForActor,
  linkedReportId,
  onClearLinkedReport,
  disciplineFilter,
  setDisciplineFilter,
  showDelayedOnly,
  setShowDelayedOnly,
  onSelectReportNode,
  busy,
  runAction,
  onReviewProgress,
}: ProgressFeedbackTabProps) {
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({})

  const progressTone = (disciplineId: string | null) => {
    const index = disciplines.findIndex((item) => item.id === disciplineId)
    return progressTones[(index < 0 ? 0 : index) % progressTones.length]
  }

  return (
    <>
      {linkedReportId
        ? (() => {
            const report = currentReports.find((item) => item.id === linkedReportId)
            if (!report) {
              return (
                <Panel className="p-4">
                  <p role="status" className="text-control text-muted-foreground">
                    该报告已不可用。
                  </p>
                </Panel>
              )
            }
            const baseline = planningData.versions.find((version) => version.id === report.baselineVersionId)
            const linkedNode = planVersionNodes(planningData, baseline ?? null).find(
              (node) => node.id === report.nodeId,
            )
            return (
              <section aria-labelledby="linked-report-title">
                <Panel as="div" className="overflow-hidden">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border p-4">
                    <div className="min-w-0">
                      <h2
                        id="linked-report-title"
                        className="flex items-center gap-2 text-section-title font-semibold wrap-anywhere text-foreground"
                      >
                        <ClipboardCheck size={16} className="text-muted-foreground" aria-hidden="true" />
                        进度报告记录
                      </h2>
                      <p className="mt-1 text-supporting leading-relaxed text-muted-foreground">
                        {linkedNode?.name ?? (report.nodeId ? '历史计划节点' : stage.name)} ·{' '}
                        {baseline?.versionNo ?? '历史基线'} · 第 {report.revision} 次报告
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-8 text-muted-foreground"
                      onClick={onClearLinkedReport}
                    >
                      关闭记录
                    </Button>
                  </div>
                  <div className="space-y-3 p-4">
                    <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <KeyValue label="实际进度">
                        <span className="tabular font-semibold">{report.reportedProgress}%</span>
                      </KeyValue>
                      <KeyValue label="质量状态">{report.qualityStatus}</KeyValue>
                      <KeyValue label="核对状态">{report.status}</KeyValue>
                      <KeyValue label="报告人">{personById.get(report.reporterId)?.name ?? '未知'}</KeyValue>
                    </dl>
                    <p className="text-control leading-relaxed text-muted-foreground">
                      <strong className="font-semibold text-foreground">成果或办理事实依据</strong>{' '}
                      {report.progressEvidence}
                    </p>
                    <p className="text-supporting leading-relaxed text-muted-foreground">
                      报告日期 {dateText(report.reportedAt)} · 核对人{' '}
                      {personById.get(report.reviewerId)?.name ?? '未知'}
                      {report.reviewedAt ? ` · 核对日期 ${dateText(report.reviewedAt)}` : ''}
                    </p>
                    {report.reviewNote ? (
                      <p className="text-supporting leading-relaxed text-muted-foreground">
                        <strong className="font-semibold text-foreground">核对意见</strong> {report.reviewNote}
                      </p>
                    ) : null}
                    <p className="text-supporting leading-relaxed text-muted-foreground">
                      实际 {report.actualStart || '—'} 至 {report.actualEnd || '—'} · 预计{' '}
                      {report.forecastStart || '—'} 至 {report.forecastEnd || '—'}
                    </p>
                  </div>
                </Panel>
              </section>
            )
          })()
        : null}

      <Panel className="overflow-hidden">
        <div className="border-b border-border p-4">
          <SectionHeading
            icon={Activity}
            title="专业进度"
            description="报告记录必须有成果或办理事实依据，100% 仅限质量通过后填写。"
            actions={
              <div className="flex flex-wrap items-end gap-2">
                <Button
                  type="button"
                  variant={showDelayedOnly ? 'secondary' : 'outline'}
                  className="h-10 gap-1.5"
                  aria-pressed={showDelayedOnly}
                  onClick={() => setShowDelayedOnly(!showDelayedOnly)}
                >
                  <ArrowDownRight size={14} aria-hidden="true" />
                  仅看预计延期
                </Button>
                <SelectControl
                  label="筛选专业"
                  value={disciplineFilter}
                  onChange={setDisciplineFilter}
                  options={[
                    { value: 'all', label: '全部专业' },
                    ...appointedDisciplines.map((id) => ({ value: id, label: disciplineName(id, disciplines) })),
                  ]}
                  size="standard"
                />
              </div>
            }
          />
        </div>
        <div className="p-4">
          {visiblePackages.length ? (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {visiblePackages.map((node) => {
                const report = latestByTime(currentReports.filter((item) => item.nodeId === node.id))
                const owner = personById.get(node.ownerId ?? '')
                const delayed = Boolean(report?.forecastEnd && node.endDate && report.forecastEnd > node.endDate)
                const selected = activeSelectedNodeId === node.id
                const width = progressWidth(report?.reportedProgress)
                return (
                  <div key={node.id} className="h-full">
                    <WorkspaceChoice
                      selected={selected}
                      onClick={() => onSelectReportNode(node.id)}
                      className={cn(
                        'flex h-full w-full flex-col gap-2.5 rounded-xl p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        selected
                          ? 'bg-accent/70 ring-1 ring-inset ring-primary/25'
                          : 'bg-surface-secondary/75 hover:bg-surface-secondary',
                      )}
                    >
                      <span className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex h-5 items-center rounded-full bg-accent px-2 text-supporting font-medium leading-none text-accent-foreground">
                          {disciplineName(node.disciplineId, disciplines)}
                        </span>
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 text-supporting',
                            delayed ? 'font-medium text-warning' : 'text-muted-foreground',
                          )}
                        >
                          {delayed ? (
                            <>
                              <ArrowDownRight size={13} aria-hidden="true" />
                              预计延期
                            </>
                          ) : (
                            '计划内'
                          )}
                        </span>
                      </span>
                      <strong className="line-clamp-2 text-control font-semibold leading-snug text-foreground">
                        {node.name}
                      </strong>
                      <span className="flex items-center gap-1.5 text-supporting text-muted-foreground">
                        <span
                          className="grid size-6 shrink-0 place-items-center rounded-full border border-border bg-muted text-supporting font-medium text-foreground"
                          aria-hidden="true"
                        >
                          {initials(owner?.name)}
                        </span>
                        <span className="truncate">
                          {owner?.name ?? '未指定负责人'} · {dateText(node.startDate)} 至 {dateText(node.endDate)}
                        </span>
                      </span>
                      <span className="mt-auto block space-y-1">
                        <span className="block h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
                          <span
                            className={cn('block h-full rounded-full transition-[width]', progressTone(node.disciplineId))}
                            style={{ width: `${width}%` }}
                          />
                        </span>
                        <span className="flex items-center justify-between gap-2">
                          <strong className="tabular text-control font-semibold text-foreground">
                            {report ? `${report.reportedProgress}%` : '未填报'}
                          </strong>
                          <small className="min-w-0 truncate text-supporting text-muted-foreground">
                            {report ? `${report.status} · ${report.qualityStatus}` : '等待实际进度反馈'}
                          </small>
                        </span>
                      </span>
                      <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 border-t border-border pt-2 text-supporting text-muted-foreground">
                        <span>预计 {report?.forecastEnd ? dateText(report.forecastEnd) : '未反馈'}</span>
                        <span>
                          实际{' '}
                          {report?.actualEnd
                            ? dateText(report.actualEnd)
                            : report?.actualStart
                              ? `自 ${dateText(report.actualStart)} 起`
                              : '未开始'}
                        </span>
                      </span>
                    </WorkspaceChoice>
                  </div>
                )
              })}
            </div>
          ) : (
            <Empty
              title={packages.length ? '没有符合筛选条件的专业工作包' : '当前基线没有可跟踪的专业工作包'}
              detail={
                packages.length
                  ? '可清除专业或延期筛选查看全部工作包。'
                  : '先在策划计划中发布包含专业节点的批准基线。'
              }
              action={
                packages.length ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setDisciplineFilter('all')
                      setShowDelayedOnly(false)
                    }}
                  >
                    清除筛选
                  </Button>
                ) : undefined
              }
              className="min-h-[220px]"
            />
          )}
        </div>
      </Panel>

      <Panel className="overflow-hidden">
        <div className="border-b border-border p-4">
          <SectionHeading
            icon={ListChecks}
            title="待我核对"
            actions={<ToneBadge tone="warning">{pendingReviews.length} 项</ToneBadge>}
          />
        </div>
        {pendingReviews.length ? (
          <TableViewport className="max-h-[560px] rounded-none border-0" aria-label="待我核对的进度报告">
            <Table containerProps={null} className="min-w-[920px] text-control">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="pl-4">工作包 / 报告</TableHead>
                  <TableHead>成果或办理事实依据</TableHead>
                  <TableHead className="w-[280px]">核对意见</TableHead>
                  <TableHead className="pr-4 text-right">
                    <span className="sr-only">操作</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pendingReviews.map((report) => {
                  const node = nodeById.get(report.nodeId ?? '')
                  const noteId = `progress-review-${report.id}`
                  return (
                    <TableRow key={report.id} className="align-top">
                      <TableCell className="pl-4">
                        <strong className="block text-control font-semibold text-foreground">
                          {node?.name ?? stage.name}
                        </strong>
                        <span className="mt-0.5 block text-supporting text-muted-foreground">
                          {disciplineName(node?.disciplineId ?? null, disciplines)} ·{' '}
                          {personById.get(report.reporterId)?.name ?? '未知报告人'} · {report.reportedProgress}%
                        </span>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          <Status value="待核对" />
                        </div>
                      </TableCell>
                      <TableCell>
                        <p className="max-w-[420px] text-control leading-relaxed text-muted-foreground">
                          {report.progressEvidence}
                        </p>
                      </TableCell>
                      <TableCell className="align-top">
                        <div className="grid gap-1.5">
                          <Label htmlFor={noteId} className="text-control font-medium tracking-wide text-foreground">
                            核对意见
                            <span className="ml-0.5 font-semibold text-danger" aria-hidden="true">
                              *
                            </span>
                          </Label>
                          <Textarea
                            id={noteId}
                            value={reviewNotes[report.id] ?? ''}
                            onChange={(event) =>
                              setReviewNotes((current) => ({ ...current, [report.id]: event.target.value }))
                            }
                            placeholder="请填写核对结论或退回补充原因"
                            className="min-h-16 text-control"
                          />
                        </div>
                      </TableCell>
                      <TableCell className="pr-4 text-right">
                        <div className="flex flex-col items-end gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-8"
                            disabled={busy || !(reviewNotes[report.id] ?? '').trim()}
                            onClick={() => {
                              const note = (reviewNotes[report.id] ?? '').trim()
                              if (
                                runAction(
                                  () => onReviewProgress(report.id, actorId, '退回', note),
                                  '进度报告已退回，并保留意见。',
                                )
                              ) {
                                setReviewNotes((current) => {
                                  const next = { ...current }
                                  delete next[report.id]
                                  return next
                                })
                              }
                            }}
                          >
                            退回补充
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            className="h-8"
                            disabled={busy || !(reviewNotes[report.id] ?? '').trim()}
                            onClick={() => {
                              const note = (reviewNotes[report.id] ?? '').trim()
                              if (
                                runAction(
                                  () => onReviewProgress(report.id, actorId, '已核对', note),
                                  '进度报告已核对。',
                                )
                              ) {
                                setReviewNotes((current) => {
                                  const next = { ...current }
                                  delete next[report.id]
                                  return next
                                })
                              }
                            }}
                          >
                            <Check size={14} aria-hidden="true" />
                            确认核对
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </TableViewport>
        ) : (
          <div className="p-4">
            <Empty
              fill
              title="没有待我核对的进度"
              detail={activeWorkForActor ? '新报告提交后会出现在这里。' : '切换到该专业有效负责人演示身份后可核对。'}
            />
          </div>
        )}
      </Panel>
    </>
  )
}
