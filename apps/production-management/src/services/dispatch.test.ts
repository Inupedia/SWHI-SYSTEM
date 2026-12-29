import { beforeEach, describe, expect, it } from 'vitest'
import { createDatabase } from '../mocks/database'
import { mockDatabase } from '@/services/production'
import { dispatchService, type TaskDraftInput } from './dispatch'

const projectId = 'project-1'
const stageId = 'project-1-preliminary'
const hydroPackageId = `${stageId}-hydro-work-package`
const geoPackageId = `${stageId}-geo-work-package`
const start = '2026-11-09'
const end = '2026-11-10'

function resetMockDatabase() {
  Object.assign(mockDatabase, createDatabase())
}

function taskInput(title: string, discipline: 'hydro' | 'geo' = 'hydro', range = { start, end }): TaskDraftInput {
  const people = discipline === 'hydro'
    ? [
        { personId: 'person-zhao', role: '设计主办' as const, plannedDays: 2 },
        { personId: 'person-wang', role: '校核主办' as const, plannedDays: 1 },
        { personId: 'person-li', role: '审查主办' as const, plannedDays: 1 },
      ]
    : [
        { personId: 'person-zhao', role: '设计主办' as const, plannedDays: 2 },
        { personId: 'person-li', role: '校核主办' as const, plannedDays: 1 },
        { personId: 'person-chen', role: '审查主办' as const, plannedDays: 1 },
      ]
  const packageId = discipline === 'hydro' ? hydroPackageId : geoPackageId
  return {
    title,
    description: '按批准范围完成专业成果，并保留与上游资料的关联。',
    objectRef: packageId,
    deliverable: '计算书、设计图纸及成果清单',
    priority: '普通',
    plannedStart: range.start,
    plannedEnd: range.end,
    assignments: people.map((person) => ({
      ...person,
      isPrimary: true,
      plannedStart: range.start,
      plannedEnd: range.end,
    })),
  }
}

function saveTask(packageId = hydroPackageId, actorId = 'person-chen', title = '溢洪道结构计算', range = { start, end }) {
  const discipline = packageId === hydroPackageId ? 'hydro' : 'geo'
  return dispatchService.saveTask(
    projectId, stageId, packageId, actorId, null, null,
    taskInput(title, discipline, range),
  )
}

function evidenceFor(reviewId: string) {
  return dispatchService.getReviewDetail(reviewId).people.map((person) => ({
    personId: person.personId,
    availableDays: 10,
    source: '生产管理部按当前任务台账人工核实',
    asOfDate: start,
    assignmentScopeComplete: true,
  }))
}

function makeAvailable(reviewId: string) {
  return dispatchService.reviewLoad(
    reviewId, 'person-lin', '可安排', evidenceFor(reviewId),
    '已核对人员范围与本次安排，现有同窗事项已逐项确认，不使用系统推算负荷率。',
  )
}

