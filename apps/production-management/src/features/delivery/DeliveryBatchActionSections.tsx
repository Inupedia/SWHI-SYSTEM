import { useState } from 'react'
import { Archive, Check, RotateCcw, Send } from '@swhi/system-ui/icons'
import { Button, DatePicker, Input, SelectControl, Textarea } from '@swhi/system-ui'
import { FormField, SectionHeading } from '@swhi/system-ui/patterns'
import type { ArchiveTransfer, DeliveryBatch, Person } from '@/types/domain'

const formatTime = (value: string) => value.slice(0, 16).replace('T', ' ')
const emptyReceipt = { receiptDate: '', evidenceName: '', note: '' }
type RecipientDraft = Partial<Pick<DeliveryBatch, 'recipientUnit' | 'recipientUserId' | 'recipientPerson' | 'method'>>

export function DeliveryBatchActionSections({
  selectedBatch,
  archives,
  people,
  actorId,
  isLead,
  onSetRecipient,
  onSubmitDelivery,
  onProcessReceipt,
  onCreateArchiveTransfer,
  onResubmitBatch,
}: {
  selectedBatch: DeliveryBatch
  archives: ArchiveTransfer[]
  people: Person[]
  actorId: string
  isLead: boolean
  onSetRecipient: (
    batchId: string,
    recipient: { unit: string; userId: string; person: string; method: DeliveryBatch['method'] },
  ) => boolean
  onSubmitDelivery: (
    batchId: string,
    recipient: { unit: string; userId: string; person: string; method: DeliveryBatch['method'] },
  ) => boolean
  onProcessReceipt: (
    batchId: string,
    action: '接收' | '退回',
    receipt: { receiptDate: string; evidenceName: string; note: string },
  ) => void
  onCreateArchiveTransfer: (batchId: string, receiverId: string) => void
  onResubmitBatch: (batchId: string) => void
}) {
  const [recipientDrafts, setRecipientDrafts] = useState<Record<string, RecipientDraft>>({})
  const [receipts, setReceipts] = useState<Record<string, typeof emptyReceipt>>({})
  const [archiveReceiver, setArchiveReceiver] = useState(
    () => people.find((p) => p.id === 'person-sun')?.id ?? people[0]?.id ?? '',
  )

  const receipt = receipts[selectedBatch.id] ?? emptyReceipt
  const recipientDraft = recipientDrafts[selectedBatch.id] ?? {}
  const recipient = {
    unit: recipientDraft.recipientUnit ?? selectedBatch.recipientUnit ?? '',
    userId: recipientDraft.recipientUserId ?? selectedBatch.recipientUserId ?? '',
    person: recipientDraft.recipientPerson ?? selectedBatch.recipientPerson ?? '',
    method: recipientDraft.method ?? selectedBatch.method ?? '电子',
  }

  function patchRecipient(patch: RecipientDraft) {
    setRecipientDrafts((current) => ({
      ...current,
      [selectedBatch.id]: { ...(current[selectedBatch.id] ?? {}), ...patch },
    }))
  }

  function clearRecipientDraft(batchId: string) {
    setRecipientDrafts((current) => {
      const next = { ...current }
      delete next[batchId]
      return next
    })
  }

  function patchReceipt(batchId: string, patch: Partial<typeof receipt>) {
    setReceipts((current) => ({ ...current, [batchId]: { ...(current[batchId] ?? emptyReceipt), ...patch } }))
  }

  return (
    <>
      {['草稿', '退回补充'].includes(selectedBatch.status) && isLead ? (
        <section className="space-y-3 rounded-xl border border-border p-4">
          <SectionHeading level={3} title="接收对象与正式提交" />
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="接收单位" htmlFor="delivery-recipient-unit">
              <Input
                id="delivery-recipient-unit"
                value={recipient.unit}
                onChange={(event) => patchRecipient({ recipientUnit: event.target.value })}
              />
            </FormField>
            <FormField label="接收人员身份">
              <SelectControl
                label="交付接收人员"
                value={recipient.userId}
                onChange={(value) => patchRecipient({ recipientUserId: value })}
                options={[
                  { value: '', label: '选择接收人员' },
                  ...people.map((person) => ({
                    value: person.id,
                    label: `${person.name} · ${person.department}`,
                  })),
                ]}
              />
            </FormField>
            <FormField label="接收人称谓" htmlFor="delivery-recipient-person">
              <Input
                id="delivery-recipient-person"
                value={recipient.person}
                onChange={(event) => patchRecipient({ recipientPerson: event.target.value })}
                placeholder="收件岗位 / 联系人"
              />
            </FormField>
            <FormField label="交接方式">
              <SelectControl
                label="交付方式"
                value={recipient.method}
                onChange={(value) => patchRecipient({ method: value as DeliveryBatch['method'] })}
                options={['电子', '纸质', '现场交接'].map((value) => ({ value, label: value }))}
              />
            </FormField>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              variant="outline"
              type="button"
              onClick={() => {
                if (onSetRecipient(selectedBatch.id, recipient)) clearRecipientDraft(selectedBatch.id)
              }}
            >
              保存接收对象
            </Button>
            <Button
              type="button"
              onClick={() => {
                if (onSubmitDelivery(selectedBatch.id, recipient)) clearRecipientDraft(selectedBatch.id)
              }}
            >
              <Send size={14} aria-hidden="true" />
              提交正式交接
            </Button>
          </div>
        </section>
      ) : null}

      {selectedBatch.status === '待接收' && selectedBatch.recipientUserId === actorId ? (
        <section className="space-y-3 rounded-xl border border-border p-4">
          <SectionHeading level={3} title="客户接收凭证" />
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="实际接收日期" htmlFor="delivery-receipt-date">
              <DatePicker
                id="delivery-receipt-date"
                value={receipt.receiptDate}
                onChange={(nextDate) => patchReceipt(selectedBatch.id, { receiptDate: nextDate })}
              />
            </FormField>
            <FormField label="回执文件 / 编号" htmlFor="delivery-receipt-evidence">
              <Input
                id="delivery-receipt-evidence"
                value={receipt.evidenceName}
                onChange={(event) => patchReceipt(selectedBatch.id, { evidenceName: event.target.value })}
              />
            </FormField>
            <FormField label="接收意见 / 退回缺项" htmlFor="delivery-receipt-note" className="sm:col-span-2">
              <Textarea
                id="delivery-receipt-note"
                rows={2}
                value={receipt.note}
                onChange={(event) => patchReceipt(selectedBatch.id, { note: event.target.value })}
                className="min-h-16 text-control"
              />
            </FormField>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" type="button" onClick={() => onProcessReceipt(selectedBatch.id, '退回', receipt)}>
              退回补充
            </Button>
            <Button type="button" onClick={() => onProcessReceipt(selectedBatch.id, '接收', receipt)}>
              <Check size={14} aria-hidden="true" />
              确认接收
            </Button>
          </div>
        </section>
      ) : null}

      {selectedBatch.status === '已交付' ? (
        <section className="space-y-3 border-t border-border/80 pt-4">
          <SectionHeading level={3} title="客户回执" />
          <p className="text-control leading-relaxed text-foreground">
            {selectedBatch.recipientUnit} · {selectedBatch.recipientPerson} ·{' '}
            <span className="tabular">{selectedBatch.receiptDate}</span>
          </p>
          <small className="block text-supporting leading-relaxed text-muted-foreground">
            {selectedBatch.receipt?.filename} · 实际客户接收已记录；尚不代表完成档案归档。
          </small>
          {isLead &&
          !archives.some(
            (archive) => archive.deliveryBatchId === selectedBatch.id && archive.status !== '补充中',
          ) ? (
            <div className="flex flex-wrap items-end gap-2">
              <FormField label="档案接收人员">
                <SelectControl
                  label="档案接收岗"
                  value={archiveReceiver}
                  onChange={setArchiveReceiver}
                  options={people.map((person) => ({
                    value: person.id,
                    label: `${person.name} · ${person.department}`,
                  }))}
                />
              </FormField>
              <Button type="button" onClick={() => onCreateArchiveTransfer(selectedBatch.id, archiveReceiver)}>
                <Archive size={14} aria-hidden="true" />
                提交档案移交
              </Button>
            </div>
          ) : null}
        </section>
      ) : null}

      {selectedBatch.status === '退回补充' && isLead ? (
        <section className="space-y-3 border-t border-border/80 pt-4">
          <SectionHeading level={3} title="退回意见" />
          <p className="text-control leading-relaxed text-foreground">{selectedBatch.returnNote}</p>
          <div className="flex justify-start">
            <Button variant="outline" type="button" onClick={() => onResubmitBatch(selectedBatch.id)}>
              <RotateCcw size={14} aria-hidden="true" />
              另建补充批次
            </Button>
          </div>
        </section>
      ) : null}

      <section className="space-y-2.5 border-t border-border/80 pt-4">
        <SectionHeading level={3} title="交付批次留痕" />
        <div className="space-y-2.5 rounded-xl bg-surface-secondary p-3.5">
          {selectedBatch.events.map((event) => (
            <article key={event.id}>
              <strong className="block text-control font-medium text-foreground">{event.action}</strong>
              <p className="mt-0.5 text-supporting leading-relaxed text-muted-foreground">{event.detail}</p>
              <small className="mt-0.5 block text-supporting text-muted-foreground">
                {people.find((person) => person.id === event.actorId)?.name} · {formatTime(event.createdAt)}
              </small>
            </article>
          ))}
        </div>
      </section>
    </>
  )
}
