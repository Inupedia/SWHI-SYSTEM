import { beforeEach, describe, expect, it } from 'vitest'
import { createDatabase } from '../mocks/database'
import { mockDatabase } from './production'
import { progressService, type PlanChangeInput, type ProgressInput } from './progress'

const projectId = 'project-1'
const stageId = 'project-1-preliminary'
const baseId = `${stageId}-plan-v2`
const hydroNodeId = `${stageId}-hydro-work-package`
const geoNodeId = `${stageId}-geo-work-package`

function resetMockDatabase() {
  Object.assign(mockDatabase, createDatabase())
}

const progressInput: ProgressInput = {
  reportedProgress: 72,
  progressEvidence: '溢洪道结构计算书已完成复核，结构图纸完成 8 张。',
  actualStart: '2026-09-10', actualEnd: '',
  forecastStart: '2026-09-10', forecastEnd: '2026-11-12',
}

function changeInput(nodeId = geoNodeId, end = '2026-12-31'): PlanChangeInput {
  return {
    reason: '坝址局部地质条件与初始资料不一致，需要补充勘察并调整专业成果交接日期。',
    items: [{
      nodeId,
      proposedStartDate: '2026-09-10',
      proposedEndDate: end,
      proposedHandoffDate: '',
      proposedOutputRequirement: '补充地质剖面、勘察报告及阶段交接清单',
      impactScope: '增加坝肩补充勘察与相关水工基础接口复核。',
      deliverableImpact: '增加地质剖面；交接时间随补勘结果顺延。',
    }],
  }
}

