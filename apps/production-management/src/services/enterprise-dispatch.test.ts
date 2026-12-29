import { afterEach, describe, expect, it, vi } from 'vitest'
import { enterpriseApi } from '@/integration/enterprise-api'
import { assignTaskRoles, loadDispatchTasks } from './enterprise-dispatch'

const projectId = '1890123456789012351'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('任务派工企业接口', () => {
  it('只把设计子任务列入派工清单', async () => {
    vi.spyOn(enterpriseApi.pm.planNode, 'tree').mockResolvedValue([
      { id: '1', nodeName: '工作包', nodeType: '工作包' },
      { id: '2', parentId: '1', nodeName: '子任务', nodeType: '设计子任务' },
    ])
    await expect(loadDispatchTasks(projectId)).resolves.toEqual([
      { id: '2', parentId: '1', nodeName: '子任务', nodeType: '设计子任务', depth: 1 },
    ])
  })

  it('指定三名不同人员时调用派工接口', async () => {
    const assign = vi.spyOn(enterpriseApi.pm.planNode, 'taskAssignees').mockResolvedValue({} as never)
    await assignTaskRoles({
      taskNodeId: '1890123456789012352',
      designUserId: '11',
      checkUserId: '12',
      reviewUserId: '13',
    })
    expect(assign).toHaveBeenCalledWith({
      taskNodeId: '1890123456789012352',
      designUserId: '11',
      checkUserId: '12',
      reviewUserId: '13',
    })
  })

  it('同一人兼任三个岗位时拒绝提交', async () => {
    await expect(
      assignTaskRoles({
        taskNodeId: '1890123456789012352',
        designUserId: '11',
        checkUserId: '11',
        reviewUserId: '11',
      }),
    ).rejects.toThrow('设计人、校核人、审查人不能由同一人兼任。')
  })
})
