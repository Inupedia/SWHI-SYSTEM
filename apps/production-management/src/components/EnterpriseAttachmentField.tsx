import { useEffect, useMemo, useRef, useState } from 'react'
import {
  buildFileAttachmentKey,
  type FileAttachmentController,
  type FileAttachmentItem,
  type FilesPickPurpose,
  type ProjectFileCategory,
} from '@swhi/system-sdk'
import { FileAttachmentField, notify } from '@swhi/system-ui'
import { usePmFileAttachmentController } from '@/integration/pm-files-controller'
import {
  collectEnterpriseOssIds,
  isEnterpriseOssId,
} from '@/services/enterprise-archiving'
import { useEnterpriseArchiving } from '@/stores/enterprise-archiving'

export interface EnterpriseAttachmentFieldProps {
  ossIds?: string[]
  onChange?: (nextOssIds: string[]) => void
  onBusyChange?: (busy: boolean) => void
  items?: FileAttachmentItem[]
  onItemsChange?: (nextItems: FileAttachmentItem[]) => void
  projectId?: string
  projectName?: string
  projectCode?: string
  category?: ProjectFileCategory
  purpose?: FilesPickPurpose
  businessType?: string
  businessId?: string
  syncEnterpriseOss?: boolean
  multiple?: boolean
  readOnly?: boolean
  disabled?: boolean
  label?: string
}

export function EnterpriseAttachmentField({
  ossIds = [],
  onChange,
  onBusyChange,
  items: controlledItems,
  onItemsChange,
  projectId,
  projectName,
  projectCode,
  category,
  purpose = 'reference',
  businessType,
  businessId,
  syncEnterpriseOss = true,
  multiple = true,
  readOnly = false,
  disabled = false,
  label = '关联文件与工程资料',
}: EnterpriseAttachmentFieldProps) {
  const baseController = usePmFileAttachmentController({
    businessType,
    businessId,
    syncEnterpriseOss,
  })
  const cachedByOssId = useEnterpriseArchiving((state) => state.attachmentsByOssId)
  const attachmentsCacheVersion = useEnterpriseArchiving((state) => state.attachmentsCacheVersion)
  const [internalItems, setInternalItems] = useState<FileAttachmentItem[]>([])
  const busyCountRef = useRef(0)
  const onBusyChangeRef = useRef(onBusyChange)

  useEffect(() => {
    onBusyChangeRef.current = onBusyChange
  }, [onBusyChange])

  const controller = useMemo<FileAttachmentController>(() => {
    const beginBusy = () => {
      busyCountRef.current += 1
      if (busyCountRef.current === 1) onBusyChangeRef.current?.(true)
    }
    const endBusy = () => {
      busyCountRef.current = Math.max(0, busyCountRef.current - 1)
      if (busyCountRef.current === 0) onBusyChangeRef.current?.(false)
    }
    const wrap = async <T,>(task: () => Promise<T>): Promise<T> => {
      beginBusy()
      try {
        return await task()
      } finally {
        endBusy()
      }
    }
    return {
      ...baseController,
      uploadFile: (input) => wrap(() => baseController.uploadFile(input)),
      pickFromFiles: baseController.pickFromFiles
        ? (input) => wrap(() => baseController.pickFromFiles!(input))
        : undefined,
      importLegacyOssItem: baseController.importLegacyOssItem
        ? (item, context) => wrap(() => baseController.importLegacyOssItem!(item, context))
        : undefined,
    }
  }, [baseController])

  const effectiveItems = controlledItems ?? internalItems
  const ossIdsKey = ossIds.map((id) => id.trim()).filter(Boolean).join(',')

  useEffect(() => {
    if (controlledItems) return
    const targetIds = ossIdsKey ? ossIdsKey.split(',') : []
    if (targetIds.length === 0) {
      setInternalItems((prev) => (prev.length === 0 ? prev : prev.filter((item) => !item.ossId)))
      return
    }

    let cancelled = false
    // Seed immediate placeholders from store cache while live Files/OSS bridge resolves
    setInternalItems((prev) => {
      const prevByOss = new Map(prev.filter((i) => i.ossId).map((i) => [i.ossId!, i]))
      return targetIds.map((ossId) => {
        const existing = prevByOss.get(ossId)
        if (existing) return existing
        const legacy = cachedByOssId[ossId]
        return {
          key: buildFileAttachmentKey({ ossId }),
          ossId,
          name: legacy?.originalName || `附件 ${ossId}`,
          sizeBytes: legacy?.fileSize ? Number(legacy.fileSize) || undefined : undefined,
          createdByName: legacy?.createByName,
          downloadUrl: legacy?.downloadUrl,
          status: 'legacy_oss',
        }
      })
    })

    if (controller.resolveItems) {
      void controller
        .resolveItems({ ossIds: targetIds })
        .then((resolved) => {
          if (cancelled || resolved.length === 0) return
          setInternalItems(resolved)
        })
        .catch(() => {})
    }

    return () => {
      cancelled = true
    }
  }, [attachmentsCacheVersion, cachedByOssId, controlledItems, controller, ossIdsKey])

  function handleFieldChange(next: FileAttachmentItem[]) {
    if (!controlledItems) {
      setInternalItems(next)
    }
    onItemsChange?.(next)
    if (onChange) {
      const missingOssId = next.some((item) => !isEnterpriseOssId(item.ossId))
      if (missingOssId) {
        notify.error('部分附件尚未取得企业 ossId，请重新上传后再提交。')
      }
      onChange(collectEnterpriseOssIds(next))
    }
  }

  return (
    <FileAttachmentField
      value={effectiveItems}
      onChange={onChange || onItemsChange ? handleFieldChange : undefined}
      controller={controller}
      projectId={projectId}
      projectName={projectName}
      projectCode={projectCode}
      category={category}
      purpose={purpose}
      businessType={businessType}
      businessId={businessId}
      syncEnterpriseOss={syncEnterpriseOss}
      multiple={multiple}
      readOnly={readOnly}
      disabled={disabled}
      label={label}
    />
  )
}
