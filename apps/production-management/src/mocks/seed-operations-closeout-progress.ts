import type { Database, Role } from '../types/domain'

export function seedOperationsCloseoutAndProgress(db: Database): void {
  const hourRows = [
    { id: 's7-hour-zhao', personId: 'person-zhao', taskId: 's6-task-start', category: '设计' as const, hours: 4.5, date: '2026-11-09', content: '完成消能结构计算与构造方案比选。', batchId: 's7-hour-batch-verify' },
    { id: 's7-hour-zhao-2', personId: 'person-zhao', taskId: 's6-task-start', category: '设计' as const, hours: 3.0, date: '2026-11-10', content: '补充配筋布置及设计说明。', batchId: 's7-hour-batch-verify' },
    { id: 's7-hour-chen', personId: 'person-chen', taskId: 's6-task-geo', category: '审查' as const, hours: 2.5, date: '2026-11-09', content: '核验坝址剖面与水工基础接口。', batchId: 's7-hour-batch-own' },
    { id: 's7-hour-zhou', personId: 'person-zhou', taskId: 's6-task-collab', category: '设计' as const, hours: 5.0, date: '2026-11-06', content: '完成水工布置图协作标注。', batchId: 's7-hour-batch-approved' },
  ]
  hourRows.forEach((row) => {
    const task = db.tasks.find((item) => item.id === row.taskId)!
    db.actualHourEntries.push({
      id: row.id,
      personId: row.personId,
      projectId: 'project-1',
      stageId: 'project-1-preliminary',
      taskId: row.taskId,
      disciplineId: task.disciplineId,
      workDate: row.date,
      workCategory: row.category,
      hours: row.hours,
      content: row.content,
      batchId: row.batchId,
      createdAt: `${row.date}T16:30:00+08:00`,
      updatedAt: `${row.date}T16:30:00+08:00`,
    })
  })
  const snapshotHours = (ids: string[]) =>
    ids.map((id) => {
      const { batchId: _batchId, ...entry } = db.actualHourEntries.find((item) => item.id === id)!
      return structuredClone(entry)
    })
  const batchRows: Database['actualHourBatches'] = [
    { id: 's7-hour-batch-verify', submitterId: 'person-zhao', projectId: 'project-1', stageId: 'project-1-preliminary', disciplineId: 'hydro', verifierId: 'person-chen', approverId: 'person-lin', periodStart: '2026-11-09', periodEnd: '2026-11-10', lineIds: ['s7-hour-zhao', 's7-hour-zhao-2'], totalHours: 7.5, status: '待专业核对', revision: 1, revisions: [{ revision: 1, reason: '初次提交', savedAt: '2026-11-10T17:00:00+08:00', lines: snapshotHours(['s7-hour-zhao', 's7-hour-zhao-2']) }], verificationNote: '', approvalNote: '', createdAt: '2026-11-10T17:00:00+08:00', updatedAt: '2026-11-10T17:00:00+08:00' },
    { id: 's7-hour-batch-own', submitterId: 'person-chen', projectId: 'project-1', stageId: 'project-1-preliminary', disciplineId: 'geo', verifierId: 'person-wang', approverId: 'person-lin', periodStart: '2026-11-09', periodEnd: '2026-11-09', lineIds: ['s7-hour-chen'], totalHours: 2.5, status: '待正式审批', revision: 1, revisions: [{ revision: 1, reason: '初次提交', savedAt: '2026-11-10T11:30:00+08:00', lines: snapshotHours(['s7-hour-chen']) }], verificationNote: '任务与成果依据一致。', approvalNote: '', createdAt: '2026-11-10T11:30:00+08:00', updatedAt: '2026-11-10T11:30:00+08:00' },
    { id: 's7-hour-batch-approved', submitterId: 'person-zhou', projectId: 'project-1', stageId: 'project-1-preliminary', disciplineId: 'hydro', verifierId: 'person-chen', approverId: 'person-lin', periodStart: '2026-11-06', periodEnd: '2026-11-06', lineIds: ['s7-hour-zhou'], totalHours: 5, status: '已审批', revision: 1, revisions: [{ revision: 1, reason: '初次提交', savedAt: '2026-11-07T10:00:00+08:00', lines: snapshotHours(['s7-hour-zhou']) }], verificationNote: '协作成果记录核对完成。', approvalNote: '同意纳入本期工时。', approvedAt: '2026-11-07T14:00:00+08:00', createdAt: '2026-11-07T09:00:00+08:00', updatedAt: '2026-11-07T14:00:00+08:00' },
  ]
  db.actualHourBatches.push(...batchRows)
  db.hourWorkflowEvents.push(
    { id: 's7-hour-event-zhao', batchId: 's7-hour-batch-verify', actorId: 'person-zhao', action: '提交工时批次', detail: '水工 · 2 条明细 · 7.5 小时', createdAt: '2026-11-10T17:00:00+08:00' },
    { id: 's7-hour-event-approved', batchId: 's7-hour-batch-approved', actorId: 'person-lin', action: '审批通过', detail: '同意纳入本期正式工时统计。', createdAt: '2026-11-07T14:00:00+08:00' },
  )
  db.todos.push(
    { id: 's7-hour-verify-todo', businessId: 's7-hour-batch-verify', assigneeId: 'person-chen', assignmentId: 'hour-review-s7-hour-batch-verify', action: '专业核对工时：赵启航 · 7.5 小时', routeTo: '/hours-review?batch=s7-hour-batch-verify', projectId: 'project-1', stageId: 'project-1-preliminary', dueDate: '2026-11-11' },
    { id: 's7-hour-approve-todo', businessId: 's7-hour-batch-own', assigneeId: 'person-lin', assignmentId: 'hour-approval-s7-hour-batch-own', action: '审批工时批次：陈文远 · 2.5 小时', routeTo: '/hours-review?tab=approval&batch=s7-hour-batch-own', projectId: 'project-1', stageId: 'project-1-preliminary', dueDate: '2026-11-12' },
  )
  db.revenueBases.push(
    { id: 's7-revenue-basis-draft', projectId: 'project-1', stageId: 'project-1-preliminary', disciplineId: 'hydro', period: '2026-11', kind: '产值', taskId: 's6-task-completed', quantity: 1, unit: '项', basisNote: '溢洪洞进口段结构复核完成，待按合同计量口径核对。', evidence: [], submittedBy: 'person-chen', status: '草稿', reviewNote: '', createdAt: '2026-11-10T10:00:00+08:00', updatedAt: '2026-11-10T10:00:00+08:00' },
    { id: 's7-revenue-basis-confirmed', projectId: 'project-1', stageId: 'project-1-preliminary', disciplineId: 'hydro', period: '2026-10', kind: '产值', taskId: 's6-task-completed', quantity: 1, unit: '项', basisNote: '进口段结构复核成果已提交并完成本期计量依据核对。', evidence: [{ id: 's7-revenue-evidence', filename: '进口段结构复核成果记录.pdf', versionNo: 'V2.0', size: 0, uploadedBy: 'person-chen', uploadedAt: '2026-11-07T10:00:00+08:00', changeNote: 'Mock 依据引用。' }], submittedBy: 'person-chen', status: '已确认', reviewNote: '计量依据已核对；外部确认结果编号已登记。', createdAt: '2026-11-06T10:00:00+08:00', updatedAt: '2026-11-07T14:00:00+08:00' },
  )
  db.revenueResults.push({
    id: 's7-revenue-result-confirmed', basisId: 's7-revenue-basis-confirmed', projectId: 'project-1', stageId: 'project-1-preliminary',
    period: '2026-10', sourceResultId: 'FIN-2026-10-0018', sourceMode: '归口登记', amountYuan: 580000, currency: 'CNY',
    confirmedBy: 'person-gao', confirmedAt: '2026-11-07T14:00:00+08:00',
    evidence: [{ id: 's7-finance-evidence', filename: '经营结果确认单.pdf', versionNo: '引用', size: 0, uploadedBy: 'person-gao', uploadedAt: '2026-11-07T14:00:00+08:00', changeNote: 'Mock 经营财务确认依据。' }],
  })
  db.costOwnershipReviews.push({
    id: 's7-cost-pending-lead', projectId: 'project-1', stageId: 'project-1-preliminary', period: '2026-10',
    costItems: [{ sourceResultId: 'COST-2026-10-0042', name: '勘测外业与试验费', amountYuan: 126000, source: '成本系统引用（Mock）' }],
    ownershipNote: '该成本归属初步关联初步设计阶段，等待设总核对生产业务归属。', status: '待设总核对', leadNote: '',
    createdAt: '2026-11-08T10:00:00+08:00', updatedAt: '2026-11-08T10:00:00+08:00',
  })
  db.todos.push({ id: 's7-cost-review-todo', businessId: 's7-cost-pending-lead', assigneeId: 'person-chen', assignmentId: 'cost-review-s7-cost-pending-lead', action: '核对成本业务归属：勘测外业与试验费', routeTo: '/projects/project-1/stages/project-1-preliminary/commercial?cost=s7-cost-pending-lead', projectId: 'project-1', stageId: 'project-1-preliminary' })
  db.outsourcingRecords.push({
    id: 's7-outsourcing-demo', projectId: 'project-1', stageId: 'project-1-preliminary', disciplineId: 'geo',
    ownerId: 'person-wang', createdBy: 'person-chen', acceptanceOwnerId: 'person-zhao', name: '坝址补充测绘与控制点复核',
    scope: '完成坝址局部地形补测、控制点复核及成果文件整理。', reason: '补充施工图阶段需用的局部地形和控制点资料。', budgetYuan: 68000,
    contact: '项目外协联络人（演示）', method: '询价', customerConsent: '不适用', customerConsentEvidence: '', dueDate: '2026-12-05',
    supplierRef: '供方结果待归口复核', contractRef: 'HT-WX-DEMO-001', procurementRef: 'CG-WX-DEMO-008', procurementSource: '采购归口人工登记（演示）', procurementCheckedAt: '2026-11-08T15:00:00+08:00',
    technicalBriefing: '成果采用统一坐标系统，控制点记录应附测量依据与复核说明。', startConditions: '现场进场时间、保密要求及成果格式已交底（演示）。', progress: 68, status: '执行中', submissions: [], acceptanceNote: '',
    events: [
      { id: 's7-outsourcing-event-approved', actorId: 'person-sun', action: '登记归口采购结果', detail: '采购结果与合同引用待正式系统核验；仅作为演示数据。', createdAt: '2026-11-08T15:00:00+08:00' },
      { id: 's7-outsourcing-event-start', actorId: 'person-chen', action: '下达外协执行', detail: '任务书与技术交底已记录（演示）。', createdAt: '2026-11-09T09:30:00+08:00' },
    ],
    createdAt: '2026-11-08T15:00:00+08:00', updatedAt: '2026-11-09T09:30:00+08:00',
  })
  db.todos.push({ id: 's7-outsourcing-acceptance-todo', businessId: 's7-outsourcing-demo', assigneeId: 'person-chen', assignmentId: 'outsourcing-acceptance-s7-outsourcing-demo', action: '复核外协执行进度：坝址补充测绘与控制点复核', routeTo: '/projects/project-1/stages/project-1-preliminary/outsourcing?record=s7-outsourcing-demo', projectId: 'project-1', stageId: 'project-1-preliminary', dueDate: '2026-12-05' })

  const s8DeliveredFile = { id: 's8-delivery-receipt-v1', filename: '客户签收回执-2026-11-04.pdf', versionNo: '引用', size: 0, uploadedBy: 'person-chen', uploadedAt: '2026-11-04T16:00:00+08:00', changeNote: 'Mock 收件凭据。' }
  db.deliveryBatches.push(
    {
      id: 's8-delivery-batch-v2', projectId: 'project-1', stageId: 'project-1-preliminary', batchNo: 1,
      items: [{ id: 's8-delivery-item-v2', taskId: 's6-task-completed', submissionId: 's6-task-completed-submission-v2', productName: '泄洪洞进口段结构复核成果', productLevel: 'A', productCode: 'XSD-001', qualityResult: '质量通过', signatureRequirements: ['设计主办', '校核主办', '审查主办'] as Role[], signatureEvidence: ['person-zhao', 'person-wang', 'person-li'].map((personId, index) => ({ requirement: (['设计主办', '校核主办', '审查主办'] as Role[])[index], file: { id: `s8-sign-v2-${index}`, filename: `产品签署依据-${index + 1}.pdf`, versionNo: 'V2.0', size: 0, uploadedBy: personId, uploadedAt: '2026-11-03T12:00:00+08:00', changeNote: 'Mock 签署证据引用，不代表电子签名。' } })) }],
      recipientUnit: '清源水利工程管理中心', recipientPerson: '建设管理处收件岗', method: '电子', status: '已交付', receipt: s8DeliveredFile, receiptDate: '2026-11-04', returnNote: '',
      events: [{ id: 's8-delivery-event-v2', actorId: 'person-li', action: '确认交付', detail: '接收回执已登记，归档移交另行办理。', createdAt: '2026-11-04T16:00:00+08:00' }],
      createdBy: 'person-chen', createdAt: '2026-11-03T10:00:00+08:00', updatedAt: '2026-11-04T16:00:00+08:00',
    },
    {
      id: 's8-delivery-batch-draft', projectId: 'project-1', stageId: 'project-1-preliminary', batchNo: 2,
      items: [{ id: 's8-delivery-item-draft', taskId: 's6-task-completed', submissionId: 's6-task-completed-submission-v2', productName: '泄洪洞进口段结构复核成果（修订版）', productLevel: 'A', productCode: 'XSD-001-R1', qualityResult: '质量通过', signatureRequirements: ['设计主办', '校核主办', '审查主办'] as Role[], signatureEvidence: [] }],
      recipientUnit: '', recipientPerson: '', method: '电子', status: '草稿', returnNote: '', events: [],
      createdBy: 'person-chen', createdAt: '2026-11-10T14:00:00+08:00', updatedAt: '2026-11-10T14:00:00+08:00',
    },
  )
  db.archiveTransfers.push({
    id: 's8-archive-pending', projectId: 'project-1', stageId: 'project-1-preliminary', deliveryBatchId: 's8-delivery-batch-v2', itemIds: ['s8-delivery-item-v2'],
    status: '待档案接收', archiveNo: '', receiverId: 'person-sun', note: '已提交档案接收，正式档号尚未回填。', createdBy: 'person-chen', createdAt: '2026-11-05T09:30:00+08:00', updatedAt: '2026-11-05T09:30:00+08:00',
  })
  db.todos.push({
    id: 's8-archive-pending-todo', businessId: 's8-archive-pending', assigneeId: 'person-sun',
    assignmentId: 'archive-s8-archive-pending', action: '接收归档移交：1 件',
    routeTo: '/projects/project-1/stages/project-1-preliminary/closeout?tab=archive&archive=s8-archive-pending',
    projectId: 'project-1', stageId: 'project-1-preliminary',
  })
  db.customerVisits.push({
    id: 's8-visit-open', projectId: 'project-1', plannedDate: '2026-11-24', ownerId: 'person-chen', focus: '阶段成果适用性及后续施工配合',
    feedback: '业主希望补充坝肩施工期监测点布置说明。', assignedDisciplineId: 'hydro', assignedPersonId: 'person-chen', response: '', confirmation: '',
    status: '处理中', createdAt: '2026-11-07T10:00:00+08:00', updatedAt: '2026-11-08T15:00:00+08:00',
  })
  db.evaluationReports.push({
    id: 's8-evaluation-draft', projectId: 'project-1', authorId: 'person-chen', reviewerId: 'person-li', status: '草稿',
    reportName: '清源水库阶段设计后评价（演示）', conclusion: '', knowledgeRef: '', evidenceName: '', reviewNote: '',
    createdAt: '2026-11-10T09:00:00+08:00', updatedAt: '2026-11-10T09:00:00+08:00',
  })
  db.spatialLayers.push(
    { id: 's8-layer-project-1', projectId: 'project-1', stageId: 'project-1-preliminary', name: '枢纽工程对象', source: '项目资料手工登记（Mock）', version: 1, ownerId: 'person-tech', crs: 'WGS84', filename: '枢纽工程对象-演示.geojson', status: '已发布', errorReason: '', featureIds: ['s8-object-reservoir', 's8-object-borehole', 's8-object-field-issue'], visible: true, order: 1, opacity: 1, updatedAt: '2026-11-08T10:00:00+08:00' },
    { id: 's8-layer-unknown-crs', projectId: 'project-1', stageId: 'project-1-preliminary', name: '待核实测绘图层', source: '资料导入（Mock）', version: 1, ownerId: 'person-tech', crs: '未知', filename: '补充测绘成果.geojson', status: '拒绝发布', errorReason: '缺少受支持的 WGS84 坐标系声明，未进入空间视图。', featureIds: [], visible: false, order: 2, opacity: 1, updatedAt: '2026-11-09T11:00:00+08:00' },
  )
  db.spatialObjects.push(
    { id: 's8-object-reservoir', projectId: 'project-1', stageId: 'project-1-preliminary', layerId: 's8-layer-project-1', type: '工程范围', name: '清源水库枢纽工程范围', geometry: { type: 'Polygon', coordinates: [[[120.11, 30.21], [120.16, 30.21], [120.16, 30.25], [120.11, 30.25], [120.11, 30.21]]] }, ownerId: 'person-chen', source: '演示位置，待底图和生产坐标复核', updatedAt: '2026-11-08T10:00:00+08:00' },
    { id: 's8-object-borehole', projectId: 'project-1', stageId: 'project-1-preliminary', layerId: 's8-layer-project-1', type: '勘探点', name: '坝肩勘探孔 ZK-06', geometry: { type: 'Point', coordinates: [120.137, 30.234] }, taskId: 's6-task-geo', ownerId: 'person-wang', source: '演示位置，坐标未作测绘精度验收', updatedAt: '2026-11-08T10:00:00+08:00' },
    { id: 's8-object-field-issue', projectId: 'project-1', stageId: 'project-1-preliminary', layerId: 's8-layer-project-1', type: '现场问题', name: '溢洪道出口现场问题', geometry: { type: 'Point', coordinates: [120.146, 30.227] }, fieldIssueId: 's6-field-issue-demo', ownerId: 'person-zhao', source: '现场问题引用；演示位置待核对', updatedAt: '2026-11-08T10:00:00+08:00' },
  )
  db.systemConfigReleases.push({
    id: 's8-config-release-v1', version: 1, status: '已发布', adminIds: ['person-tech'], auditorIds: ['person-lin'], spatialMaintainerIds: ['person-tech'],
    approvalRoutes: [
      { id: 'route-close', process: '项目关闭', approverIds: ['person-li'] },
      { id: 'route-reopen', process: '项目重开', approverIds: ['person-li'] },
      { id: 'route-evaluation', process: '后评价审议', approverIds: ['person-li'] },
      { id: 'route-plan', process: '计划审批', approverIds: ['person-li'] },
      { id: 'route-quality', process: '产品质量核对', approverIds: ['person-lin'] },
    ],
    dictionaries: [{ id: 'dict-product-level', name: '产品级别', values: [{ value: 'A', label: 'A级', active: true }, { value: 'B', label: 'B级', active: true }, { value: 'C', label: 'C级', active: true }] }],
    interfaceModes: [
      { id: 'IF06', name: '交付包', mode: '归口登记', endpoint: '', status: '未接入' },
      { id: 'IF07', name: '档案接收', mode: '归口登记', endpoint: '', status: '未接入' },
      { id: 'IF10', name: '底图与空间服务', mode: '接口', endpoint: '', status: '未接入' },
      { id: 'IF11', name: '统一身份与待办', mode: '归口登记', endpoint: '', status: '未接入' },
    ],
    templateVersion: '表022-030 / 模板V1.0', publishedBy: 'person-tech', publishedAt: '2026-11-06T10:00:00+08:00', createdAt: '2026-11-06T09:30:00+08:00',
  })
  db.interfaceJobs.push(
    { id: 's8-if10-retry', interfaceId: 'IF10', businessId: 'spatial-basemap', kind: '空间服务', status: '待重试', message: '基础底图服务尚未连接；空间清单可离线查看。', attempts: 1, createdAt: '2026-11-09T08:30:00+08:00', updatedAt: '2026-11-09T08:30:00+08:00' },
    { id: 's8-if11-notification-retry', interfaceId: 'IF11', businessId: 's7-hour-batch-own', kind: '通知补发', notificationStatus: '待补发', idempotencyKey: 'MOCK-S7-HOUR-BATCH-OWN', duplicateSubmissions: 0, businessRecordCount: 1, todoCount: 1, status: '待重试', message: '工时业务批次已记录；IF11 通知失败待补发。同一幂等键的重复提交应复用这条业务记录。', attempts: 1, createdAt: '2026-11-10T11:30:00+08:00', updatedAt: '2026-11-10T11:30:00+08:00' },
  )
  db.businessAuditEvents.push(
    { id: 's8-audit-delivery', actorId: 'person-li', module: '交付', objectId: 's8-delivery-batch-v2', action: '确认交付', detail: '演示业务摘要；不含文件正文。', createdAt: '2026-11-04T16:00:00+08:00' },
    { id: 's8-audit-config', actorId: 'person-tech', module: '配置', objectId: 's8-config-release-v1', action: '发布配置版本', detail: '发布技术配置版本 V1。', createdAt: '2026-11-06T10:00:00+08:00' },
  )

  for (const stage of db.stages) {
    const plan = db.planVersions.find((item) => item.stageId === stage.id && item.status === '已发布')
    if (!plan) continue
    const project = db.projects.find((item) => item.id === stage.projectId)!
    const closed = stage.status === '已关闭'
    db.progressReports.push({
      id: `${stage.id}-progress-stage`,
      projectId: project.id,
      stageId: stage.id,
      baselineVersionId: plan.id,
      nodeId: null,
      reporterId: project.leadId,
      reportedProgress: closed ? 100 : 62,
      progressEvidence: closed
        ? '阶段成果完成，交付接收记录已核对（演示）'
        : '专业负责人依据已提交成果与当前阶段任务反馈（演示）',
      actualStart: stage.start,
      ...(closed ? { actualEnd: stage.end } : {}),
      forecastStart: stage.start,
      forecastEnd: stage.end,
      qualityStatus: closed ? '质量通过' : '未完成',
      status: '已核对',
      reviewerId: project.leadId,
      reviewNote: '阶段进度依据已核对（演示）',
      revision: 1,
      reportedAt: `${closed ? stage.end : '2026-11-10'}T09:30:00+08:00`,
      reviewedAt: `${closed ? stage.end : '2026-11-10'}T10:00:00+08:00`,
    })
    if (stage.id === 'project-1-preliminary') {
      db.materialFolders.push(
        { id: 'folder-biz-contract', projectId: project.id, stageId: stage.id, rootCategory: '商务', name: '合同与委托文件', parentId: null, createdAt: '2026-08-20T09:00:00+08:00' },
        { id: 'folder-biz-bidding', projectId: project.id, stageId: stage.id, rootCategory: '商务', name: '招投标与中标材料', parentId: null, createdAt: '2026-08-20T09:05:00+08:00' },
        { id: 'folder-design-base', projectId: project.id, stageId: stage.id, rootCategory: '设计', name: '基础资料与测绘', parentId: null, createdAt: '2026-08-20T09:10:00+08:00' },
        { id: 'folder-design-owner', projectId: project.id, stageId: stage.id, rootCategory: '设计', name: '业主提供资料', parentId: null, createdAt: '2026-08-20T09:15:00+08:00' },
      )
      db.surveyAssignments.push({
        id: 'survey-p1-geo',
        projectId: project.id,
        stageId: stage.id,
        sourceWorkPackageId: `${stage.id}-geo-work-package`,
        disciplineId: 'geo',
        title: '坝址及溢洪道边坡工程地质踏勘',
        plannedStart: '2026-11-05',
        plannedEnd: '2026-11-12',
        leadId: 'person-wang',
        memberIds: ['person-wang', 'person-zhao'],
        status: '已配置待踏勘',
        notifications: [
          {
            id: 'survey-notif-1',
            round: 1,
            triggerLabel: '专业负责人配置踏勘人员（第一次通知）',
            triggeredBy: 'person-wang',
            recipientIds: ['person-wang', 'person-zhao'],
            sentAt: '2026-11-03T10:15:00+08:00',
            note: '请按初步设计踏勘提纲准备钻孔复核及边坡测绘设备。',
          },
        ],
        createdAt: '2026-11-03T10:00:00+08:00',
        updatedAt: '2026-11-03T10:15:00+08:00',
      })
      for (const node of db.planNodes.filter((item) => item.planVersionId === plan.id && item.disciplineId)) {
        const hydro = node.disciplineId === 'hydro'
        db.progressReports.push({
          id: `${node.id}-progress`,
          projectId: project.id,
          stageId: stage.id,
          baselineVersionId: plan.id,
          nodeId: node.id,
          reporterId: hydro ? 'person-zhou' : 'person-zhao',
          reportedProgress: hydro ? 62 : 48,
          progressEvidence: hydro
            ? '溢洪道断面图完成初稿，结构计算书正在复核。'
            : '完成坝肩 6 个钻孔编录，剖面图待补充软弱夹层说明。',
          actualStart: '2026-09-10',
          forecastStart: '2026-09-10',
          forecastEnd: hydro ? '2026-11-12' : '2026-11-15',
          qualityStatus: '未完成',
          status: '已核对',
          reviewerId: hydro ? 'person-chen' : 'person-wang',
          reviewNote: '本专业进度和成果依据已核对。',
          revision: 1,
          reportedAt: '2026-11-10T09:30:00+08:00',
          reviewedAt: '2026-11-10T10:00:00+08:00',
        })
      }
    }
  }

  const p1 = db.projects.find((item) => item.id === 'project-1')
  if (p1) {
    p1.engineeringGrade = 'Ⅲ等'
    p1.engineeringScale = '中型'
    p1.constructionNature = '除险加固'
    p1.participatingDisciplineIds = ['hydro', 'geo', 'mech', 'env']
  }

  const todayIso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date())
  const addDaysIso = (base: string, delta: number) => {
    const d = new Date(`${base}T00:00:00Z`)
    d.setUTCDate(d.getUTCDate() + delta)
    return d.toISOString().slice(0, 10)
  }
  db.workbenchMeetings.push(
    {
      id: 'meeting-demo-1',
      title: '清源水库初步设计报告院内技术审查会',
      type: '院内审会',
      projectId: 'project-1',
      stageId: 'project-1-preliminary',
      startDate: addDaysIso(todayIso, 1),
      endDate: addDaysIso(todayIso, 1),
      startTime: '09:30',
      endTime: '11:30',
      organizerId: 'person-chen',
      participantIds: ['person-chen', 'person-li', 'person-wang', 'person-zhou'],
      location: '3号楼四层会议室',
      description: '复核溢洪道泄洪能力计算、坝肩地质参数及概算投资边界。',
      relatedMaterials: '清源水库初步设计报告（初稿）、坝址地质剖面图',
      status: '已安排',
      priority: '紧急',
      createdAt: `${todayIso}T08:30:00+08:00`,
      updatedAt: `${todayIso}T08:30:00+08:00`,
    },
    {
      id: 'meeting-demo-2',
      title: '清源水库跨专业收资提资协调例会',
      type: '项目例会',
      projectId: 'project-1',
      stageId: 'project-1-preliminary',
      startDate: addDaysIso(todayIso, 3),
      endDate: addDaysIso(todayIso, 4),
      startTime: '14:00',
      endTime: '16:00',
      organizerId: 'person-chen',
      participantIds: ['person-chen', 'person-wang', 'person-zhao'],
      location: '线上会议（水利云会议室 402）',
      onlineLink: 'https://meeting.example.local/swhi-402',
      description: '对齐地质补勘成果提资节点与水工结构计算接口。',
      status: '已安排',
      priority: '普通',
      createdAt: `${todayIso}T09:00:00+08:00`,
      updatedAt: `${todayIso}T09:00:00+08:00`,
    },
  )
}
