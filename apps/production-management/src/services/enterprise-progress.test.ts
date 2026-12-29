import { afterEach, describe, expect, it, vi } from 'vitest'
import { enterpriseApi } from '@/integration/enterprise-api'
import {
  confirmTimeAdjustment,
  handleTimeAdjustment,
  loadProgressGantt,
  loadTimeAdjustments,
  submitTimeAdjustment,
} from './enterprise-progress'

const projectId = '1890123456789012351'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('进度与变更企业接口', () => {
  it('进度页读取策划甘特和时间调整分页', async () => {
    const gantt = vi.spyOn(enterpriseApi.pm.planNode, 'taskGantt').mockResolvedValue([])
    const page = vi.spyOn(enterpriseApi.pm.timeAdjustment, 'page').mockResolvedValue({ rows: [], total: 0, current: 1, size: 15 })
    await expect(loadProgressGantt(projectId)).resolves.toEqual([])
    await expect(loadTimeAdjustments(projectId)).resolves.toEqual({ rows: [], total: 0 })
    expect(gantt).toHaveBeenCalledWith({ pmProjectId: projectId })
    expect(page).toHaveBeenCalled()
  })

  it('提交、处理和确认时间调整时保持节点编号为字符串', async () => {
    const submit = vi.spyOn(enterpriseApi.pm.timeAdjustment, 'submit').mockResolvedValue({} as never)
    const handle = vi.spyOn(enterpriseApi.pm.timeAdjustment, 'handle').mockResolvedValue({} as never)
    const confirm = vi.spyOn(enterpriseApi.pm.timeAdjustment, 'confirm').mockResolvedValue({} as never)
    await submitTimeAdjustment({
      planNodeId: '1890123456789012352',
      reason: '现场条件变化',
      proposedEndDate: '2026-12-31',
    })
    await handleTimeAdjustment('1890123456789012353', '采纳')
    await confirmTimeAdjustment('1890123456789012353')
    expect(submit).toHaveBeenCalledWith({
      planNodeId: '1890123456789012352',
      reason: '现场条件变化',
      proposedEndDate: '2026-12-31',
    })
    expect(handle).toHaveBeenCalledWith({ id: '1890123456789012353', action: '采纳' })
    expect(confirm).toHaveBeenCalledWith({ id: '1890123456789012353' })
  })
})
