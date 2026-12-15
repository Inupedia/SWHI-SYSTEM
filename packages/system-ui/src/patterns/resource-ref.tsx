import type { ResourceKind, ResourceRef } from '@swhi/system-contracts'
import type { ReactNode } from 'react'
import { File, FileText, Folder, Link2, Paperclip, Plus } from 'lucide-react'
import { cn } from '../lib/cn'
import { Badge } from '../ui/badge'
import { Button } from '../ui/button'

function formatBytes(size?: number): string | null {
  if (size === undefined) return null
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  if (size < 1024 * 1024 * 1024) return `${(size / (1024 * 1024)).toFixed(1)} MB`
  return `${(size / (1024 * 1024 * 1024)).toFixed(1)} GB`
}

function kindIcon(kind: ResourceKind) {
  switch (kind) {
    case 'folder':
      return Folder
    case 'business_object':
      return Link2
    default:
      return File
  }
}

export type ResourceRefStatus = 'ok' | 'missing' | 'forbidden'

export interface ResourceRefCardProps {
  resource: ResourceRef
  status?: ResourceRefStatus
  onPreview?: () => void
  onOpen?: () => void
  onReveal?: () => void
  onDetach?: () => void
  className?: string
}

export function ResourceRefCard({
  resource,
  status = 'ok',
  onPreview,
  onOpen,
  onReveal,
  onDetach,
  className,
}: ResourceRefCardProps) {
  const Icon = kindIcon(resource.kind)
  const sizeLabel = formatBytes(resource.sizeBytes)

  return (
    <article
      data-slot="resource-ref-card"
      className={cn(
        'flex flex-col gap-3 rounded-xl border border-border bg-card p-3 text-control shadow-soft',
        className
      )}
    >
      <div className="flex min-w-0 items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-secondary text-secondary-foreground">
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-control font-semibold text-foreground">{resource.name}</h3>
          <p className="mt-0.5 truncate text-supporting text-muted-foreground">
            {resource.appId} · {resource.locationId}
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-caption text-muted-foreground">
            {sizeLabel ? <span className="tabular">{sizeLabel}</span> : null}
            {resource.version ? <span className="tabular">v{resource.version}</span> : null}
            {resource.mimeType ? <span className="truncate">{resource.mimeType}</span> : null}
          </p>
        </div>
        {status !== 'ok' ? (
          <Badge variant={status === 'forbidden' ? 'destructive' : 'secondary'}>
            {status === 'forbidden' ? '无权' : '失效'}
          </Badge>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        {onPreview ? (
          <Button type="button" size="sm" variant="outline" onClick={onPreview}>
            预览
          </Button>
        ) : null}
        {onOpen ? (
          <Button type="button" size="sm" onClick={onOpen}>
            打开
          </Button>
        ) : null}
        {onReveal ? (
          <Button type="button" size="sm" variant="secondary" onClick={onReveal}>
            定位
          </Button>
        ) : null}
        {onDetach ? (
          <Button type="button" size="sm" variant="ghost" onClick={onDetach}>
            解绑
          </Button>
        ) : null}
      </div>
    </article>
  )
}

export interface ResourceAttachmentListProps {
  resources: ResourceRef[]
  getStatus?: (resource: ResourceRef) => ResourceRefStatus
  onPreview?: (resource: ResourceRef) => void
  onOpen?: (resource: ResourceRef) => void
  onDetach?: (resource: ResourceRef) => void
  emptyLabel?: string
  className?: string
}

export function ResourceAttachmentList({
  resources,
  getStatus,
  onPreview,
  onOpen,
  onDetach,
  emptyLabel = '尚未添加附件',
  className,
}: ResourceAttachmentListProps) {
  if (resources.length === 0) {
    return (
      <p className={cn('text-supporting text-muted-foreground', className)} data-slot="resource-attachment-list-empty">
        {emptyLabel}
      </p>
    )
  }

  return (
    <ul
      data-slot="resource-attachment-list"
      className={cn('flex flex-col gap-2', className)}
      aria-label="资源附件列表"
    >
      {resources.map((resource) => {
        const Icon = kindIcon(resource.kind)
        const status = getStatus?.(resource) ?? 'ok'
        return (
          <li
            key={resource.resourceId}
            className="flex min-w-0 items-center gap-2 rounded-lg border border-border px-2 py-1.5"
          >
            <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-control text-foreground">{resource.name}</p>
              <p className="truncate text-caption text-muted-foreground">{resource.resourceId}</p>
            </div>
            {status !== 'ok' ? (
              <Badge variant={status === 'forbidden' ? 'destructive' : 'secondary'} className="shrink-0">
                {status === 'forbidden' ? '无权' : '失效'}
              </Badge>
            ) : null}
            <div className="flex shrink-0 items-center gap-1">
              {onPreview ? (
                <Button type="button" size="icon-xs" variant="ghost" aria-label={`预览 ${resource.name}`} onClick={() => onPreview(resource)}>
                  <FileText className="size-3.5" aria-hidden="true" />
                </Button>
              ) : null}
              {onOpen ? (
                <Button type="button" size="sm" variant="outline" onClick={() => onOpen(resource)}>
                  打开
                </Button>
              ) : null}
              {onDetach ? (
                <Button type="button" size="sm" variant="ghost" onClick={() => onDetach(resource)}>
                  解绑
                </Button>
              ) : null}
            </div>
          </li>
        )
      })}
    </ul>
  )
}

export interface ResourcePickerTriggerProps {
  label?: string
  detail?: ReactNode
  onClick?: () => void
  disabled?: boolean
  className?: string
}

export function ResourcePickerTrigger({
  label = '选择资源',
  detail,
  onClick,
  disabled,
  className,
}: ResourcePickerTriggerProps) {
  return (
    <Button
      type="button"
      variant="outline"
      disabled={disabled}
      data-quick-look-opener
      className={cn('h-auto min-h-10 w-full justify-start gap-3 px-3 py-2', className)}
      onClick={onClick}
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-secondary">
        <Paperclip className="size-4 text-muted-foreground" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1 text-left">
        <span className="block truncate text-control font-medium">{label}</span>
        {detail ? <span className="block truncate text-supporting text-muted-foreground">{detail}</span> : null}
      </span>
      <Plus className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </Button>
  )
}