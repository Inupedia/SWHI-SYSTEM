import type { FormEvent } from 'react'
import { ListTree, Plus, Save, Trash2 } from '@swhi/system-ui/icons'
import {
  Button,
  DatePicker,
  IconButton,
  Input,
  Label,
  ScrollArea,
  SelectControl,
  Textarea,
  ToneBadge,
  cn,
} from '@swhi/system-ui'
import { FormField } from '@swhi/system-ui/patterns'
import type { AssignmentInput, TaskDraftInput } from '@/services/dispatch'
import type { Person, PlanNode, Role, TeamAppointment } from '@/types/domain'
import { taskRoles } from './useTaskDispatchState'

export interface TaskDispatchEditorFormProps {
  form: TaskDraftInput
  formTotalDays: number
  selectedPackage: PlanNode
  selectedIsParent: boolean
  objectRefOptions: Array<{ value: string; label: string }>
  canManage: boolean
  busy: boolean
  people: Person[]
  candidatesFor: (role: Role) => TeamAppointment[]
  patchForm: (patch: Partial<TaskDraftInput>) => void
  updateTaskDates: (field: 'plannedStart' | 'plannedEnd', value: string) => void
  patchAssignment: (index: number, patch: Partial<AssignmentInput>) => void
  addCollaborator: () => void
  onSubmit: (event: FormEvent) => void
}

