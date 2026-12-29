import { useState } from 'react'
import { Button, Input, Panel, ToneBadge } from '@swhi/system-ui'
import { Empty, FormField, SectionHeading, Status } from '@swhi/system-ui/patterns'
import type { ArchiveTransfer, DeliveryBatch, Person } from '@/types/domain'

const formatTime = (value: string) => value.slice(0, 16).replace('T', ' ')
const emptyArchive = { archiveNo: '', evidenceName: '', note: '' }

export function ArchiveTransferPanel({
  archives,
  batches,
  people,
  actorId,
  focusedArchiveId,
  onProcessArchive,
}: {
  archives: ArchiveTransfer[]
  batches: DeliveryBatch[]
  people: Person[]
  actorId: string
  focusedArchiveId: string | null
  onProcessArchive: (
    archiveId: string,
    action: '接收' | '补充',
    input: { archiveNo: string; evidenceName: string; note: string },
  ) => void
}) {
  const [archiveInputs, setArchiveInputs] = useState<Record<string, typeof emptyArchive>>({})
  const patchArchive = (archiveId: string, patch: Partial<typeof emptyArchive>) => {
    setArchiveInputs((current) => ({
      ...current,
      [archiveId]: { ...(current[archiveId] ?? emptyArchive), ...patch },
    }))
  }

  return (
    <Panel className="overflow-hidden">
      <div className="border-b border-border p-4">
        <SectionHeading
          title="档案接收"
          description="只移交已取得客户实际回执的交付批次；档案接收是独立确认。"
          actions={
            <ToneBadge tone="neutral">{archives.filter((item) => item.status === '已归档').length} 已归档</ToneBadge>
          }
        />
      </div>
      <div className="divide-y divide-border">
        {archives.map((archive) => (
          <article key={archive.id} className="space-y-2 p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <strong className="block text-control font-semibold text-foreground">
                  {batches
                    .find((batch) => batch.id === archive.deliveryBatchId)
                    ?.items.map((item) => item.productName)
                    .join('、') ?? archive.deliveryBatchId}
                </strong>
                <span className="mt-0.5 block text-supporting text-muted-foreground">
                  移交 {formatTime(archive.createdAt)} · 接收岗{' '}
                  {people.find((person) => person.id === archive.receiverId)?.name}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Status value={archive.status} />
                {focusedArchiveId === archive.id ? <ToneBadge tone="brand">当前待办</ToneBadge> : null}
              </div>
            </div>
            {archive.status === '已归档' ? (
              <p className="text-control leading-relaxed text-foreground">
                正式档号：<b className="font-semibold">{archive.archiveNo}</b> · {archive.evidence?.filename} ·{' '}
                {archive.receivedAt ? formatTime(archive.receivedAt) : ''}
              </p>
            ) : (
              <p className="text-control leading-relaxed text-muted-foreground">
                {archive.note || '等待档案接收岗确认正式档号和回执。'}
              </p>
            )}
            {archive.receiverId === actorId && ['待档案接收', '补充中'].includes(archive.status) ? (
              <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-3">
                <div className="grid gap-2 sm:grid-cols-3">
                  <FormField label="档号" htmlFor={`archive-no-${archive.id}`}>
                    <Input
                      id={`archive-no-${archive.id}`}
                      value={archiveInputs[archive.id]?.archiveNo ?? ''}
                      onChange={(event) => patchArchive(archive.id, { archiveNo: event.target.value })}
                    />
                  </FormField>
                  <FormField label="档案接收回执" htmlFor={`archive-evidence-${archive.id}`}>
                    <Input
                      id={`archive-evidence-${archive.id}`}
                      value={archiveInputs[archive.id]?.evidenceName ?? ''}
                      onChange={(event) => patchArchive(archive.id, { evidenceName: event.target.value })}
                    />
                  </FormField>
                  <FormField label="核对意见 / 缺项说明" htmlFor={`archive-note-${archive.id}`}>
                    <Input
                      id={`archive-note-${archive.id}`}
                      value={archiveInputs[archive.id]?.note ?? ''}
                      onChange={(event) => patchArchive(archive.id, { note: event.target.value })}
                    />
                  </FormField>
                </div>
                <div className="flex flex-wrap justify-end gap-2">
                  <Button
                    variant="outline"
                    type="button"
                    onClick={() => onProcessArchive(archive.id, '补充', archiveInputs[archive.id] ?? emptyArchive)}
                  >
                    退回补充
                  </Button>
                  <Button
                    type="button"
                    onClick={() => onProcessArchive(archive.id, '接收', archiveInputs[archive.id] ?? emptyArchive)}
                  >
                    确认已归档
                  </Button>
                </div>
              </div>
            ) : null}
          </article>
        ))}
        {!archives.length ? (
          <div className="p-4">
            <Empty title="还没有归档移交" detail="先在成果交付页确认客户实际接收，再单独提交档案移交。" />
          </div>
        ) : null}
      </div>
    </Panel>
  )
}
