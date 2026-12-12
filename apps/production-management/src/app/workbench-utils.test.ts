import { describe, expect, it } from 'vitest'
import { createDatabase } from '../mocks/database'
import { dateText, escapeCsvCell, isLeafTask } from './utils'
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

  it('uses closing tab query parameter for handled closeout records', () => {
    const data = createDatabase()
    const closeout = data.closeouts[0]
    if (!closeout) return
    closeout.events.unshift({
      id: 'closeout-ev-1',
      actorId: 'person-chen',
      action: '提交关闭申请',
      detail: '归档已完成',
      createdAt: '2026-11-12T08:00:00+08:00',
    })
    const records = listHandledWorkbenchRecords(data, 'person-chen')
    const matched = records.find((item) => item.id === `${closeout.id}:项目关闭`)
    expect(matched?.route).toContain('tab=closing')
    expect(matched?.route).not.toContain('tab=closeout')
  })
})

describe('production shared utility regressions', () => {
  it('identifies leaf tasks accurately including dispatched subtasks and terminated children', () => {
    const tasks = [
      { id: 'root-parent', parentTaskId: null, state: '设计中' as const },
      { id: 'leaf-subtask', parentTaskId: 'root-parent', state: '设计中' as const },
      { id: 'terminated-child-parent', parentTaskId: null, state: '设计中' as const },
      { id: 'terminated-child', parentTaskId: 'terminated-child-parent', state: '已终止' as const },
    ]
    expect(isLeafTask({ id: 'root-parent' }, tasks)).toBe(false)
    expect(isLeafTask({ id: 'leaf-subtask' }, tasks)).toBe(true)
    expect(isLeafTask({ id: 'terminated-child-parent' }, tasks)).toBe(true)
  })

  it('formats dates safely and neutralizes CSV formula injection payloads', () => {
    expect(dateText('')).toBe('—')
    expect(dateText(null)).toBe('—')
    expect(dateText('not-a-date')).toBe('—')
    expect(dateText('2026-05-09')).toBe('05/09')

    expect(escapeCsvCell('=CMD()')).toBe('"\'=CMD()"')
    expect(escapeCsvCell('+SUM(A1:A2)')).toBe('"\'+SUM(A1:A2)"')
    expect(escapeCsvCell('-1+2')).toBe('"\'-1+2"')
    expect(escapeCsvCell('@evil')).toBe('"\'@evil"')
    expect(escapeCsvCell('普通"文本"')).toBe('"普通""文本"""')
  })
})
