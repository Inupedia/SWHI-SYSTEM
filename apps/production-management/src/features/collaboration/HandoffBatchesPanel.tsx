import { useId, useState, type FormEvent } from 'react'
import { ArrowRight, Check, FileText, Send, UsersRound } from '@swhi/system-ui/icons'
import { Button, Input, PageToolbar, Panel, ScrollArea, SegmentedControl } from '@swhi/system-ui'
import {
  DetailPlaceholder,
  FormField,
  KeyValue,
  SectionHeading,
  SelectionList,
  SelectionListEmpty,
  SelectionRow,
  Status,
  WorkspaceSplit,
} from '@swhi/system-ui/patterns'
import type { HandoffDraftInput } from '@/services/collaboration'
import type { NewWorkflowFile } from '@/services/task-workflow'
import type { Discipline, HandoffBatch, Task, TeamAppointment } from '@/types/domain'
import { HandoffComposerForm } from './HandoffComposerForm'

const bytes = (size: number) =>
  size < 1024 * 1024
    ? `${Math.max(1, Math.round(size / 1024))} KB`
    : `${(size / 1024 / 1024).toFixed(1)} MB`

interface HandoffBatchesPanelProps {
  creating: boolean
  setCreating: (next: boolean) => void
  batches: HandoffBatch[]
  visibleBatches: HandoffBatch[]
  selectedBatch: HandoffBatch | undefined
  onSelectBatch: (id: string) => void
  tasks: Task[]
  sourceTaskOptions: Array<{ value: string; label: string }>
  disciplines: Discipline[]
  appointments: TeamAppointment[]
  peopleById: Map<string, string>
  disciplineById: Map<string, string>
  actorId: string
  handoffDraft: Partial<HandoffDraftInput>
  setHandoffDraft: (
    next: Partial<HandoffDraftInput> | ((prev: Partial<HandoffDraftInput>) => Partial<HandoffDraftInput>),
  ) => void
  handoffFile: NewWorkflowFile | null
  setHandoffFile: (next: NewWorkflowFile | null) => void
  recipientRows: Array<{ disciplineId: string; personId: string }>
  setRecipientRows: (
    next:
      | Array<{ disciplineId: string; personId: string }>
      | ((prev: Array<{ disciplineId: string; personId: string }>) => Array<{ disciplineId: string; personId: string }>),
  ) => void
  onSubmitHandoff: (event: FormEvent) => void
  onStartNewHandoff: (parent?: HandoffBatch) => void
  onSendHandoff: (batchId: string) => void
  onDecideReceipt: (batchId: string, receiptId: string, decision: '已接收' | '已退回', note: string) => void
}

