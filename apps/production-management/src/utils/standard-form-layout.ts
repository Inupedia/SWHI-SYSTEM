import type {
  StandardFormDefinition,
  StandardFormFieldDefinition,
} from '@swhi/production-domain/standard-forms'

export interface StandardFormPrintEntry {
  id: string
  label: string
  text: string
  showLabel: boolean
  status: 'filled' | 'not-applicable' | 'unsigned' | 'empty'
}

export interface StandardFormPrintCell {
  source: string
  entries: StandardFormPrintEntry[]
}

export interface StandardFormPrintTable {
  sourceElement: number
  rows: StandardFormPrintCell[][]
}

export interface StandardFormPrintLayout {
  tables: StandardFormPrintTable[]
  supplementalFields: StandardFormPrintEntry[]
}

const fieldAnchors: Record<string, string[]> = {
  'FM018-01': ['一、依据'],
  'FM018-02': ['二、工作内容'],
  'FM018-03': ['三、资源与分工'],
  'FM018-04': ['四、技术要求'],
  'FM018-05': ['五、时间要求'],
  'FM018-06': ['安全工作要点'],
  'FM018-07': ['其它事项'],
  'FM018-08': ['发放范围'],
  'FM018-18': ['生技部及市场部分管主任/专职'],
  'FM018-19': ['分管高管审查编制签署'],
  'FM019-01': ['拟定的设计方案'],
  'FM019-02': ['公司级评审的产品范围'],
  'FM019-03': ['环境因素及职业健康安全风险评价'],
  'FM019-04': ['签到'],
  'FM019-06': ['分管高管审查编制签署'],
  'FM021-01': ['工程名称'],
  'FM021-02': ['设计阶段'],
  'FM021-04': ['资料需求/提供内容及附件'],
  'FM021-05': ['签名', '年   月   日'],
  'FM026-02': ['资质是否符合有关管理规定'],
  'FM026-03': ['质量管理体系的保证能力'],
  'FM026-04': ['技术力量、装备'],
  'FM026-07': ['售后服务'],
  'FM026-08': ['其它方面'],
  'FM026-09': ['初步评价结论'],
  'FM026-10': ['重新评价'],
  'FM027-06': ['部门负责人'],
  'FM027-07': ['填表人'],
  'FM028-09': ['服务采购内容与情况说明'],
  'FM028-12': ['经营性服务采购项目'],
  'FM028-13': ['是否有业主单位同意外包书面约定'],
  'FM028-14': ['项目名称'],
  'FM029-01': ['外委项目名称'],
  'FM029-03': ['可选供方'],
  'FM029-04': ['资质或履约能力是否满足要求'],
  'FM029-05': ['报价（万元）'],
  'FM029-07': ['综合意见及情况说明'],
  'FM029-08': ['参加评审人员（签字）'],
  'FM029-09': ['推荐外委单位'],
  'FM029-10': ['归口管理部门意见'],
  'FM029-11': ['领导意见'],
  'FM030-01': ['文件和资料名称'],
  'FM030-02': ['文件和资料提供单位'],
  'FM030-03': ['验证内容及发现问题情况'],
  'FM030-05': ['不合格建议处理方式'],
  'FM030-07': ['验证负责人签名'],
  'FM053-05': ['Rn'],
  'FM053-07': ['修改内容及附图'],
  'FM053-08': ['设代处（部）（盖章）'],
  'FM054-03': ['申请变更的原因'],
  'FM054-04': ['设计变更初步方案'],
  'FM054-05': ['申请人（签名）'],
  'FM054-06': ['生技部意见'],
  'FM055-03': ['变更性质'],
  'FM055-05': ['变更内容及附图'],
  'FM055-06': ['设代组（处）（盖章）'],
  'FM056-01': ['单位）：现将本工程'],
  'FM056-02': ['问题向贵单位说明如下'],
  'FM056-03': ['设代处（部）（章）'],
  'FM057-03': ['工作日志正文'],
  'FM057-04': ['设代处（部）长签字'],
  'FM057-05': ['记录人'],
  'FM059-04': ['不合格品识别人'],
  'FM059-05': ['产生部门'],
  'FM059-06': ['参加评审人员'],
  'FM059-07': ['不合格事实及原因'],
  'FM059-08': ['评审和处置意见'],
  'FM059-09': ['处置结果检查验证'],
  'FM060-03': ['不合格事实、质量问题描述'],
  'FM060-04': ['纠正措施计划'],
  'FM060-06': ['纠正措施责任部门'],
  'FM060-07': ['生技部审查人'],
  'FM060-08': ['纠正措施执行情况记录'],
  'FM060-09': ['纠正措施实施效果验证'],
}

const normalize = (value: string) => value.replace(/[\s\p{P}\p{S}□]+/gu, '').toLocaleLowerCase()

function isSignatureField(field: StandardFormFieldDefinition) {
  return /签署|签名|签字|签发|盖章/.test(field.label)
}

