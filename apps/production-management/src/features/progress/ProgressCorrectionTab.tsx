import { useState, type FormEvent } from 'react'
import { Plus, RefreshCw } from '@swhi/system-ui/icons'
import { FormField } from '@swhi/system-ui/patterns/form'
import {
  Empty,
  Panel,
  SectionHeading,
  SelectControl,
  Status,
  ToneBadge,
} from '@swhi/system-ui/patterns/patterns'
import { TableViewport } from '@swhi/system-ui/patterns/workspace'
import { Button } from '@swhi/system-ui/ui/button'
import { DatePicker } from '@swhi/system-ui/ui/date-picker'
import { Input } from '@swhi/system-ui/ui/input'
import { Label } from '@swhi/system-ui/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@swhi/system-ui/ui/table'
import { Textarea } from '@swhi/system-ui/ui/textarea'
import { dateText } from '@/app/utils'
import type { PlanningData } from '@/services/planning'
import type {
  Discipline,
  Person,
  PlanNode,
  ProgressCorrection,
  TeamAppointment,
} from '@/types/domain'
import { disciplineName } from './shared'

export interface ProgressCorrectionTabProps {
  projectId: string
  stageId: string
  actorId: string
  lead: boolean
  canManageCorrections: boolean
  busy: boolean
  planningData: PlanningData
  disciplines: Discipline[]
  packages: PlanNode[]
  appointments: TeamAppointment[]
  corrections: ProgressCorrection[]
  openCorrections: number
  nodeById: Map<string, PlanNode>
  personById: Map<string, Person>
  runAction: (action: () => unknown, success: string) => boolean
  onCreateCorrection: (
    projectId: string,
    stageId: string,
    actorId: string,
    input: { nodeId: string; ownerId: string; dueDate: string; action: string },
  ) => unknown
  onUpdateCorrection: (
    correctionId: string,
    actorId: string,
    status: ProgressCorrection['status'],
    result: string,
  ) => unknown
}

