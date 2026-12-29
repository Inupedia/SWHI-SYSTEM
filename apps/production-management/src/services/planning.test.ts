import { beforeEach, describe, expect, it } from 'vitest'
import '@/mocks/services/v12-workflows'
import { movePlanNodeAfterSibling } from '../app/planning-utils'
import { createDatabase } from '../mocks/database'
import { mockDatabase } from './production'
import { getCurrentPublishedPlan, planningService } from './planning'
import { progressService, type PlanChangeInput } from './progress'
import type { PlanNode } from '../types/domain'

const projectId = 'project-1'
const stageId = 'project-1-preliminary'
const geoNodeId = `${stageId}-geo-work-package`

beforeEach(() => Object.assign(mockDatabase, createDatabase()))

function planNode(id: string, parentId: string | null, order: number): PlanNode {
  return {
    id, planVersionId: 'plan-tree-test', parentId, order, name: id, disciplineId: null, ownerId: null,
    scope: '', startDate: '', endDate: '', inputRefs: '', outputRequirement: '', predecessorIds: [],
    handoffDate: '', isMilestone: false, note: '', done: false,
  }
}

function changeInput(): PlanChangeInput {
  const node = mockDatabase.planNodes.find((item) => item.id === geoNodeId)!
  return {
    reason: '坝址补勘周期调整，需更新地质成果计划。',
    items: [{
      nodeId: geoNodeId,
      proposedStartDate: node.startDate,
      proposedEndDate: '2026-12-31',
      proposedHandoffDate: node.handoffDate,
      proposedOutputRequirement: node.outputRequirement,
      impactScope: '补充坝址勘察并更新水工专业引用。',
      deliverableImpact: '地质报告和坝址剖面图交接顺延。',
    }],
  }
}

function publishProgressChange() {
  const change = progressService.createPlanChange(projectId, stageId, 'person-chen', changeInput())
  progressService.reviewChangeImpact(change.id, 'geo', 'person-wang', '补勘范围和成果交接已核对。')
  progressService.submitChangeForApproval(change.id, 'person-chen')
  progressService.decideChangeApproval(change.id, 'person-li', '同意', '同意调整当前计划。')
  return progressService.publishChange(change.id, 'person-chen')
}

