import { beforeEach, describe, expect, it } from 'vitest'
import { createDatabase } from '../mocks/database'
import { mockDatabase } from '@/services/production'
import { hoursService } from './hours'
import { commercialService } from './commercial'
import { outsourcingService } from './outsourcing'

const projectId = 'project-1'
const stageId = 'project-1-preliminary'
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date())

beforeEach(() => Object.assign(mockDatabase, createDatabase()))

describe('S7 hours, commercial and outsourcing workflows', () => {
  it('splits submitted hours by discipline and blocks future dates and cross-project totals above 24', () => {
    const feasibility = mockDatabase.stages.find((stage) => stage.id === 'project-1-feasibility')!
    feasibility.status = '进行中'
    const geoBaseTask = mockDatabase.tasks.find((task) => task.id === 's6-task-geo')!
    const feasibilityGeoTask = { ...geoBaseTask, id: 's7-hour-feasibility-geo', stageId: feasibility.id, title: '可研阶段地质资料复核' }
    mockDatabase.tasks.push(feasibilityGeoTask)
    const geoDesignAssignment = mockDatabase.assignments.find((assignment) => assignment.taskId === geoBaseTask.id && assignment.personId === 'person-zhao')!
    mockDatabase.assignments.push({ ...geoDesignAssignment, id: 's7-hour-feasibility-geo-design', taskId: feasibilityGeoTask.id })
    const geoLead = mockDatabase.teamAppointments.find((appointment) => appointment.projectId === projectId && appointment.stageId === stageId && appointment.disciplineId === 'geo' && appointment.role === '专业负责人')!
    mockDatabase.teamAppointments.push({ ...geoLead, id: 's7-hour-feasibility-geo-lead', stageId: feasibility.id })

    const hydro = hoursService.saveDraftEntry('person-zhao', {
      projectId, stageId, taskId: 's6-task-start', workDate: today, workCategory: '设计', hours: 4, content: '完成结构计算。',
    })
    const geo = hoursService.saveDraftEntry('person-zhao', {
      projectId, stageId: feasibility.id, taskId: feasibilityGeoTask.id, workDate: today, workCategory: '外业', hours: 4, content: '核对坝址剖面。',
    })
    const batches = hoursService.submitDraftEntries('person-zhao', [hydro.id, geo.id])
    expect(batches).toHaveLength(2)
    expect(new Set(batches.map((batch) => batch.disciplineId))).toEqual(new Set(['hydro', 'geo']))
    expect(new Set(batches.map((batch) => batch.stageId))).toEqual(new Set([stageId, feasibility.id]))
    expect(new Set(batches.map((batch) => batch.verifierId))).toEqual(new Set(['person-chen', 'person-wang']))
    expect(new Set(batches.flatMap((batch) => batch.lineIds))).toEqual(new Set([hydro.id, geo.id]))

    expect(() => hoursService.saveDraftEntry('person-zhao', {
      projectId, stageId, taskId: 's6-task-start', workDate: '2999-12-31', workCategory: '设计', hours: 1, content: '未来日期。',
    })).toThrow(/晚于今天/)
    mockDatabase.actualHourEntries.push({
      id: 'external-hours-today', personId: 'person-zhao', projectId: 'project-2', stageId: 'project-2-preliminary',
      taskId: 'external-task', disciplineId: 'hydro', workDate: today, workCategory: '协调', hours: 20, content: '其他项目投入。',
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    })
    expect(() => hoursService.saveDraftEntry('person-zhao', {
      projectId, stageId, taskId: 's6-task-start', workDate: today, workCategory: '设计', hours: 6, content: '超限投入。',
    })).toThrow(/不能超过 24 小时/)
    expect(() => hoursService.saveDraftEntry('person-zhao', {
      projectId, stageId, taskId: 's6-task-start', workDate: today, workCategory: '设计', hours: 0, content: '零小时。',
    })).toThrow(/必须大于 0/)
    expect(hoursService.approvedHours(projectId, stageId)).toBe(5)
  })

  it('sends an approval-returned hour batch back through professional verification and preserves its revisions', () => {
    const entry = hoursService.saveDraftEntry('person-zhao', {
      projectId, stageId, taskId: 's6-task-start', workDate: today, workCategory: '设计', hours: 2, content: '完成计算书复核。',
    })
    const [batch] = hoursService.submitDraftEntries('person-zhao', [entry.id])
    expect(hoursService.approvedHours(projectId, stageId)).toBe(5)

    hoursService.verify(batch.id, 'person-chen', '通过', '与任务成果及投入日期核对一致。')
    hoursService.approve(batch.id, 'person-lin', '退回', '请核实本批次的实际投入说明。')
    expect(batch.status).toBe('审批退回')

    hoursService.editReturnedEntry(batch.id, entry.id, 'person-zhao', {
      workDate: today, workCategory: '设计', hours: 3, content: '按成果记录修订实际投入说明。',
    })
    hoursService.resubmitReturned(batch.id, 'person-zhao')
    expect(batch.status).toBe('待专业核对')
    expect(batch.revisions.map((revision) => revision.revision)).toEqual([1, 2, 3])
    expect(batch.revisions[0].lines[0].hours).toBe(2)
    expect(batch.revisions[1].lines[0].hours).toBe(3)
    expect(batch.revisions[2].lines[0].hours).toBe(3)
    expect(mockDatabase.hourWorkflowEvents.some((event) => event.batchId === batch.id && event.action === '审批退回' && event.detail === '请核实本批次的实际投入说明。')).toBe(true)

    hoursService.verify(batch.id, 'person-chen', '通过', '已重新核实修订后的明细。')
    hoursService.approve(batch.id, 'person-lin', '通过', '修订批次符合实际投入记录。')
    expect(hoursService.approvedHours(projectId, stageId)).toBe(8)
  })

  it('keeps an approved hour batch effective until its corrected replacement receives formal approval', () => {
    const original = mockDatabase.actualHourBatches.find((batch) => batch.id === 's7-hour-batch-approved')!
    expect(hoursService.approvedHours(projectId, stageId)).toBe(5)
    const correction = hoursService.requestCorrection(original.id, 'person-zhou', '原记录小时数与实际投入不一致。')
    expect(correction.status).toBe('更正草稿')
    expect(hoursService.approvedHours(projectId, stageId)).toBe(5)

    const replacementLine = mockDatabase.actualHourEntries.find((entry) => entry.id === correction.lineIds[0])!
    hoursService.editReturnedEntry(correction.id, replacementLine.id, 'person-zhou', {
      workDate: replacementLine.workDate, workCategory: replacementLine.workCategory, hours: 6, content: '更正后实际投入 6 小时。',
    })
    hoursService.submitCorrection(correction.id, 'person-zhou')
    expect(hoursService.approvedHours(projectId, stageId)).toBe(5)
    hoursService.verify(correction.id, 'person-chen', '通过', '依据成果办理记录核对完成。')
    hoursService.approve(correction.id, 'person-lin', '通过', '同意以更正批次替换原记录。')

    expect(mockDatabase.actualHourBatches.find((batch) => batch.id === original.id)?.status).toBe('已更正')
    expect(mockDatabase.actualHourBatches.find((batch) => batch.id === original.id)?.supersededByBatchId).toBe(correction.id)
    expect(hoursService.approvedHours(projectId, stageId)).toBe(6)
    expect(mockDatabase.hourWorkflowEvents.some((event) => event.batchId === correction.id && event.action === '提交工时更正')).toBe(true)
  })

  it('keeps production basis separate from financial results and requires finance confirmation', () => {
    const basis = commercialService.saveBasisDraft('person-chen', {
      projectId, stageId, disciplineId: 'hydro', period: '2026-12', kind: '产值', taskId: 's6-task-completed',
      quantity: 1, unit: '项', basisNote: '结构复核成果完成并满足计量口径。', evidenceNames: ['复核成果记录.pdf'],
    })
    expect(mockDatabase.revenueResults.some((result) => result.basisId === basis.id)).toBe(false)
    expect(() => commercialService.confirmResult(basis.id, 'person-chen', {
      sourceResultId: 'FIN-TEST-1', sourceMode: '归口登记', amountYuan: 240000, evidenceNames: ['财务确认.pdf'],
    })).toThrow(/财务部授权岗位/)

    commercialService.submitBasis(basis.id, 'person-chen')
    commercialService.reviewBasis(basis.id, 'person-sun', '通过', '计量依据与成果范围核对完成。')
    const cost = commercialService.createCostReview('person-gao', {
      projectId, stageId, period: '2026-12', costItems: [{ sourceResultId: 'C-12', name: '勘测费', amountYuan: 10000, source: '财务成本结果' }], ownershipNote: '初步归属初步设计阶段。',
    })
    expect(() => commercialService.confirmCost(cost.id, 'person-gao', '提前确认。')).toThrow(/设总尚未完成/)
    commercialService.reviewCostOwnership(cost.id, 'person-chen', '通过', '成本属于初步设计阶段的勘测费。')
    expect(commercialService.confirmCost(cost.id, 'person-gao', '外部成本明细和归属均已核实。').status).toBe('已确认')
    const result = commercialService.confirmResult(basis.id, 'person-gao', {
      sourceResultId: 'FIN-TEST-1', sourceMode: '归口登记', amountYuan: 240000, evidenceNames: ['财务确认.pdf'],
    })
    expect(result.currency).toBe('CNY')
    expect(result.confirmedBy).toBe('person-gao')
    expect(mockDatabase.revenueBases.find((item) => item.id === basis.id)?.status).toBe('已确认')

    const oldAllocation = commercialService.saveAllocation('person-chen', 's7-revenue-result-confirmed', [
      { disciplineId: 'hydro', personId: 'person-zhao', amountYuan: 580000, note: '按已确认来源结果暂存的人工分配。' },
    ], '更正前的分配草稿。')

    const replacement = commercialService.confirmResult('s7-revenue-basis-confirmed', 'person-gao', {
      sourceResultId: 'FIN-2026-10-0018-R1', sourceMode: '归口登记', amountYuan: 570000,
      evidenceNames: ['财务冲销及替换确认.pdf'], supersedesResultId: 's7-revenue-result-confirmed', correctionReason: '原外部结果存在跨期归属差异。',
    })
    expect(replacement.supersedesResultId).toBe('s7-revenue-result-confirmed')
    expect(mockDatabase.revenueResults.find((result) => result.id === 's7-revenue-result-confirmed')?.supersededByResultId).toBe(replacement.id)
    expect(mockDatabase.revenueResults.filter((result) => result.basisId === 's7-revenue-basis-confirmed' && !result.supersededByResultId)).toHaveLength(1)
    expect(() => commercialService.saveAllocation('person-chen', 's7-revenue-result-confirmed', [
      { disciplineId: 'hydro', personId: 'person-zhao', amountYuan: 580000, note: '旧版方案。' },
    ], '不得分配过期结果。')).toThrow(/已被更正替代/)
    expect(() => commercialService.submitAllocation(oldAllocation.id, 'person-chen')).toThrow(/已被更正替代/)
  })

  it('clears only the revision todo when a disputed allocation is resubmitted', () => {
    const rows = [
      { disciplineId: 'hydro', personId: 'person-zhao', amountYuan: 300000, note: '水工成果工作量。' },
      { disciplineId: 'geo', personId: 'person-wang', amountYuan: 280000, note: '地质成果工作量。' },
    ]
    const allocation = commercialService.saveAllocation('person-chen', 's7-revenue-result-confirmed', rows, '按专业成果分配。')
    commercialService.submitAllocation(allocation.id, 'person-chen')
    commercialService.reviewAllocation(allocation.id, 'person-wang', '有争议', '请重新核对地质专业分配。')

    const revisionTodo = mockDatabase.todos.find((todo) => todo.businessId === allocation.id && todo.action === '修订有争议的产值分配')!
    expect(revisionTodo.assigneeId).toBe('person-chen')
    const unrelatedTodo = { ...revisionTodo, id: 'unrelated-allocation-todo', assignmentId: 'other-assignment', action: '其他待办' }
    mockDatabase.todos.push(unrelatedTodo)
    commercialService.saveAllocation('person-chen', allocation.revenueResultId, rows, '已核对分配依据。', allocation.id)

    const geoLead = mockDatabase.teamAppointments.find((item) => item.projectId === projectId && item.stageId === stageId && item.disciplineId === 'geo' && item.role === '专业负责人')!
    geoLead.active = false
    expect(() => commercialService.submitAllocation(allocation.id, 'person-chen')).toThrow(/未配置有效专业负责人/)
    expect(mockDatabase.todos.some((todo) => todo.id === revisionTodo.id)).toBe(true)
    geoLead.active = true

    expect(commercialService.submitAllocation(allocation.id, 'person-chen').status).toBe('待专业核对')
    expect(mockDatabase.todos.some((todo) => todo.id === revisionTodo.id)).toBe(false)
    expect(mockDatabase.todos.some((todo) => todo.id === unrelatedTodo.id)).toBe(true)
    const reviewTodos = mockDatabase.todos.filter((todo) => todo.businessId === allocation.id && todo.action.startsWith('核对'))
    expect(reviewTodos.map((todo) => todo.assigneeId).sort()).toEqual(['person-chen', 'person-wang'])
    expect(new Set(reviewTodos.map((todo) => todo.assignmentId))).toEqual(new Set([`${allocation.id}-hydro`, `${allocation.id}-geo`]))
  })

  it('requires procurement references before execution and records a separate rework version and acceptance owner', () => {
    const record = outsourcingService.createDraft('person-wang', {
      projectId, stageId, disciplineId: 'geo', acceptanceOwnerId: 'person-zhao', name: '坝肩地形补测',
      scope: '补测坝肩地形并提交坐标成果。', reason: '现有资料不足以完成施工图复核。', budgetYuan: 42000,
      contact: '外协联系人（Mock）', method: '询价', customerConsent: '有', customerConsentEvidence: '业主同意函-2026-04', dueDate: '2026-12-20',
    })
    outsourcingService.submitRequest(record.id, 'person-wang')
    expect(() => outsourcingService.reviewProcurement(record.id, 'person-sun', '通过', {
      supplierRef: '', contractRef: '', procurementRef: '', source: '', note: '采购结果待核对。',
    })).toThrow(/必须引用已核对的供方/)
    outsourcingService.reviewProcurement(record.id, 'person-sun', '通过', {
      supplierRef: 'SUP-019', contractRef: 'HT-026', procurementRef: 'CG-031', source: '采购系统记录', note: '三项外部引用已核验。',
    })
    expect(() => outsourcingService.startExecution(record.id, 'person-wang', { technicalBriefing: '', startConditions: '' })).toThrow(/技术交底与开工条件/)
    outsourcingService.startExecution(record.id, 'person-wang', { technicalBriefing: '坐标采用项目统一坐标系。', startConditions: '现场保密与进场审批已完成。' })
    expect(() => outsourcingService.submitAcceptance(record.id, 'person-zhao', { actualQuantity: 1, unit: '项', note: '提交', filename: '成果.pdf' })).toThrow(/本专业负责人/)

    outsourcingService.submitAcceptance(record.id, 'person-wang', { actualQuantity: 1, unit: '项', note: '首版成果，待复核。', filename: '成果-V1.pdf' })
    expect(() => outsourcingService.decideAcceptance(record.id, 'person-wang', '通过', '本人上传不能自验收。')).toThrow(/指定且未参与本次成果上传/)
    outsourcingService.decideAcceptance(record.id, 'person-zhao', '整改', '请补充控制点闭合差复核记录。')
    expect(mockDatabase.outsourcingRecords.find((item) => item.id === record.id)?.status).toBe('整改中')
    outsourcingService.submitAcceptance(record.id, 'person-wang', { actualQuantity: 1, unit: '项', note: '补齐闭合差复核记录。', filename: '成果-V2.pdf' })
    expect(mockDatabase.outsourcingRecords.find((item) => item.id === record.id)?.submissions.map((item) => item.versionNo)).toEqual(['V2.0', 'V1.0'])
    outsourcingService.decideAcceptance(record.id, 'person-zhao', '通过', '范围、深度和完成量符合要求。')
    outsourcingService.addSettlementReference(record.id, 'person-wang', 'FIN-SETTLE-2026-18', 1)
    expect(mockDatabase.outsourcingRecords.find((item) => item.id === record.id)).not.toHaveProperty('paid')
  })
})
