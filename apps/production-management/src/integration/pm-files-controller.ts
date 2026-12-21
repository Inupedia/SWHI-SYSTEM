import { useMemo } from 'react'
import {
  buildFileAttachmentKey,
  createFilesBridgeClient,
  type CommitBusinessAttachmentEntry,
  type FileAttachmentController,
  type FileAttachmentItem,
  type FilesPickPurpose,
  type FilesSubmissionHoldItem,
  type ProjectFileCategory,
} from '@swhi/system-sdk'
import { isEnterpriseOssId } from '@/services/enterprise-archiving'
import { useEnterpriseArchiving } from '@/stores/enterprise-archiving'
import { getPmWorkspaceClient, useSystemHostStatus } from './host-status'
import { getProductionCsrfToken } from './production-api'

export const pmFilesBridge = createFilesBridgeClient({
  baseUrl: '/api/v1/files-bridge',
  getCsrfToken: getProductionCsrfToken,
})

function isStandaloneOffline(): boolean {
  const host = useSystemHostStatus.getState()
  return !host.hosted && host.businessAuth === 'idle'
}

function requireEnterpriseOssId(item: FileAttachmentItem, fileName?: string): FileAttachmentItem {
  const ossId = item.ossId?.trim() ?? ''
  if (!isEnterpriseOssId(ossId)) {
    throw new Error(`「${fileName || item.name}」上传完成，但未返回有效的企业 ossId，请重试。`)
  }
  return { ...item, ossId }
}

export interface UsePmFileControllerOptions {
  businessType?: string
  businessId?: string
  syncEnterpriseOss?: boolean
}

export function usePmFileAttachmentController(
  options: UsePmFileControllerOptions = {},
): FileAttachmentController {
  const connected = useSystemHostStatus((s) => s.connected)
  const capabilities = useSystemHostStatus((s) => s.capabilities)
  const { businessType, businessId, syncEnterpriseOss = true } = options

  const canPickFromFiles = connected && capabilities.includes('files:pick')
  const canPreviewInQuickLook = connected && capabilities.includes('files:preview')
  const canRevealInFiles = connected && capabilities.includes('files:reveal')

  return useMemo<FileAttachmentController>(
    () => ({
      canPickFromFiles,
      canPreviewInQuickLook,
      canRevealInFiles,

      async uploadFile(input) {
        if (isStandaloneOffline()) {
          const mockOssId = `local-demo-${Date.now()}`
          input.onProgress?.(100)
          return {
            key: buildFileAttachmentKey({ ossId: mockOssId }),
            ossId: mockOssId,
            syncStatus: 'local_only',
            name: input.fileName,
            sizeBytes: input.file.size,
            status: 'available',
            actions: [],
          }
        }

        try {
          const res = await pmFilesBridge.upload({
            file: input.file,
            fileName: input.fileName,
            projectId: input.projectId,
            projectName: input.projectName,
            projectCode: input.projectCode,
            category: input.category,
            purpose: input.purpose,
            syncEnterpriseOss: input.syncEnterpriseOss ?? syncEnterpriseOss,
            onProgress: input.onProgress,
            signal: input.signal,
          })
          const shouldSyncOss = input.syncEnterpriseOss ?? syncEnterpriseOss
          return shouldSyncOss ? requireEnterpriseOssId(res.item, input.fileName) : res.item
        } catch (error) {
          const msg = error instanceof Error ? error.message : ''
          // Graceful fallback ONLY if file-api module is undeployed in a partial stack
          if (msg.includes('未配置') || msg.includes('FILE_SERVICE_NOT_CONFIGURED')) {
            const legacy = await useEnterpriseArchiving
              .getState()
              .uploadAttachment(input.file, input.fileName)
            return requireEnterpriseOssId(
              {
                key: buildFileAttachmentKey({ ossId: legacy.ossId }),
                ossId: legacy.ossId,
                name: legacy.originalName,
                sizeBytes: Number(legacy.fileSize) || undefined,
                status: 'legacy_oss',
                downloadUrl: legacy.downloadUrl,
                actions: ['download'],
              },
              input.fileName,
            )
          }
          throw error
        }
      },

      async pickFromFiles(input) {
        const client = getPmWorkspaceClient()
        if (!client) return []

        let holdByRefKey = new Map<string, FilesSubmissionHoldItem>()
        const refs =
          input.purpose === 'submission'
            ? await (async () => {
                const subRes = await client.files.pick({
                  purpose: 'submission',
                  projectId: input.projectId,
                  category: input.category,
                  multiple: input.multiple,
                  accept: input.accept,
                })
                if (subRes.status !== 'selected') return []
                holdByRefKey = new Map(
                  (subRes.holds ?? []).map((h) => [
                    `${h.ref.resourceId}:${h.ref.revision.versionId}`,
                    h,
                  ]),
                )
                return subRes.refs
              })()
            : await (async () => {
                const refRes = await client.files.pick({
                  purpose: 'reference',
                  projectId: input.projectId,
                  category: input.category,
                  multiple: input.multiple,
                  accept: input.accept,
                })
                return refRes.status === 'selected' ? refRes.refs : []
              })()

        if (refs.length === 0) return []

        if (syncEnterpriseOss || (businessType && businessId)) {
          const entries: CommitBusinessAttachmentEntry[] = refs.map((ref) => {
            const holdKey =
              ref.revision.mode === 'pinned'
                ? `${ref.resourceId}:${ref.revision.versionId}`
                : ''
            const hold = holdKey ? holdByRefKey.get(holdKey) : undefined
            return {
              ref,
              purpose: input.purpose,
              ...(hold ? { holdId: hold.holdId } : {}),
            }
          })
          const committed = await pmFilesBridge.commitBusinessLinks({
            businessType: businessType || 'pm.draft.selection',
            businessId: businessId || input.projectId || 'draft',
            projectId: input.projectId,
            purpose: input.purpose,
            attachments: entries,
            syncEnterpriseOss,
          })
          return committed.items.map((item, idx) => {
            const ref = refs[idx]
            const holdKey =
              ref && ref.revision.mode === 'pinned'
                ? `${ref.resourceId}:${ref.revision.versionId}`
                : ''
            const hold = holdKey ? holdByRefKey.get(holdKey) : undefined
            const next = {
              ...item,
              ...(hold && !businessId
                ? { holdId: hold.holdId, holdExpiresAt: hold.holdExpiresAt }
                : {}),
            }
            return syncEnterpriseOss ? requireEnterpriseOssId(next) : next
          })
        }

        const resolved = await pmFilesBridge.resolve({ refs })
        return resolved.map((item) => {
          const holdKey =
            item.ref && item.ref.revision.mode === 'pinned'
              ? `${item.ref.resourceId}:${item.ref.revision.versionId}`
              : ''
          const hold = holdKey ? holdByRefKey.get(holdKey) : undefined
          return {
            ...item,
            ...(hold ? { holdId: hold.holdId, holdExpiresAt: hold.holdExpiresAt } : {}),
          }
        })
      },

      async resolveItems(input) {
        if (isStandaloneOffline()) {
          return (input.ossIds ?? []).map((ossId) => ({
            key: buildFileAttachmentKey({ ossId }),
            ossId,
            name: `附件 ${ossId}`,
            status: 'legacy_oss' as const,
            actions: [],
          }))
        }
        return pmFilesBridge.resolve(input)
      },

      async previewItem(item) {
        if (!item.ref) return
        const client = getPmWorkspaceClient()
        if (client && canPreviewInQuickLook) {
          await client.files.preview({ ref: item.ref })
        }
      },

      async revealItem(item) {
        if (!item.ref) return
        const client = getPmWorkspaceClient()
        if (client && canRevealInFiles) {
          await client.files.reveal({ ref: item.ref })
        }
      },

      async downloadItem(item) {
        if (item.ref) {
          await pmFilesBridge.download({ ref: item.ref, fileName: item.name })
          return
        }
        if (item.downloadUrl && typeof document !== 'undefined') {
          const anchor = document.createElement('a')
          anchor.href = item.downloadUrl
          anchor.download = item.name
          anchor.target = '_blank'
          anchor.rel = 'noopener noreferrer'
          anchor.click()
        }
      },

      async listVersions(resourceId) {
        return pmFilesBridge.getVersions(resourceId)
      },

      async importLegacyOssItem(item, context) {
        if (!item.ossId) throw new Error('缺少企业 OSS 附件标识')
        return pmFilesBridge.importEnterpriseOss({
          ossId: item.ossId,
          projectId: context?.projectId,
          projectName: context?.projectName,
          projectCode: context?.projectCode,
          category: context?.category,
        })
      },

      async releaseHold(holdId) {
        await pmFilesBridge.releaseHold(holdId)
      },
    }),
    [businessId, businessType, canPickFromFiles, canPreviewInQuickLook, canRevealInFiles, syncEnterpriseOss],
  )
}

