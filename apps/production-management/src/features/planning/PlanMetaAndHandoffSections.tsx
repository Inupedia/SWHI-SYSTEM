import { Check, GitBranch } from '@swhi/system-ui/icons'
import {
  Button,
  Checkbox,
  Input,
  Label,
  ScrollArea,
  Textarea,
  ToneBadge,
} from '@swhi/system-ui'
import { FormField, SectionHeading, Status } from '@swhi/system-ui/patterns'
import type { PlanVersion, TeamAppointment } from '@/types/domain'
import { personName, todayDate, type PlanMeta } from './planning-helpers'

export function PlanMetaAndHandoffSections({
  plan,
  meta,
  setMeta,
  editable,
  canEditPlanContents,
  people,
  disciplines,
  disciplineIds,
  teamAppointments,
  actorId,
  busy,
  handoffDrafts,
  setHandoffDrafts,
  onConfirmHandoff,
}: {
  plan: PlanVersion
  meta: PlanMeta
  setMeta: (update: (current: PlanMeta) => PlanMeta) => void
  editable: boolean
  canEditPlanContents: boolean
  people: { id: string; name: string; department: string }[]
  disciplines: { id: string; name: string }[]
  disciplineIds: string[]
  teamAppointments: TeamAppointment[]
  actorId: string
  busy: boolean
  handoffDrafts: Record<string, string>
  setHandoffDrafts: (update: (current: Record<string, string>) => Record<string, string>) => void
  onConfirmHandoff: (disciplineId: string, disciplineName: string) => void
}) {
  return (
    <>
      <section className="rounded-xl border border-border bg-card">
        <div className="border-b border-border p-4">
          <SectionHeading
            title="策划书说明"
            actions={<ToneBadge tone="brand">版本 {plan.versionNo}</ToneBadge>}
          />
        </div>
        <div className="grid gap-3 p-4 md:grid-cols-2">
          <FormField label="设计方案" htmlFor="plan-design-scheme">
            <Textarea
              id="plan-design-scheme"
              rows={3}
              className="min-h-20 text-control"
              value={meta.designScheme}
              disabled={!editable || !canEditPlanContents}
              onChange={(event) =>
                setMeta((current) => ({ ...current, designScheme: event.target.value }))
              }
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
              onChange={(event) =>
                setMeta((current) => ({ ...current, reviewScope: event.target.value }))
              }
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
              onChange={(event) =>
                setMeta((current) => ({ ...current, riskAssessment: event.target.value }))
              }
              placeholder="记录关键风险、影响范围和需持续核对的条件"
            />
          </FormField>
          <fieldset className="grid gap-2 md:col-span-2">
            <legend className="text-supporting font-medium tracking-wide text-muted-foreground">
              计划发放范围
            </legend>
            <ScrollArea
              className="max-h-56 rounded-lg border border-border bg-muted/20"
              contentClassName="grid gap-1.5 p-2 sm:grid-cols-2"
            >
              {people.map((person) => (
                <div
                  key={person.id}
                  className="flex items-center gap-2 rounded-md bg-card px-2.5 py-2"
                >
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
                    <small className="block truncate text-supporting text-muted-foreground">
                      {person.department}
                    </small>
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
                      {actorMayConfirm
                        ? '请确认本专业输入、成果和交接日期。'
                        : `待 ${personName(leadId, people)} 确认`}
                    </span>
                  </div>
                )}
                {!handoff && editable && actorMayConfirm && (
                  <div className="flex w-full items-center gap-2 sm:w-auto">
                    <Input
                      className="min-w-[140px] flex-1"
                      aria-label={`${discipline?.name}交接确认意见`}
                      placeholder="确认本专业交接安排"
                      value={handoffDrafts[disciplineId] ?? ''}
                      onChange={(event) =>
                        setHandoffDrafts((current) => ({
                          ...current,
                          [disciplineId]: event.target.value,
                        }))
                      }
                    />
                    <Button
                      type="button"
                      variant="outline"
                      className="shrink-0"
                      disabled={busy || !(handoffDrafts[disciplineId] ?? '').trim()}
                      onClick={() => onConfirmHandoff(disciplineId, discipline?.name ?? '专业')}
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
            <p className="px-4 py-4 text-supporting text-muted-foreground">
              目录中尚未配置专业工作包。
            </p>
          )}
        </div>
      </section>
    </>
  )
}
