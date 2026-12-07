import type { Database } from '../types/domain'
import { taskPath } from './utils'
import { canAccessProject, canAccessProjectStage } from '../services/production'

export interface HandledWorkbenchRecord {
  id: string
  projectId?: string
  title: string
  projectName: string
  stageName: string
  role: string
  action: string
  handledAt: string
  route: string
}

export function listHandledWorkbenchRecords(data: Database, actorId: string): HandledWorkbenchRecord[] {
  const latest = new Map<string, HandledWorkbenchRecord>()
  const add = (input: {
    id: string
    subjectId?: string
    actorId: string
    title: string
    role: string
    action: string
    handledAt?: string
    route: string
    projectId?: string
    stageId?: string
    projectName?: string
    stageName?: string
  }) => {
    if (input.actorId !== actorId || !input.handledAt) return
    const project = input.projectId ? data.projects.find((item) => item.id === input.projectId) : undefined
    const stage = input.stageId ? data.stages.find((item) => item.id === input.stageId && item.projectId === input.projectId) : undefined
    if (input.projectId && (!project || !canAccessProject(project.id, actorId))) return
    if (input.stageId && (!stage || !canAccessProjectStage(project!.id, stage.id, actorId))) return

    const subjectId = input.subjectId ?? input.id
    const key = `${subjectId}:${input.role}`
    const current = latest.get(key)
    if (current && current.handledAt >= input.handledAt) return
    latest.set(key, {
      id: key,
      ...(input.projectId ? { projectId: input.projectId } : {}),
      title: input.title,
      projectName: input.projectName ?? project?.name ?? '项目外事项',
      stageName: input.stageName ?? stage?.name ?? '项目外层',
      role: input.role,
      action: input.action,
      handledAt: input.handledAt,
      route: input.route,
    })
  }

  const assignmentsByTask = new Map<string, typeof data.assignments>()
  for (const assignment of data.assignments) {
    if (assignment.personId !== actorId) continue
    const assignments = assignmentsByTask.get(assignment.taskId) ?? []
    assignments.push(assignment)
    assignmentsByTask.set(assignment.taskId, assignments)
  }
  for (const event of data.taskWorkflowEvents) {
    const task = data.tasks.find((item) => item.id === event.taskId)
    const stage = data.stages.find((item) => item.id === task?.stageId)
    const project = data.projects.find((item) => item.id === stage?.projectId)
    if (!task || !stage || !project) continue
    for (const assignment of assignmentsByTask.get(task.id) ?? []) add({
      id: event.id, subjectId: task.id, actorId: event.actorId, title: task.title,
      role: assignment.role, action: event.action, handledAt: event.createdAt,
      route: taskPath(project.id, stage.id, task.id), projectId: project.id, stageId: stage.id,
    })
  }

  for (const application of data.applications) {
    const project = application.projectId ? data.projects.find((item) => item.id === application.projectId) : undefined
    const visibleProjectId = project && canAccessProject(project.id, actorId) ? project.id : undefined
    for (const step of application.approvalSteps) add({
      id: step.id, subjectId: application.id, actorId: step.approverId,
      title: `${application.applicationNo} · ${application.projectName}`, projectName: application.projectName,
      stageName: application.stageName, role: '立项审批',
      action: `第 ${step.round} 轮${step.state === '已同意' ? '审批同意' : '审批退回'}`,
      handledAt: step.processedAt, route: `/applications/${application.id}`,
      ...(visibleProjectId ? { projectId: visibleProjectId } : {}),
    })
    for (const entry of application.withdrawalHistory) add({
      id: `${application.id}:withdrawal:${entry.round}`, subjectId: application.id,
      actorId: entry.actorId, title: `${application.applicationNo} · ${application.projectName}`,
      projectName: application.projectName, stageName: application.stageName,
      role: '申请人', action: `撤回第 ${entry.round} 轮申请`, handledAt: entry.withdrawnAt,
      route: `/applications/${application.id}`, ...(visibleProjectId ? { projectId: visibleProjectId } : {}),
    })
  }

  for (const event of data.hourWorkflowEvents) {
    const batch = data.actualHourBatches.find((item) => item.id === event.batchId)
    if (!batch) continue
    add({
      id: event.id, subjectId: batch.id, actorId: event.actorId,
      title: `${batch.periodStart} 至 ${batch.periodEnd} 工时批次`, role: '工时办理',
      action: event.action, handledAt: event.createdAt, route: `/hours?batch=${batch.id}`,
      projectId: batch.projectId, stageId: batch.stageId,
    })
  }

  for (const result of data.revenueResults) add({
    id: result.id, subjectId: result.id, actorId: result.confirmedBy,
    title: `${result.period} 经营结果 ${result.sourceResultId}`, role: '经营结果核对',
    action: '确认经营结果', handledAt: result.confirmedAt,
    route: `/projects/${result.projectId}/stages/${result.stageId}/commercial?result=${result.id}`,
    projectId: result.projectId, stageId: result.stageId,
  })
  for (const review of data.costOwnershipReviews) if (review.confirmedBy) add({
    id: review.id, subjectId: review.id, actorId: review.confirmedBy,
    title: `${review.period} 成本业务归属核对`, role: '成本归属核对',
    action: '确认成本业务归属', handledAt: review.confirmedAt,
    route: `/projects/${review.projectId}/stages/${review.stageId}/commercial?cost=${review.id}`,
    projectId: review.projectId, stageId: review.stageId,
  })

  for (const plan of data.planVersions) {
    for (const step of plan.approvalSteps) add({
      id: step.id, subjectId: plan.id, actorId: step.approverId,
      title: `策划计划 ${plan.versionNo}`, role: '策划审批',
      action: step.status === '已同意' ? '审批同意' : '审批退回', handledAt: step.processedAt,
      route: `/projects/${plan.projectId}/stages/${plan.stageId}/planning?plan=${plan.id}`,
      projectId: plan.projectId, stageId: plan.stageId,
    })
    for (const review of plan.reviews) if (review.status === '已处理') add({
      id: review.id, subjectId: `${plan.id}:review:${review.round}:${review.disciplineId ?? 'project'}`,
      actorId: review.reviewerId, title: `策划计划 ${plan.versionNo}`, role: '策划评审',
      action: review.resolution || '提交评审意见', handledAt: review.resolvedAt,
      route: `/projects/${plan.projectId}/stages/${plan.stageId}/planning?plan=${plan.id}`,
      projectId: plan.projectId, stageId: plan.stageId,
    })
    for (const handoff of plan.handoffs) add({
      id: `${plan.id}:handoff:${handoff.disciplineId}`, subjectId: `${plan.id}:handoff:${handoff.disciplineId}`,
      actorId: handoff.personId, title: `策划计划 ${plan.versionNo} · 专业交接`, role: '策划交接',
      action: '确认专业交接安排', handledAt: handoff.confirmedAt,
      route: `/projects/${plan.projectId}/stages/${plan.stageId}/planning?plan=${plan.id}`,
      projectId: plan.projectId, stageId: plan.stageId,
    })
  }

  for (const change of data.planChanges) {
    for (const review of change.impactReviews) add({
      id: review.id, subjectId: `${change.id}:impact:${review.disciplineId}`, actorId: review.reviewerId,
      title: `计划变更 ${change.id}`, role: '变更影响核对', action: '提交专业影响核对',
      handledAt: review.reviewedAt, route: `/projects/${change.projectId}/stages/${change.stageId}/progress?change=${change.id}`,
      projectId: change.projectId, stageId: change.stageId,
    })
    for (const step of change.approvalSteps) add({
      id: step.id, subjectId: change.id, actorId: step.approverId,
      title: `计划变更 ${change.id}`, role: '变更审批',
      action: step.status === '已同意' ? '审批同意' : '审批退回', handledAt: step.processedAt,
      route: `/projects/${change.projectId}/stages/${change.stageId}/progress?change=${change.id}`,
      projectId: change.projectId, stageId: change.stageId,
    })
  }

  for (const request of data.coordinationRequests) for (const entry of request.entries) add({
    id: entry.id, subjectId: request.id, actorId: entry.actorId, title: request.title,
    role: '跨专业协同', action: entry.kind === '发起' ? '发起协同' : `${entry.kind}协同`,
    handledAt: entry.createdAt,
    route: `/projects/${request.projectId}/stages/${request.stageId}/collaboration?request=${request.id}`,
    projectId: request.projectId, stageId: request.stageId,
  })

  for (const batch of data.handoffBatches) for (const receipt of batch.receipts) if (receipt.processedAt) add({
    id: receipt.id, subjectId: `${batch.id}:receipt:${receipt.recipientDisciplineId}`,
    actorId: receipt.recipientId, title: batch.title, role: '提资签收',
    action: receipt.status === '已接收' ? '接收提资' : '退回提资', handledAt: receipt.processedAt,
    route: `/projects/${batch.projectId}/stages/${batch.stageId}/collaboration?handoff=${batch.id}`,
    projectId: batch.projectId, stageId: batch.stageId,
  })

  for (const issue of data.fieldIssues) {
    add({ id: `${issue.id}:response`, subjectId: issue.id, actorId: issue.responseBy ?? '', title: issue.title,
      role: '现场问题答复', action: '提交专业处理意见', handledAt: issue.responseAt,
      route: `/projects/${issue.projectId}/stages/${issue.stageId}/field-service?issue=${issue.id}`,
      projectId: issue.projectId, stageId: issue.stageId })
    add({ id: `${issue.id}:field-confirmation`, subjectId: issue.id, actorId: issue.fieldConfirmedBy ?? '', title: issue.title,
      role: '现场问题确认', action: '确认现场处理结果', handledAt: issue.fieldConfirmedAt,
      route: `/projects/${issue.projectId}/stages/${issue.stageId}/field-service?issue=${issue.id}`,
      projectId: issue.projectId, stageId: issue.stageId })
  }

  for (const report of data.progressReports) {
    const title = report.nodeId
      ? data.planNodes.find((item) => item.id === report.nodeId)?.name ?? '计划节点进度报告'
      : '阶段进度报告'
    add({ id: `${report.id}:reported`, subjectId: report.id, actorId: report.reporterId, title,
      role: '进度填报', action: '提交进度报告', handledAt: report.reportedAt,
      route: `/projects/${report.projectId}/stages/${report.stageId}/progress?report=${report.id}`,
      projectId: report.projectId, stageId: report.stageId })
    add({ id: `${report.id}:reviewed`, subjectId: report.id, actorId: report.reviewerId, title,
      role: '进度核对', action: report.status === '已核对' ? '核对通过' : '退回进度补充', handledAt: report.reviewedAt,
      route: `/projects/${report.projectId}/stages/${report.stageId}/progress?report=${report.id}`,
      projectId: report.projectId, stageId: report.stageId })
  }

  for (const request of data.materialAccessRequests) {
    const material = data.materials.find((item) => item.id === request.materialId)
    if (!material) continue
    add({ id: request.id, subjectId: request.id, actorId: request.applicantId,
      title: `材料权限申请 · ${material.name}`, role: '材料权限申请', action: '提交查看权限申请',
      handledAt: request.createdAt, route: `/projects/${material.projectId}/stages/${material.stageId}/materials?material=${material.id}`,
      projectId: material.projectId, stageId: material.stageId })
    add({ id: `${request.id}:decision`, subjectId: request.id, actorId: request.approverId,
      title: `材料权限申请 · ${material.name}`, role: '材料权限审批',
      action: request.status === '已通过' ? '审批通过' : '驳回权限申请', handledAt: request.processedAt,
      route: `/projects/${material.projectId}/stages/${material.stageId}/materials?material=${material.id}`,
      projectId: material.projectId, stageId: material.stageId })
  }
  for (const verification of data.materialVerifications) {
    const material = data.materials.find((item) => item.id === verification.materialId)
    if (!material) continue
    add({ id: verification.id, subjectId: material.id, actorId: verification.verifierId,
      title: `材料核验 · ${material.name}`, role: '材料核验',
      action: verification.result === '合格' ? '核验合格' : `核验不合格 · ${verification.disposition}`,
      handledAt: verification.createdAt,
      route: `/projects/${material.projectId}/stages/${material.stageId}/materials?material=${material.id}`,
      projectId: material.projectId, stageId: material.stageId })
  }

  for (const exported of data.standardFormExports) add({
    id: exported.id, subjectId: exported.draftId, actorId: exported.actorId,
    title: `表 ${exported.formCode} 打印预览`, role: '标准表单导出',
    action: '生成打印预览', handledAt: exported.createdAt,
    route: `/projects/${exported.projectId}/stages/${exported.stageId}/forms/${exported.formCode}?source=${exported.draftId}`,
    projectId: exported.projectId, stageId: exported.stageId,
  })

  for (const record of data.outsourcingRecords) for (const event of record.events) add({
    id: event.id, subjectId: record.id, actorId: event.actorId, title: record.name,
    role: '外协办理', action: event.action, handledAt: event.createdAt,
    route: `/projects/${record.projectId}/stages/${record.stageId}/outsourcing?record=${record.id}`,
    projectId: record.projectId, stageId: record.stageId,
  })
  for (const batch of data.deliveryBatches) for (const event of batch.events) add({
    id: event.id, subjectId: batch.id, actorId: event.actorId, title: `交付批次 ${batch.batchNo}`,
    role: '交付办理', action: event.action, handledAt: event.createdAt,
    route: `/projects/${batch.projectId}/stages/${batch.stageId}/closeout?tab=delivery&batch=${batch.id}`,
    projectId: batch.projectId, stageId: batch.stageId,
  })
  for (const record of data.closeouts) for (const event of record.events) add({
    id: event.id, subjectId: record.id, actorId: event.actorId, title: '项目收尾与重开',
    role: '收尾办理', action: event.action, handledAt: event.createdAt,
    route: `/projects/${record.projectId}/stages/${record.stageId ?? data.projects.find((item) => item.id === record.projectId)?.currentStageId}/closeout?tab=closeout&record=${record.id}`,
    projectId: record.projectId, ...(record.stageId ? { stageId: record.stageId } : {}),
  })

  for (const event of data.businessAuditEvents) {
    const delivery = data.deliveryBatches.find((item) => item.id === event.objectId)
    const archive = data.archiveTransfers.find((item) => item.id === event.objectId)
    const closeout = data.closeouts.find((item) => item.id === event.objectId)
    const layer = data.spatialLayers.find((item) => item.id === event.objectId)
    const projectId = delivery?.projectId ?? archive?.projectId ?? closeout?.projectId ?? layer?.projectId
    const stageId = delivery?.stageId ?? archive?.stageId ?? closeout?.stageId ?? layer?.stageId
    const role = event.module === '交付' ? '交付办理'
      : event.module === '归档' ? '归档办理'
        : event.module === '关闭' ? '收尾办理'
          : event.module === '空间' ? '空间维护'
            : event.module === '接口' ? '接口处理' : '系统配置'
    add({
      id: event.id, subjectId: event.objectId, actorId: event.actorId,
      title: delivery ? `交付批次 ${delivery.batchNo}` : archive ? `档案移交 ${archive.archiveNo || archive.id}`
        : closeout ? '项目收尾与重开' : layer?.name ?? `${event.module}记录`,
      role, action: event.action, handledAt: event.createdAt,
      route: delivery || archive || closeout
        ? `/projects/${projectId}/stages/${stageId ?? data.projects.find((item) => item.id === projectId)?.currentStageId}/closeout`
        : layer ? (stageId ? `/projects/${projectId}/stages/${stageId}/map` : '/map')
          : '/settings',
      ...(projectId ? { projectId } : {}), ...(stageId ? { stageId } : {}),
    })
  }

  return [...latest.values()].sort((a, b) => b.handledAt.localeCompare(a.handledAt) || a.id.localeCompare(b.id))
}
