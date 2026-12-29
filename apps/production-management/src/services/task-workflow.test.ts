import { beforeEach, describe, expect, it } from 'vitest'
import { createDatabase } from '../mocks/database'
import { mockDatabase } from '@/services/production'
import { taskWorkflowService } from './task-workflow'

beforeEach(() => Object.assign(mockDatabase, createDatabase()))

describe('taskWorkflowService', () => {
  it('sends check corrections directly to review and retains the original submission', () => {
    taskWorkflowService.saveOpinionDraft('s6-task-check', 'person-wang', '校核主办', {
      severity: '重要', location: '图 3-2', content: '补充消能设施计算依据。',
    })
    taskWorkflowService.finishCheck('s6-task-check', 'person-wang', '有意见')
    const opinion = mockDatabase.taskReviewOpinions[0]
    taskWorkflowService.respondToOpinion(opinion.id, 'person-zhao', '已补充计算依据并更新图纸。')
    const submission = taskWorkflowService.submitDesign('s6-task-check', 'person-zhao', {
      summary: '已逐条处理校核意见。', files: [{ filename: '修订计算书.pdf', size: 128_000, changeNote: '补充消能计算' }], draftArtifactIds: [],
    })

    expect(mockDatabase.tasks.find((task) => task.id === 's6-task-check')?.state).toBe('待审查')
    expect(submission.purpose).toBe('校核整改')
    expect(mockDatabase.taskSubmissions.filter((item) => item.taskId === 's6-task-check')).toHaveLength(2)
    expect(mockDatabase.taskReviewOpinions[0].status).toBe('已回复待审查')
    expect(mockDatabase.taskReviewOpinions[0].responseSubmissionId).toBe(submission.id)
  })

  it('returns review corrections to the same review role without restarting check', () => {
    taskWorkflowService.saveOpinionDraft('s6-task-review', 'person-li', '审查主办', {
      severity: '一般', location: '说明书第 12 页', content: '补充上下游衔接说明。',
    })
    taskWorkflowService.finishReview('s6-task-review', 'person-li', '退回')
    const opinion = mockDatabase.taskReviewOpinions[0]
    taskWorkflowService.respondToOpinion(opinion.id, 'person-zhao', '已补充上下游接口说明。')
    taskWorkflowService.submitDesign('s6-task-review', 'person-zhao', {
      summary: '审查意见逐项回复，提交原审查岗位复审。', files: [{ filename: '修订说明书.pdf', size: 99_000, changeNote: '补充接口说明' }], draftArtifactIds: [],
    })
    expect(mockDatabase.tasks.find((task) => task.id === 's6-task-review')?.state).toBe('待审查')
    expect(() => taskWorkflowService.startReview('s6-task-review', 'person-wang', '校核主办')).toThrow(/只能从/)

    taskWorkflowService.startReview('s6-task-review', 'person-li', '审查主办')
    taskWorkflowService.finishReview('s6-task-review', 'person-li', '通过')
    expect(mockDatabase.tasks.find((task) => task.id === 's6-task-review')?.state).toBe('已完成')
    expect(mockDatabase.taskReviewOpinions[0].status).toBe('已核验')
  })

  it('lets a design collaborator save a draft but blocks a formal submission', () => {
    const draft = taskWorkflowService.addDraft('s6-task-collab', 'person-zhou', {
      filename: '水工布置图修订.dwg', size: 42_000, changeNote: '补充协作标注',
    })
    expect(() => taskWorkflowService.submitDesign('s6-task-collab', 'person-zhou', {
      summary: '协作人尝试提交。', files: [], draftArtifactIds: [draft.id],
    })).toThrow(/只有该岗位主办/)

    taskWorkflowService.submitDesign('s6-task-collab', 'person-zhao', {
      summary: '主办确认并提交协作成果。', files: [], draftArtifactIds: [draft.id],
    })
    expect(mockDatabase.tasks.find((task) => task.id === 's6-task-collab')?.state).toBe('待校核')
    expect(mockDatabase.taskSubmissions[0].files[0].uploadedBy).toBe('person-zhou')
  })

  it('requires every primary assignment to confirm before design can start', () => {
    const checker = mockDatabase.assignments.find((item) => item.id === 's6-task-start-assignment-check')!
    checker.confirmed = false
    expect(() => taskWorkflowService.startDesign('s6-task-start', 'person-zhao')).toThrow(/仍有主办未确认/)
    taskWorkflowService.confirmAssignment('s6-task-start', 'person-wang')
    taskWorkflowService.startDesign('s6-task-start', 'person-zhao')
    expect(mockDatabase.tasks.find((task) => task.id === 's6-task-start')?.state).toBe('设计中')
  })
})
