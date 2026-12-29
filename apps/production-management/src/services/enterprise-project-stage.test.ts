import { afterEach, describe, expect, it, vi } from 'vitest'
import { enterpriseApi } from '@/integration/enterprise-api'
import type { Stage } from '@/types/domain'
import {
  addEnterpriseProjectStage,
  hostedCurrentStageId,
  loadEnterpriseProjectStages,
  mapEnterpriseProjectStages,
} from './enterprise-project-stage'

const projectId = '1890123456789012351'
const fallback: Stage = {
  id: hostedCurrentStageId(projectId),
  projectId,
  name: '初步设计',
  status: '进行中',
  start: '2026-03-01',
  end: '2026-12-01',
  approvedHours: 0,
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('项目建设阶段企业接口', () => {
  it('按项目编号查询并追加建设阶段，编号保持字符串', async () => {
    const list = vi.spyOn(enterpriseApi.pm.projectStage, 'list').mockResolvedValue([])
    const add = vi.spyOn(enterpriseApi.pm.projectStage, 'add').mockResolvedValue({} as never)
    await expect(loadEnterpriseProjectStages(projectId)).resolves.toEqual([])
    await addEnterpriseProjectStage({ pmProjectId: projectId, stageName: '施工图设计' })
    expect(list).toHaveBeenCalledWith({ pmProjectId: projectId })
    expect(add).toHaveBeenCalledWith({ pmProjectId: projectId, stageName: '施工图设计' })
  })

  it('把当前建设阶段映射到宿主入口编号，其余阶段保留真实编号', () => {
    const mapped = mapEnterpriseProjectStages(projectId, [
      { id: '1890123456789012361', stageName: '可行性研究', sortNo: 1 },
      { id: '1890123456789012362', stageName: '初步设计', sortNo: 2 },
    ], fallback, '初步设计')
    expect(mapped.currentStageId).toBe(hostedCurrentStageId(projectId))
    expect(mapped.stages.map((stage) => [stage.id, stage.name, stage.status])).toEqual([
      ['1890123456789012361', '可行性研究', '未开始'],
      [hostedCurrentStageId(projectId), '初步设计', '进行中'],
    ])
  })
})
