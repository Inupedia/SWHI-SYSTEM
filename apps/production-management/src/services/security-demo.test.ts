import { beforeEach, describe, expect, it } from 'vitest'
import { createDatabase } from '../mocks/database'
import { mockDatabase } from './production'
import { securityDemoService } from './security-demo'

beforeEach(() => Object.assign(mockDatabase, createDatabase()))

describe('TC039 Mock authorization denial demo', () => {
  it('denies approval, material download and administrator signing without changing business state, then records redacted audit events', () => {
    const hourBatch = mockDatabase.actualHourBatches.find((item) => item.id === 's7-hour-batch-own')!
    const deliveryItem = mockDatabase.deliveryBatches.find((item) => item.id === 's8-delivery-batch-draft')!.items[0]
    const before = {
      hourStatus: hourBatch.status,
      hourTotal: hourBatch.totalHours,
      hourNote: hourBatch.approvalNote,
      todoCount: mockDatabase.todos.length,
      signatureIds: deliveryItem.signatureEvidence.map((entry) => entry.file.id),
    }

    const results = securityDemoService.runAuthorizationDenialDemo('person-tech')

    expect(results.map((result) => result.operation)).toEqual([
      '普通用户尝试审批他人工时批次', '普通用户尝试下载无权材料', '技术管理员尝试代替任命人员签署',
    ])
    expect(results.every((result) => result.result === '拒绝（Mock）' && result.unchanged)).toBe(true)
    expect(hourBatch).toMatchObject({ status: before.hourStatus, totalHours: before.hourTotal, approvalNote: before.hourNote })
    expect(mockDatabase.todos).toHaveLength(before.todoCount)
    expect(deliveryItem.signatureEvidence.map((entry) => entry.file.id)).toEqual(before.signatureIds)

    const deniedEvents = mockDatabase.businessAuditEvents.filter((event) => event.module === '权限')
    expect(deniedEvents).toHaveLength(3)
    expect(deniedEvents.map((event) => event.action)).toEqual(expect.arrayContaining([
      '拒绝越权处理工时审批', '拒绝无权下载来源材料', '拒绝无任命代签',
    ]))
    expect(deniedEvents.every((event) => event.detail.includes('业务状态未改变'))).toBe(true)
    expect(deniedEvents.map((event) => event.detail).join(' ')).not.toMatch(/\.pdf|TC039 Mock|不写入业务意见/)
  })

  it('does not let an ordinary demo identity launch the privileged audit exercise', () => {
    expect(() => securityDemoService.runAuthorizationDenialDemo('person-zhao')).toThrow(/仅技术管理员/)
    expect(mockDatabase.businessAuditEvents.filter((event) => event.module === '权限')).toHaveLength(0)
  })
})
