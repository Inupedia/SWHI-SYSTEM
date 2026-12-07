import { beforeEach, describe, expect, it } from 'vitest'
import { createDatabase } from '../mocks/database'
import { addProjectStage, renameProjectStage, updateProjectBasics } from './projects'
import { addTeamAppointments, endTeamAppointment, type TeamAppointmentInput } from './team'
import { mockDatabase, productionService } from './production'
import { confirmApplicationArchive, decideApplication, saveApplicationDraft, submitApplication } from './applications'
import { saveMaterialDraft, uploadMaterialFile, completeMaterialRegistration, verifyMaterial, requestMaterialAccess, decideMaterialAccess, getDownloadUrl, getPreviewUrl, revokeMaterialGrant } from './materials'
import { canAccessProjectStage, canManageProject, canManageStageTeam } from './production'
import type { ProjectQuery } from '../types/domain'
import type { ProjectBasicsInput } from './projects'

function resetMockDatabase() {
  Object.assign(mockDatabase, createDatabase())
}

function applicationDraft(contractId = 'contract-1') {
  return {
    contractId,
    projectName: '专项水库安全提升工程',
    projectType: '水库工程',
    stageName: '初步设计',
    leadId: 'person-chen',
    planStart: '2026-12-01',
    planEnd: '2027-06-30',
    basis: '按已核对的委托范围提出申请。',
    workContent: '开展勘测与专业设计。',
    resources: '水工与地质专业参加。',
    technicalRequirements: '依据有效设计文件开展工作。',
    timeRequirements: '按批准计划组织。',
    safetyPoints: '进场前核对安全条件。',
    otherMatters: '无',
    distributionIds: ['person-chen', 'person-li'],
    majorDecisionApplicable: false,
    majorDecisionReference: '',
    relatedMaterialIds: [],
  }
}

