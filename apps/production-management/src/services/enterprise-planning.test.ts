import { afterEach, describe, expect, it, vi } from 'vitest'
import { enterpriseApi } from '@/integration/enterprise-api'
import {
  addPlanNode,
  flattenPlanTree,
  isPlanGroup,
  isPlanPackage,
  isPlanTask,
  loadPlanNodeDetail,
  loadPlanTree,
  savePlanPackage,
} from './enterprise-planning'

const projectId = '1890123456789012351'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('项目策划企业接口', () => {
  it('把扁平策划树按父节点展开', () => {
    expect(
      flattenPlanTree([
        { id: '2', parentId: '1', nodeName: '子节点' },
        { id: '1', nodeName: '根节点' },
      ]),
    ).toEqual([
      { id: '1', nodeName: '根节点', depth: 0 },
      { id: '2', parentId: '1', nodeName: '子节点', depth: 1 },
    ])
  })

  it('按项目编号拉取策划树', async () => {
    const tree = vi.spyOn(enterpriseApi.pm.planNode, 'tree').mockResolvedValue([])
    await expect(loadPlanTree(projectId)).resolves.toEqual([])
    expect(tree).toHaveBeenCalledWith({ pmProjectId: projectId })
  })

  it('新增分组节点走策划节点新增接口', async () => {
    const add = vi.spyOn(enterpriseApi.pm.planNode, 'add').mockResolvedValue({} as never)
    await addPlanNode({ pmProjectId: projectId, nodeName: '初步设计策划', nodeUsage: 'SUMMARY' })
    expect(add).toHaveBeenCalledWith({
      pmProjectId: projectId,
      nodeName: '初步设计策划',
      nodeUsage: 'SUMMARY',
    })
  })

  it('保存工作包走工作包接口，不走分组新增', async () => {
    const save = vi.spyOn(enterpriseApi.pm.planNode, 'package').mockResolvedValue({} as never)
    const add = vi.spyOn(enterpriseApi.pm.planNode, 'add')
    await savePlanPackage({
      pmProjectId: projectId,
      parentId: '11',
      nodeName: '水工工作包',
      specialtyValues: 'SG',
      taskType: '设计',
    })
    expect(save).toHaveBeenCalledWith({
      pmProjectId: projectId,
      parentId: '11',
      nodeName: '水工工作包',
      specialtyValues: 'SG',
      taskType: '设计',
    })
    expect(add).not.toHaveBeenCalled()
  })

  it('按节点编号拉取详情，不走分页列表', async () => {
    const details = vi.spyOn(enterpriseApi.pm.planNode, 'details').mockResolvedValue({ id: '11', nodeName: '水工工作包' })
    const page = vi.spyOn(enterpriseApi.pm.planNode, 'page')
    await expect(loadPlanNodeDetail('11')).resolves.toEqual({ id: '11', nodeName: '水工工作包' })
    expect(details).toHaveBeenCalledWith({
      conditions: [{ field: 'id', operator: 'eq', value: '11' }],
    })
    expect(page).not.toHaveBeenCalled()
  })

  it('按节点类型区分分组、工作包和设计子任务', () => {
    expect(isPlanGroup({ nodeUsage: 'SUMMARY' })).toBe(true)
    expect(isPlanPackage({ nodeType: '工作包', specialtyValues: 'SG' })).toBe(true)
    expect(isPlanTask({ nodeType: '设计子任务' })).toBe(true)
    expect(isPlanPackage({ nodeType: '设计子任务', specialtyValues: 'SG' })).toBe(false)
  })
})
