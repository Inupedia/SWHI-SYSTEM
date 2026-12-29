import { beforeEach, describe, expect, it } from 'vitest'
import { createDatabase } from '../mocks/database'
import { mockDatabase } from '../services/production'
import { addTeamAppointments, getParticipatingDisciplineIds, updateParticipatingDisciplines } from '../services/team'
import { confirmApplicationArchive, decideApplication, saveApplicationDraft, submitApplication } from '../services/applications'
import { createMaterialFolder, listAggregatedMaterials, listMaterialFolders, saveMaterialDraft } from '../services/materials'
import { findTimeControlConflicts, isWorkPackageLeaf, parentDateRange, wbsContext } from '../features/planning/wbs'
import {
  configureSurveyMembers,
  dispatchPublishedPlanWorkPackages,
  listSurveyAssignments,
  listWorkPackageExecutions,
  saveSurveyRecord,
  triggerOneClickSurvey,
} from '@/mocks/services/v12-workflows'
import {
  createTimeAdjustmentSuggestion,
  decideTimeAdjustmentSuggestion,
  getTaskPhaseSchedules,
  listDeliverableWorkPackages,
  operateDeliverableWorkPackage,
  saveTaskPhaseSchedules,
  submitDeliverableWorkPackage,
} from '@/mocks/services/v12-deliverables'
import {
  buildWorkbenchCalendarEvents,
  cancelWorkbenchMeeting,
  createWorkbenchMeeting,
  listWorkbenchMeetings,
} from '../services/workbench-calendar'
import { maskApiToken } from '../features/spatial/basemap'
import { ENGINEERING_TYPES } from '../types/dictionaries'
import type { PlanNode, PlanVersion } from '../types/domain'

const projectId = 'project-1'
const stageId = 'project-1-preliminary'

beforeEach(() => {
  Object.assign(mockDatabase, createDatabase())
})

