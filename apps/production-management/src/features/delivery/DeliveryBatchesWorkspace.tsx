import { useState } from 'react'
import { Archive, Layers, Send, ShieldCheck } from '@swhi/system-ui/icons'
import { Button, Input, Panel, ScrollArea, SelectControl, ToneBadge } from '@swhi/system-ui'
import {
  DetailPlaceholder,
  FormField,
  SelectionList,
  SelectionListEmpty,
  SelectionRow,
  Status,
  WorkspaceSplit,
} from '@swhi/system-ui/patterns'
import type {
  ArchiveTransfer,
  Assignment,
  DeliveryBatch,
  Person,
  Role,
  TaskSubmission,
} from '@/types/domain'
import { DeliveryBatchActionSections } from './DeliveryBatchActionSections'

const formatTime = (value: string) => value.slice(0, 16).replace('T', ' ')

interface DeliveryBatchesWorkspaceProps {
  search: string
  batches: DeliveryBatch[]
  visibleBatches: DeliveryBatch[]
  selectedBatch: DeliveryBatch | undefined
  onSelectBatch: (id: string) => void
  archives: ArchiveTransfer[]
  assignments: Assignment[]
  taskSubmissions: TaskSubmission[]
  people: Person[]
  actorId: string
  isLead: boolean
  isQualityReviewer: boolean
  onAddSignatureEvidence: (batchId: string, itemId: string, role: Role, filename: string) => void
  onRecordQuality: (
    batchId: string,
    itemId: string,
    result: '质量通过' | '不通过',
    evidence: string,
    note: string,
  ) => void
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
}