export function ProgressCorrectionTab({
  projectId,
  stageId,
  actorId,
  lead,
  canManageCorrections,
  busy,
  planningData,
  disciplines,
  packages,
  appointments,
  corrections,
  openCorrections,
  nodeById,
  personById,
  runAction,
  onCreateCorrection,
  onUpdateCorrection,
}: ProgressCorrectionTabProps) {
  const [correctionNodeId, setCorrectionNodeId] = useState('')
  const [correctionOwnerId, setCorrectionOwnerId] = useState('')
  const [correctionAction, setCorrectionAction] = useState('')
  const [correctionDue, setCorrectionDue] = useState('')
  const [correctionResults, setCorrectionResults] = useState<Record<string, string>>({})

  const activeCorrectionNodeId = correctionNodeId || packages[0]?.id || ''
  const ownersForCorrection = appointments.filter(
    (item) => item.disciplineId === nodeById.get(activeCorrectionNodeId)?.disciplineId,
  )
  const activeCorrectionOwnerId =
    correctionOwnerId ||
    ownersForCorrection.find((item) => item.role === '专业负责人')?.personId ||
    ownersForCorrection[0]?.personId ||
    ''

  function submitCorrection(event: FormEvent) {
    event.preventDefault()
    if (
      runAction(
        () =>
          onCreateCorrection(projectId, stageId, actorId, {
            nodeId: activeCorrectionNodeId,
            ownerId: activeCorrectionOwnerId,
            dueDate: correctionDue,
            action: correctionAction,
          }),
        '纠偏措施已登记，并已加入责任人待办。',
      )
    ) {
      setCorrectionAction('')
    }
  }

  return (
    <Panel className="overflow-hidden">
      <div className="border-b border-border p-4">
        <SectionHeading
          icon={RefreshCw}
          title="进度偏差与纠偏"
          actions={
            <ToneBadge tone={openCorrections ? 'warning' : 'neutral'}>{openCorrections} 项待办理</ToneBadge>
          }
        />
      </div>
      <div className="grid gap-4 p-4 xl:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
        <div className="rounded-xl border border-border bg-muted/20 p-3.5">
          <form className="grid gap-3" onSubmit={submitCorrection}>
            <FormField label="关联工作包" required>
              <SelectControl
                label="纠偏工作包"
                value={activeCorrectionNodeId}
                onChange={(value) => {
                  setCorrectionNodeId(value)
                  const disciplineId = nodeById.get(value)?.disciplineId
                  const owners = appointments.filter((item) => item.disciplineId === disciplineId)
                  setCorrectionOwnerId(
                    owners.find((item) => item.role === '专业负责人')?.personId ?? owners[0]?.personId ?? '',
                  )
                }}
                options={packages.map((node) => ({
                  value: node.id,
                  label: `${disciplineName(node.disciplineId, disciplines)} · ${node.name}`,
                }))}
                disabled={!packages.length}
              />
            </FormField>
            <FormField label="责任人" required>
              <SelectControl
                label="纠偏责任人"
                value={activeCorrectionOwnerId}
                onChange={setCorrectionOwnerId}
                options={ownersForCorrection.map((item) => ({
                  value: item.personId,
                  label: `${personById.get(item.personId)?.name ?? item.personId} · ${item.role}`,
                }))}
                disabled={!ownersForCorrection.length}
              />
            </FormField>
            <FormField label="完成期限" required>
              <DatePicker
                required
                value={correctionDue}
                onChange={setCorrectionDue}
                className="h-10 text-control"
                aria-label="完成期限"
              />
            </FormField>
            <FormField label="纠偏措施" required>
              <Textarea
                required
                maxLength={2000}
                value={correctionAction}
                onChange={(event) => setCorrectionAction(event.target.value)}
                placeholder="明确可执行的追回或协调动作。"
                className="min-h-20 text-control"
                aria-label="纠偏措施"
              />
            </FormField>
            <div className="flex flex-col gap-2 border-t border-border pt-3">
              <p className="text-supporting leading-relaxed text-muted-foreground">
                措施将生成责任人待办，完成时需记录实施结果。
              </p>
              <Button
                type="submit"
                className="h-10 self-start"
                disabled={busy || !canManageCorrections || !packages.length || !ownersForCorrection.length}
              >
                <Plus size={14} aria-hidden="true" />
                登记纠偏
              </Button>
            </div>
          </form>
        </div>

        <div className="min-w-0">
          {corrections.length ? (
            <TableViewport className="max-h-[560px]" aria-label="纠偏措施列表">
              <Table containerProps={null} className="min-w-[960px] text-control">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="pl-4">工作包</TableHead>
                    <TableHead>责任人 / 期限</TableHead>
                    <TableHead>纠偏措施与结果</TableHead>
                    <TableHead>状态</TableHead>
                    <TableHead className="pr-4">操作</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {corrections.map((item) => {
                    const canAct =
                      item.status !== '已完成' &&
                      (lead ||
                        actorId === item.ownerId ||
                        appointments.some(
                          (appointment) =>
                            appointment.personId === actorId &&
                            appointment.role === '专业负责人' &&
                            appointment.disciplineId === nodeById.get(item.nodeId)?.disciplineId,
                        ))
                    return (
                      <TableRow key={item.id} className="align-top">
                        <TableCell className="pl-4">
                          <strong className="block text-control font-semibold text-foreground">
                            {nodeById.get(item.nodeId)?.name ?? '历史计划节点'}
                          </strong>
                          <span className="mt-0.5 block text-supporting text-muted-foreground">
                            创建于 {dateText(item.createdAt.slice(0, 10))} · 关联基线{' '}
                            {planningData.versions.find((version) => version.id === item.baselineVersionId)
                              ?.versionNo ?? '历史版本'}
                          </span>
                        </TableCell>
                        <TableCell>
                          {personById.get(item.ownerId)?.name ?? '未指定责任人'}
                          <span className="mt-0.5 block text-supporting text-muted-foreground">
                            到期 {dateText(item.dueDate)}
                          </span>
                        </TableCell>
                        <TableCell>
                          <p className="max-w-[360px] text-control leading-relaxed text-muted-foreground">
                            {item.action}
                          </p>
                          {item.result ? (
                            <p className="mt-1.5 rounded-lg bg-muted/60 px-2.5 py-1.5 text-supporting leading-relaxed text-muted-foreground">
                              办理结果：{item.result}
                            </p>
                          ) : null}
                        </TableCell>
                        <TableCell>
                          <Status value={item.status} />
                        </TableCell>
                        <TableCell className="pr-4">
                          {canAct ? (
                            <div className="flex min-w-[220px] flex-col gap-2">
                              <Label htmlFor={`correction-result-${item.id}`} className="sr-only">
                                纠偏结果
                              </Label>
                              <Input
                                id={`correction-result-${item.id}`}
                                value={correctionResults[item.id] ?? ''}
                                onChange={(event) =>
                                  setCorrectionResults((results) => ({ ...results, [item.id]: event.target.value }))
                                }
                                placeholder="填写实施结果后完成"
                                className="h-10 text-control"
                              />
                              <div className="flex flex-wrap gap-2">
                                {item.status === '待办理' ? (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-8"
                                    disabled={busy}
                                    onClick={() =>
                                      runAction(
                                        () =>
                                          onUpdateCorrection(
                                            item.id,
                                            actorId,
                                            '进行中',
                                            correctionResults[item.id] ?? '已接收，正在落实纠偏措施。',
                                          ),
                                        '纠偏状态已更新为进行中。',
                                      )
                                    }
                                  >
                                    开始办理
                                  </Button>
                                ) : null}
                                <Button
                                  type="button"
                                  size="sm"
                                  className="h-8"
                                  disabled={busy || !(correctionResults[item.id] ?? '').trim()}
                                  onClick={() =>
                                    runAction(
                                      () =>
                                        onUpdateCorrection(item.id, actorId, '已完成', correctionResults[item.id]),
                                      '纠偏已完成，办理结果已留档。',
                                    )
                                  }
                                >
                                  完成
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <span className="text-supporting text-muted-foreground">—</span>
                          )}
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </TableViewport>
          ) : (
            <Empty
              fill
              title="暂无纠偏措施"
              detail="发现预计日期晚于批准日期时，可登记有责任人和期限的措施。"
            />
          )}
        </div>
      </div>
    </Panel>
  )
}
