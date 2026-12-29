import { afterEach, describe, expect, it, vi } from 'vitest'
import { enterpriseApi } from '@/integration/enterprise-api'
import {
  archiveVersions,
  deliverVersions,
  loadDeliverableBatchDetails,
  loadPendingDeliverables,
  printDeliverableVersion,
  submitDeliverableVersion,
} from './enterprise-deliverable'

const projectId = '1890123456789012351'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('成果交付企业接口', () => {
  it('按项目编号拉取待处理成果', async () => {
    const pending = vi.spyOn(enterpriseApi.pm.deliverable, 'pending').mockResolvedValue({ rows: [], total: 0, current: 1, size: 15 })
    await expect(loadPendingDeliverables(projectId)).resolves.toEqual({ rows: [], total: 0 })
    expect(pending).toHaveBeenCalled()
  })

  it('提交、交付、归档、打印和批次明细保持编号为字符串', async () => {
    const version = vi.spyOn(enterpriseApi.pm.deliverable, 'version').mockResolvedValue({} as never)
    const deliver = vi.spyOn(enterpriseApi.pm.deliverable, 'deliver').mockResolvedValue([])
    const archive = vi.spyOn(enterpriseApi.pm.deliverable, 'archiveAction').mockResolvedValue([])
    const print = vi.spyOn(enterpriseApi.pm.deliverable, 'print').mockResolvedValue({} as never)
    const batch = vi.spyOn(enterpriseApi.pm.deliverable, 'batchDetails').mockResolvedValue([])
    await submitDeliverableVersion({
      pmProjectId: projectId,
      planNodeId: '1890123456789012352',
      specialtyValue: 'SG',
      deliverableName: '施工图',
      ossId: '1890123456789012353',
    })
    await deliverVersions(projectId, ['1890123456789012354'])
    await archiveVersions(projectId, ['1890123456789012354'])
    await printDeliverableVersion({ id: '1890123456789012355', versionId: '1890123456789012354', pmProjectId: projectId })
    await loadDeliverableBatchDetails(projectId)
    expect(version).toHaveBeenCalledWith({
      pmProjectId: projectId,
      planNodeId: '1890123456789012352',
      specialtyValue: 'SG',
      deliverableName: '施工图',
      ossId: '1890123456789012353',
    })
    expect(deliver).toHaveBeenCalledWith({ pmProjectId: projectId, versionIds: ['1890123456789012354'] })
    expect(archive).toHaveBeenCalledWith({ pmProjectId: projectId, versionIds: ['1890123456789012354'] })
    expect(print).toHaveBeenCalledWith({
      id: '1890123456789012355',
      versionId: '1890123456789012354',
      pmProjectId: projectId,
    })
    expect(batch).toHaveBeenCalledWith({ pmProjectId: projectId })
  })
})
