import { describe, expect, it, vi } from 'vitest'
import { enterpriseApi } from '@/integration/enterprise-api'
import {
  applicationStatusOf,
  decideEnterpriseApplication,
  getEnterpriseApplication,
  saveEnterpriseApplicationDraft,
  submitEnterpriseApplication,
} from './enterprise-applications'

const project = {
  id: '1890123456789012351',
  engineeringId: '1890123456789012359',
  projectName: '项目甲',
  projectCode: 'XM001',
  constructionStage: '初步设计',
  processInstanceId: 'proc-1',
  verifyStatusName: '待审批',
  approvalBasis: '依据合同立项',
  workContent: '完成初步设计',
  resourceDivision: '水工与地质协同',
  technicalRequirement: '执行现行规范',
  timeRequirement: '按合同节点完成',
  safetyRequirement: '进场前核对现场',
  otherMatters: '无',
}

const narrative = {
  approvalBasis: '依据合同立项',
  workContent: '完成初步设计',
  resourceDivision: '水工与地质协同',
  technicalRequirement: '执行现行规范',
  timeRequirement: '按合同节点完成',
  safetyRequirement: '进场前核对现场',
  otherMatters: '无',
}

describe('立项申请流程接口对应', () => {
  it('详情先同步流程状态，再查询流程实例详情', async () => {
    vi.spyOn(enterpriseApi.pm.project, 'details').mockResolvedValue(project)
    const sync = vi.spyOn(enterpriseApi.pm.project, 'workflowSync').mockResolvedValue(project)
    const detail = vi.spyOn(enterpriseApi.pm.project, 'workflowDetail').mockResolvedValue({
      status: '1',
      instanceId: 'proc-1',
      progress: [],
    })
    const start = vi.spyOn(enterpriseApi.pm.project, 'workflowStart')
    const application = await getEnterpriseApplication(project.id)
    expect(application.projectName).toBe('项目甲')
    expect(application.status).toBe('待审批')
    expect(application.basis).toBe('依据合同立项')
    expect(application.workContent).toBe('完成初步设计')
    expect(application.resources).toBe('水工与地质协同')
    expect(application.technicalRequirements).toBe('执行现行规范')
    expect(application.timeRequirements).toBe('按合同节点完成')
    expect(application.safetyPoints).toBe('进场前核对现场')
    expect(application.otherMatters).toBe('无')
    expect(sync).toHaveBeenCalledWith({ id: project.id, processInstanceId: 'proc-1' })
    expect(detail).toHaveBeenCalledWith({ id: project.id, processInstanceId: 'proc-1' })
    expect(start).not.toHaveBeenCalled()
  })

  it('提交走发起立项审批，同意和退回分别走同意与驳回', async () => {
    vi.spyOn(enterpriseApi.pm.project, 'details').mockResolvedValue({ ...project, processInstanceId: undefined, verifyStatusName: '草稿' })
    const start = vi.spyOn(enterpriseApi.pm.project, 'workflowStart').mockResolvedValue({ processInstanceId: 'proc-2' })
    const agree = vi.spyOn(enterpriseApi.pm.project, 'workflowAgree').mockResolvedValue(undefined)
    const refuse = vi.spyOn(enterpriseApi.pm.project, 'workflowRefuse').mockResolvedValue(undefined)
    vi.spyOn(enterpriseApi.pm.project, 'workflowSync').mockResolvedValue({ ...project, processInstanceId: 'proc-2' })
    vi.spyOn(enterpriseApi.pm.project, 'workflowDetail').mockResolvedValue({ status: '1', progress: [] })

    await submitEnterpriseApplication(project.id)
    expect(start).toHaveBeenCalledWith(expect.objectContaining({
      projectId: project.id,
      formData: {},
      templateId: '2133823718183325696',
      bo: expect.objectContaining(narrative),
    }))
    expect(typeof vi.mocked(start).mock.calls[0]?.[0]?.templateId).toBe('string')

    vi.mocked(enterpriseApi.pm.project.details).mockResolvedValue(project)
    vi.mocked(enterpriseApi.pm.project.workflowSync).mockResolvedValue(project)
    await getEnterpriseApplication(project.id)
    await decideEnterpriseApplication(project.id, '同意', '同意立项')
    expect(agree).toHaveBeenCalledWith(expect.objectContaining({
      processInstanceId: 'proc-1',
      comments: '同意立项',
      bo: expect.objectContaining(narrative),
    }))
    await decideEnterpriseApplication(project.id, '退回', '请补充材料')
    expect(refuse).toHaveBeenCalledWith(expect.objectContaining({
      processInstanceId: 'proc-1',
      comments: '请补充材料',
      bo: expect.objectContaining(narrative),
    }))
  })

  it('保存草稿把立项正文写回项目更新接口', async () => {
    vi.spyOn(enterpriseApi.pm.project, 'details').mockResolvedValue({ ...project, processInstanceId: undefined, verifyStatusName: '草稿' })
    const update = vi.spyOn(enterpriseApi.pm.project, 'update').mockResolvedValue(project)
    const application = await saveEnterpriseApplicationDraft({
      contractId: 'HT-001',
      projectName: '项目甲',
      projectType: '水库工程',
      projectSubTypes: [],
      engineeringGrade: '',
      engineeringScale: '',
      constructionNature: '',
      stageName: '初步设计',
      leadId: '',
      planStart: '',
      planEnd: '',
      basis: '依据合同立项',
      workContent: '完成初步设计',
      resources: '水工与地质协同',
      technicalRequirements: '执行现行规范',
      timeRequirements: '按合同节点完成',
      safetyPoints: '进场前核对现场',
      otherMatters: '无',
      distributionIds: [],
      majorDecisionApplicable: null,
      majorDecisionReference: '',
      relatedMaterialIds: [],
    }, project.id)
    expect(update).toHaveBeenCalledWith(expect.objectContaining(narrative))
    expect(application.basis).toBe('依据合同立项')
    expect(application.safetyPoints).toBe('进场前核对现场')
  })

  it('流程状态按立项申请状态一一对应', () => {
    expect(applicationStatusOf({ verifyStatusName: '草稿' })).toBe('草稿')
    expect(applicationStatusOf({ processInstanceId: 'proc-1' }, { status: '1' })).toBe('待审批')
    expect(applicationStatusOf({}, { status: '5' })).toBe('退回')
    expect(applicationStatusOf({ projectCode: 'XM001' }, { status: '4' })).toBe('待建档')
  })
})
