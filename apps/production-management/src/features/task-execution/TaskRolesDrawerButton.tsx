import { UserRound } from '@swhi/system-ui/icons'
import {
  Button,
  ControlSizeProvider,
  ScrollArea,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  ToneBadge,
} from '@swhi/system-ui'
import type { Assignment, Task } from '@/types/domain'
import { primaryFor, roleTitle, roles } from './execution-helpers'

export function TaskRolesDrawerButton({
  task,
  assignments,
  collaborators,
  peopleById,
}: {
  task: Task
  assignments: Assignment[]
  collaborators: Assignment[]
  peopleById: Map<string, string>
}) {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button type="button" variant="outline" className="gap-1.5">
          <UserRound size={14} aria-hidden="true" />
          岗位与协作（{roles.length + collaborators.length}）
        </Button>
      </SheetTrigger>
      <ControlSizeProvider value="default">
        <SheetContent side="right" className="w-[min(380px,calc(100vw-1rem))] gap-0 p-0">
          <SheetHeader className="border-b border-border px-5 py-4 pr-14">
            <SheetTitle>岗位任命与协作人员</SheetTitle>
            <SheetDescription className="sr-only">查看任务各环节主办与协作安排。</SheetDescription>
          </SheetHeader>
          <ScrollArea className="min-h-0 flex-1" contentClassName="space-y-4 p-5 pr-6">
            <div className="space-y-2">
              <h3 className="text-supporting font-semibold text-muted-foreground">主办岗位</h3>
              {roles.map((role) => {
                const assignment = primaryFor(task, role, assignments)
                return (
                  <div
                    key={role}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/20 px-3 py-2.5"
                  >
                    <span className="text-supporting text-muted-foreground">{roleTitle[role]}</span>
                    <strong className="text-control font-semibold text-foreground">
                      {peopleById.get(assignment?.personId ?? '') ?? '待任命'}
                    </strong>
                    <ToneBadge tone={assignment?.confirmed ? 'success' : 'warning'}>
                      {assignment?.confirmed ? '已确认' : '待确认'}
                    </ToneBadge>
                  </div>
                )
              })}
            </div>
            {collaborators.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-supporting font-semibold text-muted-foreground">
                  协作人员（{collaborators.length}）
                </h3>
                {collaborators.map((assignment) => (
                  <div
                    key={assignment.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/20 px-3 py-2.5"
                  >
                    <span className="text-supporting text-muted-foreground">{roleTitle[assignment.role]}</span>
                    <strong className="text-control font-semibold text-foreground">
                      {peopleById.get(assignment.personId) ?? '项目成员'}
                    </strong>
                  </div>
                ))}
              </div>
            )}
            {task.activeChangeId && (
              <div className="rounded-lg border border-warning/20 bg-warning-soft/40 p-3">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-control font-semibold text-foreground">设计变更</strong>
                  <ToneBadge tone="warning">校审中</ToneBadge>
                </div>
                <p className="mt-1.5 text-supporting leading-relaxed text-muted-foreground">
                  本任务当前成果引用现场问题关联的批准变更；最终审查通过后才可反馈关闭。
                </p>
              </div>
            )}
          </ScrollArea>
        </SheetContent>
      </ControlSizeProvider>
    </Sheet>
  )
}
