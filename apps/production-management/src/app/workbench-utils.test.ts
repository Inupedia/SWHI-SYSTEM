import { describe, expect, it } from 'vitest'
import { createDatabase } from '../mocks/database'
import { listHandledWorkbenchRecords } from './workbench-utils'

describe('workbench handled records', () => {
  it('shows the latest action once per business item and current role across modules', () => {
    const data = createDatabase()
    const task = data.tasks.find((item) => data.assignments.some((assignment) => assignment.taskId === item.id && assignment.personId === 'person-chen'))!
    const assignment = data.assignments.find((item) => item.taskId === task.id && item.personId === 'person-chen')!
    data.taskWorkflowEvents.unshift(
      { id: 'workbench-old', taskId: task.id, actorId: 'person-chen', action: '旧操作', detail: '', createdAt: '2026-11-10T08:00:00+08:00' },
      { id: 'workbench-new', taskId: task.id, actorId: 'person-chen', action: '最新操作', detail: '', createdAt: '2026-11-11T08:00:00+08:00' },
      { id: 'workbench-other-actor', taskId: task.id, actorId: 'person-li', action: '其他人操作', detail: '', createdAt: '2026-11-11T09:00:00+08:00' },
    )
    const application = data.applications[0]!
    application.approvalSteps = [{
      id: 'workbench-approval', round: 2, order: 1, approverId: 'person-chen', state: '已同意', opinion: '同意。',
      processedAt: '2026-11-11T10:00:00+08:00',
    }]
    const batch = data.actualHourBatches.find((item) => item.submitterId === 'person-chen')!
    data.hourWorkflowEvents.unshift(
      { id: 'workbench-hour-old', batchId: batch.id, actorId: 'person-chen', action: '旧工时处理', detail: '', createdAt: '2026-11-10T07:00:00+08:00' },
      { id: 'workbench-hour-new', batchId: batch.id, actorId: 'person-chen', action: '最新工时处理', detail: '', createdAt: '2026-11-11T11:00:00+08:00' },
    )

    const records = listHandledWorkbenchRecords(data, 'person-chen')
    const taskRecords = records.filter((item) => item.title === task.title && item.role === assignment.role)

    expect(taskRecords).toHaveLength(1)
    expect(taskRecords[0]?.action).toBe('最新操作')
    expect(records.find((item) => item.role === '立项审批' && item.action === '第 2 轮审批同意')).toMatchObject({ role: '立项审批' })
    expect(records.find((item) => item.id === `${batch.id}:工时办理`)).toMatchObject({ role: '工时办理', action: '最新工时处理' })
  })
})