describe('P10 progress and plan change service', () => {
  beforeEach(resetMockDatabase)

  it('requires evidence, rejects 100% without quality approval, and preserves a returned report revision', () => {
    expect(() => progressService.reportProgress(projectId, stageId, hydroNodeId, 'person-zhao', baseId, {
      ...progressInput, progressEvidence: '',
    })).toThrow('请填写成果或办理事实依据')

    expect(() => progressService.reportProgress(projectId, stageId, hydroNodeId, 'person-zhao', baseId, {
      ...progressInput, reportedProgress: 100, actualEnd: '2026-11-12',
    })).toThrow('未取得质量通过结论')
    expect(() => progressService.reportProgress(projectId, stageId, hydroNodeId, 'person-chen', baseId, progressInput))
      .toThrow('报告人和核对人相同')

    const first = progressService.reportProgress(projectId, stageId, hydroNodeId, 'person-zhao', baseId, progressInput)
    expect(first.status).toBe('待专业核对')
    expect(first.reviewerId).toBe('person-chen')

    const returned = progressService.reviewProgress(first.id, 'person-chen', '退回', '请补充成果清单的复核日期。')
    expect(returned.status).toBe('退回')
    const resubmitted = progressService.reportProgress(projectId, stageId, hydroNodeId, 'person-zhao', baseId, {
      ...progressInput, reportedProgress: 76, progressEvidence: '结构计算书复核于 11 月 11 日完成，图纸共 9 张。',
    })
    expect(resubmitted.supersedesId).toBe(first.id)
    expect(resubmitted.revision).toBe(first.revision + 1)
    expect(mockDatabase.progressReports.find((item) => item.id === first.id)?.reviewNote).toContain('复核日期')
  })

  it('keeps the old baseline until the project lead publishes the approved change', () => {
    const oldPlan = mockDatabase.planVersions.find((plan) => plan.id === baseId)!
    const oldEnd = oldPlan.publishedSnapshot!.nodes.find((node) => node.id === geoNodeId)!.endDate
    const change = progressService.createPlanChange(projectId, stageId, 'person-chen', changeInput())
    expect(change.status).toBe('变更核对中')
    expect(change.baseVersionId).toBe(baseId)
    expect(change.impactReviews.map((review) => review.disciplineId)).toEqual(['geo'])

    progressService.reviewChangeImpact(change.id, 'geo', 'person-wang', '补勘范围与工期影响已核对，地质成果交接顺延。')
    progressService.submitChangeForApproval(change.id, 'person-chen')
    progressService.decideChangeApproval(change.id, 'person-li', '同意', '同意按补勘范围调整计划。')
    expect(progressService.list(projectId, stageId).changes.find((item) => item.id === change.id)?.status).toBe('批准待发布')
    expect(mockDatabase.planVersions.filter((plan) => plan.projectId === projectId && plan.stageId === stageId && plan.status === '已发布')).toHaveLength(1)
    expect(mockDatabase.stages.find((item) => item.id === stageId)?.end).toBe('2026-12-25')
    expect(oldPlan.publishedSnapshot!.nodes.find((node) => node.id === geoNodeId)?.endDate).toBe(oldEnd)

    const published = progressService.publishChange(change.id, 'person-chen')
    expect(published.versionNo).toBe('V2.1')
    expect(published.basedOnVersionId).toBe(baseId)
    expect(published.publishedSnapshot!.nodes.find((node) => node.id === geoNodeId)?.endDate).toBe('2026-12-31')
    expect(published.publishedSnapshot!.nodes.find((node) => node.id === hydroNodeId)?.id).toBe(hydroNodeId)
    expect(oldPlan.publishedSnapshot!.nodes.find((node) => node.id === geoNodeId)?.endDate).toBe(oldEnd)
    expect(mockDatabase.planVersions.find((plan) => plan.id === baseId)?.status).toBe('已发布')
    expect(mockDatabase.planChanges.find((item) => item.id === change.id)?.publishedVersionId).toBe(published.id)
    expect(mockDatabase.stages.find((item) => item.id === stageId)?.end).toBe('2026-12-31')
  })

  it('restricts correction updates to the responsible person, project lead, or the same discipline lead', () => {
    expect(() => progressService.createCorrection(projectId, stageId, 'person-zhao', {
      nodeId: hydroNodeId, ownerId: 'person-zhao', dueDate: '2026-11-20', action: '补齐计算书复核记录。',
    })).toThrow('仅设总或有效专业负责人')

    const correction = progressService.createCorrection(projectId, stageId, 'person-chen', {
      nodeId: hydroNodeId, ownerId: 'person-zhao', dueDate: '2026-11-20', action: '补齐计算书复核记录。',
    })
    expect(() => progressService.updateCorrection(correction.id, 'person-wang', '进行中', '已开始。')).toThrow('当前身份不能更新')
    expect(progressService.updateCorrection(correction.id, 'person-zhao', '进行中', '已开始补齐复核记录。').status).toBe('进行中')
    expect(() => progressService.updateCorrection(correction.id, 'person-zhao', '已完成', '')).toThrow('完成纠偏时请记录实施结果')
    expect(progressService.updateCorrection(correction.id, 'person-chen', '已完成', '复核记录已补齐并归档。').status).toBe('已完成')
  })

  it('retains approval history when a returned plan change is revised and resubmitted', () => {
    const change = progressService.createPlanChange(projectId, stageId, 'person-chen', changeInput())
    progressService.reviewChangeImpact(change.id, 'geo', 'person-wang', '地质成果范围和补勘影响已核对。')
    progressService.submitChangeForApproval(change.id, 'person-chen')
    progressService.decideChangeApproval(change.id, 'person-li', '退回', '请补充水工专业接口影响说明。')
    const firstApprovalId = mockDatabase.planChanges.find((item) => item.id === change.id)!.approvalSteps[0].id

    const revised = progressService.revisePlanChange(change.id, 'person-chen', changeInput(geoNodeId, '2027-01-05'), change.revision)
    expect(revised.status).toBe('变更核对中')
    expect(revised.approvalSteps).toHaveLength(1)
    expect(revised.approvalSteps[0].id).toBe(firstApprovalId)
    expect(revised.approvalSteps[0].opinion).toBe('请补充水工专业接口影响说明。')

    progressService.reviewChangeImpact(change.id, 'geo', 'person-wang', '已补充接口核对，成果交接安排可执行。')
    const submitted = progressService.submitChangeForApproval(change.id, 'person-chen')
    expect(submitted.approvalSteps.at(-1)?.round).toBe(2)
    expect(submitted.approvalSteps[0].status).toBe('已退回')
  })
})
