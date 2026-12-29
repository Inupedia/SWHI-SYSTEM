import { assertScopeOpen, mockDatabase, ServiceError, simulate } from './production'
import type { ProgressCorrection, ProgressReport, Scenario } from '../types/domain'
import {
  activeAppointment,
  activeLeadAppointments,
  isIsoDate,
  latestPublished,
  latestReport,
  makeId,
  nodesFor,
  now,
  requireProjectStage,
  updateStageData,
  type PlanChangeInput,
  type PlanChangeItemInput,
  type ProgressData,
  type ProgressInput,
} from './progress-change-helpers'
import { planChangeMethods } from './progress-plan-changes'

export type { PlanChangeInput, PlanChangeItemInput, ProgressData, ProgressInput }

export const progressService = {
  async listAll(scenario: Scenario): Promise<ProgressData> {
    await simulate(scenario)
    if (scenario === 'empty') return { reports: [], corrections: [], changes: [] }
    return {
      reports: structuredClone(mockDatabase.progressReports),
      corrections: structuredClone(mockDatabase.progressCorrections),
      changes: structuredClone(mockDatabase.planChanges),
    }
  },

  list(projectId: string, stageId: string): ProgressData {
    requireProjectStage(projectId, stageId)
    return updateStageData(projectId, stageId)
  },

  reportProgress(
    projectId: string,
    stageId: string,
    nodeId: string | null,
    actorId: string,
    expectedBaselineId: string,
    input: ProgressInput,
  ) {
    assertScopeOpen(projectId, stageId)
    const { project } = requireProjectStage(projectId, stageId)
    const base = latestPublished(projectId, stageId)
    if (!base) throw new ServiceError('CONFLICT', '当前阶段尚无批准计划，不能报告计划进度。')
    if (base.id !== expectedBaselineId) {
      throw new ServiceError('CONFLICT', '批准基线已更新，请刷新进度后再提交。')
    }
    const nodes = nodesFor(base)
    let reviewerId = project.leadId
    let qualityStatus: ProgressReport['qualityStatus'] = '未完成'
    if (nodeId) {
      const node = nodes.find((item) => item.id === nodeId)
      if (!node || node.isMilestone || !node.disciplineId) {
        throw new ServiceError('VALIDATION', '进度报告必须关联当前批准计划中的专业工作包节点。')
      }
      if (!activeAppointment(projectId, stageId, actorId, node.disciplineId)) {
        throw new ServiceError('FORBIDDEN', '仅当前阶段该专业的有效任命人员可报告工作进度。')
      }
      const professionalLead = activeLeadAppointments(projectId, stageId).find(
        (item) => item.disciplineId === node.disciplineId,
      )
      if (!professionalLead) {
        throw new ServiceError('VALIDATION', '该专业尚无有效负责人，不能提交进度核对。')
      }
      reviewerId = professionalLead.personId === actorId ? project.leadId : professionalLead.personId
      if (reviewerId === actorId) {
        throw new ServiceError(
          'FORBIDDEN',
          '当前演示任命下报告人和核对人相同，请由该专业其他有效任命人员反馈。',
        )
      }
      qualityStatus = latestReport(projectId, stageId, nodeId)?.qualityStatus ?? '未完成'
    } else if (actorId !== project.leadId) {
      throw new ServiceError('FORBIDDEN', '阶段实际进度由设总提交，专业进度应关联具体专业工作包。')
    }
    const current = latestReport(projectId, stageId, nodeId)
    if (current?.status === '待专业核对') {
      throw new ServiceError('CONFLICT', '上一份进度报告仍待核对，不能重复提交。')
    }
    if (
      !Number.isInteger(input.reportedProgress) ||
      input.reportedProgress < 0 ||
      input.reportedProgress > 100
    ) {
      throw new ServiceError('VALIDATION', '实际进度必须为 0 至 100 的整数。')
    }
    if (!input.progressEvidence.trim()) {
      throw new ServiceError('VALIDATION', '请填写成果或办理事实依据，不能只提交百分比。')
    }
    if (input.progressEvidence.length > 5000) {
      throw new ServiceError('VALIDATION', '进度依据不能超过 5000 字。')
    }
    if (input.reportedProgress === 100 && qualityStatus !== '质量通过') {
      throw new ServiceError('VALIDATION', '未取得质量通过结论时，实际进度最高为 99%。')
    }
    const actualStart = input.actualStart || current?.actualStart || ''
    const actualEnd = input.actualEnd || ''
    const forecastStart = input.forecastStart || current?.forecastStart || ''
    const forecastEnd = input.forecastEnd || ''
    if ([actualStart, actualEnd, forecastStart, forecastEnd].some((date) => date && !isIsoDate(date))) {
      throw new ServiceError('VALIDATION', '实际和预计日期必须是有效日期。')
    }
    if (input.reportedProgress > 0 && !actualStart) {
      throw new ServiceError('VALIDATION', '已有实际进展时请填写实际开始日期。')
    }
    if (input.reportedProgress < 100 && actualEnd) {
      throw new ServiceError('VALIDATION', '未完成且未通过质量校审的工作不能填写实际完成日期。')
    }
    if (input.reportedProgress === 100 && !actualEnd) {
      throw new ServiceError('VALIDATION', '质量通过后请填写实际完成日期。')
    }
    if (actualStart && actualEnd && actualStart > actualEnd) {
      throw new ServiceError('VALIDATION', '实际完成日期不能早于实际开始日期。')
    }
    if (forecastStart && forecastEnd && forecastStart > forecastEnd) {
      throw new ServiceError('VALIDATION', '预计结束日期不能早于预计开始日期。')
    }
    const timestamp = now()
    const report: ProgressReport = {
      id: makeId('progress'),
      projectId,
      stageId,
      baselineVersionId: base.id,
      nodeId,
      reporterId: actorId,
      reportedProgress: input.reportedProgress,
      progressEvidence: input.progressEvidence.trim(),
      ...(actualStart ? { actualStart } : {}),
      ...(actualEnd ? { actualEnd } : {}),
      ...(forecastStart ? { forecastStart } : {}),
      ...(forecastEnd ? { forecastEnd } : {}),
      qualityStatus,
      status: nodeId ? '待专业核对' : '已核对',
      reviewerId,
      ...(nodeId ? {} : { reviewNote: '设总阶段进度报告；成果依据由设总核对。', reviewedAt: timestamp }),
      ...(current?.status === '退回' ? { supersedesId: current.id } : {}),
      revision: (current?.revision ?? 0) + 1,
      reportedAt: timestamp,
    }
    mockDatabase.progressReports.unshift(report)
    if (nodeId) {
      mockDatabase.todos.unshift({
        id: makeId('todo'),
        businessId: report.id,
        assigneeId: reviewerId,
        assignmentId: '',
        action: `核对${nodes.find((node) => node.id === nodeId)?.name ?? '专业工作包'}进度报告`,
      })
    }
    return structuredClone(report)
  },

  reviewProgress(reportId: string, actorId: string, result: '已核对' | '退回', note: string) {
    const report = mockDatabase.progressReports.find((item) => item.id === reportId)
    if (!report) throw new ServiceError('NOT_FOUND', '没有找到该进度报告。')
    assertScopeOpen(report.projectId, report.stageId)
    if (report.status !== '待专业核对' || report.reviewerId !== actorId) {
      throw new ServiceError('FORBIDDEN', '当前身份不是这份进度报告的待核对人。')
    }
    if (!note.trim()) throw new ServiceError('VALIDATION', '核对通过或退回时都需要记录意见。')
    report.status = result
    report.reviewNote = note.trim()
    report.reviewedAt = now()
    mockDatabase.todos = mockDatabase.todos.filter((item) => item.businessId !== report.id)
    return structuredClone(report)
  },

  createCorrection(
    projectId: string,
    stageId: string,
    actorId: string,
    input: Omit<
      ProgressCorrection,
      | 'id'
      | 'projectId'
      | 'stageId'
      | 'baselineVersionId'
      | 'status'
      | 'result'
      | 'createdBy'
      | 'createdAt'
      | 'updatedAt'
    >,
  ) {
    assertScopeOpen(projectId, stageId)
    const { project } = requireProjectStage(projectId, stageId)
    const base = latestPublished(projectId, stageId)
    if (!base) throw new ServiceError('CONFLICT', '当前阶段尚无批准计划。')
    if (
      actorId !== project.leadId &&
      !activeLeadAppointments(projectId, stageId).some((item) => item.personId === actorId)
    ) {
      throw new ServiceError('FORBIDDEN', '仅设总或有效专业负责人可以安排纠偏措施。')
    }
    const node = nodesFor(base).find((item) => item.id === input.nodeId)
    if (!node || !node.disciplineId || node.isMilestone) {
      throw new ServiceError('VALIDATION', '纠偏须关联当前批准计划中的专业工作包。')
    }
    const owner = activeAppointment(projectId, stageId, input.ownerId, node.disciplineId)
    if (!owner) throw new ServiceError('VALIDATION', '纠偏责任人必须是该专业的有效任命人员。')
    if (!input.action.trim() || !input.dueDate) {
      throw new ServiceError('VALIDATION', '纠偏措施和完成期限必填。')
    }
    if (!isIsoDate(input.dueDate)) {
      throw new ServiceError('VALIDATION', '纠偏完成期限必须是有效日期。')
    }
    const timestamp = now()
    const correction: ProgressCorrection = {
      ...input,
      id: makeId('correction'),
      projectId,
      stageId,
      baselineVersionId: base.id,
      action: input.action.trim(),
      status: '待办理',
      result: '',
      createdBy: actorId,
      createdAt: timestamp,
      updatedAt: timestamp,
    }
    mockDatabase.progressCorrections.unshift(correction)
    mockDatabase.todos.unshift({
      id: makeId('todo'),
      businessId: correction.id,
      assigneeId: correction.ownerId,
      assignmentId: '',
      action: `落实纠偏措施：${node.name}`,
    })
    return structuredClone(correction)
  },

  updateCorrection(
    correctionId: string,
    actorId: string,
    status: ProgressCorrection['status'],
    result: string,
  ) {
    const correction = mockDatabase.progressCorrections.find((item) => item.id === correctionId)
    if (!correction) throw new ServiceError('NOT_FOUND', '没有找到该纠偏记录。')
    assertScopeOpen(correction.projectId, correction.stageId)
    const { project } = requireProjectStage(correction.projectId, correction.stageId)
    const baseline = mockDatabase.planVersions.find(
      (item) => item.id === correction.baselineVersionId,
    )
    const node = baseline
      ? nodesFor(baseline).find((item) => item.id === correction.nodeId)
      : undefined
    const sameDisciplineLead = node?.disciplineId
      ? activeLeadAppointments(correction.projectId, correction.stageId).some(
          (item) => item.personId === actorId && item.disciplineId === node.disciplineId,
        )
      : false
    if (actorId !== project.leadId && actorId !== correction.ownerId && !sameDisciplineLead) {
      throw new ServiceError('FORBIDDEN', '当前身份不能更新这项纠偏记录。')
    }
    if (status === '已完成' && !result.trim()) {
      throw new ServiceError('VALIDATION', '完成纠偏时请记录实施结果。')
    }
    correction.status = status
    correction.result = result.trim()
    correction.updatedAt = now()
    if (status === '已完成') {
      mockDatabase.todos = mockDatabase.todos.filter((item) => item.businessId !== correction.id)
    }
    return structuredClone(correction)
  },

  ...planChangeMethods,
}

export function getLatestStageProgress(
  projectId: string,
  stageId: string,
  reports = mockDatabase.progressReports,
) {
  return structuredClone(
    reports
      .filter(
        (item) =>
          item.projectId === projectId &&
          item.stageId === stageId &&
          item.nodeId === null &&
          item.status === '已核对',
      )
      .sort((a, b) => b.reportedAt.localeCompare(a.reportedAt))[0] ?? null,
  )
}
