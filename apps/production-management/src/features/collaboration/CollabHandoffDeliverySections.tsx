import { useEffect, useMemo, useState } from 'react'
import { matchesWorkspaceSearch } from '@swhi/system-ui/lib/workspace-search'
import { Button, Input, Panel, ScrollArea, ToneBadge } from '@swhi/system-ui'
import {
  DetailPlaceholder,
  FormField,
  KeyValue,
  SectionHeading,
  SelectionList,
  SelectionListEmpty,
  SelectionRow,
  WorkspaceSplit,
} from '@swhi/system-ui/patterns'
import {
  ArrowRight,
  Check,
  FileText,
  MessageSquare,
  PackageCheck,
  Plus,
  Send,
  UsersRound,
  X,
} from '@swhi/system-ui/icons'
import type { StageWorkflowSnapshot } from '@/integration/collab-workflow-api'

function statusTone(status: string): 'neutral' | 'brand' | 'success' | 'warning' | 'danger' {
  if (status === 'accepted' || status === 'archived') return 'success'
  if (status === 'rejected') return 'danger'
  return 'warning'
}

function handoffStatusLabel(status: 'sent' | 'accepted' | 'rejected') {
  return status === 'accepted' ? '已接收' : status === 'rejected' ? '已退回' : '待接收'
}

export interface CollabHandoffsSectionProps {
  snapshot: StageWorkflowSnapshot
  busy: boolean
  isEnterpriseHost: boolean
  search: string
  statusFilter: 'all' | 'sent' | 'accepted'
  onOpenCreateHandoff: () => void
  onDecideHandoff: (
    handoffId: string,
    decision: 'accepted' | 'rejected',
    note: string,
  ) => Promise<void>
  onOpenGroupMessage: (msgId?: string | null) => Promise<void>
}

