import type { MaterialDirectoryEntry, MaterialDraftInput } from '@/services/materials'
import type { MaterialRight, MaterialType } from '@/types/domain'

export const materialTypes: MaterialType[] = ['中标通知', '合同文件', '委托文件', '批复文件', '基础资料', '其他']
export const materialRights: MaterialRight[] = ['查看', '下载', '上传版本']
export const fileAccept = '.pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx'
export const noMaterials: MaterialDirectoryEntry[] = []

export interface MaterialPreviewState {
  url: string
  mediaType: string
  filename: string
  actorId: string
  materialId: string
}

export function initialDraft(projectId: string, stageId: string, actorId: string): MaterialDraftInput {
  const today = new Date().toISOString().slice(0, 10)
  return {
    projectId,
    stageId,
    materialNo: '',
    name: '',
    type: '基础资料',
    disciplineId: null,
    receivedDate: today,
    direction: '接收',
    transferMethod: '电子文件',
    sender: '',
    receiver: '',
    providerUnit: '',
    providerDate: today,
    ownerId: actorId,
    accessMode: '指定人员',
    note: '',
  }
}

export function readable(
  entry: MaterialDirectoryEntry,
): entry is Extract<MaterialDirectoryEntry, { restricted: false }> {
  return !entry.restricted
}

export function formatSize(size: number) {
  return size >= 1024 * 1024
    ? `${(size / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(size / 1024))} KB`
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '操作失败，请稍后重试。'
}