/**
 * Background helper invoked when a PM project or engineering record is created/updated:
 * ensures the dedicated `ProjectFileSpace` directory skeleton exists in `swhi_files`
 * and commits formal `fs_resource_links` for any bound attachments.
 */
export async function syncPmProjectSpaceAndLinks(params: {
  businessType: string
  businessId: string
  projectId?: string
  projectName?: string
  projectCode?: string
  ossIds?: readonly string[]
  purpose?: FilesPickPurpose
  category?: ProjectFileCategory
}): Promise<void> {
  if (isStandaloneOffline()) return
  try {
    if (params.projectId && params.projectName) {
      await pmFilesBridge.ensureProjectSpace({
        projectId: params.projectId,
        projectName: params.projectName,
        projectCode: params.projectCode,
      })
    }
    const cleanOssIds = (params.ossIds ?? []).map((s) => s.trim()).filter(isEnterpriseOssId)
    if (cleanOssIds.length === 0) return
    const resolved = await pmFilesBridge.resolve({ ossIds: cleanOssIds })
    const linkedEntries: CommitBusinessAttachmentEntry[] = resolved
      .filter((item): item is FileAttachmentItem & { ref: NonNullable<FileAttachmentItem['ref']> } =>
        Boolean(item.ref),
      )
      .map((item) => ({
        ref: item.ref,
        ossId: item.ossId,
        purpose: params.purpose ?? 'reference',
      }))
    if (linkedEntries.length > 0) {
      await pmFilesBridge.commitBusinessLinks({
        businessType: params.businessType,
        businessId: params.businessId,
        projectId: params.projectId,
        projectName: params.projectName,
        projectCode: params.projectCode,
        purpose: params.purpose ?? 'reference',
        attachments: linkedEntries,
        syncEnterpriseOss: false,
      })
    }
  } catch {
    // Best-effort post-commit sync; never fail already-committed enterprise PM mutation
  }
}
