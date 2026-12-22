import { beforeEach, describe, expect, it } from 'vitest'
import { createDatabase } from '../mocks/database'
import { standardFormDefinitions } from '@swhi/production-domain/standard-forms'
import { mockDatabase } from './production'
import { standardFormsService } from './standard-forms'
import { buildStandardFormPrintLayout } from '../utils/standard-form-layout'

const projectId = 'project-1'
const stageId = 'project-1-preliminary'

beforeEach(() => Object.assign(mockDatabase, createDatabase()))

describe('standard form drafts and print records', () => {
  it('keeps the PRD catalog at 21 forms and 204 semantic regions', () => {
    expect(standardFormDefinitions).toHaveLength(21)
    expect(standardFormDefinitions.reduce((total, form) => total + form.fields.length, 0)).toBe(204)
  })

  it('keeps every PRD semantic region in the printed layout or its supplemental section', () => {
    const totalFields = standardFormDefinitions.reduce((total, form) => {
      const layout = buildStandardFormPrintLayout(form, {})
      const placedFields = layout.tables.flatMap((table) => table.rows.flatMap((row) => row.flatMap((cell) => cell.entries))).length
      return total + placedFields + layout.supplementalFields.length
    }, 0)
    expect(totalFields).toBe(204)
  })

  it('places mapped values in the original form cells and prints the reason for non-applicability', () => {
    const form = standardFormDefinitions.find((item) => item.code === '017')!
    const layout = buildStandardFormPrintLayout(form, { 'FM017-01': '清源水库除险加固工程' }, { 'FM017-02': '本工程未发生顾客委托事项' })
    expect(layout.tables[0].rows[0][1].entries[0]).toMatchObject({ text: '清源水库除险加固工程', status: 'filled' })
    expect(layout.tables[0].rows[1][1].entries[0]).toMatchObject({ text: '不适用：本工程未发生顾客委托事项', status: 'not-applicable' })
  })

  it('prefills form 020 from the selected project, stage and registered materials', async () => {
    const draft = await standardFormsService.openDraft('020', projectId, stageId, 'person-chen')
    expect(draft.values).toMatchObject({ 'FM020-01': '清源水库除险加固工程', 'FM020-03': '初步设计' })
    expect(draft.repeatedRows.length).toBeGreaterThan(0)
    expect(draft.repeatedRows[0][1]).toBe('合同及委托范围摘要')

    const saved = standardFormsService.saveDraft(draft.id, 'person-chen', { ...draft.values, 'FM020-04': '收发-2026-01' }, draft.repeatedRows)
    expect((await standardFormsService.openDraft('020', projectId, stageId, 'person-chen')).id).toBe(draft.id)
    expect(saved.values['FM020-04']).toBe('收发-2026-01')
    expect(saved.values['FM020-01']).toBe('清源水库除险加固工程')
    expect(saved.values['FM020-03']).toBe('初步设计')
    expect(saved.repeatedRows).toEqual(draft.repeatedRows)
  })

  it('prefills known project and stage fields without inventing record numbers or signatures', async () => {
    const draft = await standardFormsService.openDraft('017', projectId, stageId, 'person-chen')
    expect(draft.values).toMatchObject({
      'FM017-01': '清源水库除险加固工程',
      'FM017-02': '清源水利工程管理中心',
    })
    expect(draft.values['FM017-06']).toBeUndefined()
  })

  it('prefills form 018 customer and project lead while leaving date and signature evidence empty', async () => {
    const draft = await standardFormsService.openDraft('018', projectId, stageId, 'person-chen')
    expect(draft.values).toMatchObject({
      'FM018-15': '陈文远',
      'FM018-16': '清源水利工程管理中心',
    })
    expect(draft.values['FM018-11']).toBeUndefined()

    const layout = buildStandardFormPrintLayout(standardFormDefinitions.find((item) => item.code === '018')!, {})
    const entries = layout.tables.flatMap((table) => table.rows.flatMap((row) => row.flatMap((cell) => cell.entries)))
    expect(entries.find((entry) => entry.id === 'FM018-11')).toMatchObject({ text: '', status: 'empty' })
    expect(layout.supplementalFields.find((entry) => entry.id === 'FM018-19')).toMatchObject({ text: '未签署', status: 'unsigned' })
  })

  it('requires a reason for non-applicability and preserves it over source-prefill', async () => {
    const draft = await standardFormsService.openDraft('017', projectId, stageId, 'person-chen')
    expect(() => standardFormsService.saveDraft(draft.id, 'person-chen', draft.values, draft.repeatedRows, { 'FM017-01': '' })).toThrow(/不适用区域必须填写原因/)

    const saved = standardFormsService.saveDraft(draft.id, 'person-chen', draft.values, draft.repeatedRows, { 'FM017-01': '本演示项目没有可用名称' })
    expect(saved.values['FM017-01']).toBeUndefined()
    expect((await standardFormsService.openDraft('017', projectId, stageId, 'person-chen')).notApplicableReasons).toEqual({ 'FM017-01': '本演示项目没有可用名称' })
  })

  it('keeps form 022 rule rows read-only and records a print preview without claiming a PDF file', async () => {
    const draft = await standardFormsService.openDraft('022', projectId, stageId, 'person-chen')
    expect(() => standardFormsService.saveDraft(draft.id, 'person-chen', {}, [])).toThrow(/只读保留原表分类/)
    const printEvent = standardFormsService.recordPrint(draft.id, 'person-chen')
    expect(printEvent).toMatchObject({ formCode: '022', format: '打印预览', actorId: 'person-chen' })
    expect(printEvent.filename).not.toMatch(/\.pdf$/)
  })

  it('uses one delivery batch for forms 023 and 025 while leaving unsupported signatures and dates blank', async () => {
    const batchId = 's8-delivery-batch-v2'
    const form023 = await standardFormsService.openDraft('023', projectId, stageId, 'person-chen', batchId)
    const form025 = await standardFormsService.openDraft('025', projectId, stageId, 'person-chen', batchId)

    expect(form023.values['FM023-03']).toContain('泄洪洞进口段结构复核成果')
    expect(form023.values['FM023-13']).toBeUndefined()
    expect(form025.values).toMatchObject({ 'FM025-01': '清源水利工程管理中心', 'FM025-02': 'DEMO-2026-001', 'FM025-03': '1' })
    expect(form025.values['FM025-06']).toBeUndefined()
    expect(form025.repeatedRows[0]).toEqual(['泄洪洞进口段结构复核成果', '1', '本', 'XSD-001'])

    const forged = standardFormsService.saveDraft(form025.id, 'person-chen', {
      ...form025.values,
      'FM025-01': '错误的收件单位',
      'FM025-02': '错误的工程编号',
    }, [['错误的产品', '99', '张', 'FAKE-001']])
    expect(forged.values['FM025-01']).toBe('清源水利工程管理中心')
    expect(forged.values['FM025-02']).toBe('DEMO-2026-001')
    expect(forged.repeatedRows).toEqual(form025.repeatedRows)
  })

  it('rejects an unknown form code and a project-stage mismatch', async () => {
    await expect(standardFormsService.openDraft('999', projectId, stageId, 'person-chen')).rejects.toThrow(/未找到对应的标准表单/)
    await expect(standardFormsService.openDraft('020', projectId, 'project-2-preliminary', 'person-chen')).rejects.toThrow(/项目或阶段不存在/)
    await expect(standardFormsService.openDraft('025', projectId, stageId, 'person-chen', 'missing-batch')).rejects.toThrow(/所选交付批次不存在/)
  })
})