export function CollabHandoffsSection({
  snapshot,
  busy,
  isEnterpriseHost,
  search,
  statusFilter,
  onOpenCreateHandoff,
  onDecideHandoff,
  onOpenGroupMessage,
}: CollabHandoffsSectionProps) {
  const [selectedId, setSelectedId] = useState<string>(snapshot.handoffs[0]?.id ?? '')
  const [handoffNote, setHandoffNote] = useState('')

  const filteredHandoffs = useMemo(
    () =>
      snapshot.handoffs.filter((item) => {
        if (statusFilter !== 'all' && item.status !== statusFilter) return false
        return matchesWorkspaceSearch(
          search,
          item.title,
          item.fromDiscipline,
          item.toDiscipline,
          item.senderName,
          item.receiverName,
          item.description,
        )
      }),
    [search, snapshot.handoffs, statusFilter],
  )

  const selected =
    filteredHandoffs.find((item) => item.id === selectedId) ?? filteredHandoffs[0]

  useEffect(() => {
    setHandoffNote('')
  }, [selected?.id])

  return (
    <WorkspaceSplit className="h-full min-h-0 flex-1">
      <SelectionList
        title="跨专业提资单"
        count={`${filteredHandoffs.length} 批`}
        icon={<UsersRound />}
        ariaLabel="跨专业提资列表"
        empty={
          filteredHandoffs.length ? undefined : (
            <SelectionListEmpty
              title={search.trim() || statusFilter !== 'all' ? '没有匹配的提资单' : '暂无跨专业提资'}
              detail={
                search.trim() || statusFilter !== 'all'
                  ? '调整搜索词或筛选状态后再试。'
                  : '锁定上游图纸或计算参数后，可向下游专业发出正式提资单。'
              }
              action={
                !search.trim() && statusFilter === 'all' ? (
                  <Button size="sm" onClick={onOpenCreateHandoff}>
                    <Plus size={14} />
                    发起跨专业提资
                  </Button>
                ) : undefined
              }
            />
          )
        }
      >
        {filteredHandoffs.map((h) => (
          <SelectionRow
            key={h.id}
            selected={selected?.id === h.id}
            onClick={() => setSelectedId(h.id)}
            overline={
              <>
                <span className="font-medium text-foreground">
                  {h.fromDiscipline} → {h.toDiscipline}
                </span>
                <ToneBadge tone={statusTone(h.status)}>{handoffStatusLabel(h.status)}</ToneBadge>
              </>
            }
            title={h.title}
            meta={`提资 ${h.senderName} · 接收 ${h.receiverName}`}
            footer={
              <>
                <span className="tabular">{h.attachments.length} 份提资文件</span>
                <span className="tabular">{h.createdAt.slice(0, 10)}</span>
              </>
            }
          />
        ))}
      </SelectionList>

      <Panel className="flex min-h-0 min-w-0 flex-col overflow-hidden">
        {!selected ? (
          <DetailPlaceholder
            icon={<Send size={22} strokeWidth={1.6} aria-hidden="true" />}
            title="选择提资单查看签收详情"
            detail="查看提资专业与接收专业交接说明、锁定文件与接收签收意见。"
          />
        ) : (
          <ScrollArea
            key={selected.id}
            className="app-detail-view min-h-0 flex-1"
            contentClassName="space-y-4 p-4 pb-5"
          >
            <div className="border-b border-border/80 pb-3.5">
              <SectionHeading
                title={selected.title}
                badge={
                  <ToneBadge tone={statusTone(selected.status)}>
                    {handoffStatusLabel(selected.status)}
                  </ToneBadge>
                }
                actions={
                  isEnterpriseHost ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void onOpenGroupMessage(selected.messageId)}
                    >
                      <MessageSquare size={14} />
                      在项目群定位讨论
                    </Button>
                  ) : undefined
                }
              />
            </div>

            <div className="grid items-center gap-3 rounded-lg bg-surface-secondary/55 p-3.5 sm:grid-cols-[1fr_auto_1fr]">
              <div>
                <span className="block text-supporting text-muted-foreground">提资专业与发出人</span>
                <strong className="mt-0.5 block text-control font-semibold text-foreground">
                  {selected.fromDiscipline}专业 · {selected.senderName}
                </strong>
              </div>
              <ArrowRight size={16} className="hidden text-muted-foreground sm:block" aria-hidden="true" />
              <div>
                <span className="block text-supporting text-muted-foreground">接收专业与签收人</span>
                <strong className="mt-0.5 block text-control font-semibold text-foreground">
                  {selected.toDiscipline}专业 · {selected.receiverName}
                </strong>
              </div>
            </div>

            {selected.description ? (
              <div className="space-y-1">
                <span className="text-supporting font-semibold text-foreground">接口边界与提资说明</span>
                <p className="rounded-lg bg-surface-secondary/45 px-3.5 py-2.5 text-control leading-relaxed text-foreground">
                  {selected.description}
                </p>
              </div>
            ) : null}

            <div className="space-y-2">
              <span className="text-supporting font-semibold text-foreground">
                提资锁定文件（{selected.attachments.length}）
              </span>
              {selected.attachments.length > 0 ? (
                <div className="divide-y divide-border/70 rounded-lg border border-border/80 bg-card">
                  {selected.attachments.map((att, idx) => (
                    <div
                      key={`${att.ref.resourceId}-${idx}`}
                      className="flex items-center gap-2 px-3 py-2 text-control"
                    >
                      <FileText size={14} className="shrink-0 text-primary" aria-hidden="true" />
                      <span className="truncate font-medium text-foreground">
                        {att.name ?? att.ref.resourceId}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-supporting text-muted-foreground">无关联文件记录。</p>
              )}
            </div>

            {selected.status === 'sent' ? (
              <section
                className="space-y-3 rounded-lg border border-border/85 bg-surface-secondary/45 p-3.5"
                aria-label="提资签收确认"
              >
                <FormField label="接收核验或退回意见">
                  <Input
                    value={handoffNote}
                    onChange={(e) => setHandoffNote(e.target.value)}
                    placeholder="核对高程、坐标、荷载边界条件后填写签收说明"
                  />
                </FormField>
                <div className="flex flex-wrap justify-end gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void onDecideHandoff(selected.id, 'rejected', handoffNote.trim()).then(() =>
                        setHandoffNote(''),
                      )
                    }
                  >
                    <X size={13} />
                    退回修改
                  </Button>
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      void onDecideHandoff(selected.id, 'accepted', handoffNote.trim()).then(() =>
                        setHandoffNote(''),
                      )
                    }
                  >
                    <Check size={13} />
                    确认接收提资
                  </Button>
                </div>
              </section>
            ) : (
              <div className="rounded-lg bg-surface-secondary/45 px-3.5 py-2.5 text-supporting">
                <strong className="font-semibold text-foreground">
                  签收结论：{handoffStatusLabel(selected.status)}
                </strong>
                <p className="mt-0.5 text-muted-foreground">
                  {selected.decidedByName ? `签收人 ${selected.decidedByName}` : '已处理'}
                  {selected.decidedAt ? ` · ${selected.decidedAt.slice(0, 16).replace('T', ' ')}` : ''}
                  {selected.decisionNote ? ` — ${selected.decisionNote}` : ''}
                </p>
              </div>
            )}
          </ScrollArea>
        )}
      </Panel>
    </WorkspaceSplit>
  )
}