export function HandoffBatchesPanel({
  creating,
  setCreating,
  batches,
  visibleBatches,
  selectedBatch,
  onSelectBatch,
  tasks,
  sourceTaskOptions,
  disciplines,
  appointments,
  peopleById,
  disciplineById,
  actorId,
  handoffDraft,
  setHandoffDraft,
  handoffFile,
  setHandoffFile,
  recipientRows,
  setRecipientRows,
  onSubmitHandoff,
  onStartNewHandoff,
  onSendHandoff,
  onDecideReceipt,
}: HandoffBatchesPanelProps) {
  const [handoffDirection, setHandoffDirection] = useState<'all' | 'send' | 'receive'>('all')
  const myDisciplines = new Set(appointments.filter((a) => a.personId === actorId).map((a) => a.disciplineId))

  const directionalBatches = visibleBatches.filter((batch) => {
    if (handoffDirection === 'send') {
      return batch.providerId === actorId || myDisciplines.has(batch.providerDisciplineId)
    }
    if (handoffDirection === 'receive') {
      return batch.receipts.some((r) => r.recipientId === actorId || myDisciplines.has(r.recipientDisciplineId))
    }
    return true
  })

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <PageToolbar
        variant="standalone"
        aria-label="收资与提资视角"
        start={
          <SegmentedControl
            ariaLabel="收资与提资视角"
            value={handoffDirection}
            onValueChange={(value) => {
              if (value === 'all' || value === 'send' || value === 'receive') setHandoffDirection(value)
            }}
            options={[
              {
                value: 'all',
                label: `全部 ${visibleBatches.length}`,
                icon: <UsersRound size={14} aria-hidden="true" />,
              },
              { value: 'send', label: '提资', icon: <Send size={14} aria-hidden="true" /> },
              { value: 'receive', label: '收资', icon: <FileText size={14} aria-hidden="true" /> },
            ]}
          />
        }
        end={
          <span className="hidden truncate text-supporting text-muted-foreground xl:inline">
            提资与收资共享同一版本及签收历史
          </span>
        }
      />

      <WorkspaceSplit className="min-h-0 flex-1">
        <SelectionList
          title={handoffDirection === 'send' ? '提资清单' : handoffDirection === 'receive' ? '收资清单' : '提资收发批次'}
          count={`${directionalBatches.length} 批`}
          icon={<UsersRound />}
          ariaLabel="提资批次列表"
          empty={
            directionalBatches.length ? undefined : (
              <SelectionListEmpty
                title={handoffDirection === 'receive' ? '暂无待接收资料' : '尚无提资批次'}
                detail="策划发布收资／提资工作包或手动编制提资单后会显示在这里。"
              />
            )
          }
        >
          {directionalBatches.map((batch) => {
            const active = selectedBatch?.id === batch.id && !creating
            const providerDisc =
              disciplines.find((d) => d.id === batch.providerDisciplineId)?.name ?? batch.providerDisciplineId
            const recvDiscs = batch.receipts
              .map((r) => disciplines.find((d) => d.id === r.recipientDisciplineId)?.name ?? r.recipientDisciplineId)
              .join('、')
            return (
              <SelectionRow
                key={batch.id}
                selected={active}
                onClick={() => {
                  setCreating(false)
                  onSelectBatch(batch.id)
                }}
                overline={
                  <span className="font-mono">
                    {batch.versionNo} · {providerDisc} → {recvDiscs}
                  </span>
                }
                title={batch.title}
                status={<Status value={batch.status} />}
                meta={batch.file.filename || '草稿（发送前需附附件或样例文件）'}
                footer={`${batch.receipts.filter((item) => item.status === '已接收').length}/${batch.receipts.length} 人已签收`}
              />
            )
          })}
        </SelectionList>

        <Panel className="flex min-h-0 min-w-0 flex-col overflow-hidden">
          <ScrollArea
            key={creating ? 'new-handoff' : (selectedBatch?.id ?? 'empty')}
            className="app-detail-view min-h-0 flex-1"
            contentClassName="flex flex-col p-4"
          >
            {creating ? (
              <HandoffComposerForm
                batches={batches}
                tasks={tasks}
                sourceTaskOptions={sourceTaskOptions}
                disciplines={disciplines}
                appointments={appointments}
                peopleById={peopleById}
                handoffDraft={handoffDraft}
                setHandoffDraft={setHandoffDraft}
                handoffFile={handoffFile}
                setHandoffFile={setHandoffFile}
                recipientRows={recipientRows}
                setRecipientRows={setRecipientRows}
                onSubmitHandoff={onSubmitHandoff}
              />
            ) : selectedBatch ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-supporting text-muted-foreground">
                      批次 {selectedBatch.batchNo} · {selectedBatch.versionNo} ·{' '}
                      <span className="tabular">
                        {selectedBatch.sentAt
                          ? `发送 ${selectedBatch.sentAt.slice(0, 16).replace('T', ' ')}`
                          : '未发送'}
                      </span>
                    </p>
                    <h2 className="mt-1 text-detail-title font-semibold wrap-anywhere text-foreground">
                      {selectedBatch.title}
                    </h2>
                    <p className="mt-1 text-control leading-relaxed text-muted-foreground">
                      来源任务：{tasks.find((task) => task.id === selectedBatch.sourceTaskId)?.title ?? '已归档任务'} ·
                      提供人：{peopleById.get(selectedBatch.providerId)}
                    </p>
                  </div>
                  <Status value={selectedBatch.status} />
                </div>

                <div className="relative flex flex-wrap items-start gap-x-3 gap-y-2 overflow-hidden rounded-xl border border-border bg-card p-3.5">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-border bg-muted/60 text-muted-foreground">
                    <FileText size={17} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1 basis-[12rem]">
                    <strong className="block break-all text-control font-semibold text-foreground">
                      {selectedBatch.file.filename || '待补充附件'}
                    </strong>
                    <small className="mt-0.5 block text-supporting text-muted-foreground">
                      {selectedBatch.versionNo} · {bytes(selectedBatch.file.size)} ·{' '}
                      {selectedBatch.file.changeNote || '无版本说明'}
                    </small>
                  </div>
                  <span className="basis-full text-supporting text-muted-foreground sm:basis-auto">
                    适用：{selectedBatch.effectiveObject}
                  </span>
                </div>

                <dl className="grid gap-3 rounded-xl border border-border bg-muted/30 p-3 sm:grid-cols-2">
                  <KeyValue label="内容深度">{selectedBatch.contentDepth}</KeyValue>
                  <KeyValue label="要求日期">
                    <span className="tabular">{selectedBatch.requiredDate}</span>
                  </KeyValue>
                  <KeyValue label="接收专业">
                    {[
                      ...new Set(selectedBatch.receipts.map((item) => disciplineById.get(item.recipientDisciplineId))),
                    ].join('、')}
                  </KeyValue>
                  <KeyValue label="换版影响">{selectedBatch.impactNote || '首次发送'}</KeyValue>
                </dl>

                <div>
                  <SectionHeading
                    level={3}
                    title="接收签收记录"
                    description={`${selectedBatch.receipts.length} 人`}
                  />
                  <div className="mt-2 divide-y divide-border rounded-xl border border-border">
                    {selectedBatch.receipts.map((receipt) => (
                      <article key={receipt.id} className="space-y-2 p-3">
                        <div className="flex flex-wrap items-center gap-3">
                          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-supporting font-semibold text-accent-foreground">
                            {peopleById.get(receipt.recipientId)?.slice(0, 1) ?? '人'}
                          </span>
                          <div className="min-w-0 flex-1">
                            <strong className="block truncate text-control font-medium text-foreground">
                              {disciplineById.get(receipt.recipientDisciplineId)} ·{' '}
                              {peopleById.get(receipt.recipientId)}
                            </strong>
                            <small className="mt-0.5 block text-supporting text-muted-foreground">
                              {receipt.processedAt
                                ? receipt.processedAt.slice(0, 16).replace('T', ' ')
                                : '等待接收主办办理'}
                            </small>
                          </div>
                          <Status value={receipt.status} />
                        </div>
                        {receipt.note ? (
                          <p className="text-control leading-relaxed text-muted-foreground">{receipt.note}</p>
                        ) : null}
                        {receipt.recipientId === actorId && receipt.status === '待接收' ? (
                          <ReceiptActions
                            onDecide={(decision, note) =>
                              onDecideReceipt(selectedBatch.id, receipt.id, decision, note)
                            }
                          />
                        ) : null}
                      </article>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {selectedBatch.providerId === actorId && selectedBatch.status === '草稿' ? (
                    <Button type="button" onClick={() => onSendHandoff(selectedBatch.id)}>
                      <Send size={14} aria-hidden="true" />
                      发送提资
                    </Button>
                  ) : null}
                  {selectedBatch.providerId === actorId && selectedBatch.status !== '草稿' ? (
                    <Button variant="outline" type="button" onClick={() => onStartNewHandoff(selectedBatch)}>
                      换版补发新批次
                      <ArrowRight size={14} aria-hidden="true" />
                    </Button>
                  ) : null}
                </div>
                {selectedBatch.basedOnBatchId ? (
                  <p className="text-supporting leading-relaxed text-muted-foreground">
                    本批次基于{' '}
                    {batches.find((item) => item.id === selectedBatch.basedOnBatchId)?.versionNo ?? '旧版本'}
                    ；旧批次的签收及退回证据不会修改。
                  </p>
                ) : null}
              </div>
            ) : (
              <DetailPlaceholder
                icon={<FileText size={22} strokeWidth={1.5} aria-hidden="true" />}
                title="选择或编制一份提资单"
                detail="发送后每位指定接收主办分别签收或退回；提资结果会保留版本和回执。"
                items={[
                  {
                    icon: <FileText size={15} aria-hidden="true" />,
                    title: '提资文件',
                    detail: '核对版本号、文件名和适用专业。',
                  },
                  {
                    icon: <UsersRound size={15} aria-hidden="true" />,
                    title: '接收对象',
                    detail: '查看每位接收主办的签收或退回状态。',
                  },
                ]}
              />
            )}
          </ScrollArea>
        </Panel>
      </WorkspaceSplit>
    </div>
  )
}

function ReceiptActions({ onDecide }: { onDecide: (decision: '已接收' | '已退回', note: string) => void }) {
  const [note, setNote] = useState('')
  const noteId = useId()
  return (
    <div className="rounded-lg border border-border bg-muted/30 p-3">
      <FormField label="核验说明" htmlFor={noteId}>
        <Input
          id={noteId}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="退回时写明缺项或矛盾"
        />
      </FormField>
      <div className="mt-2 flex flex-wrap justify-end gap-2">
        <Button variant="outline" size="sm" type="button" onClick={() => onDecide('已退回', note)}>
          退回补充
        </Button>
        <Button size="sm" type="button" onClick={() => onDecide('已接收', note)}>
          <Check size={13} aria-hidden="true" />
          签收
        </Button>
      </div>
    </div>
  )
}
