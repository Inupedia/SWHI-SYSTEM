import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useShallow } from 'zustand/react/shallow'
import { ArrowDownToLine, Check, Clock3 } from '@swhi/system-ui/icons'
import {
  AppPage,
  Button,
  ContentSurface,
  Item,
  ItemContent,
  ItemDescription,
  ItemTitle,
  PageHeader,
  ScrollArea,
  Textarea,
  messageOf,
  notify,
} from '@swhi/system-ui'
import {
  Empty,
  FormField,
  KeyValue,
  SectionHeading,
  SelectionList,
  SelectionListEmpty,
  SelectionRow,
  Status,
  WorkspaceSplit,
  onTableViewportKeyDown,
} from '@swhi/system-ui/patterns'
import { matchesWorkspaceSearch } from '@swhi/system-ui/lib/workspace-search'
import { exportCsvFile } from '@/app/utils'
import { useOperations } from '@/stores/operations'
import { useProduction } from '@/stores/production'
import type { ActualHourEntry } from '@/types/domain'
import { HoursReviewToolbar, type ReviewTab } from './hours/HoursReviewToolbar'

export { PersonalHours } from './hours/PersonalHoursView'

export function HoursReview() {
  const production = useProduction((state) => state.data)
  const actorId = useProduction((state) => state.actorId)
  const operations = useOperations((state) => state.data)
  const actions = useOperations(
    useShallow((state) => ({
      verifyHours: state.verifyHours,
      approveHours: state.approveHours,
    })),
  )
  const [params, setParams] = useSearchParams()
  const search = params.get('q') ?? ''
  const personFilter = params.get('person') ?? ''
  const departmentFilter = params.get('department') ?? ''
  const stageFilter = params.get('stage') ?? ''
  const periodFilter = params.get('period') ?? ''

  const updateParam = (key: string, value: string) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (value) next.set(key, value)
        else next.delete(key)
        return next
      },
      { replace: true },
    )

  const clearFilters = () =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        for (const key of ['department', 'person', 'stage', 'period']) next.delete(key)
        return next
      },
      { replace: true },
    )

  const chooseTab = (value: string) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        next.set('tab', value)
        next.delete('batch')
        return next
      },
      { replace: true },
    )

  const selectBatch = (tab: string, batchId: string) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        next.set('tab', tab)
        next.set('batch', batchId)
        return next
      },
      { replace: true },
    )

  const activeTab: ReviewTab =
    params.get('tab') === 'approval'
      ? 'approval'
      : params.get('tab') === 'history'
        ? 'history'
        : 'verification'

  const [noteByBatch, setNoteByBatch] = useState<Record<string, string>>({})
  const batches = operations?.batches ?? []
  const byId = new Map((production?.people ?? []).map((person) => [person.id, person.name]))
  const projectById = new Map(
    (production?.projects ?? []).map((project) => [project.id, project.name]),
  )
  const selectedId = params.get('batch') ?? ''

  const filtered = batches
    .filter((batch) =>
      activeTab === 'verification'
        ? batch.verifierId === actorId && batch.status === '待专业核对'
        : activeTab === 'approval'
          ? batch.approverId === actorId && batch.status === '待正式审批'
          : batch.verifierId === actorId ||
            batch.approverId === actorId ||
            batch.submitterId === actorId,
    )
    .filter((batch) => {
      const submitter = production?.people.find((person) => person.id === batch.submitterId)
      const stageKey = `${batch.projectId}::${batch.stageId}`
      const overlapsPeriod =
        !periodFilter ||
        (batch.periodStart.slice(0, 7) <= periodFilter &&
          batch.periodEnd.slice(0, 7) >= periodFilter)
      return (
        matchesWorkspaceSearch(
          search,
          submitter?.name,
          projectById.get(batch.projectId),
          batch.periodStart,
          batch.periodEnd,
        ) &&
        (!personFilter || batch.submitterId === personFilter) &&
        (!departmentFilter || submitter?.department === departmentFilter) &&
        (!stageFilter || stageKey === stageFilter) &&
        overlapsPeriod
      )
    })

  const selected = filtered.find((batch) => batch.id === selectedId) ?? filtered[0]
  const note = selected ? (noteByBatch[selected.id] ?? '') : ''
  const canDecide = Boolean(
    selected &&
      ((activeTab === 'verification' &&
        selected.status === '待专业核对' &&
        selected.verifierId === actorId) ||
        (activeTab === 'approval' &&
          selected.status === '待正式审批' &&
          selected.approverId === actorId)),
  )

  const lines =
    selected?.lineIds
      .map((id) => operations?.entries.find((entry) => entry.id === id))
      .filter((entry): entry is ActualHourEntry => Boolean(entry)) ?? []

  const run = (conclusion: '通过' | '退回') => {
    if (!selected) return
    try {
      if (activeTab === 'verification') actions.verifyHours(selected.id, actorId, conclusion, note)
      else actions.approveHours(selected.id, actorId, conclusion, note)
      notify.success(conclusion === '通过' ? '工时批次已通过' : '批次已退回填报人修改', {
        description: conclusion === '通过' ? '下一环节待办已更新。' : '提交版本与本次意见已保留。',
      })
      setNoteByBatch((current) => ({ ...current, [selected.id]: '' }))
    } catch (cause) {
      notify.error(messageOf(cause, '办理失败，请检查后重试。'))
    }
  }

  const exportCsv = () => {
    if (!selected) return
    const rows = lines.map((line) => [
      byId.get(selected.submitterId) ?? '',
      projectById.get(selected.projectId) ?? '',
      production?.disciplines.find((item) => item.id === selected.disciplineId)?.name ?? '',
      line.workDate,
      production?.tasks.find((task) => task.id === line.taskId)?.title ?? '',
      line.workCategory,
      String(line.hours),
      line.content,
    ])
    exportCsvFile(
      `工时批次-${selected.id}.csv`,
      ['填报人', '项目', '专业', '日期', '任务', '类别', '小时', '工作内容'],
      rows,
    )
    notify.info('已导出当前工时批次明细 CSV。')
  }

  if (!production || !operations) return null

  const correctedSource = selected?.reversalOfBatchId
    ? batches.find((item) => item.id === selected.reversalOfBatchId)
    : undefined

  const verificationCount = batches.filter(
    (item) => item.verifierId === actorId && item.status === '待专业核对',
  ).length
  const approvalCount = batches.filter(
    (item) => item.approverId === actorId && item.status === '待正式审批',
  ).length
  const historyCount = batches.filter(
    (item) =>
      item.verifierId === actorId ||
      item.approverId === actorId ||
      item.submitterId === actorId,
  ).length

  const hasActiveFilters = Boolean(
    search.trim() || departmentFilter || personFilter || stageFilter || periodFilter,
  )

  return (
    <AppPage layout="viewport" className="max-lg:pb-24">
      <PageHeader title="工时核对与审批" />

      <ContentSurface variant="card" className="flex min-h-0 flex-1 flex-col">
        <HoursReviewToolbar
          activeTab={activeTab}
          verificationCount={verificationCount}
          approvalCount={approvalCount}
          historyCount={historyCount}
          search={search}
          departmentFilter={departmentFilter}
          personFilter={personFilter}
          stageFilter={stageFilter}
          periodFilter={periodFilter}
          people={production.people}
          stages={production.stages}
          projectById={projectById}
          onChooseTab={chooseTab}
          onUpdateParam={updateParam}
          onClearFilters={clearFilters}
        />

        <WorkspaceSplit className="min-h-0 flex-1 gap-0 rounded-none border-0 shadow-none">
          <SelectionList
            className="rounded-none border-0 border-border shadow-none max-lg:border-b lg:border-r"
            title={
              activeTab === 'verification'
                ? '待专业核对'
                : activeTab === 'approval'
                  ? '待正式审批'
                  : '历史批次'
            }
            count={`${filtered.length} 项`}
            icon={<Clock3 />}
            ariaLabel="工时批次列表"
            empty={
              filtered.length ? undefined : (
                <SelectionListEmpty
                  title={hasActiveFilters ? '没有符合筛选条件的批次' : '当前没有待办批次'}
                  detail={
                    hasActiveFilters
                      ? '请调整或清除筛选条件后再查看。'
                      : '当前账号在此环节暂无待处理工时批次。'
                  }
                  action={
                    hasActiveFilters ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          updateParam('q', '')
                          clearFilters()
                        }}
                      >
                        清除筛选
                      </Button>
                    ) : undefined
                  }
                />
              )
            }
          >
            {filtered.map((batch) => (
              <SelectionRow
                key={batch.id}
                selected={selected?.id === batch.id}
                onClick={() => selectBatch(activeTab, batch.id)}
                title={byId.get(batch.submitterId) ?? '未知人员'}
                status={<Status value={batch.status} />}
                meta={`${projectById.get(batch.projectId)} · ${production.disciplines.find((item) => item.id === batch.disciplineId)?.name}`}
                footer={
                  <>
                    <span className="truncate tabular">
                      {batch.periodStart} 至 {batch.periodEnd}
                    </span>
                    <span className="shrink-0 tabular">{batch.totalHours.toFixed(2)} 小时</span>
                  </>
                }
              />
            ))}
          </SelectionList>

          {selected ? (
            <div className="flex min-h-0 min-w-0 flex-col bg-card">
              <ScrollArea
                className="flex-1"
                contentClassName="space-y-4 p-4 pb-6 lg:p-5 lg:pb-6"
                viewportProps={{
                  role: 'region',
                  tabIndex: 0,
                  onKeyDown: onTableViewportKeyDown,
                  'aria-label': '工时批次详情',
                }}
              >
                <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border/80 pb-3.5">
                  <div className="min-w-0">
                    <h2 className="text-balance text-detail-title font-semibold text-foreground">
                      {projectById.get(selected.projectId)} ·{' '}
                      {production.stages.find((item) => item.id === selected.stageId)?.name}
                    </h2>
                    <p className="mt-1 text-control leading-relaxed text-muted-foreground">
                      {byId.get(selected.submitterId)} ·{' '}
                      {production.disciplines.find((item) => item.id === selected.disciplineId)?.name}
                      专业 · <span className="tabular">{selected.periodStart} 至 {selected.periodEnd}</span>
                    </p>
                  </div>
                  <Status value={selected.status} />
                </header>

                <dl className="grid gap-3 rounded-md bg-surface-secondary/65 p-3.5 sm:grid-cols-2 lg:grid-cols-4">
                  <KeyValue label="本批次合计">
                    <span className="flex items-baseline gap-1">
                      <span className="tabular text-detail-title font-semibold text-foreground">
                        {selected.totalHours.toFixed(2)}
                      </span>
                      <small className="text-supporting font-normal text-muted-foreground">小时</small>
                    </span>
                  </KeyValue>
                  <KeyValue label="核对人">{byId.get(selected.verifierId)}</KeyValue>
                  <KeyValue label="生产审批人">{byId.get(selected.approverId)}</KeyValue>
                  <KeyValue label="当前版本">R{selected.revision}</KeyValue>
                </dl>

                <section className="space-y-2">
                  <SectionHeading level={3} title="批次工时明细" />
                  <div className="divide-y divide-border/80 rounded-md bg-surface-secondary/50" role="list" aria-label="批次工时明细">
                    {lines.map((line) => (
                      <div role="listitem" key={line.id}>
                        <Item className="rounded-none px-3.5 py-2.5">
                          <ItemContent className="min-w-0 gap-1">
                            <div className="flex min-w-0 items-start justify-between gap-3">
                              <ItemTitle className="min-w-0 wrap-anywhere font-medium">
                                {production.tasks.find((task) => task.id === line.taskId)?.title ?? '任务已归档'}
                              </ItemTitle>
                              <span className="shrink-0 text-control font-semibold tabular text-foreground">
                                {line.hours.toFixed(2)} 小时
                              </span>
                            </div>
                            <ItemDescription>{line.content}</ItemDescription>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-supporting text-muted-foreground">
                              <time className="tabular" dateTime={line.workDate}>{line.workDate}</time>
                              <span>{line.workCategory}</span>
                            </div>
                          </ItemContent>
                        </Item>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="space-y-2.5 border-t border-border/80 pt-3.5">
                  <SectionHeading level={3} title="核对与审批留痕" />
                  <div className="grid gap-3 rounded-md bg-surface-secondary/60 p-3.5 sm:grid-cols-2">
                    <div>
                      <span className="text-supporting font-medium text-muted-foreground">专业核对意见</span>
                      <p className="mt-0.5 text-control leading-relaxed text-foreground">{selected.verificationNote || '尚未核对'}</p>
                    </div>
                    <div>
                      <span className="text-supporting font-medium text-muted-foreground">正式审批意见</span>
                      <p className="mt-0.5 text-control leading-relaxed text-foreground">{selected.approvalNote || '尚未审批'}</p>
                    </div>
                    {selected.correctionReason ? (
                      <div>
                        <span className="text-supporting font-medium text-muted-foreground">更正原因</span>
                        <p className="mt-0.5 text-control leading-relaxed text-foreground">
                          {selected.correctionReason} · 原批次{' '}
                          {correctedSource ? `${correctedSource.periodStart} 至 ${correctedSource.periodEnd}` : '先前版本'}
                        </p>
                      </div>
                    ) : null}
                    {selected.revisions.map((revision) => (
                      <div key={revision.revision} className="border-t border-border/70 pt-2 sm:col-span-2">
                        <span className="block text-supporting tabular text-muted-foreground">
                          R{revision.revision} · {revision.savedAt.slice(0, 16).replace('T', ' ')}
                        </span>
                        <p className="mt-0.5 text-control leading-relaxed text-foreground">
                          {revision.reason} ·{' '}
                          <span className="tabular">
                            {revision.lines.reduce((sum, line) => sum + line.hours, 0).toFixed(2)}
                          </span>{' '}
                          小时
                        </p>
                      </div>
                    ))}
                  </div>
                </section>

                {canDecide ? (
                  <section className="space-y-2.5 border-t border-border/80 pt-3.5">
                    <SectionHeading
                      level={3}
                      title={activeTab === 'verification' ? '专业核对结论' : '生产管理审批结论'}
                    />
                    <FormField label="办理依据 / 退回意见" htmlFor="hours-review-note" required>
                      <Textarea
                        id="hours-review-note"
                        rows={3}
                        value={note}
                        onChange={(event) =>
                          setNoteByBatch((current) => ({ ...current, [selected.id]: event.target.value }))
                        }
                        placeholder="请记录核对依据；退回时写明需修改的明细"
                        className="min-h-20 text-control"
                      />
                    </FormField>
                  </section>
                ) : null}

                <Button variant="ghost" size="sm" className="px-2 text-muted-foreground" type="button" onClick={exportCsv}>
                  <ArrowDownToLine size={14} aria-hidden="true" />
                  导出本批次明细
                </Button>
              </ScrollArea>

              {canDecide ? (
                <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border bg-card p-3 max-lg:hidden">
                  <Button variant="outline" type="button" disabled={!note.trim()} onClick={() => run('退回')}>
                    退回填报人
                  </Button>
                  <Button type="button" disabled={!note.trim()} onClick={() => run('通过')}>
                    <Check size={14} aria-hidden="true" />
                    {activeTab === 'verification' ? '核对通过' : '正式审批通过'}
                  </Button>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="flex min-h-0 flex-col bg-card p-4">
              <Empty
                fill
                title="选择工时批次"
                detail="从左侧列表选择待办或历史批次，核对工时明细与审批意见。"
              />
            </div>
          )}
        </WorkspaceSplit>
      </ContentSurface>

      {canDecide ? (
        <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-end gap-2 border-t border-border bg-card/95 p-3 shadow-float backdrop-blur-sm lg:hidden print:hidden">
          <Button variant="outline" type="button" disabled={!note.trim()} onClick={() => run('退回')}>
            退回填报人
          </Button>
          <Button type="button" disabled={!note.trim()} onClick={() => run('通过')}>
            <Check size={14} aria-hidden="true" />
            {activeTab === 'verification' ? '核对通过' : '正式审批通过'}
          </Button>
        </div>
      ) : null}
    </AppPage>
  )
}
