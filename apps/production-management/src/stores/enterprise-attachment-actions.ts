import {
  classifyEnterpriseApiError,
  enterpriseApi,
} from '@/integration/enterprise-api'
import { ProductionApiError } from '@/integration/production-api'
import {
  mapSysOssUploadVoToAttachment,
  mapSysOssVoToAttachment,
  toIdString,
  type EnterpriseAttachment,
} from '@/services/enterprise-archiving'
import type { EnterpriseArchivingState } from './enterprise-archiving'
import { isStandaloneOfflineMode } from './enterprise-archiving-state'

type SetArchivingState = (
  partial:
    | Partial<EnterpriseArchivingState>
    | ((state: EnterpriseArchivingState) => Partial<EnterpriseArchivingState>),
) => void

export async function performEnterpriseAttachmentUpload(
  set: SetArchivingState,
  file: Blob,
  fileName?: string,
): Promise<EnterpriseAttachment> {
  set({ uploadingAttachment: true })
  try {
    const resolvedName =
      fileName?.trim() || (typeof File !== 'undefined' && file instanceof File ? file.name : undefined)
    const uploaded = await enterpriseApi.resource.uploadFile(file, resolvedName)
    if (!uploaded?.ossId) {
      throw new ProductionApiError(502, 'INVALID_PAYLOAD', '服务端未返回有效的附件 ossId。')
    }
    const attachment = mapSysOssUploadVoToAttachment(uploaded, resolvedName)
    set((state) => ({
      uploadingAttachment: false,
      attachmentsByOssId: {
        ...state.attachmentsByOssId,
        [attachment.ossId]: attachment,
      },
    }))
    return attachment
  } catch (error) {
    const classified = classifyEnterpriseApiError(error)
    set({
      uploadingAttachment: false,
      ...(classified.kind === 'locked' || classified.kind === 'unauthorized'
        ? { statusKind: classified.kind, statusMessage: classified.message }
        : {}),
    })
    throw error
  }
}

export async function performEnterpriseAttachmentsResolve(
  set: SetArchivingState,
  get: () => EnterpriseArchivingState,
  ossIds: readonly string[],
): Promise<EnterpriseAttachment[]> {
  const normalized = [...new Set(ossIds.map((id) => toIdString(id)).filter(Boolean))]
  if (normalized.length === 0) return []

  const cached = get().attachmentsByOssId
  const missing = normalized.filter((id) => !cached[id])
  if (missing.length === 0) {
    return normalized.map((id) => cached[id]!)
  }

  if (isStandaloneOfflineMode()) {
    return normalized.map(
      (id) =>
        cached[id] ?? {
          ossId: id,
          originalName: `附件 ${id}`,
          fileName: `附件 ${id}`,
          fileSuffix: '',
          fileSize: '',
          url: '',
          downloadUrl: '',
        },
    )
  }

  try {
    const vos = await enterpriseApi.resource.oss.listByIds({ ossIds: missing })
    const mappedEntries: Record<string, EnterpriseAttachment> = {}
    for (const vo of vos) {
      const mapped = mapSysOssVoToAttachment(vo)
      if (mapped.ossId) {
        mappedEntries[mapped.ossId] = mapped
      }
    }
    set((state) => ({
      attachmentsByOssId: {
        ...state.attachmentsByOssId,
        ...mappedEntries,
      },
    }))
    const merged = { ...get().attachmentsByOssId, ...mappedEntries }
    return normalized.map(
      (id) =>
        merged[id] ?? {
          ossId: id,
          originalName: `附件 ${id}`,
          fileName: `附件 ${id}`,
          fileSuffix: '',
          fileSize: '',
          url: '',
          downloadUrl: enterpriseApi.resource.getDownloadUrl(id),
        },
    )
  } catch {
    return normalized.map(
      (id) =>
        cached[id] ?? {
          ossId: id,
          originalName: `附件 ${id}`,
          fileName: `附件 ${id}`,
          fileSuffix: '',
          fileSize: '',
          url: '',
          downloadUrl: enterpriseApi.resource.getDownloadUrl(id),
        },
    )
  }
}
