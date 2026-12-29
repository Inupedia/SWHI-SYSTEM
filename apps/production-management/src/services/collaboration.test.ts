import { beforeEach, describe, expect, it } from 'vitest'
import { createDatabase } from '../mocks/database'
import { mockDatabase } from '@/services/production'
import { collaborationService } from './collaboration'
import { taskWorkflowService } from './task-workflow'

beforeEach(() => Object.assign(mockDatabase, createDatabase()))

describe('collaborationService', () => {
  it('routes seeded coordination and field issue work to their assigned people', () => {
    const coordinationTodo = mockDatabase.todos.find((item) => item.businessId === 's6-coordination-demo')
    const fieldTodo = mockDatabase.todos.find((item) => item.businessId === 's6-field-issue-demo')

    expect(coordinationTodo).toMatchObject({ assigneeId: 'person-wang', routeTo: expect.stringContaining('/collaboration?request=s6-coordination-demo') })
    expect(fieldTodo).toMatchObject({ assigneeId: 'person-chen', routeTo: expect.stringContaining('/field-service?issue=s6-field-issue-demo') })
  })

  it('keeps unanswered coordination history separate from formal handoff', () => {
    const request = collaborationService.createCoordination('person-zhao', {
      sourceTaskId: 's6-task-start', title: '确认地质界面', description: '需要确认剖面边界。',
      neededCondition: '说明地层参数和适用范围。', dueDate: '2026-11-20',
    })
    collaborationService.assignCoordination(request.id, 'person-chen', 'geo', 'person-wang', '请核对剖面参数。')
    collaborationService.replyCoordination(request.id, 'person-wang', '按勘察剖面 K2 控制，参数适用至 EL.12.0。')
    collaborationService.confirmCoordination(request.id, 'person-zhao', false, '还缺少坝肩范围的适用说明。')
    collaborationService.replyCoordination(request.id, 'person-wang', '坝肩段采用补充勘探孔参数，范围见 K2-1。')
    const resolved = collaborationService.confirmCoordination(request.id, 'person-zhao', true, '已满足当前设计输入。')

    expect(resolved.status).toBe('已解决')
    expect(resolved.entries.map((item) => item.kind)).toEqual(['发起', '分派', '答复', '补充', '答复', '确认'])
    expect(mockDatabase.handoffBatches).toHaveLength(1)
  })

  it('stores independent recipients and creates a new handoff batch for a replacement version', () => {
    const first = mockDatabase.handoffBatches.find((item) => item.id === 's6-handoff-v1')!
    expect(first.receipts.map((item) => item.status)).toEqual(['已接收', '已退回'])
    const replacement = collaborationService.createHandoff('person-zhao', {
      sourceTaskId: first.sourceTaskId, title: first.title, contentDepth: first.contentDepth,
      effectiveObject: first.effectiveObject, requiredDate: first.requiredDate,
      impactNote: '增加控制点坐标与高程，替换 V1.0。',
      file: { filename: '坝址工程地质剖面-V2.dwg', size: 320_000, changeNote: '补充控制点信息' },
      recipients: first.receipts.map((item) => ({ disciplineId: item.recipientDisciplineId, personId: item.recipientId })),
      basedOnBatchId: first.id,
    })
    collaborationService.sendHandoff(replacement.id, 'person-zhao')
    collaborationService.decideHandoffReceipt(replacement.id, replacement.receipts[0].id, 'person-chen', '已接收', 'V2 可用于接口校核。')
    collaborationService.decideHandoffReceipt(replacement.id, replacement.receipts[1].id, 'person-yao', '已退回', '请核对附件图层。')

    expect(replacement.versionNo).toBe('V2.0')
    expect(mockDatabase.handoffBatches.find((item) => item.id === first.id)?.receipts.map((item) => item.status)).toEqual(['已接收', '已退回'])
    expect(mockDatabase.handoffBatches.find((item) => item.id === replacement.id)?.status).toBe('有退回待补充')
  })

  it('blocks field closure until the registered design change passes P13 review', () => {
    const issueId = 's6-field-issue-demo'
    collaborationService.answerFieldIssue(issueId, 'person-chen', '现场边坡变化影响已批准成果，需按变更流程处理。', true)
    const change = collaborationService.registerApprovedChange(issueId, 'person-chen', {
      type: '一般设计修改', reason: '现场揭露条件与原勘测资料存在差异。', scope: '溢洪道出口边坡和消能设施基础。',
      approvalReference: 'BG-2026-014', approvedBy: '项目变更审批记录', approvedAt: '2026-11-10',
    })
    collaborationService.linkChangeToTask(change.id, 'person-chen', 's6-task-completed')
    expect(() => collaborationService.sendFieldFeedback(issueId, 'person-chen', '已按批准变更实施。')).toThrow(/完成 P13 校审/)

    taskWorkflowService.submitDesign('s6-task-completed', 'person-zhao', {
      summary: '按 BG-2026-014 完成成果修改。', files: [{ filename: '变更成果-V4.pdf', size: 125_000, changeNote: '变更成果' }], draftArtifactIds: [],
    })
    taskWorkflowService.startReview('s6-task-completed', 'person-wang', '校核主办')
    taskWorkflowService.finishCheck('s6-task-completed', 'person-wang', '无意见')
    taskWorkflowService.startReview('s6-task-completed', 'person-li', '审查主办')
    taskWorkflowService.finishReview('s6-task-completed', 'person-li', '通过')
    expect(mockDatabase.todos.find((todo) => todo.businessId === 's6-task-completed' && todo.action.startsWith('成果签署与交付'))?.routeTo)
      .toBe('/projects/project-1/stages/project-1-preliminary/closeout?tab=delivery&task=s6-task-completed')
    collaborationService.sendFieldFeedback(issueId, 'person-chen', '已按 BG-2026-014 完成修改并通过校审。')
    const closed = collaborationService.confirmFieldIssue(issueId, 'person-chen', '现场复核符合变更要求。')

    expect(closed.status).toBe('已关闭')
    expect(mockDatabase.designChanges.find((item) => item.id === change.id)?.status).toBe('已通过校审')
  })

  it('keeps a field change linked to a completed task in the same discipline', () => {
    const issueId = 's6-field-issue-demo'
    collaborationService.answerFieldIssue(issueId, 'person-chen', '现场边坡变化影响已批准成果，需按变更流程处理。', true)
    const change = collaborationService.registerApprovedChange(issueId, 'person-chen', {
      type: '一般设计修改', reason: '现场揭露条件与原勘测资料存在差异。', scope: '溢洪道出口边坡和消能设施基础。',
      approvalReference: 'BG-2026-015', approvedBy: '项目变更审批记录', approvedAt: '2026-11-10',
    })
    const geoTask = { ...mockDatabase.tasks.find((task) => task.id === 's6-task-completed')!, id: 's6-task-completed-geo', disciplineId: 'geo' }
    mockDatabase.tasks.push(geoTask)

    expect(() => collaborationService.linkChangeToTask(change.id, 'person-chen', geoTask.id)).toThrow(/同一专业/)
    expect(mockDatabase.designChanges.find((item) => item.id === change.id)?.status).toBe('已批准')
  })
})
