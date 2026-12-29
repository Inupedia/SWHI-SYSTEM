import { afterEach, describe, expect, it, vi } from 'vitest'
import { enterpriseApi } from '@/integration/enterprise-api'
import {
  addSurveyRecord,
  loadSurveyPackages,
  notifySurveyAgain,
  saveSurveyAssignees,
} from './enterprise-survey'

const projectId = '1890123456789012351'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('现场踏勘企业接口', () => {
  it('只把踏勘工作包列入现场服务', async () => {
    vi.spyOn(enterpriseApi.pm.planNode, 'tree').mockResolvedValue([
      { id: '1', nodeName: '设计包', nodeType: '工作包' },
      { id: '2', nodeName: '踏勘包', nodeType: '踏勘工作包', specialtyValues: 'SG' },
    ])
    await expect(loadSurveyPackages(projectId)).resolves.toEqual([
      { id: '2', nodeName: '踏勘包', nodeType: '踏勘工作包', specialtyValues: 'SG', depth: 0 },
    ])
  })

  it('保存踏勘人员时把人员编号按字符串提交', async () => {
    const save = vi.spyOn(enterpriseApi.pm.surveyAssignee, 'save').mockResolvedValue([])
    await saveSurveyAssignees({
      planNodeId: '1890123456789012352',
      specialtyValue: 'SG',
      userIds: ['28'],
    })
    expect(save).toHaveBeenCalledWith({
      planNodeId: '1890123456789012352',
      specialtyValue: 'SG',
      userIds: ['28'],
    })
  })

  it('再次通知和新增踏勘记录走对应企业接口', async () => {
    const notify = vi.spyOn(enterpriseApi.pm.surveyAssignee, 'notify').mockResolvedValue(undefined as never)
    const add = vi.spyOn(enterpriseApi.pm.surveyRecord, 'add').mockResolvedValue({} as never)
    await notifySurveyAgain('1890123456789012352', 'SG')
    await addSurveyRecord({
      planNodeId: '1890123456789012352',
      specialtyValue: 'SG',
      location: '坝址',
      content: '复核地形',
      ossId: '1890123456789012353',
    })
    expect(notify).toHaveBeenCalledWith({ planNodeId: '1890123456789012352', specialtyValue: 'SG' })
    expect(add).toHaveBeenCalledWith({
      planNodeId: '1890123456789012352',
      specialtyValue: 'SG',
      location: '坝址',
      content: '复核地形',
      ossId: '1890123456789012353',
    })
  })
})
