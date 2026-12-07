import { deliveryService } from './delivery'
import { hoursService } from './hours'
import { mockDatabase, ServiceError } from './production'
import { getDownloadUrl } from './materials'

export interface MockPermissionProbeResult {
  operation: string
  actorId: string
  actorName: string
  result: '拒绝（Mock）' | '未拒绝' | '检查异常'
  unchanged: boolean
  detail: string
}

function requireAdmin(actorId: string) {
  const published = mockDatabase.systemConfigReleases.filter((item) => item.status === '已发布').sort((a, b) => b.version - a.version)[0]
  if (!published?.adminIds.includes(actorId)) throw new ServiceError('FORBIDDEN', '仅技术管理员可启动 TC039 Mock 权限拒绝演示。')
}

function runProbe(
  operation: string,
  actorId: string,
  invoke: () => unknown,
  unchanged: () => boolean,
): MockPermissionProbeResult {
  const actorName = mockDatabase.people.find((person) => person.id === actorId)?.name ?? actorId
  try {
    invoke()
    return { operation, actorId, actorName, result: '未拒绝', unchanged: unchanged(), detail: '演示操作没有被拒绝，请检查当前权限样例。' }
  } catch (cause) {
    const denied = cause instanceof ServiceError && cause.code === 'FORBIDDEN'
    return {
      operation, actorId, actorName, result: denied ? '拒绝（Mock）' : '检查异常', unchanged: unchanged(),
      detail: denied ? 'Service 返回 FORBIDDEN；业务数据保持不变。' : cause instanceof Error ? cause.message : '未知检查错误。',
    }
  }
}

export const securityDemoService = {
  runAuthorizationDenialDemo(actorId: string) {
    requireAdmin(actorId)

    const hourBatch = mockDatabase.actualHourBatches.find((item) => item.id === 's7-hour-batch-own')
    const deliveryBatch = mockDatabase.deliveryBatches.find((item) => item.id === 's8-delivery-batch-draft')
    const deliveryItem = deliveryBatch?.items[0]
    const materialDocument = mockDatabase.materialDocuments.find((item) => item.id === 'document-contract-summary')
    const materialVersion = materialDocument?.versions.find((item) => item.id === 'document-contract-summary-v2')
    if (!hourBatch || !deliveryBatch || !deliveryItem || !materialDocument || !materialVersion) {
      throw new ServiceError('CONFLICT', 'TC039 演示所需的工时、交付或材料样例不存在。')
    }

    const originalHourState = { status: hourBatch.status, totalHours: hourBatch.totalHours, approvalNote: hourBatch.approvalNote }
    const originalSignatures = deliveryItem.signatureEvidence.map((entry) => entry.file.id)
    const originalTodoCount = mockDatabase.todos.length

    const results = [
      runProbe('普通用户尝试审批他人工时批次', 'person-zhao',
        () => hoursService.approve(hourBatch.id, 'person-zhao', '通过', 'TC039 越权演示；不写入业务意见。'),
        () => hourBatch.status === originalHourState.status && hourBatch.totalHours === originalHourState.totalHours && hourBatch.approvalNote === originalHourState.approvalNote && mockDatabase.todos.length === originalTodoCount),
      runProbe('普通用户尝试下载无权材料', 'person-zhao',
        () => getDownloadUrl('material-contract-summary', materialDocument.id, materialVersion.id, 'person-zhao'),
        () => hourBatch.status === originalHourState.status && deliveryItem.signatureEvidence.length === originalSignatures.length),
      runProbe('技术管理员尝试代替任命人员签署', actorId,
        () => deliveryService.addSignature(deliveryBatch.id, deliveryItem.id, actorId, '设计主办', 'TC039 Mock（不会保存）'),
        () => deliveryItem.signatureEvidence.every((entry, index) => entry.file.id === originalSignatures[index])),
    ]

    return structuredClone(results)
  },
}
