import type { Database, Task } from '../types/domain'
export const today = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
export const dateText = (value?: string | null) => {
  if (!value) return '—'
  const parsed = new Date(value.length === 10 ? `${value}T12:00:00+08:00` : value)
  if (Number.isNaN(parsed.getTime())) return '—'
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: '2-digit',
    day: '2-digit',
  }).format(parsed)
}
export function isLeafTask(
  task: Pick<Task, 'id'>,
  allTasks: ReadonlyArray<Pick<Task, 'parentTaskId' | 'state'>>,
): boolean {
  return !allTasks.some((child) => child.parentTaskId === task.id && child.state !== '已终止')
}
export function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value)
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw
  return `"${neutralized.replace(/"/g, '""')}"`
}
export function exportCsvFile(
  filename: string,
  headers: ReadonlyArray<string>,
  rows: ReadonlyArray<ReadonlyArray<string | number | null | undefined>>,
): void {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ]
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
export const stagePath = (projectId: string, stageId: string) =>
  `/projects/${projectId}/stages/${stageId}/overview`
export const taskPath = (projectId: string, stageId: string, taskId: string) =>
  `/projects/${projectId}/stages/${stageId}/tasks/${taskId}`
export const isOverdue = (task: Task) => {
  if (task.state === '已完成' || task.state === '已终止' || !task.deadline) return false
  const ms = new Date(task.deadline).getTime()
  return Number.isFinite(ms) && ms < Date.now()
}
export const overdueText = (task: Task) => {
  const targetMs = new Date(`${task.deadline.slice(0, 10)}T00:00:00+08:00`).getTime()
  if (!Number.isFinite(targetMs)) return '日期异常'
  const days = Math.max(
    0,
    Math.round(
      (new Date(`${today()}T00:00:00+08:00`).getTime() - targetMs) /
        86400000,
    ),
  )
  return days ? `逾期 ${days} 天` : '当日超时'
}
export function taskSummary(data: Database, stageId: string) {
  const stageTasks = data.tasks.filter((t) => t.stageId === stageId && t.state !== '已终止')
  const tasks = stageTasks.filter((t) => isLeafTask(t, stageTasks))
  const done = tasks.filter((t) => t.state === '已完成').length
  return {
    tasks,
    done,
    total: tasks.length,
    rate: tasks.length ? Math.round((done / tasks.length) * 100) : null,
  }
}