describe('S11 project, application, material and team Mock workflows', () => {
  beforeEach(resetMockDatabase)

  it('adds a distinct stage under the existing project and keeps its code and task scope', async () => {
    const project = mockDatabase.projects.find((item) => item.id === 'project-1')!
    const previousCode = project.code
    const previousStageId = project.currentStageId
    const previousTaskIds = mockDatabase.tasks.filter((task) => task.stageId === previousStageId).map((task) => task.id)

    const added = await addProjectStage(project.id, 'person-chen', {
      name: '初步设计补充阶段', plannedStart: '2026-12-01', plannedEnd: '2027-06-30',
    })
    const renamed = await renameProjectStage(project.id, added.id, 'person-chen', '初步设计深化')

    expect(project.code).toBe(previousCode)
    expect(project.stageIds).toContain(added.id)
    expect(added.id).not.toBe(previousStageId)
    expect(renamed.id).toBe(added.id)
    expect(renamed.name).toBe('初步设计深化')
    expect(mockDatabase.tasks.filter((task) => task.stageId === added.id)).toEqual([])
    expect(mockDatabase.tasks.filter((task) => task.stageId === previousStageId).map((task) => task.id)).toEqual(previousTaskIds)
    expect(mockDatabase.projects.filter((item) => item.code === previousCode)).toHaveLength(1)
  })

  it('blocks project writes outside the lead scope and rejects invalid stage dates without partial creation', async () => {
    const project = mockDatabase.projects.find((item) => item.id === 'project-1')!
    const stageCount = mockDatabase.stages.length
    await expect(addProjectStage(project.id, 'person-zhao', {
      name: '未经授权阶段', plannedStart: '2026-12-01', plannedEnd: '2027-01-01',
    })).rejects.toThrow('仅项目设总或获明确委派')
    await expect(addProjectStage(project.id, 'person-chen', {
      name: '日期错误阶段', plannedStart: '2027-01-02', plannedEnd: '2027-01-01',
    })).rejects.toThrow('有效的阶段计划日期')
    await expect(addProjectStage(project.id, 'person-chen', {
      name: '不存在的日期', plannedStart: '2027-02-31', plannedEnd: '2027-03-15',
    })).rejects.toThrow('有效的阶段计划日期')
    expect(mockDatabase.stages).toHaveLength(stageCount)
  })

  it('edits project basics without changing contract or project code', async () => {
    const original = mockDatabase.projects.find((item) => item.id === 'project-1')!
    const code = original.code
    const contract = original.contract
    const input: ProjectBasicsInput = {
      name: '清源水库安全提升工程', type: '水库工程', region: '湖州市', basin: '太湖流域', location: '浙江省湖州市',
      customerContactName: '顾客联系人（演示）', customerContactPhone: '0572-待补充',
      projectScope: '坝体加固及配套泄洪设施设计。', managementGoals: '以批准的质量、进度、安全目标为准。',
      engineeringTraits: '工程特征与设计依据以核实后的资料为准。',
    }
    const updated = await updateProjectBasics(original.id, 'person-chen', input)
    expect(updated.name).toBe(input.name)
    expect(updated.projectScope).toBe(input.projectScope)
    expect(updated.code).toBe(code)
    expect(updated.contract).toBe(contract)
  })

  it('keeps project filters and export on the same authorized records while applying basin', async () => {
    const query: ProjectQuery = {
      search: '', status: '', type: '', region: '', basin: '太湖流域', leadId: '', stage: '', page: 1, pageSize: 1,
    }
    const page = await productionService.queryProjects(query, 'normal')
    const exported = await productionService.exportProjects(query, 'normal')
    expect(exported.length).toBeGreaterThan(page.ids.length)
    expect(page.ids.every((id) => exported.some((project) => project.id === id))).toBe(true)
    expect(exported.every((project) => project.accessible && project.basin === '太湖流域')).toBe(true)
  })

  it('limits project lists and direct stage scope to the actor’s membership or explicit delegation', async () => {
    const query: ProjectQuery = {
      search: '', status: '', type: '', region: '', basin: '', leadId: '', stage: '初步设计', page: 1, pageSize: 20,
    }
    const page = await productionService.queryProjects(query, 'normal', 'person-lin')
    const exported = await productionService.exportProjects(query, 'normal', 'person-lin')

    expect(page.ids).toEqual(['project-1'])
    expect(exported.map((project) => project.id)).toEqual(page.ids)
    expect(canAccessProjectStage('project-1', 'project-1-preliminary', 'person-lin')).toBe(true)
    expect(canAccessProjectStage('project-1', 'project-1-feasibility', 'person-lin')).toBe(false)
    expect(canManageProject('project-1', 'person-lin')).toBe(false)
    expect(canManageStageTeam('project-1', 'project-1-preliminary', 'hydro', 'person-lin')).toBe(false)
    expect(canManageProject('project-1', 'person-li')).toBe(true)
    expect(canAccessProjectStage('project-1', 'project-1-feasibility', 'person-li')).toBe(true)
    expect(await productionService.queryProjects({ ...query, stage: '可行性研究' }, 'normal', 'person-lin')).toMatchObject({ ids: [], total: 0 })
  })

  it('honors delegated project-edit and team-appointment permissions while keeping view grants read-only', async () => {
    const project = mockDatabase.projects.find((item) => item.id === 'project-1')!
    const input: ProjectBasicsInput = {
      name: '副设总委派更新项目', type: '水库工程', region: '湖州市', basin: '太湖流域', location: '浙江省湖州市',
      customerContactName: '联系人（Mock）', customerContactPhone: '0572-000000',
      projectScope: '受控委派修改范围。', managementGoals: '保留原审批链与管理目标。', engineeringTraits: '演示变更。',
    }

    await expect(updateProjectBasics(project.id, 'person-lin', input)).rejects.toThrow('获明确委派')
    await expect(addTeamAppointments([{
      projectId: project.id, stageId: 'project-1-preliminary', disciplineId: 'hydro', personId: 'person-yao',
      role: '设计', responsibility: '越权候选任命。',
    }], 'person-lin')).rejects.toThrow('获委派副设总')

    const updated = await updateProjectBasics(project.id, 'person-li', input)
    expect(updated.name).toBe(input.name)
    const appointed = await addTeamAppointments([{
      projectId: project.id, stageId: 'project-1-preliminary', disciplineId: 'mech', personId: 'person-zhao',
      role: '设计', responsibility: '获委派副设总新增候选。',
    }], 'person-li')
    expect(appointed).toHaveLength(1)
    expect(canManageStageTeam(project.id, 'project-1-preliminary', 'mech', 'person-li')).toBe(true)
  })

  it('preserves the approval rounds and creates one project when an archive is retried', async () => {
    const application = await saveApplicationDraft(applicationDraft(), 'person-chen')
    const firstSubmission = await submitApplication(application.id, 'person-chen')
    const returned = await decideApplication(application.id, 'person-li', '退回', '请补充工作范围说明。')
    const revised = await saveApplicationDraft({ ...applicationDraft(), workContent: '补充具体专业和成果清单。' }, 'person-chen', application.id, returned.revision)
    const secondSubmission = await submitApplication(application.id, 'person-chen')
    await decideApplication(application.id, 'person-li', '同意', '同意。')
    const archived = await confirmApplicationArchive(application.id, 'person-sun', 'DEMO-NEW-901')
    const retried = await confirmApplicationArchive(application.id, 'person-sun', 'DEMO-NEW-901')

    expect(firstSubmission.submissionSnapshots).toHaveLength(1)
    expect(revised.submissionSnapshots).toHaveLength(1)
    expect(secondSubmission.submissionSnapshots.map((snapshot) => snapshot.round)).toEqual([1, 2])
    expect(secondSubmission.approvalSteps.filter((step) => step.round === 1)[0]?.opinion).toBe('请补充工作范围说明。')
    expect(archived.projectId).toBe(retried.projectId)
    expect(mockDatabase.projects.filter((project) => project.code === 'DEMO-NEW-901')).toHaveLength(1)
    expect(mockDatabase.stages.filter((stage) => stage.projectId === archived.projectId)).toHaveLength(1)
  })

  it('keeps unconfigured approval submissions in draft without creating approval steps', async () => {
    const application = await saveApplicationDraft(applicationDraft('contract-2'), 'person-chen')
    await expect(submitApplication(application.id, 'person-chen')).rejects.toThrow('没有配置具体审批人')
    const stored = mockDatabase.applications.find((item) => item.id === application.id)!
    expect(stored.status).toBe('草稿')
    expect(stored.approvalSteps).toHaveLength(0)
    expect(stored.submissionSnapshots).toHaveLength(0)
  })

  it('requires real file bytes, preserves a failed verification, and revokes already-issued download URLs', async () => {
    const material = await saveMaterialDraft({
      projectId: 'project-1', stageId: 'project-1-preliminary', materialNo: 'ZL-S11-001', name: '安全鉴定资料',
      type: '基础资料', disciplineId: 'hydro', receivedDate: '2026-11-11', direction: '接收', transferMethod: '电子文件',
      sender: '项目业主', receiver: '陈文远', providerUnit: '清源水利工程管理中心', providerDate: '2026-11-10',
      ownerId: 'person-chen', accessMode: '指定人员', note: '',
    }, 'person-chen')
    await expect(completeMaterialRegistration(material.id, 'person-chen')).rejects.toThrow('实际文件')
    const fileV1 = new File(['%PDF-1.4\n演示字节'], '安全鉴定资料.pdf', { type: 'application/pdf' })
    const uploaded = await uploadMaterialFile(material.id, 'person-chen', fileV1, '初始登记')
    await completeMaterialRegistration(material.id, 'person-chen')
    const failed = await verifyMaterial(material.id, 'person-chen', {
      result: '不合格', disposition: '待补充', content: '缺少报告签署页。', peopleIds: ['person-chen'],
    })
    const request = await requestMaterialAccess(material.id, 'person-zhou', ['下载'], '核对本阶段安全依据。')
    await expect(requestMaterialAccess(material.id, 'person-zhou', ['查看'], '重复申请。'))
      .rejects.toThrow('此材料已有待处理申请')
    await expect(decideMaterialAccess(request.id, 'person-zhou', '同意', '本人申请不能自审。'))
      .rejects.toThrow('当前演示身份不能审批')
    await decideMaterialAccess(request.id, 'person-chen', '同意', '按阶段任务需要授权。')
    const grant = mockDatabase.materialGrants.find((item) => item.materialId === material.id && item.personId === 'person-zhou')!
    const priorDownload = getDownloadUrl(material.id, uploaded.document.id, uploaded.version.id, 'person-zhou')
    await expect(uploadMaterialFile(material.id, 'person-chen', new File(['%PDF-1.4\n补充'], '安全鉴定资料.pdf', { type: 'application/pdf' }), '补齐签署页', uploaded.document.id, 'stale-version'))
      .rejects.toThrow('文件版本已更新')
    const uploadV2 = await uploadMaterialFile(material.id, 'person-chen', new File(['%PDF-1.4\n完整签署页'], '安全鉴定资料.pdf', { type: 'application/pdf' }), '补齐签署页', uploaded.document.id, uploaded.version.id)
    const recheck = await verifyMaterial(material.id, 'person-chen', {
      result: '合格', disposition: '其他', content: '签署页完整，资料核对通过。', peopleIds: ['person-chen', 'person-wang'],
    })
    await revokeMaterialGrant(grant.id, 'person-chen', '阶段核对完成，结束演示授权。')

    expect(failed.documentVersionIds).toEqual([uploaded.version.id])
    expect(recheck.documentVersionIds).toEqual([uploadV2.version.id])
    expect(recheck.supersedesId).toBe(failed.id)
    expect(mockDatabase.materialVerifications).toContainEqual(failed)
    expect(mockDatabase.materialDocuments.find((item) => item.id === uploaded.document.id)?.versions.map((version) => version.number)).toEqual([1, 2])
    expect(() => getDownloadUrl(material.id, uploaded.document.id, uploaded.version.id, 'person-zhou')).toThrow('下载权限')
    await expect(fetch(priorDownload)).rejects.toThrow()

    const todosBeforeMissingOwner = mockDatabase.todos.length
    mockDatabase.materials.find((item) => item.id === material.id)!.ownerId = 'person-removed-from-directory'
    await expect(requestMaterialAccess(material.id, 'person-zhou', ['查看'], '确认权限负责人缺失提醒。'))
      .rejects.toThrow('已提醒项目设总补充审批配置')
    expect(mockDatabase.todos).toHaveLength(todosBeforeMissingOwner + 1)
    expect(mockDatabase.todos[0]).toMatchObject({
      businessId: material.id,
      assigneeId: 'person-chen',
      assignmentId: `material-owner-configuration:${material.id}`,
    })
    await expect(requestMaterialAccess(material.id, 'person-zhou', ['查看'], '确认提醒不会重复。'))
      .rejects.toThrow('已提醒项目设总补充审批配置')
    expect(mockDatabase.todos).toHaveLength(todosBeforeMissingOwner + 1)
  })

  it('completes the material registration and verification path with readable Mock file bytes', async () => {
    const material = await saveMaterialDraft({
      projectId: 'project-1', stageId: 'project-1-preliminary', materialNo: 'ZL-S14-004', name: '阶段设计依据 PDF',
      type: '基础资料', disciplineId: 'hydro', receivedDate: '2026-11-11', direction: '接收', transferMethod: '电子文件',
      sender: '项目业主', receiver: '陈文远', providerUnit: '清源水利工程管理中心', providerDate: '2026-11-10',
      ownerId: 'person-chen', accessMode: '指定人员', note: '',
    }, 'person-chen')
    const sourceText = '%PDF-1.4\nMock source bytes for TC004.\n%%EOF'
    const uploaded = await uploadMaterialFile(material.id, 'person-chen', new File([sourceText], '阶段设计依据.pdf', { type: 'application/pdf' }), '首次登记')
    await completeMaterialRegistration(material.id, 'person-chen')
    const verification = await verifyMaterial(material.id, 'person-chen', {
      result: '合格', disposition: '其他', content: 'PDF 文件可读取，资料核对通过。', peopleIds: ['person-chen'],
    })
    const preview = await fetch(getPreviewUrl(material.id, uploaded.document.id, uploaded.version.id, 'person-chen'))
    const download = await fetch(getDownloadUrl(material.id, uploaded.document.id, uploaded.version.id, 'person-chen'))

    expect(verification.documentVersionIds).toEqual([uploaded.version.id])
    expect(mockDatabase.materials.find((item) => item.id === material.id)?.verificationState).toBe('已核对')
    expect(await preview.text()).toBe(sourceText)
    expect(await download.text()).toBe(sourceText)
  })

  it('saves multiple team candidates atomically and retains ended appointments', async () => {
    const input = (personId: string, role: TeamAppointmentInput['role'], qualificationId?: string): TeamAppointmentInput => ({
      projectId: 'project-2', stageId: 'project-2-preliminary', disciplineId: 'geo', personId, role,
      responsibility: `${role}候选职责。`, ...(qualificationId ? { qualificationId } : {}),
    })
    const candidates = await addTeamAppointments([
      input('person-chen', '设计'),
      input('person-zhao', '设计'),
      input('person-wang', '校核', 'qualification-wang-check'),
      input('person-li', '校核', 'qualification-li-check'),
    ], 'person-li')
    const beforeInvalid = mockDatabase.teamAppointments.length
    mockDatabase.qualifications.push({
      id: 'qualification-zhao-expired', personId: 'person-zhao', role: '校核', reference: '过期资格演示记录',
      validFrom: '2018-01-01', validTo: '2020-12-31',
    })
    await expect(addTeamAppointments([
      input('person-zhou', '设计'), input('person-zhao', '校核', 'qualification-zhao-expired'),
    ], 'person-li')).rejects.toThrow('没有当前有效的校核资格')
    expect(mockDatabase.teamAppointments).toHaveLength(beforeInvalid)

    await endTeamAppointment(candidates[0]!.id, 'person-li')
    expect(mockDatabase.teamAppointments.find((item) => item.id === candidates[0]!.id)).toMatchObject({ active: false, effectiveTo: expect.any(String) })
    expect(candidates).toHaveLength(4)
  })
})
