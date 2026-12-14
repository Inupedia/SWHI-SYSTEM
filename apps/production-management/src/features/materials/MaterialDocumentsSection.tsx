import type { FormEvent } from 'react'
import { FileText, Upload } from '@swhi/system-ui/icons'
import { cn } from '@swhi/system-ui/lib/cn'
import { FormField } from '@swhi/system-ui/patterns/form'
import { Empty, SectionHeading, Select, ToneBadge } from '@swhi/system-ui/patterns/patterns'
import { Button } from '@swhi/system-ui/ui/button'
import { FileInput } from '@swhi/system-ui/ui/file-input'
import { Input } from '@swhi/system-ui/ui/input'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemSeparator,
  ItemTitle,
} from '@swhi/system-ui/ui/item'
import type { MaterialDetailResult, MaterialDirectoryEntry } from '@/services/materials'
import type { Person } from '@/types/domain'
import { fileAccept, formatSize, type MaterialPreviewState } from './shared'

export interface MaterialDocumentsSectionProps {
  detail: MaterialDetailResult
  visibleEntry: Extract<MaterialDirectoryEntry, { restricted: false }>
  people: Person[]
  canUpload: boolean
  busy: boolean
  preview: MaterialPreviewState | null
  previewIsCurrent: boolean
  onClosePreview: () => void
  onOpenPreview: (documentId: string, versionId: string, filename: string, mediaType: string) => void
  onDownloadVersion: (documentId: string, versionId: string, filename: string) => void
  uploadTargetId: string
  setUploadTargetId: (value: string) => void
  uploadFile: File | null
  setUploadFile: (file: File | null) => void
  uploadInputVersion: number
  changeNote: string
  setChangeNote: (value: string) => void
  onUpload: (event: FormEvent) => void
  onCompleteRegistration: () => void
}

