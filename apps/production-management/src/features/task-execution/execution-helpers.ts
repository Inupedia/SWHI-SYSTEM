import { useParams } from 'react-router-dom'
import { useProduction } from '@/stores/production'
import { useWorkflow } from '@/stores/workflow'
import type { Assignment, Role, Task } from '@/types/domain'

export type ViewMode = 'list' | 'board' | 'timeline'

export const workflowPhases: { label: string; states: Task['state'][] }[] = [
  { label: '设计', states: ['待开始', '设计中'] },
  { label: '校核', states: ['待校核', '校核中', '校核修改中'] },
  { label: '审查', states: ['待审查', '审查中', '审查修改中'] },
  { label: '完成', states: ['已完成'] },
]

export const workflowStates = workflowPhases.flatMap((phase) => phase.states)
export const boardDragType = 'text/task-id'
export const timelineFallbackDate = new Date().toISOString().slice(0, 10)
export const taskPageSizes = [20, 50, 100]
export const emptyTaskAssignments: Assignment[] = []

export function dateStamp() {
  return new Date().toISOString().slice(0, 10)
}

export const roles: Role[] = ['设计主办', '校核主办', '审查主办']
export const roleTitle: Record<Role, string> = {
  设总: '设总',
  专业负责人: '专业负责人',
  设计主办: '设计',
  校核主办: '校核',
  审查主办: '审查',
}

export const bytes = (size: number) =>
  size < 1024 * 1024
    ? `${Math.max(1, Math.round(size / 1024))} KB`
    : `${(size / 1024 / 1024).toFixed(1)} MB`

export function useExecutionContext() {
  const { projectId, stageId, taskId } = useParams()
  const project = useProduction((state) => state.data?.projects.find((item) => item.id === projectId))
  const stage = useProduction((state) =>
    state.data?.stages.find((item) => item.id === stageId && item.projectId === projectId),
  )
  const people = useProduction((state) => state.data?.people ?? [])
  const disciplines = useProduction((state) => state.data?.disciplines ?? [])
  const actorId = useProduction((state) => state.actorId)
  const workflow = useWorkflow((state) => state.data)
  const task = workflow?.tasks.find(
    (item) => item.id === taskId && item.stageId === stageId && (!item.projectId || item.projectId === projectId),
  )
  return {
    projectId: projectId ?? '',
    stageId: stageId ?? '',
    project,
    stage,
    task,
    people,
    disciplines,
    actorId,
    workflow,
  }
}

export function primaryFor(task: Task, role: Role, assignments: Assignment[]) {
  const roleAssignments = assignments.filter((item) => item.taskId === task.id && item.role === role)
  return (
    roleAssignments.find((item) => item.isPrimary) ??
    (roleAssignments.length > 0 && roleAssignments.every((item) => item.isPrimary === undefined)
      ? roleAssignments[0]
      : undefined)
  )
}

export function nextAction(task: Task, actorId: string, assignments: Assignment[]) {
  const own = assignments.filter((item) => item.taskId === task.id && item.personId === actorId)
  if (task.state === '待开始' && own.some((item) => !item.confirmed)) return '确认任务安排'
  if (task.state === '待开始' && primaryFor(task, '设计主办', assignments)?.personId === actorId) return '开始设计'
  if (task.state === '设计中' && own.some((item) => item.role === '设计主办')) return '编制成果'
  if (task.state === '待校核' && primaryFor(task, '校核主办', assignments)?.personId === actorId) return '开始校核'
  if (task.state === '校核中' && own.some((item) => item.role === '校核主办')) return '填写校核意见'
  if (task.state === '校核修改中' && primaryFor(task, '设计主办', assignments)?.personId === actorId) return '回复意见并提交'
  if (task.state === '待审查' && primaryFor(task, '审查主办', assignments)?.personId === actorId) return '开始审查'
  if (task.state === '审查中' && own.some((item) => item.role === '审查主办')) return '形成审查结论'
  if (task.state === '审查修改中' && primaryFor(task, '设计主办', assignments)?.personId === actorId) return '回复意见并复审'
  return task.state === '已完成' ? '质量已通过' : '查看办理记录'
}

export function taskParticipants(
  task: Task,
  assignments: Assignment[],
  people: Array<{ id: string; name: string }>,
) {
  return roles.map((role) => {
    const assignment = assignments.find((item) => item.taskId === task.id && item.role === role && item.isPrimary)
    return {
      role,
      name: people.find((item) => item.id === assignment?.personId)?.name ?? '待任命',
      confirmed: assignment?.confirmed ?? false,
    }
  })
}