export function DeliveryBatchesWorkspace({
  search,
  batches,
  visibleBatches,
  selectedBatch,
  onSelectBatch,
  archives,
  assignments,
  taskSubmissions,
  people,
  actorId,
  isLead,
  isQualityReviewer,
  onAddSignatureEvidence,
  onRecordQuality,
  onSetRecipient,
  onSubmitDelivery,
  onProcessReceipt,
  onCreateArchiveTransfer,
  onResubmitBatch,
}: DeliveryBatchesWorkspaceProps) {
  const [fileByKey, setFileByKey] = useState<Record<string, string>>({})
  const [qualityById, setQualityById] = useState<
    Record<string, { result: '质量通过' | '不通过'; evidence: string; note: string }>
  >({})

  const resubmittedFrom = batches.find((item) => item.id === selectedBatch?.resubmitsBatchId)

  return (
    <WorkspaceSplit className="min-h-0 xl:h-full">
      <SelectionList
        title="交付批次"
        count={`${visibleBatches.length} 项`}
        icon={<Layers />}
        ariaLabel="交付批次列表"
        scrollClassName="max-h-[660px] xl:max-h-none"
        empty={
          visibleBatches.length ? undefined : (
            <SelectionListEmpty
              title={search.trim() ? '没有匹配的交付批次' : '当前阶段没有交付批次'}
              detail="使用页头「编制交付清单」选择已完成任务，建立锁定成果版本的新批次。"
            />
          )
        }
      >
        {visibleBatches.map((batch) => (
          <SelectionRow
            key={batch.id}
            selected={selectedBatch?.id === batch.id}
            onClick={() => onSelectBatch(batch.id)}
            title={
              <>
                第 <span className="tabular">{batch.batchNo}</span> 批 ·{' '}
                <span className="tabular">{batch.items.length}</span> 件
              </>
            }
            status={<Status value={batch.status} />}
            meta={batch.items.map((item) => item.productName).join('、')}
            footer={<span className="tabular">{formatTime(batch.updatedAt)}</span>}
          />
        ))}
      </SelectionList>

      {selectedBatch ? (
        <Panel
          key={selectedBatch.id}
          className="app-detail-view min-w-0 xl:flex xl:min-h-0 xl:flex-col xl:overflow-hidden"
        >
          <ScrollArea className="xl:min-h-0 xl:flex-1" contentClassName="space-y-4 p-4">
            <header className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-detail-title font-semibold wrap-anywhere text-foreground">
                  第 <span className="tabular">{selectedBatch.batchNo}</span> 批成果清单
                </h2>
                <p className="mt-1 text-control leading-relaxed text-muted-foreground">
                  {selectedBatch.recipientUnit || '接收单位待填写'} · {selectedBatch.method} ·{' '}
                  {resubmittedFrom ? `补充自第 ${resubmittedFrom.batchNo} 批` : '独立交付批次'}
                </p>
              </div>
              <Status value={selectedBatch.status} />
            </header>

            <div className="divide-y divide-border/80">
              {selectedBatch.items.map((item) => (
                <article key={item.id} className="space-y-2.5 py-4 first:pt-0">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <strong className="block text-control font-semibold text-foreground">{item.productName}</strong>
                      <span className="mt-0.5 block text-supporting text-muted-foreground">
                        {item.productCode || '产品编码待补'} · {item.productLevel} 级
                      </span>
                    </div>
                    <ToneBadge tone="neutral">
                      {taskSubmissions.find((submission) => submission.id === item.submissionId)?.versionNo ??
                        item.submissionId.split('@')[1] ??
                        '锁定版本'}
                    </ToneBadge>
                  </div>
                  <div className="space-y-2">
                    <p className="text-control leading-relaxed text-foreground">
                      质量结论：<b className="font-semibold">{item.qualityResult}</b>
                      {item.qualityEvidence && ` · ${item.qualityEvidence.filename}`}
                    </p>
                    <p className="text-control leading-relaxed text-foreground">
                      适用签署：
                      {item.signatureRequirements.length
                        ? item.signatureRequirements.join('、')
                        : '本批次未登记适用签署要求'}
                    </p>
                    <div className="space-y-2 rounded-xl bg-surface-secondary p-3">
                      {item.signatureRequirements.map((role) => {
                        const assigned = assignments.find(
                          (entry) => entry.taskId === item.taskId && entry.role === role && entry.confirmed,
                        )
                        const ownEvidence = item.signatureEvidence.find((entry) => entry.requirement === role)
                        const key = `${item.id}:${role}`
                        return (
                          <div key={role} className="flex flex-wrap items-center gap-2">
                            <span className="min-w-0 flex-1">
                              <strong className="block text-control font-medium text-foreground">{role}</strong>
                              <small className="block text-supporting text-muted-foreground">
                                {assigned
                                  ? people.find((person) => person.id === assigned.personId)?.name
                                  : '未配置任命'}{' '}
                                · {ownEvidence?.file.filename ?? '证据缺失'}
                              </small>
                            </span>
                            {assigned?.personId === actorId && !ownEvidence && selectedBatch.status === '草稿' ? (
                              <form
                                className="flex w-full items-center gap-2 sm:w-auto"
                                onSubmit={(event) => {
                                  event.preventDefault()
                                  onAddSignatureEvidence(selectedBatch.id, item.id, role, fileByKey[key] ?? '')
                                }}
                              >
                                <Input
                                  aria-label={`${role}签署证据文件名`}
                                  size="xs"
                                  value={fileByKey[key] ?? ''}
                                  onChange={(event) =>
                                    setFileByKey((current) => ({ ...current, [key]: event.target.value }))
                                  }
                                  placeholder="证据文件名 / 受控引用"
                                  className="sm:w-[180px]"
                                />
                                <Button variant="outline" size="xs" type="submit">
                                  登记证据
                                </Button>
                              </form>
                            ) : null}
                          </div>
                        )
                      })}
                    </div>

                    {isQualityReviewer && ['草稿', '退回补充'].includes(selectedBatch.status) ? (
                      <div className="grid gap-2 rounded-xl bg-surface-secondary p-3 sm:grid-cols-2 lg:grid-cols-[150px_minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-end">
                        <FormField label="质量核对结论">
                          <SelectControl
                            label="产品质量核对结论"
                            value={qualityById[item.id]?.result ?? '质量通过'}
                            onChange={(value) =>
                              setQualityById((current) => ({
                                ...current,
                                [item.id]: {
                                  ...(current[item.id] ?? { evidence: '', note: '' }),
                                  result: value as '质量通过' | '不通过',
                                },
                              }))
                            }
                            options={['质量通过', '不通过'].map((value) => ({ value, label: value }))}
                          />
                        </FormField>
                        <FormField label="质量凭据引用" htmlFor={`delivery-quality-evidence-${item.id}`}>
                          <Input
                            id={`delivery-quality-evidence-${item.id}`}
                            value={qualityById[item.id]?.evidence ?? ''}
                            onChange={(event) =>
                              setQualityById((current) => ({
                                ...current,
                                [item.id]: {
                                  result: current[item.id]?.result ?? '质量通过',
                                  evidence: event.target.value,
                                  note: current[item.id]?.note ?? '',
                                },
                              }))
                            }
                          />
                        </FormField>
                        <FormField label="核对意见" htmlFor={`delivery-quality-note-${item.id}`}>
                          <Input
                            id={`delivery-quality-note-${item.id}`}
                            value={qualityById[item.id]?.note ?? ''}
                            onChange={(event) =>
                              setQualityById((current) => ({
                                ...current,
                                [item.id]: {
                                  result: current[item.id]?.result ?? '质量通过',
                                  evidence: current[item.id]?.evidence ?? '',
                                  note: event.target.value,
                                },
                              }))
                            }
                          />
                        </FormField>
                        <Button
                          variant="outline"
                          type="button"
                          onClick={() =>
                            onRecordQuality(
                              selectedBatch.id,
                              item.id,
                              qualityById[item.id]?.result ?? '质量通过',
                              qualityById[item.id]?.evidence ?? '',
                              qualityById[item.id]?.note ?? '',
                            )
                          }
                        >
                          保存质量核对
                        </Button>
                      </div>
                    ) : null}
                  </div>
                </article>
              ))}
            </div>

            <DeliveryBatchActionSections
              selectedBatch={selectedBatch}
              archives={archives}
              people={people}
              actorId={actorId}
              isLead={isLead}
              onSetRecipient={onSetRecipient}
              onSubmitDelivery={onSubmitDelivery}
              onProcessReceipt={onProcessReceipt}
              onCreateArchiveTransfer={onCreateArchiveTransfer}
              onResubmitBatch={onResubmitBatch}
            />
          </ScrollArea>
        </Panel>
      ) : (
        <Panel as="div" className="flex min-h-0 flex-col overflow-hidden">
          <DetailPlaceholder
            icon={<Layers size={22} strokeWidth={1.5} aria-hidden="true" />}
            title="选择交付批次"
            detail="从左侧选择已有批次，或使用页头「编制交付清单」建立锁定成果版本的新批次。"
            items={[
              {
                icon: <Archive size={15} aria-hidden="true" />,
                title: '批次成果',
                detail: '查看本批次锁定的成果版本和签署岗位。',
              },
              {
                icon: <ShieldCheck size={15} aria-hidden="true" />,
                title: '质量与签署',
                detail: '核对质量结论、签署规则和提交留痕。',
              },
              {
                icon: <Send size={15} aria-hidden="true" />,
                title: '接收与回执',
                detail: '完成正式提交后跟踪客户接收和回执。',
              },
            ]}
          />
        </Panel>
      )}
    </WorkspaceSplit>
  )
}
