import { afterEach, describe, expect, it, vi } from 'vitest'
import { enterpriseApi } from '@/integration/enterprise-api'
import {
  loadCurrentTeam,
  loadSpecialtyOptions,
  saveProjectTeam,
  saveRoleCandidate,
} from './enterprise-team'

const projectId = '1890123456789012351'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('项目团队企业接口', () => {
  it('专业字典只保留带编号的专业', async () => {
    vi.spyOn(enterpriseApi.pm.specialty, 'list').mockResolvedValue([
      { dictValue: 'SG', dictLabel: '水工' },
      { dictLabel: '无编号' },
    ])
    await expect(loadSpecialtyOptions()).resolves.toEqual([{ value: 'SG', label: '水工' }])
  })

  it('按项目编号拉取当前团队，空结果按空名单处理', async () => {
    const current = vi.spyOn(enterpriseApi.pm.projectSpecialty, 'current').mockResolvedValue(undefined as never)
    await expect(loadCurrentTeam(projectId)).resolves.toEqual({ pmProjectId: projectId, specialties: [] })
    expect(current).toHaveBeenCalledWith({ pmProjectId: projectId })
  })

  it('保存完整专业名单时保持编号为字符串', async () => {
    const save = vi.spyOn(enterpriseApi.pm.projectSpecialty, 'save').mockResolvedValue({} as never)
    await saveProjectTeam(projectId, [{ specialtyValue: 'SG', leadUserId: '28' }])
    expect(save).toHaveBeenCalledWith({
      pmProjectId: projectId,
      items: [{ specialtyValue: 'SG', leadUserId: '28' }],
    })
  })

  it('岗位候选人只接受设计、校核、审查', async () => {
    const save = vi.spyOn(enterpriseApi.pm.projectRoleCandidate, 'save').mockResolvedValue({} as never)
    await expect(
      saveRoleCandidate({
        pmProjectId: projectId,
        specialtyValue: 'SG',
        roleType: '设总',
        userId: '28',
      }),
    ).rejects.toThrow('岗位只能是设计、校核或审查。')
    await saveRoleCandidate({
      pmProjectId: projectId,
      specialtyValue: 'SG',
      roleType: '校核',
      userId: '28',
    })
    expect(save).toHaveBeenCalledWith({
      pmProjectId: projectId,
      specialtyValue: 'SG',
      roleType: '校核',
      userId: '28',
    })
  })
})
