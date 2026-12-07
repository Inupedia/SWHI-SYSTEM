import type { Database, Task } from '../types/domain'
export const today = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
export const dateText = (value: string) =>
  new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(value.length === 10 ? `${value}T12:00:00+08:00` : value))
export const stagePath = (projectId: string, stageId: string) =>
  `/projects/${projectId}/stages/${stageId}/overview`
export const taskPath = (projectId: string, stageId: string, taskId: string) =>
  `/projects/${projectId}/stages/${stageId}/tasks/${taskId}`
export const isOverdue = (task: Task) =>
  task.state !== '已完成' &&
  task.state !== '已终止' &&
  new Date(task.deadline).getTime() < Date.now()
export const overdueText = (task: Task) => {
  const days = Math.max(
    0,
    Math.round(
      (new Date(`${today()}T00:00:00+08:00`).getTime() -
        new Date(`${task.deadline.slice(0, 10)}T00:00:00+08:00`).getTime()) /
        86400000,
    ),
  )
  return days ? `逾期 ${days} 天` : '当日超时'
}
export function taskSummary(data: Database, stageId: string) {
  const tasks = data.tasks.filter((t) => t.stageId === stageId && t.state !== '已终止')
  const done = tasks.filter((t) => t.state === '已完成').length
  return {
    tasks,
    done,
    total: tasks.length,
    rate: tasks.length ? Math.round((done / tasks.length) * 100) : null,
  }
}