describe('V1.2 Batch 1–4 acceptance tests', () => {
  it('allows optional responsibility on team appointments and enforces single active discipline lead handover (§4.2, §4.3)', async () => {
    const added = await addTeamAppointments(
      [
        {
          projectId,
          stageId,
          disciplineId: 'hydro',
          personId: 'person-yao',
          role: '设计',
          responsibility: '',
        },
      ],
      'person-chen',
    )
    expect(added).toHaveLength(1)
    expect(added[0]!.responsibility).toBe('')

    // Appointing a new 专业负责人 automatically hands over and ends prior active lead
    await addTeamAppointments(
      [
        {
          projectId,
          stageId,
          disciplineId: 'hydro',
          personId: 'person-zhou',
          role: '专业负责人',
        },
      ],
      'person-chen',
    )
    const hydroLeads = mockDatabase.teamAppointments.filter(
      (a) => a.projectId === projectId && a.stageId === stageId && a.disciplineId === 'hydro' && a.role === '专业负责人',
    )
    expect(hydroLeads.filter((a) => a.active).map((a) => a.personId)).toEqual(['person-zhou'])
    expect(hydroLeads.some((a) => !a.active && a.effectiveTo)).toBe(true)

    const updatedDiscs = await updateParticipatingDisciplines(projectId, stageId, ['hydro', 'geo'], 'person-chen')
    expect(updatedDiscs).toEqual(['hydro', 'geo'])
    expect(getParticipatingDisciplineIds(projectId)).toEqual(['hydro', 'geo'])
  })

  it('supports 19 engineering types, multi-type composition, grade/scale/nature, and syncs to archived project (§3.1–3.3)', async () => {
    expect(ENGINEERING_TYPES).toHaveLength(19)
    const baseDraft = {
      contractId: 'contract-1',
      projectName: '综合枢纽与引调水联合工程',
      projectType: '多类型组合',
      projectSubTypes: ['水库工程'],
      engineeringGrade: 'Ⅱ等',
      engineeringScale: '大(2)型',
      constructionNature: '改建',
      stageName: '可行性研究',
      leadId: 'person-chen',
      planStart: '2026-12-01',
      planEnd: '2027-06-30',
      basis: '依据流域规划批复。',
      workContent: '开展联合枢纽可行性研究。',
      resources: '水工、地质、机电专业参与。',
      technicalRequirements: '满足现行水利规范。',
      timeRequirements: '按节点交付。',
      safetyPoints: '核查边坡与施工安全。',
      otherMatters: '无',
      distributionIds: ['person-chen'],
      majorDecisionApplicable: false,
      majorDecisionReference: '',
      relatedMaterialIds: [],
    }

    await expect(saveApplicationDraft(baseDraft, 'person-chen')).rejects.toThrow('多类型组合')

    const saved = await saveApplicationDraft(
      { ...baseDraft, projectSubTypes: ['水库工程', '引调水'] },
      'person-chen',
    )
    const submitted = await submitApplication(saved.id, 'person-chen')
    for (const step of submitted.approvalSteps) {
      await decideApplication(saved.id, step.approverId, '同意', '同意立项。')
    }
    const archived = await confirmApplicationArchive(saved.id, submitted.archiveActorId!, 'V12-MULTI-001')

    const project = mockDatabase.projects.find((p) => p.id === archived.projectId)!
    expect(project.type).toBe('多类型组合')
    expect(project.subTypes).toEqual(['水库工程', '引调水'])
    expect(project.engineeringGrade).toBe('Ⅱ等')
    expect(project.engineeringScale).toBe('大(2)型')
    expect(project.constructionNature).toBe('改建')
  })

  it('supports 商务/设计 tree folders, 3-dimension taxonomy, and zero-copy Materials Overview (§5.1–5.2)', async () => {
    const initialFolders = listMaterialFolders(projectId, stageId)
    expect(initialFolders.some((f) => f.rootCategory === '商务')).toBe(true)
    expect(initialFolders.some((f) => f.rootCategory === '设计')).toBe(true)

    const folder = createMaterialFolder(projectId, stageId, '设计', '水文测验专题', null, 'person-chen')
    const saved = await saveMaterialDraft(
      {
        projectId,
        stageId,
        materialNo: 'ZL-V12-001',
        name: '流域水文年鉴摘编',
        type: '基础资料',
        directoryCategory: '设计',
        folderId: folder.id,
        businessUsage: '勘测记录',
        fileFormat: '表格数据',
        disciplineId: 'hydro',
        receivedDate: '2026-12-01',
        direction: '接收',
        transferMethod: '书面移交',
        sender: '省水文局',
        receiver: '陈文远',
        providerUnit: '省水文局',
        providerDate: '2026-12-01',
        ownerId: 'person-chen',
        accessMode: '阶段成员',
        note: '',
      },
      'person-chen',
    )
    expect(saved.directoryCategory).toBe('设计')
    expect(saved.businessUsage).toBe('勘测记录')
    expect(saved.fileFormat).toBe('表格数据')

    const overview = listAggregatedMaterials(projectId, stageId, 'person-chen')
    expect(overview.some((item) => item.sourceModule === '来源材料' && item.name.includes('ZL-V12-001'))).toBe(true)
    expect(overview.every((item) => Boolean(item.routeTo))).toBe(true)
  })

  it('preserves time-control node dates, flags child overflows, and extracts only business leaf work packages (§6.1–6.2)', () => {
    const nodes: PlanNode[] = [
      {
        id: 'tc-1', planVersionId: 'p1', parentId: null, order: 0, name: '报告编制阶段控制',
        nodeKind: 'time-control', disciplineId: null, ownerId: null, scope: '',
        startDate: '2026-11-01', endDate: '2026-11-20', inputRefs: '', outputRequirement: '',
        predecessorIds: [], handoffDate: '', isMilestone: false, note: '', done: false,
      },
      {
        id: 'leaf-1', planVersionId: 'p1', parentId: 'tc-1', order: 0, name: '水工结构设计',
        nodeKind: 'work-package', taskType: '设计', disciplineId: 'hydro', disciplineIds: ['hydro', 'geo'],
        ownerId: 'person-chen', scope: '', startDate: '2026-11-05', endDate: '2026-11-25',
        inputRefs: '', outputRequirement: '结构计算书', predecessorIds: [], handoffDate: '',
        isMilestone: false, note: '', done: false,
      },
      {
        id: 'tc-empty', planVersionId: 'p1', parentId: null, order: 1, name: '技术审查预留时间节点',
        nodeKind: 'time-control', disciplineId: null, ownerId: null, scope: '',
        startDate: '2026-12-01', endDate: '2026-12-10', inputRefs: '', outputRequirement: '',
        predecessorIds: [], handoffDate: '', isMilestone: false, note: '', done: false,
      },
    ]

    const ctx = wbsContext(nodes)
    expect(parentDateRange(nodes[0]!, ctx)).toEqual(['2026-11-01', '2026-11-20'])
    const conflicts = findTimeControlConflicts(nodes)
    expect(conflicts).toHaveLength(1)
    expect(conflicts[0]!.childNodeId).toBe('leaf-1')
    expect(isWorkPackageLeaf(ctx, nodes[0]!)).toBe(false)
    expect(isWorkPackageLeaf(ctx, nodes[1]!)).toBe(true)
    expect(isWorkPackageLeaf(ctx, nodes[2]!)).toBe(false)
  })

  it('idempotently routes published work packages across 5 modules and runs survey dual-notification & deliverable flows (§7.1–7.2, §8.1, §10)', () => {
    const plan: PlanVersion = {
      id: 'plan-v12-pub',
      projectId,
      stageId,
      versionNo: 'V9.0',
      status: '已发布',
      revision: 1,
      basedOnVersionId: null,
      designScheme: '方案',
      reviewScope: '范围',
      riskAssessment: '风险',
      distributionIds: ['person-chen'],
      handoffs: [],
      reviews: [],
      approvalSteps: [],
      signInFiles: [],
    }
    const nodes: PlanNode[] = [
      {
        id: 'wp-survey', planVersionId: plan.id, parentId: null, order: 0, name: '水库坝址外业踏勘',
        nodeKind: 'work-package', taskType: '踏勘', disciplineId: 'geo', disciplineIds: ['geo'],
        ownerId: 'person-wang', scope: '坝址', startDate: '2026-11-01', endDate: '2026-11-05',
        inputRefs: '地形图', outputRequirement: '踏勘记录', predecessorIds: [], handoffDate: '',
        isMilestone: false, note: '', done: false,
      },
      {
        id: 'wp-handoff', planVersionId: plan.id, parentId: null, order: 1, name: '水工提资至地质',
        nodeKind: 'work-package', taskType: '提资', disciplineId: 'hydro', disciplineIds: ['hydro', 'geo'],
        ownerId: 'person-chen', scope: '坝体', startDate: '2026-11-06', endDate: '2026-11-10',
        inputRefs: '', outputRequirement: '提资单', predecessorIds: [], handoffDate: '2026-11-10',
        isMilestone: false, note: '', done: false,
      },
      {
        id: 'wp-deliverable', planVersionId: plan.id, parentId: null, order: 2, name: '水工专业成果汇编',
        nodeKind: 'work-package', taskType: '成果', disciplineId: 'hydro', disciplineIds: ['hydro'],
        ownerId: 'person-chen', scope: '全部', startDate: '2026-11-11', endDate: '2026-11-20',
        inputRefs: '', outputRequirement: '初步设计成果', predecessorIds: [], handoffDate: '',
        isMilestone: false, note: '', done: false,
      },
    ]

    const first = dispatchPublishedPlanWorkPackages(plan, nodes, 'person-chen')
    const second = dispatchPublishedPlanWorkPackages(plan, nodes, 'person-chen')
    expect(first.length).toBe(4) // 1 survey + 2 handoff disciplines + 1 deliverable
    expect(second.length).toBe(0) // Idempotent!
    expect(listWorkPackageExecutions(projectId, stageId).length).toBe(4)

    // Survey dual notifications
    const survey = listSurveyAssignments(projectId, stageId).find((s) => s.sourceWorkPackageId === 'wp-survey')!
    const afterFirst = configureSurveyMembers(survey.id, ['person-wang', 'person-zhao'], '准备进场', 'person-wang')
    expect(afterFirst.notifications).toHaveLength(1)
    expect(afterFirst.notifications[0]!.round).toBe(1)

    const afterSecond = triggerOneClickSurvey(survey.id, '明日上午出发', 'person-chen')
    expect(afterSecond.notifications).toHaveLength(2)
    expect(afterSecond.notifications[1]!.round).toBe(2)

    const afterRecord = saveSurveyRecord(
      survey.id,
      {
        surveyDate: '2026-11-04',
        location: '左坝肩',
        weather: '晴',
        findings: '岩体完整，局部裂隙需注浆处理。',
        conclusions: '建议补充一道帷幕灌浆孔。',
        attachments: [],
      },
      'person-zhao',
    )
    expect(afterRecord.status).toBe('已提交记录')

    // Deliverable submit -> separate deliver -> separate archive -> revision does not auto-mark delivered
    const deliv = listDeliverableWorkPackages(projectId, stageId).find((d) => d.sourceWorkPackageId === 'wp-deliverable')!
    const submitted = submitDeliverableWorkPackage(
      projectId,
      stageId,
      { itemId: deliv.id, disciplineId: 'hydro', title: deliv.title, files: [{ filename: '成果V2.pdf', size: 1024 }] },
      'person-chen',
    )
    expect(submitted.status).toBe('已提交待交付')
    const delivered = operateDeliverableWorkPackage(submitted.id, '交付', 'person-chen')
    expect(delivered.status).toBe('已交付')
    const archived = operateDeliverableWorkPackage(submitted.id, '归档', 'person-chen')
    expect(archived.status).toBe('已归档')
    expect(archived.linkedArchiveId).toBeTruthy()
  })

  it('keeps unconfigured task phases as 待配置 without auto-splitting and runs time adjustment workflow (§7.4–7.5)', () => {
    const task = mockDatabase.tasks.find((t) => t.stageId === stageId)!
    task.plannedStart = '2026-11-01'
    task.plannedEnd = '2026-11-20'
    const initialPhases = getTaskPhaseSchedules(task, mockDatabase.assignments)
    expect(initialPhases.map((p) => p.phase)).toEqual(['设计', '校核', '审查'])

    const saved = saveTaskPhaseSchedules(task.id, [
      { phase: '设计', plannedStart: '2026-11-01', plannedEnd: '2026-11-12', status: '进行中' },
      { phase: '校核', plannedStart: '2026-11-10', plannedEnd: '2026-11-16', status: '未开始' },
      { phase: '审查', plannedStart: '2026-11-17', plannedEnd: '2026-11-20', status: '未开始' },
    ])
    // Justified parallel overlap emits a soft warning rather than blocking
    expect(saved.overlapWarning).toContain('并行重叠')

    const suggestion = createTimeAdjustmentSuggestion(
      {
        projectId,
        stageId,
        taskId: task.id,
        suggestedStart: '2026-11-02',
        suggestedEnd: '2026-11-24',
        reason: '地质补勘资料延迟 4 天',
        affectedSummary: '下游水工校核同步顺延',
      },
      'person-li',
    )
    expect(suggestion.status).toBe('待处理')
    // Approved task end date is untouched before adoption
    expect(mockDatabase.tasks.find((t) => t.id === task.id)!.plannedEnd).toBe('2026-11-20')

    const decided = decideTimeAdjustmentSuggestion(suggestion.id, '采纳', '同意顺延 4 天', 'person-chen')
    expect(['已采纳', '已生效']).toContain(decided.status)
    expect(mockDatabase.tasks.find((t) => t.id === task.id)!.plannedEnd).toBe('2026-11-24')
  })

  it('separates calendar status/priority/itemType, syncs meeting CRUD, and masks basemap API tokens (§2.1–2.2, §11.2)', () => {
    const meeting = createWorkbenchMeeting(
      {
        title: '初步设计专家预审会',
        type: '技术审查',
        projectId,
        stageId,
        startDate: '2026-12-16',
        endDate: '2026-12-17',
        organizerId: 'person-chen',
        participantIds: ['person-chen', 'person-li'],
        location: '一号会议室',
        description: '审查各专业主要结论',
        priority: '紧急',
      },
      'person-chen',
    )
    const events = buildWorkbenchCalendarEvents([], [], listWorkbenchMeetings(), new Map([[projectId, '清源水库']]))
    const calMeeting = events.find((e) => e.meeting?.id === meeting.id)!
    expect(calMeeting.itemType).toBe('会议')
    expect(calMeeting.priority).toBe('紧急')
    expect(calMeeting.status).toBe('待办')
    expect(calMeeting.startDate).toBe('2026-12-16')
    expect(calMeeting.endDate).toBe('2026-12-17')

    const cancelled = cancelWorkbenchMeeting(meeting.id)
    expect(cancelled.status).toBe('已取消')

    expect(maskApiToken('')).toBe('未配置')
    expect(maskApiToken('1234567890abcdef')).toBe('123***def')
  })
})
