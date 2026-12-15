import { useEffect, useId, useRef } from 'react'
import { Button, ToneBadge, messageOf, notify } from '@swhi/system-ui'
import { Download, Paperclip, Upload, X } from '@swhi/system-ui/icons'
import { getEnterpriseOssDownloadUrl } from '@/integration/enterprise-api'
import { useEnterpriseArchiving } from '@/stores/enterprise-archiving'

export interface EnterpriseAttachmentFieldProps {
  ossIds: string[]
  onChange?: (nextOssIds: string[]) => void
  readOnly?: boolean
  disabled?: boolean
  label?: string
}

function formatFileSize(rawSize: string): string {
  const bytes = Number(rawSize)
  if (!Number.isFinite(bytes) || bytes <= 0) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function EnterpriseAttachmentField({
  ossIds,
  onChange,
  readOnly = false,
  disabled = false,
  label = '关联附件（OSS）',
}: EnterpriseAttachmentFieldProps) {
  const inputId = useId()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const attachmentsByOssId = useEnterpriseArchiving((state) => state.attachmentsByOssId)
  const uploadingAttachment = useEnterpriseArchiving((state) => state.uploadingAttachment)
  const uploadAttachment = useEnterpriseArchiving((state) => state.uploadAttachment)
  const resolveAttachments = useEnterpriseArchiving((state) => state.resolveAttachments)

  const ossIdsKey = ossIds.join(',')
  useEffect(() => {
    if (!ossIdsKey) return
    void resolveAttachments(ossIdsKey.split(','))
  }, [ossIdsKey, resolveAttachments])

  async function handleFileSelect(files: FileList | null) {
    if (!files || files.length === 0 || !onChange) return
    const nextIds = [...ossIds]
    for (const file of Array.from(files)) {
      try {
        const uploaded = await uploadAttachment(file, file.name)
        if (uploaded.ossId && !nextIds.includes(uploaded.ossId)) {
          nextIds.push(uploaded.ossId)
        }
        notify.success(`已上传附件「${uploaded.originalName}」`)
      } catch (error) {
        notify.error(messageOf(error, `上传「${file.name}」失败，请稍后重试。`))
      }
    }
    onChange(nextIds)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  function handleDetach(ossId: string) {
    if (!onChange) return
    onChange(ossIds.filter((id) => id !== ossId))
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-control font-medium text-foreground">
          <Paperclip size={14} aria-hidden="true" />
          {label}
          {ossIds.length > 0 && <ToneBadge tone="neutral">{ossIds.length} 个</ToneBadge>}
        </span>
        {!readOnly && onChange && (
          <>
            <input
              ref={fileInputRef}
              id={inputId}
              type="file"
              multiple
              className="sr-only"
              disabled={disabled || uploadingAttachment}
              onChange={(event) => void handleFileSelect(event.target.files)}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled || uploadingAttachment}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={14} aria-hidden="true" />
              {uploadingAttachment ? '正在上传…' : '上传附件'}
            </Button>
          </>
        )}
      </div>

      {ossIds.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-3 py-2 text-supporting text-muted-foreground">
          {readOnly ? '暂无关联附件。' : '支持上传建档批复、委托函或基础资料（经 OSS 网关上传并返回 ossId）。'}
        </p>
      ) : (
        <ul className="space-y-1.5">
          {ossIds.map((ossId) => {
            const meta = attachmentsByOssId[ossId]
            const displayName = meta?.originalName || `附件 ${ossId}`
            const sizeText = meta?.fileSize ? formatFileSize(meta.fileSize) : ''
            const downloadHref = meta?.downloadUrl || getEnterpriseOssDownloadUrl(ossId)
            return (
              <li
                key={ossId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-secondary px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-control font-medium text-foreground">{displayName}</p>
                  <p className="truncate text-caption text-muted-foreground tabular">
                    ossId: {ossId}
                    {sizeText ? ` · ${sizeText}` : ''}
                    {meta?.createByName ? ` · ${meta.createByName}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button asChild variant="outline" size="sm">
                    <a
                      href={downloadHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      download={displayName}
                    >
                      <Download size={13} aria-hidden="true" />
                      预览/下载
                    </a>
                  </Button>
                  {!readOnly && onChange && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={`移除附件 ${displayName}`}
                      onClick={() => handleDetach(ossId)}
                    >
                      <X size={13} aria-hidden="true" />
                    </Button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