function printEntry(field: StandardFormFieldDefinition, value: string | undefined, notApplicableReason: string | undefined, showLabel: boolean): StandardFormPrintEntry {
  if (notApplicableReason !== undefined) {
    return { id: field.id, label: field.label, text: `不适用：${notApplicableReason}`, showLabel, status: 'not-applicable' }
  }
  if (value?.trim()) return { id: field.id, label: field.label, text: value, showLabel, status: 'filled' }
  if (isSignatureField(field)) return { id: field.id, label: field.label, text: '未签署', showLabel, status: 'unsigned' }
  return { id: field.id, label: field.label, text: '', showLabel, status: 'empty' }
}

function findAnchor(
  field: StandardFormFieldDefinition,
  tables: StandardFormDefinition['tables'],
) {
  const candidates: Array<{ tableIndex: number; rowIndex: number; cellIndex: number; score: number }> = []
  const aliases = [field.label, ...(fieldAnchors[field.id] ?? [])].map(normalize).filter((item) => item.length > 1)
  tables.forEach((table, tableIndex) => table.rows.forEach((row, rowIndex) => row.forEach((source, cellIndex) => {
    const normalizedSource = normalize(source)
    if (!normalizedSource) return
    aliases.forEach((alias) => {
      const manualAlias = (fieldAnchors[field.id] ?? []).some((item) => normalize(item) === alias)
      if (normalizedSource.length > 140 && !manualAlias) return
      if (!normalizedSource.includes(alias)) return
      const score = normalizedSource === alias ? 100 : normalizedSource.startsWith(alias) ? 88 : 72 - Math.min(normalizedSource.length / 100, 20)
      candidates.push({ tableIndex, rowIndex, cellIndex, score })
    })
  })))
  return candidates.sort((a, b) => b.score - a.score || a.tableIndex - b.tableIndex || a.rowIndex - b.rowIndex || a.cellIndex - b.cellIndex)[0]
}

export function buildStandardFormPrintLayout(
  definition: StandardFormDefinition,
  values: Record<string, string>,
  notApplicableReasons: Record<string, string> = {},
): StandardFormPrintLayout {
  const tables: StandardFormPrintTable[] = definition.tables.map((table) => ({
    sourceElement: table.sourceElement,
    rows: table.rows.map((row) => row.map((source) => ({ source, entries: [] }))),
  }))
  const anchors = new Map<string, { tableIndex: number; rowIndex: number; cellIndex: number }>()

  definition.fields.forEach((field) => {
    const anchor = findAnchor(field, definition.tables)
    if (anchor) anchors.set(field.id, anchor)
  })

  const anchorCountByRow = new Map<string, number>()
  anchors.forEach(({ tableIndex, rowIndex }) => {
    const key = `${tableIndex}:${rowIndex}`
    anchorCountByRow.set(key, (anchorCountByRow.get(key) ?? 0) + 1)
  })

  const occupiedTargets = new Set<string>()
  const supplementalFields: StandardFormPrintEntry[] = []
  definition.fields.forEach((field) => {
    const anchor = anchors.get(field.id)
    if (!anchor) {
      supplementalFields.push(printEntry(field, values[field.id], notApplicableReasons[field.id], true))
      return
    }

    const rowKey = `${anchor.tableIndex}:${anchor.rowIndex}`
    const row = tables[anchor.tableIndex]?.rows[anchor.rowIndex] ?? []
    const nextEmptyColumn = row.findIndex((cell, index) => index > anchor.cellIndex && !cell.source.trim() && !occupiedTargets.has(`${anchor.tableIndex}:${anchor.rowIndex}:${index}`))
    const target = { ...anchor }
    let showLabel = true
    if (nextEmptyColumn >= 0) {
      target.cellIndex = nextEmptyColumn
      showLabel = false
    } else if ((anchorCountByRow.get(rowKey) ?? 0) >= 2) {
      const nextDataRow = tables[anchor.tableIndex]?.rows.slice(anchor.rowIndex + 1).findIndex((candidateRow, offset) =>
        candidateRow.length > anchor.cellIndex && candidateRow.every((cell) => !cell.source.trim()) &&
        !occupiedTargets.has(`${anchor.tableIndex}:${anchor.rowIndex + 1 + offset}:${anchor.cellIndex}`),
      ) ?? -1
      if (nextDataRow >= 0) {
        target.rowIndex = anchor.rowIndex + 1 + nextDataRow
        showLabel = false
      }
    }

    const targetKey = `${target.tableIndex}:${target.rowIndex}:${target.cellIndex}`
    occupiedTargets.add(targetKey)
    const cell = tables[target.tableIndex]?.rows[target.rowIndex]?.[target.cellIndex]
    if (!cell) {
      supplementalFields.push(printEntry(field, values[field.id], notApplicableReasons[field.id], true))
      return
    }
    cell.entries.push(printEntry(field, values[field.id], notApplicableReasons[field.id], showLabel))
  })

  return {
    tables,
    supplementalFields: supplementalFields.sort((a, b) => a.id.localeCompare(b.id)),
  }
}