export function TaskDispatchEditorForm({
  form,
  formTotalDays,
  selectedPackage,
  selectedIsParent,
  objectRefOptions,
  canManage,
  busy,
  people,
  candidatesFor,
  patchForm,
  updateTaskDates,
  patchAssignment,
  addCollaborator,
  onSubmit,
}: TaskDispatchEditorFormProps) {
  return (
    <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
      <ScrollArea className="min-h-0 flex-1" contentClassName="space-y-4 p-5">
        <FormField label="任务名称" htmlFor="task-title" required>
          <Input
            id="task-title"
            maxLength={200}
            required
            value={form.title}
            onChange={(event) => patchForm({ title: event.target.value })}
            placeholder="例如：溢洪道闸墩结构计算与配筋图"
          />
        </FormField>

        <FormField label="任务说明" htmlFor="task-description">
          <Textarea
            id="task-description"
            className="min-h-20 text-control"
            maxLength={5000}
            value={form.description}
            onChange={(event) => patchForm({ description: event.target.value })}
            placeholder="说明具体工作范围、输入和边界"
          />
        </FormField>

        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="工程对象／所属目录" required>
            <SelectControl
              label="工程对象或所属目录"
              value={form.objectRef}
              onChange={(value) => patchForm({ objectRef: value })}
              options={objectRefOptions}
              disabled={!canManage}
            />
          </FormField>
          <FormField label="优先级">
            <SelectControl
              label="任务优先级"
              value={form.priority}
              onChange={(value) => patchForm({ priority: value as TaskDraftInput['priority'] })}
              options={[
                { value: '普通', label: '普通' },
                { value: '紧急', label: '紧急' },
              ]}
            />
          </FormField>
        </div>

        <FormField label="成果要求" htmlFor="task-deliverable" required>
          <Textarea
            id="task-deliverable"
            className="min-h-20 text-control"
            required
            maxLength={5000}
            value={form.deliverable}
            onChange={(event) => patchForm({ deliverable: event.target.value })}
            placeholder="明确要提交的设计成果组"
          />
        </FormField>

        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="拟开始日期" htmlFor="task-planned-start">
            <DatePicker
              id="task-planned-start"
              min={selectedPackage.startDate}
              max={selectedPackage.endDate}
              value={form.plannedStart}
              onChange={(nextDate) => updateTaskDates('plannedStart', nextDate)}
            />
          </FormField>
          <FormField label="拟结束日期" htmlFor="task-planned-end">
            <DatePicker
              id="task-planned-end"
              min={form.plannedStart || selectedPackage.startDate}
              max={selectedPackage.endDate}
              value={form.plannedEnd}
              onChange={(nextDate) => updateTaskDates('plannedEnd', nextDate)}
            />
          </FormField>
        </div>

        {selectedIsParent ? (
          <div className="flex items-start gap-2 rounded-xl border border-info/20 bg-info-soft px-3.5 py-2.5 text-supporting leading-relaxed text-info">
            <ListTree size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
            父任务只做汇总，不能配置人员工日或进入负荷核对。
          </div>
        ) : (
          <div className="space-y-3 border-t border-border/70 pt-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h4 className="text-control font-semibold text-foreground">岗位人员与拟派工日</h4>
                <p className="mt-0.5 text-supporting leading-relaxed text-muted-foreground">
                  每个岗位一名主办；协作人按实际工日追加，不从历时推算。
                </p>
              </div>
              <Button
                variant="ghost"
                size="xs"
                className="shrink-0 text-primary hover:bg-accent hover:text-accent-foreground"
                type="button"
                onClick={addCollaborator}
              >
                <Plus size={14} />
                添加协作人
              </Button>
            </div>

            <div className="space-y-2.5">
              {form.assignments.map((assignment, index) => {
                const options = candidatesFor(assignment.role).map((item) => ({
                  value: item.personId,
                  label: `${people.find((person) => person.id === item.personId)?.name ?? '未知人员'} · ${item.responsibility}`,
                }))
                return (
                  <div
                    className={cn(
                      'space-y-2.5 rounded-xl border p-3',
                      assignment.isPrimary
                        ? 'border-border/80 bg-surface-secondary/45'
                        : 'border-dashed border-border bg-card',
                    )}
                    key={`${assignment.role}-${index}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        {assignment.isPrimary ? (
                          <ToneBadge tone="brand">{assignment.role} · 主办</ToneBadge>
                        ) : (
                          <div className="w-40">
                            <SelectControl
                              label={`协作岗位 ${index + 1}`}
                              value={assignment.role}
                              onChange={(value) =>
                                patchAssignment(index, { role: value as Role, personId: '' })
                              }
                              options={taskRoles.map((role) => ({
                                value: role,
                                label: `${role} · 协作`,
                              }))}
                              disabled={!canManage}
                            />
                          </div>
                        )}
                        {!options.length && (
                          <small className="text-supporting text-muted-foreground">团队尚无有效任命</small>
                        )}
                      </div>
                      {!assignment.isPrimary && (
                        <IconButton
                          variant="ghost"
                          size="xs"
                          className="text-muted-foreground hover:bg-danger-soft hover:text-danger"
                          type="button"
                          aria-label="移除协作人"
                          onClick={() =>
                            patchForm({
                              assignments: form.assignments.filter((_, i) => i !== index),
                            })
                          }
                        >
                          <Trash2 size={15} />
                        </IconButton>
                      )}
                    </div>

                    <div className="grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_7.5rem] sm:items-end">
                      <div className="grid gap-1">
                        <span className="text-supporting text-muted-foreground">承接人员</span>
                        <SelectControl
                          label={`${assignment.role}人员`}
                          value={assignment.personId}
                          onChange={(value) => patchAssignment(index, { personId: value })}
                          options={[{ value: '', label: '选择已任命人员' }, ...options]}
                          disabled={!canManage}
                        />
                      </div>
                      <div className="grid gap-1">
                        <Label
                          htmlFor={`assignment-days-${index}`}
                          className="text-supporting font-normal text-muted-foreground"
                        >
                          拟派工日
                        </Label>
                        <Input
                          id={`assignment-days-${index}`}
                          className="tabular"
                          type="number"
                          min="0.01"
                          step="0.01"
                          placeholder="0.00"
                          value={assignment.plannedDays || ''}
                          onChange={(event) =>
                            patchAssignment(index, { plannedDays: Number(event.target.value) })
                          }
                        />
                      </div>
                    </div>
                  </div>
                )
              })}
              {!form.assignments.length && (
                <p className="text-supporting leading-relaxed text-muted-foreground">
                  父任务不配置岗位人员；叶任务至少配置三个主办岗位。
                </p>
              )}
            </div>
          </div>
        )}
      </ScrollArea>

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border/70 bg-card px-5 py-3">
        <span className="text-supporting text-muted-foreground">
          岗位合计{' '}
          <strong className="tabular font-semibold text-foreground">{formTotalDays.toFixed(2)}</strong> 工日
        </span>
        <Button size="sm" type="submit" disabled={busy || !canManage}>
          <Save size={14} />
          保存草稿
        </Button>
      </div>
    </form>
  )
}
