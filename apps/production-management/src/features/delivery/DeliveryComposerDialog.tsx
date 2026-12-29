import type { FormEvent } from 'react'
import { Plus } from '@swhi/system-ui/icons'
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  SelectControl,
  ToneBadge,
  cn,
} from '@swhi/system-ui'
import { FormField } from '@swhi/system-ui/patterns'
import type { Assignment, Role, Task } from '@/types/domain'

const signatureRoles: Role[] = ['设计主办', '校核主办', '审查主办']

export type ProductRuleDraft = { level: 'A' | 'B' | 'C'; code: string; roles: Role[] }

export function DeliveryComposerDialog({
  open,
  onOpenChange,
  completedTasks,
  assignments,
  taskIds,
  setTaskIds,
  rules,
  setRules,
  onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  completedTasks: Task[]
  assignments: Assignment[]
  taskIds: string[]
  setTaskIds: (next: string[] | ((prev: string[]) => string[])) => void
  rules: Record<string, ProductRuleDraft>
  setRules: (
    next:
      | Record<string, ProductRuleDraft>
      | ((prev: Record<string, ProductRuleDraft>) => Record<string, ProductRuleDraft>),
  ) => void
  onSubmit: (event: FormEvent) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-3xl"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-supporting leading-relaxed text-muted-foreground">
              产品签署规则由质量归口按表022核对；未选中的岗位不会被系统擅自推定为适用。
            </span>
            <Button type="submit" form="delivery-composer-form" disabled={!taskIds.length}>
              <Plus size={14} aria-hidden="true" />
              建立交付草稿
            </Button>
          </div>
        }
      >
        <DialogHeader>
          <DialogTitle>编制交付清单</DialogTitle>
          <DialogDescription className="sr-only">选择已完成任务并指定签署人。</DialogDescription>
        </DialogHeader>
        <form id="delivery-composer-form" className="space-y-4" onSubmit={onSubmit}>
          <div className="space-y-3">
            {completedTasks.map((task) => {
              const checked = taskIds.includes(task.id)
              const taskAssignments = assignments.filter(
                (item) => item.taskId === task.id && item.confirmed && signatureRoles.includes(item.role),
              )
              const rule = rules[task.id] ?? { level: 'C' as const, code: '', roles: [] as Role[] }
              return (
                <article key={task.id} className="rounded-xl border border-border">
                  <div className="flex flex-wrap items-start justify-between gap-2 p-3">
                    <div className="flex items-start gap-2.5">
                      <Checkbox
                        id={`delivery-task-${task.id}`}
                        checked={checked}
                        className="mt-0.5"
                        onCheckedChange={(value) =>
                          setTaskIds((current) =>
                            value === true ? [...current, task.id] : current.filter((id) => id !== task.id),
                          )
                        }
                      />
                      <div className="min-w-0">
                        <Label
                          htmlFor={`delivery-task-${task.id}`}
                          className="block cursor-pointer text-control font-medium text-foreground"
                        >
                          {task.title}
                        </Label>
                        <span className="mt-0.5 block text-supporting text-muted-foreground">
                          {task.version} · {task.deliverable}
                        </span>
                      </div>
                    </div>
                    <ToneBadge tone="neutral">质量归口核对后可交付</ToneBadge>
                  </div>
                  {checked ? (
                    <div className="grid gap-3 border-t border-border bg-muted/30 p-3 sm:grid-cols-2 lg:grid-cols-[160px_minmax(0,1fr)_minmax(0,1.4fr)]">
                      <FormField label="产品级别">
                        <SelectControl
                          label={`${task.title} 产品级别`}
                          value={rule.level}
                          onChange={(value) =>
                            setRules((current) => ({
                              ...current,
                              [task.id]: { ...rule, level: value as 'A' | 'B' | 'C' },
                            }))
                          }
                          options={['A', 'B', 'C'].map((value) => ({ value, label: `${value} 级` }))}
                        />
                      </FormField>
                      <FormField label="产品编码" htmlFor={`delivery-code-${task.id}`}>
                        <Input
                          id={`delivery-code-${task.id}`}
                          value={rule.code}
                          onChange={(event) =>
                            setRules((current) => ({
                              ...current,
                              [task.id]: { ...rule, code: event.target.value },
                            }))
                          }
                          placeholder="项目产品编码"
                        />
                      </FormField>
                      <fieldset className="min-w-0">
                        <legend className="text-supporting font-medium tracking-wide text-muted-foreground">
                          本产品适用签署
                        </legend>
                        <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-2">
                          {signatureRoles.map((role) => {
                            const assigned = taskAssignments.some((item) => item.role === role)
                            return (
                              <div key={role} className="flex items-center gap-1.5">
                                <Checkbox
                                  id={`delivery-role-${task.id}-${role}`}
                                  checked={rule.roles.includes(role)}
                                  disabled={!assigned}
                                  onCheckedChange={(value) =>
                                    setRules((current) => ({
                                      ...current,
                                      [task.id]: {
                                        ...rule,
                                        roles:
                                          value === true
                                            ? [...rule.roles, role]
                                            : rule.roles.filter((item) => item !== role),
                                      },
                                    }))
                                  }
                                />
                                <Label
                                  htmlFor={`delivery-role-${task.id}-${role}`}
                                  className={cn(
                                    'text-control font-normal',
                                    assigned ? 'cursor-pointer' : 'cursor-not-allowed text-foreground',
                                  )}
                                >
                                  {role}
                                  {!assigned ? '（未配置任命）' : ''}
                                </Label>
                              </div>
                            )
                          })}
                        </div>
                      </fieldset>
                    </div>
                  ) : null}
                </article>
              )
            })}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