export function MaterialDocumentsSection({
  detail,
  visibleEntry,
  people,
  canUpload,
  busy,
  preview,
  previewIsCurrent,
  onClosePreview,
  onOpenPreview,
  onDownloadVersion,
  uploadTargetId,
  setUploadTargetId,
  uploadFile,
  setUploadFile,
  uploadInputVersion,
  changeNote,
  setChangeNote,
  onUpload,
  onCompleteRegistration,
}: MaterialDocumentsSectionProps) {
  return (
    <section className="space-y-3 border-t border-border pt-4">
      <SectionHeading level={3} title="文件及版本" />
      {detail.documents.length ? (
        <div className="space-y-5">
          {detail.documents.map((document) => (
            <section key={document.id} className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 px-1">
                <FileText size={16} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                <strong className="min-w-0 truncate text-control font-semibold text-foreground">
                  {document.name}
                </strong>
                <ToneBadge tone="neutral" className="ml-auto shrink-0">
                  {document.versions.length} 个版本
                </ToneBadge>
              </div>
              <div className="overflow-hidden rounded-xl bg-surface-secondary/65">
                {document.versions
                  .slice()
                  .sort((a, b) => b.number - a.number)
                  .map((version, index) => {
                    const current = version.id === document.currentVersionId
                    return (
                      <div key={version.id}>
                        {index > 0 ? <ItemSeparator /> : null}
                        <Item
                          className={cn('rounded-none px-4 py-3', current && 'bg-accent/35')}
                          aria-label={`版本 V${version.number}${current ? '，当前版本' : ''}`}
                        >
                          <ItemMedia
                            variant="icon"
                            className={cn(
                              'font-mono text-supporting font-semibold tabular',
                              current && 'border-primary/20 bg-accent text-accent-foreground',
                            )}
                          >
                            V{version.number}
                          </ItemMedia>
                          <ItemContent className="min-w-0 gap-1">
                            <ItemTitle className="min-w-0 flex-wrap font-medium">
                              <span className="min-w-0 wrap-anywhere">{version.filename}</span>
                              {current ? <ToneBadge tone="brand">当前版本</ToneBadge> : null}
                            </ItemTitle>
                            <ItemDescription>{version.changeNote}</ItemDescription>
                            <span className="text-supporting tabular text-muted-foreground">
                              {new Date(version.uploadedAt).toLocaleString('zh-CN', {
                                timeZone: 'Asia/Shanghai',
                              })}{' '}
                              · {people.find((person) => person.id === version.uploadedBy)?.name ?? '未知人员'} ·{' '}
                              {formatSize(version.size)}
                            </span>
                          </ItemContent>
                          <ItemActions className="max-sm:w-full max-sm:justify-end max-sm:pt-2 sm:ml-auto">
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-8 px-2"
                              type="button"
                              disabled={!version.hasContent}
                              onClick={() =>
                                onOpenPreview(document.id, version.id, version.filename, version.mediaType)
                              }
                            >
                              预览
                            </Button>
                            {visibleEntry.rights.includes('下载') && (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-8 px-2"
                                type="button"
                                disabled={!version.hasContent}
                                onClick={() => onDownloadVersion(document.id, version.id, version.filename)}
                              >
                                下载
                              </Button>
                            )}
                          </ItemActions>
                        </Item>
                      </div>
                    )
                  })}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <Empty
          title="尚无文件"
          detail="选中一个实际文件后可新增独立文件。"
          className="min-h-[180px]"
        />
      )}

      {previewIsCurrent && preview && (
        <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-control font-semibold text-foreground">预览：{preview.filename}</h3>
            <Button
              variant="ghost"
              size="sm"
              className="h-8 text-muted-foreground"
              type="button"
              onClick={onClosePreview}
            >
              关闭预览
            </Button>
          </div>
          {preview.mediaType === 'application/pdf' ? (
            <iframe
              title={`文件预览：${preview.filename}`}
              src={preview.url}
              className="h-[360px] w-full rounded-md border border-border bg-card"
            />
          ) : preview.mediaType.startsWith('image/') ? (
            <img
              src={preview.url}
              alt={preview.filename}
              className="max-h-[360px] w-auto rounded-md border border-border"
            />
          ) : (
            <p className="text-supporting leading-relaxed text-muted-foreground">
              此格式在浏览器中不支持内嵌预览，可使用“下载”保存到本机。
            </p>
          )}
        </div>
      )}

      {canUpload && (
        <form className="space-y-3 rounded-lg border border-border bg-muted/20 p-3" onSubmit={onUpload}>
          <SectionHeading level={3} title="新增文件或换版" />
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] xl:items-end">
            <Select
              label="目标文件"
              size="wide"
              value={uploadTargetId}
              onChange={setUploadTargetId}
              options={[
                { value: '', label: '新增独立文件' },
                ...detail.documents.map((document) => ({
                  value: document.id,
                  label: document.name,
                })),
              ]}
            />
            <FormField label="选择实际文件" htmlFor="material-upload-file" required>
              <FileInput
                key={uploadInputVersion}
                id="material-upload-file"
                accept={fileAccept}
                required
                onChange={(event) => setUploadFile(event.target.files?.[0] ?? null)}
              />
            </FormField>
            <FormField label="上传／换版说明" htmlFor="material-change-note" required>
              <Input
                id="material-change-note"
                className="h-10 text-control"
                required
                maxLength={500}
                value={changeNote}
                onChange={(event) => setChangeNote(event.target.value)}
              />
            </FormField>
            <Button type="submit" className="h-10" disabled={busy || !uploadFile}>
              <Upload size={14} />
              {busy ? '正在上传…' : '保存文件版本'}
            </Button>
          </div>
          {detail.material?.verificationState === '草稿' && (
            <Button variant="outline" type="button" disabled={busy} onClick={onCompleteRegistration}>
              完成登记并提交核对
            </Button>
          )}
          <p className="text-supporting leading-relaxed text-muted-foreground">
            文件只保存在当前浏览器演示会话，刷新或关闭页面后不保证保留；未接入服务器存储、病毒检测或真实下载鉴权。
          </p>
        </form>
      )}
    </section>
  )
}
