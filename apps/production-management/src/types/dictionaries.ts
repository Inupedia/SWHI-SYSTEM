/**
 * V1.2 business dictionaries for Production Management.
 * Codes are business dictionary recommendations, not statutory standard codes.
 */

export interface EngineeringTypeOption {
  code: string
  label: string
  /** Whether engineering grade/scale is typically not applicable (e.g. planning/consulting). */
  gradeScaleOptional?: boolean
}

export const ENGINEERING_TYPES: readonly EngineeringTypeOption[] = [
  { code: '01', label: '水库工程' },
  { code: '02', label: '水利枢纽' },
  { code: '03', label: '水电站' },
  { code: '04', label: '水闸' },
  { code: '05', label: '泵站' },
  { code: '06', label: '堤防' },
  { code: '07', label: '河道整治与山洪沟治理' },
  { code: '08', label: '灌区' },
  { code: '09', label: '引调水' },
  { code: '10', label: '供水' },
  { code: '11', label: '蓄滞洪区与防洪' },
  { code: '12', label: '水土保持', gradeScaleOptional: true },
  { code: '13', label: '水生态修复与水系连通', gradeScaleOptional: true },
  { code: '14', label: '水文基础设施', gradeScaleOptional: true },
  { code: '15', label: '水利信息化与数字孪生', gradeScaleOptional: true },
  { code: '16', label: '征地移民专项', gradeScaleOptional: true },
  { code: '17', label: '其他涉水工程', gradeScaleOptional: true },
  { code: '18', label: '水利规划与专题咨询', gradeScaleOptional: true },
  { code: '90', label: '多类型组合' },
] as const

export const ENGINEERING_SUB_TYPES = ENGINEERING_TYPES.filter((item) => item.code !== '90')

export const ENGINEERING_GRADES = [
  'Ⅰ等',
  'Ⅱ等',
  'Ⅲ等',
  'Ⅳ等',
  'Ⅴ等',
  '不适用',
  '待确定',
] as const

export const ENGINEERING_SCALES = [
  '大(1)型',
  '大(2)型',
  '中型',
  '小(1)型',
  '小(2)型',
] as const

const PLACEHOLDER_ENGINEERING_SCALES = new Set(['不适用', '待确定'])

export function isPlaceholderEngineeringScale(value: string | null | undefined) {
  return PLACEHOLDER_ENGINEERING_SCALES.has((value ?? '').trim())
}

export function keepEnterpriseScaleDictOption(value: string, label: string) {
  return !isPlaceholderEngineeringScale(value) && !isPlaceholderEngineeringScale(label)
}

export const CONSTRUCTION_NATURES = [
  '新建',
  '改建',
  '扩建',
  '除险加固',
  '其他',
] as const

export const CONSTRUCTION_STAGES = [
  '规划',
  '项目建议书',
  '可行性研究',
  '初步设计',
  '招标设计',
  '施工图设计',
  '专题研究',
] as const

export const MATERIAL_ROOT_CATEGORIES = ['商务', '设计'] as const
export type MaterialRootCategory = (typeof MATERIAL_ROOT_CATEGORIES)[number]

export const MATERIAL_BUSINESS_USAGES = [
  '基础资料',
  '合同与委托文件',
  '勘测记录',
  '图纸',
  '计算书',
  '会议审查材料',
  '批复与依据',
  '其他',
] as const

export const MATERIAL_FILE_FORMATS = [
  '文档',
  '图形',
  '影像',
  '模型',
  '表格数据',
  '其他',
] as const

export const WORK_PACKAGE_TASK_TYPES = ['踏勘', '设计', '收资', '提资', '成果'] as const
export type WorkPackageTaskType = (typeof WORK_PACKAGE_TASK_TYPES)[number]

export const MEETING_TYPES = [
  '院内审会',
  '项目例会',
  '技术审查',
  '经济评审',
  '上级审查',
] as const
export type MeetingType = (typeof MEETING_TYPES)[number]

export function isGradeScaleOptionalType(typeLabel: string): boolean {
  return ENGINEERING_TYPES.some((item) => item.label === typeLabel && item.gradeScaleOptional)
}

export function inferMaterialRootCategory(materialType: string): MaterialRootCategory {
  if (['中标通知', '合同文件', '委托文件'].includes(materialType)) return '商务'
  return '设计'
}

export function inferMaterialBusinessUsage(materialType: string): string {
  switch (materialType) {
    case '合同文件':
    case '中标通知':
    case '委托文件':
      return '合同与委托文件'
    case '批复文件':
      return '批复与依据'
    case '基础资料':
      return '基础资料'
    default:
      return '其他'
  }
}

export function inferMaterialFileFormat(filename?: string): string {
  const lower = (filename ?? '').toLowerCase()
  if (/\.(dwg|dxf|svg|ai|cdr)$/.test(lower)) return '图形'
  if (/\.(png|jpg|jpeg|webp|tif|tiff|mp4|mov)$/.test(lower)) return '影像'
  if (/\.(rvt|ifc|glb|gltf|obj|fbx|skp|3dm)$/.test(lower)) return '模型'
  if (/\.(xls|xlsx|csv)$/.test(lower)) return '表格数据'
  if (/\.(pdf|doc|docx|txt|md|ppt|pptx)$/.test(lower)) return '文档'
  return '文档'
}
