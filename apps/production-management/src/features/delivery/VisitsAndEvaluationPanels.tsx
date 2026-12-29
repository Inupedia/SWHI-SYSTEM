import { useState } from 'react'
import { Button, DatePicker, Input, Panel, SelectControl, Textarea, ToneBadge } from '@swhi/system-ui'
import { Empty, FormField, SectionHeading, Status } from '@swhi/system-ui/patterns'
import type {
  CustomerVisit,
  Discipline,
  EvaluationReport,
  Person,
  SystemConfigRelease,
  TeamAppointment,
} from '@/types/domain'

export function CustomerVisitsPanel({
  projectId,
  visits,
  disciplines,
  teamAppointments,
  people,
  actorId,
  isLead,
  focusedVisitId,
  onCreateVisit,
  onRegisterFeedback,
  onRespondVisit,
  onConfirmVisit,
}: {
  projectId: string
  visits: CustomerVisit[]
  disciplines: Discipline[]
  teamAppointments: TeamAppointment[]
  people: Person[]
  actorId: string
  isLead: boolean
  focusedVisitId: string | null
  onCreateVisit: (input: { projectId: string; plannedDate: string; ownerId: string; focus: string }) => boolean
  onRegisterFeedback: (
    visitId: string,
    input: { feedback: string; disciplineId: string; assigneeId: string },
  ) => void
  onRespondVisit: (visitId: string, response: string) => void
  onConfirmVisit: (visitId: string, decision: '已销项' | '退回处理中', confirmation: string) => void
}) {
  const [visitDraft, setVisitDraft] = useState({ plannedDate: '', ownerId: actorId, focus: '' })
  const [visitAction, setVisitAction] = useState<
    Record<
      string,
      { feedback: string; disciplineId: string; assigneeId: string; response: string; confirmation: string }
    >
  >({})

  return (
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
              if (onCreateVisit({ projectId, ...visitDraft })) {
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
                />
              </FormField>
            </div>
            <div className="flex justify-end">
              <Button type="submit">保存回访计划</Button>
            </div>
          </form>
        ) : null}

        {visits.map((visit) => {
          const value = visitAction[visit.id] ?? {
            feedback: visit.feedback,
            disciplineId: visit.assignedDisciplineId ?? '',
            assigneeId: visit.assignedPersonId ?? '',
            response: '',
            confirmation: '',
          }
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
                      onChange={(event) =>
                        setVisitAction((current) => ({
                          ...current,
                          [visit.id]: { ...value, feedback: event.target.value },
                        }))
                      }
                      className="min-h-16 text-control"
                    />
                  </FormField>
                  <FormField label="责任专业">
                    <SelectControl
                      label="回访责任专业"
                      value={value.disciplineId}
                      onChange={(next) =>
                        setVisitAction((current) => ({
                          ...current,
                          [visit.id]: { ...value, disciplineId: next, assigneeId: '' },
                        }))
                      }
                      options={[
                        { value: '', label: '选择专业' },
                        ...disciplines
                          .filter((discipline) =>
                            teamAppointments.some(
                              (item) =>
                                item.projectId === projectId && item.disciplineId === discipline.id && item.active,
                            ),
                          )
                          .map((discipline) => ({ value: discipline.id, label: discipline.name })),
                      ]}
                    />
                  </FormField>
                  <FormField label="处理责任人">
                    <SelectControl
                      label="回访处理人"
                      value={value.assigneeId}
                      onChange={(next) =>
                        setVisitAction((current) => ({
                          ...current,
                          [visit.id]: { ...value, assigneeId: next },
                        }))
                      }
                      options={[
                        { value: '', label: '选择任命人员' },
                        ...teamAppointments
                          .filter(
                            (item) =>
                              item.projectId === projectId && item.disciplineId === value.disciplineId && item.active,
                          )
                          .map((item) => ({
                            value: item.personId,
                            label: people.find((person) => person.id === item.personId)?.name ?? '项目成员',
                          })),
                      ]}
                    />
                  </FormField>
                  {!['已销项', '待反馈确认'].includes(visit.status) ? (
                    <div className="flex justify-end sm:col-span-2">
                      <Button
                        variant="outline"
                        size="sm"
                        type="button"
                        onClick={() =>
                          onRegisterFeedback(visit.id, {
                            feedback: value.feedback,
                            disciplineId: value.disciplineId,
                            assigneeId: value.assigneeId,
                          })
                        }
                      >
                        保存意见并分派
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {visit.status === '处理中' && visit.assignedPersonId === actorId ? (
                <FormField
                  label="专业处理方案"
                  className="rounded-lg border border-border bg-muted/30 p-3"
                  htmlFor={`visit-response-${visit.id}`}
                >
                  <Textarea
                    id={`visit-response-${visit.id}`}
                    rows={2}
                    value={value.response}
                    onChange={(event) =>
                      setVisitAction((current) => ({
                        ...current,
                        [visit.id]: { ...value, response: event.target.value },
                      }))
                    }
                    className="min-h-16 text-control"
                  />
                  <div className="flex justify-end">
                    <Button
                      variant="outline"
                      size="sm"
                      type="button"
                      onClick={() => onRespondVisit(visit.id, value.response)}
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
                    size="sm"
                    value={value.confirmation}
                    onChange={(event) =>
                      setVisitAction((current) => ({
                        ...current,
                        [visit.id]: { ...value, confirmation: event.target.value },
                      }))
                    }
                    placeholder="记录反馈确认意见"
                    className="min-w-[180px] flex-1"
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    type="button"
                    onClick={() => onConfirmVisit(visit.id, '退回处理中', value.confirmation)}
                  >
                    退回
                  </Button>
                  <Button
                    size="sm"
                    type="button"
                    onClick={() => onConfirmVisit(visit.id, '已销项', value.confirmation)}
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
  )
}

export function PostEvaluationPanel({
  projectId,
  evaluations,
  activeConfig,
  people,
  actorId,
  isLead,
  focusedEvaluationId,
  onSubmitEvaluation,
  onReviewEvaluation,
}: {
  projectId: string
  evaluations: EvaluationReport[]
  activeConfig: SystemConfigRelease | undefined
  people: Person[]
  actorId: string
  isLead: boolean
  focusedEvaluationId: string | null
  onSubmitEvaluation: (input: {
    projectId: string
    reportName: string
    conclusion: string
    knowledgeRef: string
    evidenceName: string
    reviewerId: string
  }) => boolean
  onReviewEvaluation: (reportId: string, decision: '通过' | '退回', note: string) => void
}) {
  const [evaluationDraft, setEvaluationDraft] = useState({
    reportName: '',
    conclusion: '',
    knowledgeRef: '',
    evidenceName: '',
    reviewerId: '',
  })
  const [notes, setNotes] = useState<Record<string, string>>({})

  return (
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
              if (
                onSubmitEvaluation({
                  projectId,
                  ...evaluationDraft,
                  reviewerId: evaluationDraft.reviewerId || defaultReviewerId,
                })
              ) {
                setEvaluationDraft({
                  reportName: '',
                  conclusion: '',
                  knowledgeRef: '',
                  evidenceName: '',
                  reviewerId: '',
                })
              }
            }}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="报告名称" htmlFor="evaluation-report-name">
                <Input
                  id="evaluation-report-name"
                  value={evaluationDraft.reportName}
                  onChange={(event) =>
                    setEvaluationDraft((current) => ({ ...current, reportName: event.target.value }))
                  }
                />
              </FormField>
              <FormField label="审议人">
                <SelectControl
                  label="后评价审议人"
                  value={
                    evaluationDraft.reviewerId ||
                    activeConfig?.approvalRoutes.find((item) => item.process === '后评价审议')?.approverIds[0] ||
                    ''
                  }
                  onChange={(value) => setEvaluationDraft((current) => ({ ...current, reviewerId: value }))}
                  options={(
                    activeConfig?.approvalRoutes.find((item) => item.process === '后评价审议')?.approverIds ?? []
                  ).map((id) => ({
                    value: id,
                    label: people.find((person) => person.id === id)?.name ?? id,
                  }))}
                />
              </FormField>
              <FormField label="评价结论" htmlFor="evaluation-conclusion" className="sm:col-span-2">
                <Textarea
                  id="evaluation-conclusion"
                  rows={3}
                  value={evaluationDraft.conclusion}
                  onChange={(event) =>
                    setEvaluationDraft((current) => ({ ...current, conclusion: event.target.value }))
                  }
                  className="min-h-20 text-control"
                />
              </FormField>
              <FormField label="报告文件引用" htmlFor="evaluation-evidence">
                <Input
                  id="evaluation-evidence"
                  value={evaluationDraft.evidenceName}
                  onChange={(event) =>
                    setEvaluationDraft((current) => ({ ...current, evidenceName: event.target.value }))
                  }
                />
              </FormField>
              <FormField label="知识系统引用（可选）" htmlFor="evaluation-knowledge">
                <Input
                  id="evaluation-knowledge"
                  value={evaluationDraft.knowledgeRef}
                  onChange={(event) =>
                    setEvaluationDraft((current) => ({ ...current, knowledgeRef: event.target.value }))
                  }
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
                  {people.find((person) => person.id === report.authorId)?.name} · 审议人{' '}
                  {people.find((person) => person.id === report.reviewerId)?.name}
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
              <small className="block text-supporting leading-relaxed text-muted-foreground">
                审议意见：{report.reviewNote}
              </small>
            ) : null}
            {report.status === '待审议' && report.reviewerId === actorId ? (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/30 p-2">
                <Input
                  aria-label="后评价审议意见"
                  size="sm"
                  value={notes[report.id] ?? ''}
                  onChange={(event) =>
                    setNotes((current) => ({ ...current, [report.id]: event.target.value }))
                  }
                  placeholder="审议意见"
                  className="min-w-[160px] flex-1"
                />
                <Button
                  variant="outline"
                  size="sm"
                  type="button"
                  onClick={() => onReviewEvaluation(report.id, '退回', notes[report.id] ?? '')}
                >
                  退回
                </Button>
                <Button
                  size="sm"
                  type="button"
                  onClick={() => onReviewEvaluation(report.id, '通过', notes[report.id] ?? '')}
                >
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
  )
}