export function CollabDeliveriesSection({
  snapshot,
  isEnterpriseHost,
  search,
  onOpenCreateDelivery,
  onOpenGroupMessage,
}: {
  snapshot: StageWorkflowSnapshot
  isEnterpriseHost: boolean
  search: string
  onOpenCreateDelivery: () => void
  onOpenGroupMessage: (msgId?: string | null) => Promise<void>
}) {
  const [selectedId, setSelectedId] = useState<string>(snapshot.deliveries[0]?.id ?? '')

  const filteredDeliveries = useMemo(
    () =>
      snapshot.deliveries.filter((d) =>
        matchesWorkspaceSearch(search, d.title, d.summary, d.createdByName),
      ),
    [search, snapshot.deliveries],
  )

  const selected =
    filteredDeliveries.find((d) => d.id === selectedId) ?? filteredDeliveries[0]
  const taskById = useMemo(
    () => new Map(snapshot.tasks.map((t) => [t.id, t])),
    [snapshot.tasks],
  )

  return (
    <WorkspaceSplit className="h-full min-h-0 flex-1">
      <SelectionList
        title="交付与归档批次"
        count={`${filteredDeliveries.length} 批`}
        icon={<PackageCheck />}
        ariaLabel="成果交付与归档列表"
        empty={
          filteredDeliveries.length ? undefined : (
            <SelectionListEmpty
              title={search.trim() ? '没有匹配的归档批次' : '尚无正式归档批次'}
              detail={
                search.trim()
                  ? '更换搜索关键词后再试。'
                  : '设计任务完成三审校审后，可在此汇聚锁定版本建立正式交付归档批次。'
              }
              action={
                !search.trim() ? (
                  <Button size="sm" onClick={onOpenCreateDelivery}>
                    <PackageCheck size={14} />
                    新建交付归档
                  </Button>
                ) : undefined
              }
            />
          )
        }
      >
        {filteredDeliveries.map((d) => (
          <SelectionRow
            key={d.id}
            selected={selected?.id === d.id}
            onClick={() => setSelectedId(d.id)}
            overline={
              <ToneBadge tone={statusTone(d.status)}>
                {d.status === 'archived' ? '已归档' : '草稿'}
              </ToneBadge>
            }
            title={d.title}
            meta={`经办 ${d.createdByName} · 关联任务 ${d.taskIds.length} 项`}
            footer={
              <>
                <span className="tabular">{d.attachments.length} 份成果</span>
                <span className="tabular">{(d.archivedAt ?? d.createdAt).slice(0, 10)}</span>
              </>
            }
          />
        ))}
      </SelectionList>

      <Panel className="flex min-h-0 min-w-0 flex-col overflow-hidden">
        {!selected ? (
          <DetailPlaceholder
            icon={<PackageCheck size={22} strokeWidth={1.6} aria-hidden="true" />}
            title="选择交付归档批次"
            detail="查看正式成果归档说明、纳入归档的审查通过任务及锁定文件清单。"
          />
        ) : (
          <ScrollArea
            key={selected.id}
            className="app-detail-view min-h-0 flex-1"
            contentClassName="space-y-4 p-4 pb-5"
          >
            <div className="border-b border-border/80 pb-3.5">
              <SectionHeading
                title={selected.title}
                badge={
                  <ToneBadge tone={statusTone(selected.status)}>
                    {selected.status === 'archived' ? '已归档' : '草稿'}
                  </ToneBadge>
                }
                actions={
                  isEnterpriseHost ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void onOpenGroupMessage(selected.messageId)}
                    >
                      <MessageSquare size={14} />
                      查看群归档卡片
                    </Button>
                  ) : undefined
                }
              />
            </div>

            <dl className="grid gap-3 rounded-lg bg-surface-secondary/55 p-3.5 sm:grid-cols-3">
              <KeyValue label="归档经办人">{selected.createdByName}</KeyValue>
              <KeyValue label="纳入审查任务">
                <span className="tabular">{selected.taskIds.length} 项</span>
              </KeyValue>
              <KeyValue label="归档日期">
                <span className="tabular">
                  {(selected.archivedAt ?? selected.createdAt).slice(0, 10)}
                </span>
              </KeyValue>
            </dl>

            {selected.summary ? (
              <div className="space-y-1">
                <span className="text-supporting font-semibold text-foreground">交付与归档说明</span>
                <p className="rounded-lg bg-surface-secondary/45 px-3.5 py-2.5 text-control leading-relaxed text-foreground">
                  {selected.summary}
                </p>
              </div>
            ) : null}

            {selected.taskIds.length > 0 ? (
              <div className="space-y-2">
                <span className="text-supporting font-semibold text-foreground">
                  关联审查通过任务（{selected.taskIds.length}）
                </span>
                <div className="divide-y divide-border/70 rounded-lg border border-border/80 bg-card">
                  {selected.taskIds.map((id) => {
                    const task = taskById.get(id)
                    return (
                      <div key={id} className="flex items-center justify-between gap-2 px-3 py-2">
                        <span className="truncate text-control font-medium text-foreground">
                          {task?.title ?? id}
                        </span>
                        {task ? <ToneBadge tone="neutral">{task.discipline}</ToneBadge> : null}
                      </div>
                    )
                  })}
                </div>
              </div>
            ) : null}
          </ScrollArea>
        )}
      </Panel>
    </WorkspaceSplit>
  )
}
