import { useState } from 'react'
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
import type { ImprovementAction, Person } from '@/types/domain'
import { controlClass, currentMonth, formGridClass, money, personName } from './shared'

export interface CommercialImprovementTabProps {
  projectId: string
  stageId: string
  actorId: string
  people: Person[]
  improvementActions: ImprovementAction[]
  isProjectLead: boolean
  runAction: (command: () => unknown, success: string) => boolean
  onAddImprovementAction: (
    actorId: string,
    input: Omit<ImprovementAction, 'id' | 'status' | 'createdAt' | 'updatedAt'>,
  ) => ImprovementAction
  onUpdateImprovementAction: (
    actionId: string,
    actorId: string,
    status: ImprovementAction['status'],
    result: string,
  ) => ImprovementAction
}

export function CommercialImprovementTab({
  projectId,
  stageId,
  actorId,
  people,
  improvementActions,
  isProjectLead,
  runAction,
  onAddImprovementAction,
  onUpdateImprovementAction,
}: CommercialImprovementTabProps) {
  const [improvementPeriod, setImprovementPeriod] = useState(currentMonth())
  const [deviation, setDeviation] = useState('')
  const [cause, setCause] = useState('')
  const [actionOwner, setActionOwner] = useState('')
  const [actionDue, setActionDue] = useState('')

  return (
    <Panel className="overflow-hidden">
      <div className="border-b border-border p-4">
        <SectionHeading
          title="经营偏差与改进"
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <ToneBadge tone="brand">{improvementActions.length} 项</ToneBadge>
              <Button
                type="submit"
                form="improvement-action-form"
                variant="outline"
                size="sm"
                className="h-9"
                disabled={!isProjectLead}
                title={isProjectLead ? '记录改进措施' : '仅项目设总可记录改进措施'}
              >
                记录措施
              </Button>
            </div>
          }
        />
      </div>
      <div className="space-y-4 p-4">
        {isProjectLead && (
          <form
            id="improvement-action-form"
            className="space-y-3 rounded-xl bg-surface-secondary/75 p-3.5 sm:p-4"
            onSubmit={(event) => {
              event.preventDefault()
              const ok = runAction(
                () =>
                  onAddImprovementAction(actorId, {
                    projectId,
                    stageId,
                    period: improvementPeriod,
                    deviationYuan: Number(deviation),
                    cause,
                    ownerId: actionOwner,
                    dueDate: actionDue,
                    result: '',
                  }),
                '改进措施已创建并分派责任人。',
              )
              if (ok) {
                setDeviation('')
                setCause('')
                setActionOwner('')
                setActionDue('')
              }
            }}
          >
            <div className={formGridClass}>
              <FormField label="偏差周期" htmlFor="commercial-improvement-period">
                <DatePicker
                  id="commercial-improvement-period"
                  type="month"
                  value={improvementPeriod}
                  onChange={setImprovementPeriod}
                  className={controlClass}
                />
              </FormField>
              <FormField label="偏差金额 (CNY)" htmlFor="commercial-deviation">
                <Input
                  id="commercial-deviation"
                  type="number"
                  step="0.01"
                  value={deviation}
                  onChange={(event) => setDeviation(event.target.value)}
                  className={controlClass}
                />
              </FormField>
              <FormField label="责任人">
                <SelectControl
                  label="改进措施责任人"
                  value={actionOwner}
                  onChange={setActionOwner}
                  options={[
                    { value: '', label: '选择责任人' },
                    ...people.map((item) => ({ value: item.id, label: item.name })),
                  ]}
                />
              </FormField>
              <FormField label="完成期限" htmlFor="commercial-action-due">
                <DatePicker
                  id="commercial-action-due"
                  value={actionDue}
                  onChange={setActionDue}
                  className={controlClass}
                />
              </FormField>
              <FormField label="偏差原因与措施" htmlFor="commercial-cause" className="sm:col-span-2">
                <Textarea
                  id="commercial-cause"
                  rows={2}
                  value={cause}
                  onChange={(event) => setCause(event.target.value)}
                  className="text-control"
                />
              </FormField>
            </div>
            <Button type="submit" variant="outline" className="h-10">
              记录改进措施
            </Button>
          </form>
        )}
        {improvementActions.length > 0 ? (
          <div className="divide-y divide-border/80 rounded-xl bg-surface-secondary/60">
            {improvementActions.map((action) => (
              <article
                className="grid gap-2.5 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start"
                key={action.id}
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="tabular text-control font-semibold text-foreground">
                      {action.period} · 偏差 {money(action.deviationYuan)}
                    </strong>
                    <Status value={action.status} />
                  </div>
                  <p className="text-supporting leading-relaxed text-muted-foreground">{action.cause}</p>
                  <small className="block text-supporting leading-relaxed text-muted-foreground">
                    {personName(people, action.ownerId)} · 截止 {action.dueDate}{' '}
                    {action.result ? `· ${action.result}` : ''}
                  </small>
                </div>
                {action.ownerId === actorId && action.status !== '已完成' && (
                  <Button
                    type="button"
                    variant="outline"
                    className="h-10 justify-self-start sm:justify-self-end"
                    onClick={() =>
                      runAction(
                        () =>
                          onUpdateImprovementAction(
                            action.id,
                            actorId,
                            '已完成',
                            '按责任计划完成改进，复核证据待接入。',
                          ),
                        '改进措施已标记完成并保留说明。',
                      )
                    }
                  >
                    标记完成
                  </Button>
                )}
              </article>
            ))}
          </div>
        ) : (
          <Empty title="暂无经营偏差记录" detail="由设总记录偏差原因与改进措施，并分派责任人。" />
        )}
      </div>
    </Panel>
  )
}