describe('P11 task dispatch and P12 workload review service', () => {
  beforeEach(resetMockDatabase)

  it('restricts task editing to the current work-package lead and appointment scope', () => {
    expect(() => saveTask(hydroPackageId, 'person-zhao')).toThrow('当前工作包负责人为 陈文远')
    expect(() => saveTask(geoPackageId, 'person-wang')).toThrow('当前工作包负责人为 赵启航')
    expect(() => saveTask(geoPackageId, 'person-chen')).toThrow('当前工作包负责人为 赵启航')

    const hydro = saveTask()
    const geo = saveTask(geoPackageId, 'person-zhao', '坝址地质剖面')
    expect(hydro.sourceWorkPackageId).toBe(hydroPackageId)
    expect(geo.sourceWorkPackageId).toBe(geoPackageId)
    expect(hydro.baselineVersionId).toBe(`${stageId}-plan-v2`)
  })

  it('blocks new checker assignments when the linked qualification has expired', () => {
    mockDatabase.qualifications.push({
      id: 'qualification-zhao-expired', personId: 'person-zhao', role: '校核',
      reference: '过期校核资格演示记录', validFrom: '2018-01-01', validTo: '2020-12-31',
    })
    mockDatabase.teamAppointments.push({
      id: 'team-hydro-check-zhao-expired', projectId, stageId, disciplineId: 'hydro', personId: 'person-zhao',
      role: '校核', responsibility: '过期资格候选', effectiveFrom: '2026-01-01', active: true,
      qualificationId: 'qualification-zhao-expired',
    })
    const input = taskInput('失效资格校核任务')
    input.assignments[1]!.personId = 'person-zhao'

    expect(() => dispatchService.saveTask(projectId, stageId, hydroPackageId, 'person-chen', null, null, input))
      .toThrow('有效校核主办任命及岗位资格')
  })

  it('keeps parent tasks as summaries and submits only leaf tasks for review', () => {
    const parent = dispatchService.saveTask(projectId, stageId, hydroPackageId, 'person-chen', null, null, {
      ...taskInput('溢洪道结构设计'), assignments: [],
    })
    const child = dispatchService.saveTask(
      projectId, stageId, hydroPackageId, 'person-chen', null, parent.id,
      taskInput('闸墩结构计算'),
    )
    const review = dispatchService.submitForReview(projectId, stageId, hydroPackageId, 'person-chen')

    expect(parent.plannedDays).toBe(0)
    expect(mockDatabase.tasks.find((task) => task.id === parent.id)?.dispatchState).toBe('编制中')
    expect(review.taskIds).toEqual([child.id])
    expect(review.taskIds).not.toContain(parent.id)
  })

  it('shows known cross-project task dates and requires complete human availability evidence', () => {
    saveTask(hydroPackageId, 'person-chen', '溢洪道结构计算', { start: '2026-09-15', end: '2026-09-16' })
    const review = dispatchService.submitForReview(projectId, stageId, hydroPackageId, 'person-chen')
    const detail = dispatchService.getReviewDetail(review.id)
    expect(detail.commitments.some((item) => item.personId === 'person-zhao' && item.windowRelation === '不重叠')).toBe(true)

    const incomplete = evidenceFor(review.id).map((item) => ({ ...item, source: '', availableDays: null, assignmentScopeComplete: false }))
    expect(() => dispatchService.reviewLoad(review.id, 'person-lin', '可安排', incomplete, '已经完成核对。'))
      .toThrow('请补齐')
    expect(() => dispatchService.reviewLoad(review.id, 'person-wang', '需协调', evidenceFor(review.id), '请先调整人员。'))
      .toThrow('没有跨项目负荷核对权限')

    expect(makeAvailable(review.id).status).toBe('可安排')
  })

  it('blocks an available conclusion for exact dispatched-task overlap until the arrangement is changed', () => {
    const task = saveTask()
    const firstReview = dispatchService.submitForReview(projectId, stageId, hydroPackageId, 'person-chen')

    expect(() => makeAvailable(firstReview.id)).toThrow('与已派任务')
    expect(dispatchService.snapshot().reviews.find((item) => item.id === firstReview.id)?.status).toBe('待核对')

    const adjusted = taskInput(task.title, 'hydro', { start: '2026-09-15', end: '2026-09-16' })
    dispatchService.saveTask(projectId, stageId, hydroPackageId, 'person-chen', task.id, null, adjusted, task.arrangementRevision)

    expect(dispatchService.snapshot().reviews.find((item) => item.id === firstReview.id)?.status).toBe('已失效')
    const secondReview = dispatchService.submitForReview(projectId, stageId, hydroPackageId, 'person-chen')
    expect(makeAvailable(secondReview.id).status).toBe('可安排')
    expect(dispatchService.dispatch(secondReview.id, 'person-chen', secondReview.resourceRevision)).toContainEqual(expect.objectContaining({ id: task.id, dispatchState: '已派工' }))
  })

  it('invalidates an approved workload review when the task arrangement changes', () => {
    const task = saveTask(hydroPackageId, 'person-chen', '溢洪道结构计算', { start: '2026-09-15', end: '2026-09-16' })
    const review = dispatchService.submitForReview(projectId, stageId, hydroPackageId, 'person-chen')
    makeAvailable(review.id)

    dispatchService.saveTask(
      projectId, stageId, hydroPackageId, 'person-chen', task.id, null,
      taskInput('溢洪道结构计算（调整版）'), task.arrangementRevision,
    )

    expect(dispatchService.snapshot().reviews.find((item) => item.id === review.id)?.status).toBe('已失效')
    expect(dispatchService.snapshot().tasks.find((item) => item.id === task.id)?.dispatchState).toBe('待重核')
  })

  it('rejects the second dispatch after the shared resource version changes', () => {
    const hydroTask = saveTask(hydroPackageId, 'person-chen', '闸墩结构计算')
    const geoTask = saveTask(geoPackageId, 'person-zhao', '坝址地质剖面')
    const s6DemoTaskIds = new Set(['s6-task-start', 's6-task-check', 's6-task-review', 's6-task-collab', 's6-task-geo', 's6-task-completed'])
    mockDatabase.tasks = mockDatabase.tasks.filter((task) => !s6DemoTaskIds.has(task.id))
    mockDatabase.assignments = mockDatabase.assignments.filter((assignment) => !s6DemoTaskIds.has(assignment.taskId))
    const hydroReview = dispatchService.submitForReview(projectId, stageId, hydroPackageId, 'person-chen')
    const geoReview = dispatchService.submitForReview(projectId, stageId, geoPackageId, 'person-zhao')
    expect(hydroReview.resourceRevision).toBe(geoReview.resourceRevision)
    makeAvailable(hydroReview.id)
    makeAvailable(geoReview.id)

    const dispatched = dispatchService.dispatch(hydroReview.id, 'person-chen', hydroReview.resourceRevision)
    expect(dispatched.map((task) => task.id)).toContain(hydroTask.id)
    expect(mockDatabase.workloadReviews.find((item) => item.id === geoReview.id)?.status).toBe('已失效')
    expect(mockDatabase.tasks.find((task) => task.id === geoTask.id)?.dispatchState).toBe('待重核')
    expect(mockDatabase.todos.some((todo) => todo.businessId === hydroTask.id && todo.action.includes('确认任务安排'))).toBe(true)
    expect(() => dispatchService.dispatch(geoReview.id, 'person-zhao', geoReview.resourceRevision)).toThrow()
  })
})
