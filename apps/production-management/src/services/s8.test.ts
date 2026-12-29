import { beforeEach, describe, expect, it } from 'vitest'
import { createDatabase } from '../mocks/database'
import { administrationService } from './administration'
import { closeoutService } from './closeout'
import { deliveryService } from './delivery'
import { planningService } from '@/services/planning'
import { assertScopeOpen, canAccessProjectStage, mockDatabase } from '@/services/production'
import { spatialService } from '@/services/spatial'

const projectId = 'project-1'
const stageId = 'project-1-preliminary'

beforeEach(() => Object.assign(mockDatabase, createDatabase()))

describe('S8 delivery, closeout, spatial and administration workflows', () => {
  it('requires product quality and applicable signatures before customer receipt and separate archive handoff', () => {
    const taskId = 's6-task-completed'
    const role = '设计主办'
    const assignment = mockDatabase.assignments.find((item) => item.taskId === taskId && item.role === role && item.confirmed)!
    const qualityReviewer = mockDatabase.systemConfigReleases[0].approvalRoutes.find((item) => item.process === '产品质量核对')!.approverIds[0]
    const batch = deliveryService.createDraft('person-chen', projectId, stageId, [taskId], {
      productLevelByTask: { [taskId]: 'A' }, productCodeByTask: { [taskId]: 'P-001' }, signatureRequirementsByTask: { [taskId]: [role] },
    })
    const item = batch.items[0]

    expect(() => deliveryService.submitDelivery(batch.id, 'person-chen', { unit: '业主单位', userId: 'person-zhao', person: '收件岗', method: '电子' })).toThrow(/齐套检查未通过/)
    deliveryService.recordQuality(batch.id, item.id, qualityReviewer, '质量通过', '质量核对单.pdf', '已按产品清单复核。')
    expect(() => deliveryService.submitDelivery(batch.id, 'person-chen', { unit: '业主单位', userId: 'person-zhao', person: '收件岗', method: '电子' })).toThrow(/缺少设计主办签署证据/)
    deliveryService.addSignature(batch.id, item.id, assignment.personId, role, '设计主办签署页.pdf')
    expect(deliveryService.submitDelivery(batch.id, 'person-chen', { unit: '业主单位', userId: 'person-zhao', person: '收件岗', method: '电子' }).status).toBe('待接收')
    expect(mockDatabase.todos.find((todo) => todo.businessId === batch.id)?.routeTo).toBe(`/projects/${projectId}/stages/${stageId}/closeout?tab=delivery&batch=${batch.id}`)
    expect(deliveryService.processReceipt(batch.id, 'person-zhao', '接收', { receiptDate: '2026-11-10', evidenceName: '客户签收回执.pdf', note: '实际收到。' }).status).toBe('已交付')

    const archive = deliveryService.createArchiveTransfer(batch.id, 'person-chen', 'person-sun')
    expect(archive.status).toBe('待档案接收')
    expect(mockDatabase.todos.find((todo) => todo.businessId === archive.id)?.routeTo).toBe(`/projects/${projectId}/stages/${stageId}/closeout?tab=archive&archive=${archive.id}`)
    expect(() => deliveryService.processArchive(archive.id, 'person-sun', '接收', { archiveNo: '', evidenceName: '', note: '准备接收。' })).toThrow(/正式档号和接收凭据/)
    expect(deliveryService.processArchive(archive.id, 'person-sun', '接收', { archiveNo: 'DA-2026-001', evidenceName: '档案接收单.pdf', note: '档号与材料已核对。' }).status).toBe('已归档')
    expect(mockDatabase.deliveryBatches.find((entry) => entry.id === batch.id)?.status).toBe('已交付')
  })

  it('gives the assigned archive recipient a stage entry while the seeded handoff is pending', () => {
    const archiveId = 's8-archive-pending'
    const actorId = 'person-sun'
    expect(canAccessProjectStage(projectId, stageId, actorId)).toBe(true)
    expect(mockDatabase.todos.find((todo) => todo.businessId === archiveId)?.routeTo)
      .toBe(`/projects/${projectId}/stages/${stageId}/closeout?tab=archive&archive=${archiveId}`)

    deliveryService.processArchive(archiveId, actorId, '接收', {
      archiveNo: 'DA-2026-002', evidenceName: '档案接收单.pdf', note: '核对档号及回执。',
    })

    expect(mockDatabase.todos.some((todo) => todo.businessId === archiveId)).toBe(false)
    expect(canAccessProjectStage(projectId, stageId, actorId)).toBe(false)
  })

  it('blocks ordinary writes after stage close, keeps assigned followup open and restores the stage only after approved reopen', () => {
    mockDatabase.tasks = mockDatabase.tasks.filter((item) => item.stageId !== stageId)
    mockDatabase.coordinationRequests = mockDatabase.coordinationRequests.filter((item) => item.stageId !== stageId)
    mockDatabase.fieldIssues = mockDatabase.fieldIssues.filter((item) => item.stageId !== stageId)
    mockDatabase.deliveryBatches = mockDatabase.deliveryBatches.filter((item) => item.stageId !== stageId)
    mockDatabase.archiveTransfers = mockDatabase.archiveTransfers.filter((item) => item.stageId !== stageId)
    mockDatabase.outsourcingRecords = mockDatabase.outsourcingRecords.filter((item) => item.stageId !== stageId)
    const otherStage = mockDatabase.stages.find((item) => item.projectId === projectId && item.id !== stageId)!
    otherStage.status = '进行中'
    const followup = { id: 'tail-followup', title: '合同尾款跟踪', ownerId: 'person-chen', dueDate: '2027-01-31', evidence: '', blocking: false, status: '跟踪中' as const, basis: '按合同约定跟踪' }
    const record = closeoutService.requestClose('person-chen', { projectId, scope: '阶段', stageId, checks: [followup], reason: '本阶段生产业务已完成。' })
    expect(record.approverId).not.toBe('person-chen')
    expect(mockDatabase.todos.find((todo) => todo.businessId === record.id)?.routeTo).toBe(`/projects/${projectId}/stages/${stageId}/closeout?tab=closing&record=${record.id}`)
    closeoutService.decideClose(record.id, record.approverId, '同意', '复核通过。')
    expect(mockDatabase.stages.find((item) => item.id === stageId)?.status).toBe('已关闭')
    expect(() => assertScopeOpen(projectId, stageId)).toThrow(/业务已冻结/)
    expect(() => planningService.createDraft(projectId, stageId, 'person-chen')).toThrow(/业务已冻结/)

    expect(otherStage.status).toBe('进行中')
    expect(() => assertScopeOpen(projectId, otherStage.id)).not.toThrow()
    expect(assertScopeOpen('project-2', 'project-2-preliminary').stage.id).toBe('project-2-preliminary')
    closeoutService.updateFollowup(record.id, followup.id, 'person-chen', { status: '已完成', evidence: '财务到账记录 FIN-2027-01。' })
    const reopenRequest = closeoutService.requestReopen(record.id, 'person-chen', '恢复补充工作', '仅恢复本阶段指定设计任务')
    const approver = mockDatabase.systemConfigReleases[0].approvalRoutes.find((item) => item.process === '项目重开')!.approverIds.find((id) => id !== 'person-chen')!
    closeoutService.decideReopen(reopenRequest.id, approver, '同意', '同意按范围恢复。')
    expect(assertScopeOpen(projectId, stageId).stage.status).toBe('进行中')
  })

  it('requires every stage to close before project close, then reopens the full project scope', () => {
    const projectStageIds = new Set(mockDatabase.stages.filter((item) => item.projectId === projectId).map((item) => item.id))
    mockDatabase.tasks = mockDatabase.tasks.filter((item) => !projectStageIds.has(item.stageId))
    mockDatabase.coordinationRequests = mockDatabase.coordinationRequests.filter((item) => !projectStageIds.has(item.stageId))
    mockDatabase.fieldIssues = mockDatabase.fieldIssues.filter((item) => !projectStageIds.has(item.stageId))
    mockDatabase.deliveryBatches = mockDatabase.deliveryBatches.filter((item) => !projectStageIds.has(item.stageId))
    mockDatabase.archiveTransfers = mockDatabase.archiveTransfers.filter((item) => !projectStageIds.has(item.stageId))
    mockDatabase.outsourcingRecords = mockDatabase.outsourcingRecords.filter((item) => !projectStageIds.has(item.stageId))
    expect(closeoutService.readiness(projectId, '工程').some((check) => check.id.startsWith('stage:'))).toBe(true)
    mockDatabase.stages.filter((item) => item.projectId === projectId).forEach((item) => { item.status = '已关闭' })
    const record = closeoutService.requestClose('person-chen', { projectId, scope: '工程', checks: [], reason: '所有阶段均已完成关闭。' })
    closeoutService.decideClose(record.id, record.approverId, '同意', '阶段状态逐一核对。')
    expect(mockDatabase.projects.find((item) => item.id === projectId)?.status).toBe('已关闭')
    const request = closeoutService.requestReopen(record.id, 'person-chen', '恢复整个工程工作', '重新启用全工程各阶段')
    const approver = mockDatabase.systemConfigReleases[0].approvalRoutes.find((item) => item.process === '项目重开')!.approverIds.find((id) => id !== 'person-chen')!
    closeoutService.decideReopen(request.id, approver, '同意', '批准全工程重开。')
    expect(mockDatabase.projects.find((item) => item.id === projectId)?.status).toBe('进行中')
    expect(mockDatabase.stages.filter((item) => item.projectId === projectId).every((item) => item.status === '进行中')).toBe(true)
  })

  it('rejects unknown coordinate systems, saves only valid WGS84 objects and scopes layer preferences by user', () => {
    mockDatabase.spatialObjects.push({
      id: 'spatial-out-of-scope-object', projectId: 'project-1', stageId: 'project-1-feasibility',
      layerId: 'spatial-out-of-scope-layer', type: '勘探点', name: '其他阶段对象',
      geometry: { type: 'Point', coordinates: [120.15, 30.22] }, ownerId: 'person-chen', source: '权限测试', updatedAt: '2026-11-10T09:00:00+08:00',
    })
    mockDatabase.spatialLayers.push({
      id: 'spatial-out-of-scope-layer', projectId: 'project-1', stageId: 'project-1-feasibility',
      name: '其他阶段图层', source: '权限测试', version: 1, ownerId: 'person-chen', crs: 'WGS84',
      filename: 'other-stage.geojson', status: '已发布', errorReason: '', featureIds: ['spatial-out-of-scope-object'],
      visible: true, order: 9, opacity: 1, updatedAt: '2026-11-10T09:00:00+08:00',
    })
    const narrowScope = spatialService.snapshot('person-lin')
    expect(narrowScope.projects.map((item) => item.id)).toEqual(['project-1'])
    expect(narrowScope.objects.some((item) => item.id === 'spatial-out-of-scope-object')).toBe(false)
    expect(narrowScope.layers.some((item) => item.id === 'spatial-out-of-scope-layer')).toBe(false)

    const rejected = spatialService.importGeoJson('person-tech', projectId, 'unknown.geojson', JSON.stringify({
      type: 'FeatureCollection', features: [{ type: 'Feature', properties: { name: '点位', objectType: '勘探点' }, geometry: { type: 'Point', coordinates: [121.5, 31.2] } }],
    }))
    expect(rejected.status).toBe('拒绝发布')
    expect(rejected.errorReason).toMatch(/坐标系缺失或未知/)

    const layer = spatialService.importGeoJson('person-tech', projectId, 'field.geojson', JSON.stringify({
      type: 'FeatureCollection', crs: { type: 'name', properties: { name: 'EPSG:4326' } },
      features: [{ type: 'Feature', properties: { name: '坝址勘探点', objectType: '勘探点' }, geometry: { type: 'Point', coordinates: [121.5, 31.2] } }],
    }))
    expect(layer.status).toBe('已发布')
    spatialService.saveViewPreference('person-lin', layer.id, { visible: false, order: 3, opacity: 0.55 })
    expect(spatialService.snapshot('person-lin').preferences).toHaveLength(1)
    expect(spatialService.snapshot('person-zhao').preferences).toHaveLength(0)
  })

  it('imports WGS84 point, line and polygon features and rejects an invalid geometry without partial publishing', () => {
    const layer = spatialService.importGeoJson('person-tech', projectId, 'point-line-polygon.geojson', JSON.stringify({
      type: 'FeatureCollection', crs: { type: 'name', properties: { name: 'EPSG:4326' } },
      features: [
        { type: 'Feature', properties: { name: '勘探点 A', objectType: '勘探点' }, geometry: { type: 'Point', coordinates: [121.5, 31.2] } },
        { type: 'Feature', properties: { name: '输水线路', objectType: '建筑物' }, geometry: { type: 'LineString', coordinates: [[121.5, 31.2], [121.6, 31.3]] } },
        { type: 'Feature', properties: { name: '工程范围', objectType: '工程范围' }, geometry: { type: 'Polygon', coordinates: [[[121.4, 31.1], [121.6, 31.1], [121.6, 31.3], [121.4, 31.3], [121.4, 31.1]]] } },
      ],
    }))
    expect(layer.status).toBe('已发布')
    expect(layer.featureIds).toHaveLength(3)
    expect(mockDatabase.spatialObjects.filter((item) => item.layerId === layer.id).map((item) => item.geometry.type)).toEqual(['Point', 'LineString', 'Polygon'])

    const invalid = spatialService.importGeoJson('person-tech', projectId, 'invalid-polygon.geojson', JSON.stringify({
      type: 'FeatureCollection', crs: { type: 'name', properties: { name: 'EPSG:4326' } },
      features: [{ type: 'Feature', properties: { name: '未闭合范围', objectType: '工程范围' }, geometry: { type: 'Polygon', coordinates: [[[121.4, 31.1], [121.6, 31.1], [121.6, 31.3], [121.4, 31.15]]] } }],
    }))
    expect(invalid.status).toBe('拒绝发布')
    expect(invalid.featureIds).toHaveLength(0)
    expect(invalid.errorReason).toMatch(/几何无效/)
  })

  it('enforces GeoJSON byte and feature-count limits before publishing', () => {
    const oversized = spatialService.importGeoJson('person-tech', projectId, 'oversized.geojson', `{"features":"${'x'.repeat(20 * 1024 * 1024 + 1)}"}`)
    expect(oversized.status).toBe('拒绝发布')
    expect(oversized.errorReason).toMatch(/超过 20 MB/)

    const tooMany = spatialService.importGeoJson('person-tech', projectId, 'too-many.geojson', JSON.stringify({
      type: 'FeatureCollection', crs: { type: 'name', properties: { name: 'EPSG:4326' } },
      features: Array.from({ length: 10_001 }, () => ({ type: 'Feature', properties: { name: '点位', objectType: '勘探点' }, geometry: { type: 'Point', coordinates: [121.5, 31.2] } })),
    }))
    expect(tooMany.status).toBe('拒绝发布')
    expect(tooMany.errorReason).toMatch(/10,000 个要素/)
  })

  it('validates configuration routes, preserves Mock retry truth and imports quoted CSV fields', () => {
    expect(() => administrationService.openDraft('person-chen')).toThrow(/技术配置权限/)
    const draft = administrationService.openDraft('person-tech')
    administrationService.setApprovalRoute('person-tech', draft.id, { id: 'close-route-test', process: '项目关闭', approverIds: [] })
    expect(() => administrationService.publish('person-tech', draft.id)).toThrow(/项目关闭审批链无人/)

    const retry = administrationService.retryInterfaceJob('person-tech', 's8-if10-retry')
    expect(retry.status).toBe('重试已提交')
    expect(retry.message).toContain('不能据此声称同步成功')
    expect(() => administrationService.retryInterfaceJob('person-tech', 's8-if10-retry')).toThrow(/不在可重试状态/)

    const imported = administrationService.importPeople('person-tech', 'staff.csv', 'id,name,department\nUSR-007,"何, 设计师","设计,一部"')
    expect(imported[0]).toEqual({ id: 'USR-007', name: '何, 设计师', department: '设计,一部' })
    expect(() => administrationService.importPeople('person-tech', 'duplicate.csv', 'id,name,department\nUSR-007,重复人员,测试部')).toThrow(/重复 ID/)
  })

  it('creates a clearly scoped Mock backup manifest and checks it in an isolated Mock restore run', () => {
    const snapshot = administrationService.createMockBackup('person-tech')
    expect(snapshot.manifest.businessRecords).toBe(mockDatabase.projects.length + mockDatabase.stages.length + mockDatabase.tasks.length)
    expect(snapshot.manifest.attachmentMetadata).toBeGreaterThanOrEqual(0)
    expect(mockDatabase.mockBackupSnapshots).toHaveLength(1)

    const run = administrationService.restoreMockBackup('person-tech', snapshot.id)
    expect(run).toMatchObject({ snapshotId: snapshot.id, environment: '隔离 Mock 演练区', status: 'Mock 演练完成' })
    expect(run.checks).toHaveLength(6)
    expect(run.checks.every((item) => item.status === '一致' && item.snapshotCount === item.restoredCount)).toBe(true)
    expect(mockDatabase.mockBackupRestoreRuns).toHaveLength(1)
    expect(mockDatabase.businessAuditEvents[0].detail).toContain('未执行真实数据恢复')
    expect(mockDatabase.businessAuditEvents[0].detail).not.toMatch(/\.pdf|\.docx|文件正文/)

    expect(() => administrationService.createMockBackup('person-chen')).toThrow(/技术配置权限/)
    expect(() => administrationService.restoreMockBackup('person-chen', snapshot.id)).toThrow(/技术配置权限/)
    expect(() => administrationService.restoreMockBackup('person-tech', 'missing-snapshot')).toThrow(/Mock 快照不存在/)
    expect(mockDatabase.mockBackupSnapshots).toHaveLength(1)
    expect(mockDatabase.mockBackupRestoreRuns).toHaveLength(1)
  })

  it('reuses one business record and one todo for a repeated IF11 notification submission', () => {
    const jobId = 's8-if11-notification-retry'
    const businessId = 's7-hour-batch-own'
    const pendingJob = mockDatabase.interfaceJobs.find((item) => item.id === jobId)!
    const todo = mockDatabase.todos.find((item) => item.businessId === businessId)!
    mockDatabase.todos = mockDatabase.todos.filter((item) => item.businessId !== businessId)
    expect(() => administrationService.retryInterfaceJob('person-tech', jobId)).toThrow(/待办数量不是 1/)
    expect(pendingJob).toMatchObject({ status: '待重试', notificationStatus: '待补发', attempts: 1 })
    mockDatabase.todos.push(todo)

    const job = administrationService.simulateDuplicateNotificationSubmission('person-tech', jobId)
    expect(job.duplicateSubmissions).toBe(1)
    expect(job.businessRecordCount).toBe(1)
    expect(job.todoCount).toBe(1)
    expect(mockDatabase.actualHourBatches.filter((item) => item.id === businessId)).toHaveLength(1)
    expect(mockDatabase.todos.filter((item) => item.businessId === businessId)).toHaveLength(1)

    const recovered = administrationService.retryInterfaceJob('person-tech', jobId)
    expect(recovered).toMatchObject({ status: '已确认', notificationStatus: '已补发', businessRecordCount: 1, todoCount: 1 })
    expect(recovered.message).toContain('未调用外部服务')
    expect(mockDatabase.actualHourBatches.filter((item) => item.id === businessId)).toHaveLength(1)
    expect(mockDatabase.todos.filter((item) => item.businessId === businessId)).toHaveLength(1)
    expect(() => administrationService.retryInterfaceJob('person-tech', jobId)).toThrow(/不在可重试状态/)
    expect(() => administrationService.simulateDuplicateNotificationSubmission('person-chen', jobId)).toThrow(/技术配置权限/)
  })
})
