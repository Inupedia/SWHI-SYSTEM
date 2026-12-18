import { describe, expect, it } from 'vitest'
import type { PmProjectVo } from '@swhi/api-client/legacy/enterprise-pm'
import {
  applicationProjectFacts,
  clearApplicationProjectFields,
  fillApplicationDraft,
  projectCatalogChoices,
} from './application-project'
import type { ApplicationDraftInput } from './applications'

const draft: ApplicationDraftInput = {
  contractId: 'contract-1',
  projectName: '',
  projectType: '',
  projectSubTypes: [],
  engineeringGrade: '',
  engineeringScale: '',
  constructionNature: '',
  stageName: '',
  leadId: '',
  planStart: '',
  planEnd: '',
  basis: '已写的立项依据',
  workContent: '',
  resources: '',
  technicalRequirements: '',
  timeRequirements: '',
  safetyPoints: '',
  otherMatters: '',
  distributionIds: [],
  majorDecisionApplicable: null,
  majorDecisionReference: '',
  relatedMaterialIds: ['material-1'],
}

describe('立项申请从项目目录回填', () => {
  it('下拉只保留有名称的项目，并按名称排序', () => {
    const projects = [
      { id: '2', projectName: '乙项目' },
      { id: '1', projectName: '甲项目' },
      { id: '3', projectName: '   ' },
    ] as PmProjectVo[]
    expect(projectCatalogChoices(projects)).toEqual([
      { id: '1', name: '甲项目' },
      { id: '2', name: '乙项目' },
    ])
  })

  it('只回填项目上已有的信息，并保留合同引用和已写内容', () => {
    const project = {
      id: '99',
      projectName: '钱塘江防洪',
      engineeringName: '钱塘江工程',
      engineeringTypeName: '河道整治与山洪沟治理',
      constructionStage: '初步设计',
      chiefUserId: 'user-9',
      chiefUserName: '林工',
      plannedStartDate: '2026-03-01 00:00:00',
      contractNo: 'HT-9',
    } as PmProjectVo
    const filled = fillApplicationDraft(draft, project, [{ id: 'person-lin', name: '林工' }])
    expect(filled.contractId).toBe('contract-1')
    expect(filled.basis).toBe('已写的立项依据')
    expect(filled.relatedMaterialIds).toEqual(['material-1'])
    expect(filled.projectName).toBe('钱塘江防洪')
    expect(filled.projectType).toBe('河道整治与山洪沟治理')
    expect(filled.stageName).toBe('初步设计')
    expect(filled.leadId).toBe('person-lin')
    expect(filled.planStart).toBe('2026-03-01')
    expect(filled.planEnd).toBe('')
    expect(filled.engineeringGrade).toBe('')
    expect(filled.constructionNature).toBe('')
    expect(applicationProjectFacts(project)).toMatchObject({
      engineeringName: '钱塘江工程',
      contractNo: 'HT-9',
      contractAmount: '',
      location: '',
    })
  })

  it('取消项目选择时清掉回填字段，不改合同引用', () => {
    const cleared = clearApplicationProjectFields({ ...draft, projectName: '钱塘江防洪', stageName: '初步设计' })
    expect(cleared.projectName).toBe('')
    expect(cleared.stageName).toBe('')
    expect(cleared.contractId).toBe('contract-1')
  })
})
