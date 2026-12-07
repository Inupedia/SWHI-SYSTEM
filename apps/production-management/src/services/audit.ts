import { mockDatabase } from './production'
import type { BusinessAuditEvent } from '../types/domain'

const now = () => new Date().toISOString()
const makeId = () => `permission-denial-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`

export function recordPermissionDenial(actorId: string, objectId: string, action: string) {
  const event: BusinessAuditEvent = {
    id: makeId(), actorId, module: '权限', objectId, action,
    detail: 'Mock 权限检查已拒绝；业务状态未改变；未记录文件正文或提交内容。', createdAt: now(),
  }
  mockDatabase.businessAuditEvents.unshift(event)
  return event
}
