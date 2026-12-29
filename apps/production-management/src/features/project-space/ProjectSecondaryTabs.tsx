import { Link } from 'react-router-dom'
import { Flag, UserRound } from '@swhi/system-ui/icons'
import {
  Panel,
  ScrollableTabsContent,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  cn,
} from '@swhi/system-ui'
import {
  Empty,
  PanelBody,
  RecordTableRow,
  SectionHeading,
  Status,
  TableViewport,
} from '@swhi/system-ui/patterns'
import {
  Timeline,
  TimelineContent,
  TimelineDate,
  TimelineHeader,
  TimelineIndicator,
  TimelineItem,
  TimelineSeparator,
  TimelineTitle,
} from '@swhi/system-ui/reui/timeline'
import { dateText, taskPath } from '@/app/utils'
import type { Assignment, Discipline, Milestone, Person, Project, Stage, Task } from '@/types/domain'

export function ProjectSecondaryTabs({
  project,
  stage,
  people,
  allPeople,
  members,
  disciplines,
  assignments,
  milestones,
  tasks,
  pathname,
}: {
  project: Project
  stage: Stage
  people: Person[]
  allPeople: Person[]
  members: Assignment[]
  disciplines: Discipline[]
  assignments: Assignment[]
  milestones: Milestone[]
  tasks: Task[]
  pathname: string
}) {
  return (
    <>
      <ScrollableTabsContent value="team" aria-label="参与团队" className="m-0 min-h-0 flex-1">
        <Panel className="p-4 sm:p-5">
          <SectionHeading title="参与团队" icon={UserRound} />
          {people.length ? (
            <ul className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {people.map((p) => (
                <li
                  key={p.id}
                  className="flex items-center gap-3 rounded-xl bg-surface-secondary px-3.5 py-3"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-supporting font-semibold text-accent-foreground">
                    {p.name.slice(0, 1)}
                  </span>
                  <div className="min-w-0">
                    <strong className="block truncate text-control font-semibold text-foreground">
                      {p.name}
                    </strong>
                    <small className="mt-0.5 block truncate text-supporting text-muted-foreground">
                      {[...new Set(members.filter((a) => a.personId === p.id).map((a) => a.role))].join(
                        ' / ',
                      )}
                    </small>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="mt-4">
              <Empty
                title="尚未配置任务任命"
                detail="为当前阶段任务任命设计、校核或审查岗位后，参与人员会在这里汇集。"
                className="min-h-[220px]"
              />
            </div>
          )}
        </Panel>
      </ScrollableTabsContent>

      <ScrollableTabsContent value="nodes" aria-label="关键节点" className="m-0 min-h-0 flex-1">
        <Panel className="p-4 sm:p-5">
          <SectionHeading
            title="关键节点"
            description={milestones.length ? `${milestones.length} 个节点` : undefined}
            icon={Flag}
          />
          {milestones.length ? (
            <Timeline role="list" aria-label="批准计划关键节点" value={0} className="mt-5">
              {milestones.map((milestone, index) => (
                <TimelineItem key={milestone.id} step={index + 1} role="listitem">
                  <TimelineSeparator className="bg-border" />
                  <TimelineIndicator
                    className={milestone.done ? 'border-success bg-success-soft' : 'border-input bg-card'}
                  />
                  <TimelineHeader className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <TimelineTitle className="min-w-0 font-semibold wrap-anywhere text-foreground">
                      {milestone.title}
                    </TimelineTitle>
                    <TimelineDate dateTime={milestone.date} className="mb-0 tabular">
                      {dateText(milestone.date)}
                    </TimelineDate>
                  </TimelineHeader>
                  <TimelineContent>
                    <span
                      className={cn(
                        'text-supporting font-medium',
                        milestone.done ? 'text-success' : 'text-muted-foreground',
                      )}
                    >
                      {milestone.done ? '已完成' : '待完成'}
                    </span>
                  </TimelineContent>
                </TimelineItem>
              ))}
            </Timeline>
          ) : (
            <div className="mt-4">
              <Empty title="当前阶段尚未发布计划" detail="发布批准计划后，关键节点将在此显示。" />
            </div>
          )}
        </Panel>
      </ScrollableTabsContent>

      <ScrollableTabsContent value="tasks" aria-label="阶段任务" className="m-0 min-h-0 flex-1">
        <Panel className="flex h-full min-h-0 flex-col overflow-hidden">
          <div className="shrink-0 border-b border-border p-4">
            <SectionHeading title="阶段任务" description={`${tasks.length} 项任务`} />
          </div>
          {tasks.length ? (
            <TableViewport className="flex-1 rounded-none border-0" aria-label="当前阶段任务清单">
              <Table containerProps={null} className="min-w-[820px]">
                <TableCaption className="sr-only">当前阶段任务清单</TableCaption>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead scope="col" className="pl-4">
                      任务名称
                    </TableHead>
                    <TableHead scope="col">专业</TableHead>
                    <TableHead scope="col">设计主办</TableHead>
                    <TableHead scope="col">当前环节</TableHead>
                    <TableHead scope="col" className="pr-4">
                      截止日期
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {tasks.map((t) => (
                    <RecordTableRow key={t.id}>
                      <TableCell className="pl-4">
                        <Link
                          data-row-action
                          className="text-control font-medium text-foreground transition-colors hover:text-primary"
                          to={taskPath(project.id, stage.id, t.id)}
                          state={{ from: pathname }}
                        >
                          {t.title}
                        </Link>
                      </TableCell>
                      <TableCell className="text-control">
                        {disciplines.find((d) => d.id === t.disciplineId)?.name}
                      </TableCell>
                      <TableCell className="text-control">
                        {
                          allPeople.find(
                            (p) =>
                              p.id ===
                              assignments.find((a) => a.taskId === t.id && a.role === '设计主办')
                                ?.personId,
                          )?.name
                        }
                      </TableCell>
                      <TableCell>
                        <Status value={t.state} />
                      </TableCell>
                      <TableCell className="pr-4 text-control tabular">
                        {dateText(t.deadline)}
                      </TableCell>
                    </RecordTableRow>
                  ))}
                </TableBody>
              </Table>
            </TableViewport>
          ) : (
            <PanelBody>
              <div className="p-4">
                <Empty
                  fill
                  title="当前阶段尚无任务"
                  detail="后续完成策划、分解和派工后，任务将在此汇集。"
                />
              </div>
            </PanelBody>
          )}
        </Panel>
      </ScrollableTabsContent>
    </>
  )
}
