import type { RefObject } from 'react'
import { Check, ClipboardCheck, Plus, Save, Trash2, X } from '@swhi/system-ui/icons'
import { Button, IconButton, ScrollArea } from '@swhi/system-ui'
import { KeyValue, Status } from '@swhi/system-ui/patterns'
import { dateText } from '@/app/utils'
import type { TaskDispatchEditorFormProps } from './TaskDispatchEditorForm'
import { TaskDispatchEditorForm } from './TaskDispatchEditorForm'
import { taskRoles } from './useTaskDispatchState'
import type { Assignment, Person, PlanNode, PlanVersion, Task } from '@/types/domain'

interface TaskDispatchDetailSectionProps extends TaskDispatchEditorFormProps {
  detailRef: RefObject<HTMLElement | null>
  editing: boolean
  onCancelEditing: () => void
  selectedTask: Task | undefined
  parentTaskId: string | null
  publishedPlan: PlanVersion
  allPlanNodes: PlanNode[]
  selectedAssignments: Assignment[]
  selectedCollaborators: Assignment[]
  editableTask: boolean
  people: Person[]
  onEditSelected: () => void
  onStartNew: (parent?: Task | null) => void
  onClearSelectedTask: () => void
  onRemoveTask: () => Promise<void>
}

export function TaskDispatchDetailSection({
  detailRef,
  editing,
  onCancelEditing,
  selectedTask,
  parentTaskId,
  publishedPlan,
  allPlanNodes,
  selectedAssignments,
  selectedCollaborators,
  editableTask,
  people,
  onEditSelected,
  onStartNew,
  onClearSelectedTask,
  onRemoveTask,
  ...editorProps
}: TaskDispatchDetailSectionProps) {
  return (
    <section
      ref={detailRef}
      className="flex min-h-0 min-w-0 flex-col overflow-hidden scroll-mt-4 border-t border-border xl:border-l xl:border-t-0"
      aria-label="任务详情"
    >
      <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-border/70 px-5">
        {editing ? (
          <>
            <h3 className="truncate text-supporting font-semibold text-foreground">
              {selectedTask ? '编辑任务草稿' : parentTaskId ? '新增子任务' : '新增专业任务'}
            </h3>
            <IconButton
              variant="ghost"
              size="xs"
              className="text-muted-foreground"
              type="button"
              aria-label="取消编辑"
              onClick={onCancelEditing}
            >
              <X size={15} />
            </IconButton>
          </>
        ) : selectedTask ? (
          <>
            <div className="flex min-w-0 items-center gap-2">
              <h3 className="truncate text-supporting font-semibold text-foreground">任务详情</h3>
              <span className="truncate text-supporting text-muted-foreground">
                {selectedTask.parentTaskId
                  ? '子任务'
                  : editorProps.selectedIsParent
                    ? '父任务 · 仅汇总'
                    : '专业叶任务'}
              </span>
            </div>
            <Status value={selectedTask.dispatchState ?? '编制中'} />
          </>
        ) : (
          <h3 className="truncate text-supporting font-semibold text-foreground">任务详情</h3>
        )}
      </div>

      {editing ? (
        <TaskDispatchEditorForm {...editorProps} people={people} />
      ) : selectedTask ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <ScrollArea className="min-h-0 flex-1" contentClassName="space-y-4 p-4 pb-5">
            <div>
              <h4 className="text-section-title font-semibold tracking-[-0.01em] text-foreground">
                {selectedTask.title}
              </h4>
              {selectedTask.description && (
                <p className="mt-1 text-supporting leading-relaxed text-muted-foreground">
                  {selectedTask.description}
                </p>
              )}
            </div>

            <dl className="grid gap-x-6 gap-y-3 rounded-xl bg-surface-secondary/50 p-3.5 sm:grid-cols-2">
              <KeyValue label="批准来源">
                {publishedPlan.versionNo} · {editorProps.selectedPackage.name}
              </KeyValue>
              <KeyValue label="工程对象／目录">
                {allPlanNodes.find((node) => node.id === selectedTask.objectRef)?.name ?? '待补充'}
              </KeyValue>
              <KeyValue label="拟安排日期">
                {selectedTask.plannedStart
                  ? `${dateText(selectedTask.plannedStart)} – ${dateText(selectedTask.plannedEnd ?? selectedTask.plannedStart)}`
                  : '尚未设置'}
              </KeyValue>
              <KeyValue label="成果要求">{selectedTask.deliverable || '待补充'}</KeyValue>
            </dl>

            <div className="space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-supporting font-semibold text-foreground">
                  岗位人员与拟派工日
                </span>
                <span className="tabular text-supporting text-muted-foreground">
                  合计{' '}
                  <strong className="font-semibold text-foreground">
                    {selectedTask.plannedDays
                      ? `${selectedTask.plannedDays.toFixed(2)} 工日`
                      : '尚未配置'}
                  </strong>
                </span>
              </div>

              <div className="grid divide-y divide-border/70 rounded-xl bg-surface-secondary/50 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                {taskRoles.map((role) => {
                  const item = selectedAssignments.find(
                    (assignment) => assignment.role === role && assignment.isPrimary,
                  )
                  return (
                    <div className="px-3 py-2.5" key={role}>
                      <span className="text-supporting text-muted-foreground">{role}</span>
                      <strong className="mt-0.5 block truncate text-control font-semibold text-foreground">
                        {people.find((person) => person.id === item?.personId)?.name ?? '待配置'}
                      </strong>
                      <small className="block tabular text-supporting text-muted-foreground">
                        {item?.plannedDays ? `${item.plannedDays} 工日` : '未设工日'}
                      </small>
                    </div>
                  )
                })}
              </div>

              {selectedCollaborators.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {selectedCollaborators.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded-lg bg-surface-secondary/45 px-3 py-2 text-supporting"
                    >
                      <span className="truncate text-muted-foreground">
                        {item.role} · 协作：
                        <strong className="ml-1 font-medium text-foreground">
                          {people.find((person) => person.id === item.personId)?.name ?? '待配置'}
                        </strong>
                      </span>
                      <span className="shrink-0 tabular text-muted-foreground">
                        {item.plannedDays ? `${item.plannedDays} 工日` : '未设工日'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {selectedTask.dispatchState === '已派工' && (
              <div className="flex items-start gap-2 rounded-xl border border-success/20 bg-success-soft px-3.5 py-2.5 text-supporting leading-relaxed text-success">
                <Check size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                已生成任务确认待办，可在「任务办理」模块继续推进设计与校审。
              </div>
            )}
          </ScrollArea>

          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border/70 px-5 py-3">
            <div className="flex flex-wrap items-center gap-2">
              {editableTask && editorProps.canManage && (
                <Button variant="outline" size="sm" type="button" onClick={onEditSelected}>
                  <Save size={14} />
                  编辑安排
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                type="button"
                onClick={() => {
                  onClearSelectedTask()
                  onStartNew(selectedTask)
                }}
                disabled={!editorProps.canManage || selectedTask.dispatchState === '已派工'}
              >
                <Plus size={14} />
                新增子任务
              </Button>
            </div>
            {editableTask && editorProps.canManage && !editorProps.selectedIsParent && (
              <Button
                variant="outline"
                size="sm"
                className="border-danger/30 text-danger hover:bg-danger-soft hover:text-danger"
                type="button"
                onClick={() => void onRemoveTask()}
              >
                <Trash2 size={14} />
                删除草稿
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
          <span className="grid size-12 place-items-center rounded-xl border border-border bg-muted/60 text-muted-foreground">
            <ClipboardCheck size={24} strokeWidth={1.6} aria-hidden="true" />
          </span>
          <strong className="text-control font-semibold text-foreground">选择任务查看安排</strong>
          <span className="max-w-xs text-supporting leading-relaxed text-muted-foreground">
            或新增任务，明确成果、时间和岗位投入。
          </span>
          <Button
            variant="outline"
            size="sm"
            type="button"
            disabled={!editorProps.canManage}
            onClick={() => onStartNew()}
          >
            <Plus size={14} />
            新增专业任务
          </Button>
        </div>
      )}
    </section>
  )
}