describe('S11 planning Mock acceptance', () => {
  it('moves a whole plan subtree immediately after the selected sibling and blocks cycles or excess depth', () => {
    const nodes = [
      planNode('root', null, 0),
      planNode('parent', 'root', 0),
      planNode('child', 'parent', 0),
      planNode('target', 'root', 1),
      planNode('other', 'root', 2),
    ]
    const moved = movePlanNodeAfterSibling(nodes, 'parent', 'target')
    const siblings = moved.nodes.filter((node) => node.parentId === 'root').sort((a, b) => a.order - b.order)

    expect(moved.error).toBeNull()
    expect(siblings.map((node) => node.id)).toEqual(['target', 'parent', 'other'])
    expect(moved.nodes.find((node) => node.id === 'child')?.parentId).toBe('parent')
    expect(moved.nodes.map((node) => node.id).sort()).toEqual(nodes.map((node) => node.id).sort())
    expect(movePlanNodeAfterSibling(nodes, 'parent', 'child')).toMatchObject({ error: '不能把目录移动到自己的子目录中。' })

    const deeper = [
      planNode('root', null, 0),
      planNode('destination', 'root', 0),
      planNode('destination-target', 'destination', 0),
      planNode('moving-parent', 'root', 1),
      planNode('moving-child', 'moving-parent', 0),
    ]
    // V1.2 §6.1: WBS no longer caps hierarchy at 3 levels; deeper moves succeed cleanly.
    const deepMoved = movePlanNodeAfterSibling(deeper, 'moving-parent', 'destination-target')
    expect(deepMoved.error).toBeNull()
    expect(deepMoved.nodes.find((node) => node.id === 'moving-parent')?.parentId).toBe('destination')
  })

  it('rejects an invalid pasted row without partially saving the plan draft', () => {
    const draft = planningService.createDraft(projectId, stageId, 'person-chen')
    const originalNodes = mockDatabase.planNodes.filter((node) => node.planVersionId === draft.id)
    const target = originalNodes.find((node) => node.disciplineId === 'hydro')!
    const invalidNodes = originalNodes.map((node) => node.id === target.id
      ? { ...node, startDate: '2026-11-20', endDate: '2026-11-19' }
      : node)

    expect(() => planningService.saveDraft(draft.id, {
      designScheme: draft.designScheme,
      reviewScope: draft.reviewScope,
      riskAssessment: draft.riskAssessment,
      distributionIds: draft.distributionIds,
      nodes: invalidNodes,
    }, 'person-chen', draft.revision)).toThrow('计划结束日期早于开始日期')

    expect(mockDatabase.planNodes.filter((node) => node.planVersionId === draft.id)).toEqual(originalNodes)
    expect(mockDatabase.planVersions.find((plan) => plan.id === draft.id)?.revision).toBe(draft.revision)
  })

  it('keeps the published baseline unchanged through approval and replaces it only on publish', () => {
    const baseline = getCurrentPublishedPlan(projectId, stageId)!
    const baselineSnapshot = structuredClone(baseline.publishedSnapshot)
    const draft = planningService.createDraft(projectId, stageId, 'person-chen')
    const nodes = mockDatabase.planNodes.filter((node) => node.planVersionId === draft.id)
    const input = {
      designScheme: '复核既有工程布置与坝基处理方案。',
      reviewScope: '水工、地质专业成果及接口条件。',
      riskAssessment: '核对地质参数变化对结构边界的影响。',
      distributionIds: ['person-chen', 'person-li'],
      nodes,
    }
    const saved = planningService.saveDraft(draft.id, input, 'person-chen', draft.revision)
    const disciplines = [...new Set(nodes.flatMap((node) => node.disciplineId ? [node.disciplineId] : []))]
    for (const disciplineId of disciplines) {
      const lead = mockDatabase.teamAppointments.find((item) =>
        item.projectId === projectId && item.stageId === stageId &&
        item.disciplineId === disciplineId && item.role === '专业负责人' && item.active,
      )!
      planningService.confirmHandoff(draft.id, disciplineId, lead.personId, '已确认输入资料和交接节点。')
    }
    const submitted = planningService.submitForReview(draft.id, 'person-chen')
    for (const review of submitted.reviews) {
      planningService.recordReview(draft.id, review.id, review.reviewerId, '范围与输入资料满足本阶段要求。', false)
    }
    planningService.finishReview(draft.id, 'person-chen')
    const approved = planningService.decideApproval(draft.id, 'person-li', '同意', '同意发布本版计划。')

    expect(approved.status).toBe('批准待发布')
    expect(getCurrentPublishedPlan(projectId, stageId)?.id).toBe(baseline.id)
    expect(baseline.publishedSnapshot).toEqual(baselineSnapshot)
    expect(() => planningService.saveDraft(draft.id, input, 'person-chen', saved.revision)).toThrow('不能直接编辑')

    const published = planningService.publish(draft.id, 'person-chen')
    expect(getCurrentPublishedPlan(projectId, stageId)?.id).toBe(draft.id)
    expect(published.publishedSnapshot?.revision).toBe(published.revision)
    expect(published.workPackageSourceIds).toContain('project-1-preliminary-hydro-work-package')
    expect(planningService.attachSignInFile(draft.id, 'person-chen', '专业交底签到表.pdf', 1024).signInFiles).toHaveLength(1)
  })

  it('allows only an explicitly delegated deputy to edit the plan draft, not approve or publish it', () => {
    const draft = planningService.createDraft(projectId, stageId, 'person-li')
    const currentNodes = mockDatabase.planNodes.filter((node) => node.planVersionId === draft.id)
    const input = {
      designScheme: '委派副设总修订后的设计方案。',
      reviewScope: draft.reviewScope,
      riskAssessment: draft.riskAssessment,
      distributionIds: draft.distributionIds,
      nodes: currentNodes.map((node, index) => index === 0 ? { ...node, note: '委派范围内的计划草稿编辑。' } : node),
    }

    const saved = planningService.saveDraft(draft.id, input, 'person-li', draft.revision)
    expect(saved.designScheme).toBe(input.designScheme)
    expect(mockDatabase.planNodes.find((node) => node.planVersionId === draft.id && node.id === currentNodes[0]?.id)?.note).toBe('委派范围内的计划草稿编辑。')
    expect(() => planningService.createDraft(projectId, stageId, 'person-tech')).toThrow('仅设总、获“策划草稿编辑”委派的副设总或本阶段有效专业负责人可以办理策划计划。')
    expect(() => planningService.submitForReview(draft.id, 'person-li')).toThrow('仅限当前项目设总')
    expect(() => planningService.publish(draft.id, 'person-li')).toThrow('仅限当前项目设总')
  })

  it('locks a draft based on a superseded baseline and allows a new draft from the current one', () => {
    const stale = planningService.createDraft(projectId, stageId, 'person-chen')
    const staleNodes = mockDatabase.planNodes.filter((node) => node.planVersionId === stale.id)
    const newBaseline = publishProgressChange()
    const input = {
      designScheme: stale.designScheme,
      reviewScope: stale.reviewScope,
      riskAssessment: stale.riskAssessment,
      distributionIds: stale.distributionIds,
      nodes: staleNodes,
    }

    expect(() => planningService.saveDraft(stale.id, input, 'person-chen', stale.revision))
      .toThrow('此版本所依据的批准基线已变化')
    expect(() => planningService.submitForReview(stale.id, 'person-chen'))
      .toThrow('此版本所依据的批准基线已变化')
    const next = planningService.createDraft(projectId, stageId, 'person-chen')

    expect(next.basedOnVersionId).toBe(newBaseline.id)
    expect(next.versionNo).toBe('V2.3')
  })

  it('refuses to publish an already-approved draft after a plan change replaced its base', () => {
    const stale = planningService.createDraft(projectId, stageId, 'person-chen')
    const nodes = mockDatabase.planNodes.filter((node) => node.planVersionId === stale.id)
    const disciplines = [...new Set(nodes.flatMap((node) => node.disciplineId ? [node.disciplineId] : []))]
    for (const disciplineId of disciplines) {
      const reviewer = mockDatabase.teamAppointments.find((item) =>
        item.projectId === projectId && item.stageId === stageId &&
        item.disciplineId === disciplineId && item.role === '专业负责人' && item.active,
      )!
      planningService.confirmHandoff(stale.id, disciplineId, reviewer.personId, '已确认资料输入和成果交接安排。')
    }
    const submitted = planningService.submitForReview(stale.id, 'person-chen')
    for (const review of submitted.reviews)
      planningService.recordReview(stale.id, review.id, review.reviewerId, '计划范围与专业输入满足要求。', false)
    planningService.finishReview(stale.id, 'person-chen')
    planningService.decideApproval(stale.id, 'person-li', '同意', '同意按当前批准基线发布。')
    expect(stale.status).toBe('草稿')
    expect(mockDatabase.planVersions.find((plan) => plan.id === stale.id)?.status).toBe('批准待发布')

    const newBaseline = publishProgressChange()

    expect(() => planningService.publish(stale.id, 'person-chen'))
      .toThrow('此版本所依据的批准基线已变化')
    expect(getCurrentPublishedPlan(projectId, stageId)?.id).toBe(newBaseline.id)
    expect(mockDatabase.planVersions.find((plan) => plan.id === stale.id)?.status).toBe('批准待发布')
  })
})
