import { useState } from 'react'
import { Building2, Layers, Plus, ShieldCheck } from '@swhi/system-ui/icons'
import {
  Button,
  DatePicker,
  Input,
  Panel,
  SegmentedControl,
  SelectControl,
  Textarea,
  ToneBadge,
} from '@swhi/system-ui'
import { Empty, FormField, SectionHeading, Status, useConfirm } from '@swhi/system-ui/patterns'
import type { CloseoutCheck, CloseoutRecord, Person, Stage } from '@/types/domain'

const formatTime = (value: string) => value.slice(0, 16).replace('T', ' ')

export function ClosingReadinessPanel({
  projectId,
  stageId,
  stage,
  stages,
  scope,
  setScope,
  readiness,
  closeouts,
  people,
  actorId,
  isLead,
  focusedCloseoutId,
  onRequestClose,
  onDecideClose,
  onRequestReopen,
  onDecideReopen,
  onUpdateFollowup,
}: {
  projectId: string
  stageId: string
  stage: Stage
  stages: Stage[]
  scope: '阶段' | '工程'
  setScope: (next: '阶段' | '工程') => void
  readiness: CloseoutCheck[]
  closeouts: CloseoutRecord[]
  people: Person[]
  actorId: string
  isLead: boolean
  focusedCloseoutId: string | null
  onRequestClose: (input: {
    projectId: string
    scope: '阶段' | '工程'
    stageId?: string
    checks: CloseoutCheck[]
    reason: string
  }) => boolean
  onDecideClose: (recordId: string, decision: '同意' | '退回', note: string) => boolean
  onRequestReopen: (recordId: string, reason: string, scope: string) => boolean
  onDecideReopen: (recordId: string, decision: '同意' | '退回', note: string) => void
  onUpdateFollowup: (recordId: string, checkId: string, status: CloseoutCheck['status'], evidence: string) => void
}) {
  const confirm = useConfirm()
  const [closeReason, setCloseReason] = useState('')
  const [followups, setFollowups] = useState<
    Array<{ title: string; ownerId: string; dueDate: string; evidence: string }>
  >([])
  const [reopen, setReopen] = useState({ reason: '', scope: '' })
  const [notes, setNotes] = useState<Record<string, string>>({})

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <Panel className="overflow-hidden">
        <div className="border-b border-border p-4">
          <SectionHeading
            title="关闭条件检查"
            actions={
              <ToneBadge tone={readiness.length ? 'danger' : 'success'}>{readiness.length} 项阻断</ToneBadge>
            }
          />
        </div>
        <div className="space-y-3 p-4">
          <SegmentedControl
            ariaLabel="关闭范围"
            size="sm"
            value={scope}
            onValueChange={(value) => {
              if (value === '阶段' || value === '工程') setScope(value)
            }}
            options={[
              { value: '阶段', label: '当前阶段', icon: <Layers size={14} aria-hidden="true" /> },
              { value: '工程', label: '整个工程', icon: <Building2 size={14} aria-hidden="true" /> },
            ]}
          />
          {scope === '阶段' && stage.status === '已关闭' ? (
            <p className="rounded-lg border border-warning/20 bg-warning-soft px-3 py-2 text-supporting leading-relaxed text-warning">
              本阶段当前已关闭；需更改冻结业务时，在关闭记录中提出指定范围的重开申请。
            </p>
          ) : null}
          {readiness.map((check) => (
            <div
              key={check.id}
              className="flex items-start gap-2.5 rounded-lg border border-danger/20 bg-danger-soft/40 p-2.5"
            >
              <span className="grid size-7 shrink-0 place-items-center rounded-md bg-danger-soft text-danger">
                <ShieldCheck size={15} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <strong className="block text-control font-medium text-foreground">{check.title}</strong>
                <small className="mt-0.5 block text-supporting leading-relaxed text-muted-foreground">
                  {check.basis}
                </small>
              </div>
              <ToneBadge tone="danger">阻断</ToneBadge>
            </div>
          ))}
          {!readiness.length ? (
            <p className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-supporting leading-relaxed text-muted-foreground">
              当前源业务未发现阻断项。未完尾款、保证金等需作为非阻断遗留登记责任人和期限。
            </p>
          ) : null}

          {isLead ? (
            <form
              onSubmit={(event) => {
                event.preventDefault()
                setFollowups((current) => [...current, { title: '', ownerId: '', dueDate: '', evidence: '' }])
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-border px-3 py-2">
                <div className="min-w-0">
                  <h3 className="text-control font-semibold text-foreground">非阻断跟踪项</h3>
                  <p className="mt-0.5 text-supporting leading-relaxed text-muted-foreground">
                    尾款和保证金默认不阻断关闭；仅按合同明确要求由配置列为阻断。
                  </p>
                </div>
                <Button variant="outline" size="xs" type="submit">
                  <Plus size={13} aria-hidden="true" />
                  添加遗留事项
                </Button>
              </div>
            </form>
          ) : null}

          {followups.map((item, index) => (
            <div key={index} className="grid gap-2 rounded-lg border border-border p-2.5 sm:grid-cols-3">
              <FormField label="事项" htmlFor={`closeout-followup-title-${index}`}>
                <Input
                  id={`closeout-followup-title-${index}`}
                  value={item.title}
                  onChange={(event) =>
                    setFollowups((current) =>
                      current.map((row, i) => (i === index ? { ...row, title: event.target.value } : row)),
                    )
                  }
                />
              </FormField>
              <FormField label="责任人">
                <SelectControl
                  label={`遗留项责任人 ${index + 1}`}
                  value={item.ownerId}
                  onChange={(value) =>
                    setFollowups((current) =>
                      current.map((row, i) => (i === index ? { ...row, ownerId: value } : row)),
                    )
                  }
                  options={[{ value: '', label: '指定责任人' }, ...people.map((p) => ({ value: p.id, label: p.name }))]}
                />
              </FormField>
              <FormField label="跟踪期限" htmlFor={`closeout-followup-due-${index}`}>
                <DatePicker
                  id={`closeout-followup-due-${index}`}
                  value={item.dueDate}
                  onChange={(nextDate) =>
                    setFollowups((current) =>
                      current.map((row, i) => (i === index ? { ...row, dueDate: nextDate } : row)),
                    )
                  }
                />
              </FormField>
            </div>
          ))}

          <FormField label="关闭申请说明" htmlFor="closeout-close-reason">
            <Textarea
              id="closeout-close-reason"
              rows={2}
              value={closeReason}
              onChange={(event) => setCloseReason(event.target.value)}
              className="min-h-16 text-control"
            />
          </FormField>
          <div className="flex justify-end">
            <Button
              type="button"
              disabled={!isLead || readiness.length > 0}
              onClick={() => {
                if (
                  onRequestClose({
                    projectId,
                    scope,
                    stageId: scope === '阶段' ? stageId : undefined,
                    checks: [
                      ...readiness,
                      ...followups.map(
                        (item, index): CloseoutCheck => ({
                          id: `followup-${index}`,
                          title: item.title,
                          ownerId: item.ownerId,
                          dueDate: item.dueDate,
                          evidence: item.evidence,
                          blocking: false,
                          status: '跟踪中',
                          basis: '关闭后继续跟踪',
                        }),
                      ),
                    ],
                    reason: closeReason,
                  })
                ) {
                  setCloseReason('')
                  setFollowups([])
                }
              }}
            >
              提交关闭审批
            </Button>
          </div>
        </div>
      </Panel>

      <Panel className="overflow-hidden">
        <div className="border-b border-border p-4">
          <SectionHeading title="关闭与重开记录" actions={<ToneBadge tone="neutral">{closeouts.length} 条</ToneBadge>} />
        </div>
        <div className="divide-y divide-border">
          {closeouts.map((record) => (
            <article key={record.id} className="space-y-2.5 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <strong className="block text-control font-semibold text-foreground">
                    {record.scope === '工程' ? '整个工程' : stages.find((item) => item.id === record.stageId)?.name}
                  </strong>
                  <small className="mt-0.5 block text-supporting text-muted-foreground">
                    {formatTime(record.updatedAt)} · 审批人{' '}
                    {people.find((person) => person.id === record.approverId)?.name}
                  </small>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Status value={record.status} />
                  {focusedCloseoutId === record.id ? <ToneBadge tone="brand">当前待办</ToneBadge> : null}
                </div>
              </div>
              <p className="text-control leading-relaxed text-foreground">
                {record.requestReason || record.reopenScope}
              </p>
              {record.decisionNote ? (
                <small className="block text-supporting leading-relaxed text-muted-foreground">
                  最近意见：{record.decisionNote}
                </small>
              ) : null}

              {record.status === '关闭待审批' && record.approverId === actorId ? (
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/30 p-2">
                  <Input
                    aria-label="关闭审批意见"
                    size="sm"
                    value={notes[`close:${record.id}`] ?? ''}
                    onChange={(event) =>
                      setNotes((current) => ({ ...current, [`close:${record.id}`]: event.target.value }))
                    }
                    placeholder="关闭审批意见"
                    className="min-w-[160px] flex-1"
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    type="button"
                    onClick={() => onDecideClose(record.id, '退回', notes[`close:${record.id}`] ?? '')}
                  >
                    退回
                  </Button>
                  <Button
                    size="sm"
                    type="button"
                    onClick={() => {
                      void confirm({
                        title: `确认批准关闭${record.scope === '工程' ? '整个工程' : '当前阶段'}？`,
                        description:
                          '批准关闭后将冻结该范围内所有任务、工时与协同业务修改，后续需重新审批方可恢复。',
                        confirmLabel: '批准关闭',
                        tone: 'danger',
                      }).then((ok) => {
                        if (!ok) return
                        if (onDecideClose(record.id, '同意', notes[`close:${record.id}`] ?? '')) {
                          setNotes((current) => ({ ...current, [`close:${record.id}`]: '' }))
                        }
                      })
                    }}
                  >
                    批准关闭
                  </Button>
                </div>
              ) : null}

              {record.status === '重开待审批' && record.approverId === actorId ? (
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/30 p-2">
                  <Input
                    aria-label="重开审批意见"
                    size="sm"
                    value={notes[`reopen:${record.id}`] ?? ''}
                    onChange={(event) =>
                      setNotes((current) => ({ ...current, [`reopen:${record.id}`]: event.target.value }))
                    }
                    placeholder="重开审批意见"
                    className="min-w-[160px] flex-1"
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    type="button"
                    onClick={() => onDecideReopen(record.id, '退回', notes[`reopen:${record.id}`] ?? '')}
                  >
                    驳回
                  </Button>
                  <Button
                    size="sm"
                    type="button"
                    onClick={() => onDecideReopen(record.id, '同意', notes[`reopen:${record.id}`] ?? '')}
                  >
                    批准重开
                  </Button>
                </div>
              ) : null}

              {record.status === '已关闭' && isLead ? (
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/30 p-2">
                  <Input
                    aria-label="重开原因"
                    size="sm"
                    value={reopen.reason}
                    onChange={(event) => setReopen((current) => ({ ...current, reason: event.target.value }))}
                    placeholder="申请重开的原因"
                    className="min-w-[140px] flex-1"
                  />
                  <Input
                    aria-label="重开范围"
                    size="sm"
                    value={reopen.scope}
                    onChange={(event) => setReopen((current) => ({ ...current, scope: event.target.value }))}
                    placeholder="明确恢复的业务范围"
                    className="min-w-[140px] flex-1"
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    type="button"
                    onClick={() => {
                      if (onRequestReopen(record.id, reopen.reason, reopen.scope)) {
                        setReopen({ reason: '', scope: '' })
                      }
                    }}
                  >
                    申请重开
                  </Button>
                </div>
              ) : null}

              {record.checks
                .filter((check) => !check.blocking)
                .map((check) => (
                  <FollowupItem
                    key={check.id}
                    check={check}
                    recordId={record.id}
                    actorId={actorId}
                    isLead={isLead}
                    people={people}
                    onUpdate={(status, evidence) => onUpdateFollowup(record.id, check.id, status, evidence)}
                  />
                ))}

              <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-2.5">
                {record.events.map((event) => (
                  <article key={event.id}>
                    <strong className="block text-control font-medium text-foreground">{event.action}</strong>
                    <p className="mt-0.5 text-supporting leading-relaxed text-muted-foreground">{event.detail}</p>
                    <small className="mt-0.5 block text-supporting text-muted-foreground">
                      {people.find((person) => person.id === event.actorId)?.name} · {formatTime(event.createdAt)}
                    </small>
                  </article>
                ))}
              </div>
            </article>
          ))}
          {!closeouts.length ? (
            <div className="p-4">
              <Empty title="尚无关闭申请" detail="通过实时阻断检查后，可建立阶段或工程关闭申请。" />
            </div>
          ) : null}
        </div>
      </Panel>
    </div>
  )
}

function FollowupItem({
  check,
  recordId,
  actorId,
  isLead,
  people,
  onUpdate,
}: {
  check: CloseoutCheck
  recordId: string
  actorId: string
  isLead: boolean
  people: Array<{ id: string; name: string }>
  onUpdate: (status: CloseoutCheck['status'], evidence: string) => void
}) {
  const [status, setStatus] = useState(check.status)
  const [evidence, setEvidence] = useState(check.evidence)
  const [show, setShow] = useState(false)
  return (
    <div className="rounded-lg border border-border p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <strong className="block text-control font-medium text-foreground">{check.title}</strong>
          <small className="mt-0.5 block text-supporting text-muted-foreground">
            {people.find((person) => person.id === check.ownerId)?.name ?? '未指派'} · 截止 {check.dueDate} ·{' '}
            {check.status}
          </small>
        </div>
        {check.ownerId === actorId || isLead ? (
          <Button variant="ghost" size="xs" className="px-2" type="button" onClick={() => setShow((v) => !v)}>
            更新跟踪
          </Button>
        ) : null}
      </div>
      {show ? (
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <FormField label="跟踪状态">
            <SelectControl
              label={`跟踪状态 ${recordId}`}
              value={status}
              onChange={(value) => setStatus(value as CloseoutCheck['status'])}
              options={['跟踪中', '已完成'].map((value) => ({ value, label: value }))}
              width="compact"
            />
          </FormField>
          <Input
            aria-label="处理凭据 / 结果"
            value={evidence}
            onChange={(event) => setEvidence(event.target.value)}
            placeholder="处理凭据 / 结果"
            className="min-w-[160px] flex-1"
          />
          <Button variant="outline" type="button" onClick={() => onUpdate(status, evidence)}>
            保存
          </Button>
        </div>
      ) : null}
    </div>
  )
}
