import { useRef } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays, Check, ChevronDown, ListTree, Plus, Send, Users } from '@swhi/system-ui/icons'
import { AppPage, Button, PageHeader, Panel, ScrollArea, SearchInput, ToneBadge, cn } from '@swhi/system-ui'
import {
  BackLink,
  Empty,
  SectionHeading,
  SelectionList,
  SelectionListEmpty,
  SelectionRow,
  Status,
  WorkspaceChoice,
  WorkspaceSplit,
  onTableViewportKeyDown,
} from '@swhi/system-ui/patterns'
import { EnterpriseSessionGate } from '@/adapters/EnterpriseSessionGate'
import { usePmDataMode } from '@/adapters/data-mode'
import { DomainGate } from '@/app/DataGate'
import type { DomainStoreKey } from '@/app/domain-stores'
import { dateText } from '@/app/utils'
import { EnterpriseDispatchWorkspace } from './tasks/EnterpriseDispatchWorkspace'
import { TaskDispatchDetailSection } from './tasks/TaskDispatchDetailSection'
import { personName, useTaskDispatchState } from './tasks/useTaskDispatchState'

const PLANNING_AND_DISPATCH: readonly DomainStoreKey[] = ['planning', 'dispatch']

export function TaskDispatch() {
  const { mode } = usePmDataMode()
  if (mode === 'enterprise') {
    return (
      <EnterpriseSessionGate>
        <EnterpriseDispatchWorkspace />
      </EnterpriseSessionGate>
    )
  }
  return (
    <DomainGate domains={PLANNING_AND_DISPATCH}>
      <PreviewTaskDispatchWorkspace />
    </DomainGate>
  )
}

function PreviewTaskDispatchWorkspace() {
  const detailRef = useRef<HTMLElement>(null)
  const state = useTaskDispatchState()
  const {
    projectId,
    stageId,
    production,
    dispatchData,
    params,
    setParams,
    search,
    setSearch,
    selectedTaskIdForPackage,
    setSelectedTaskId,
    parentTaskId,
    form,
    editing,
    setEditing,
    busy,
    confirm,
    project,
    stage,
    publishedPlan,
    allPlanNodes,
    packages,
    visiblePackages,
    selectedPackage,
    objectRefOptions,
    tasks,
    selectedTask,
    people,
    candidatesFor,
    canManage,
    rows,
    selectedAssignments,
    review,
    leafCount,
    submittableLeafCount,
    editableTask,
    canDispatch,
    canSubmitReview,
    dispatchStateLabel,
    step2Completed,
    step3Completed,
    selectedIsParent,
    selectedCollaborators,
    formTotalDays,
    startNew,
    editSelected,
    save,
    removeTask,
    sendToReview,
    dispatch,
    patchForm,
    updateTaskDates,
    patchAssignment,
    addCollaborator,
  } = state

  if (!project || !stage || !publishedPlan || !selectedPackage || !dispatchData) {
    return (
      <AppPage layout="viewport">
        <Panel className="flex flex-1 flex-col p-4">
          <Empty
            fill
            title="暂无可拆分的批准工作包"
            detail="请先完成项目团队任命，并在策划计划中发布含专业工作包的批准版本。"
            action={<BackLink to={`/projects/${projectId}/stages/${stageId}/planning`} label="查看策划计划" />}
          />
        </Panel>
      </AppPage>
    )
  }

  return (
    <AppPage layout="viewport" className="max-xl:h-auto max-xl:overflow-visible">
      <PageHeader
        title="任务分解与派工"
        description="由已发布基线驱动拆解与派工，实际投入按岗位分别填写，不自动平均分配。"
        meta={
          <>
            <ToneBadge tone="brand">{publishedPlan.versionNo} 批准基线</ToneBadge>
            <ToneBadge tone="neutral">{packages.length} 个批准工作包</ToneBadge>
          </>
        }
      />

      <WorkspaceSplit className="min-h-0 flex-1 lg:grid-cols-[minmax(0,17.5rem)_minmax(0,1fr)]">
        <SelectionList
          title="批准工作包"
          count={`${visiblePackages.length} 项`}
          icon={<ListTree />}
          ariaLabel="批准专业工作包"
          toolbar={
            <SearchInput
              id="dispatch-search"
              size="sm"
              aria-label="搜索工作包"
              shortcut="/"
              placeholder="搜索工作包名称或专业"
              value={search}
              onChange={setSearch}
            />
          }
          empty={
            visiblePackages.length ? undefined : (
              <SelectionListEmpty
                title="没有匹配的工作包"
                detail="从已批准计划发布的工作包会显示在这里。"
              />
            )
          }
          footer={
            <div className="flex items-center justify-between gap-2">
              <span className="truncate">由 {publishedPlan.versionNo} 引用</span>
              <span className="shrink-0 font-medium text-foreground">
                负责人 {people.find((person) => person.id === selectedPackage.ownerId)?.name ?? '待任命'}
              </span>
            </div>
          }
        >
          {visiblePackages.map((node) => {
            const count = dispatchData.tasks.filter((task) => task.sourceWorkPackageId === node.id).length
            return (
              <SelectionRow
                key={node.id}
                selected={node.id === selectedPackage.id}
                onClick={() => {
                  if (node.id === selectedPackage.id) return
                  const applySwitch = () => {
                    const next = new URLSearchParams(params)
                    next.set('packageId', node.id)
                    setParams(next, { replace: true })
                    setSelectedTaskId('')
                    setEditing(false)
                  }
                  if (!editing) {
                    applySwitch()
                    return
                  }
                  void confirm({
                    title: '放弃当前编辑并切换工作包？',
                    description: '当前任务草稿的未保存修改将会丢失。',
                    confirmLabel: '放弃并切换',
                    tone: 'danger',
                  }).then((confirmed) => {
                    if (confirmed) applySwitch()
                  })
                }}
                overline={
                  <>
                    <ToneBadge tone="brand">
                      {production?.disciplines.find((item) => item.id === node.disciplineId)?.name ?? '专业'}
                    </ToneBadge>
                    <span className="tabular">{count} 项任务</span>
                  </>
                }
                title={node.name}
                meta={<span className="tabular">{dateText(node.startDate)} – {dateText(node.endDate)}</span>}
              />
            )
          })}
        </SelectionList>

        <Panel key={selectedPackage.id} className="app-detail-view flex min-h-0 min-w-0 flex-col overflow-hidden">
          <header className="shrink-0 border-b border-border">
            <div className="px-5 py-4">
              <SectionHeading
                title={selectedPackage.name}
                badge={
                  <span className="tabular text-supporting font-normal text-muted-foreground">
                    {dateText(selectedPackage.startDate)} – {dateText(selectedPackage.endDate)}
                  </span>
                }
                description={`${selectedPackage.scope || '按批准专业范围拆分'} · 成果：${selectedPackage.outputRequirement || '待填写'}`}
                actions={
                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant="outline" size="sm" type="button" disabled={!canManage || busy} onClick={() => startNew()}>
                      <Plus size={14} />
                      新增任务
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      type="button"
                      disabled={!canManage || busy || !submittableLeafCount || !canSubmitReview}
                      onClick={sendToReview}
                    >
                      <Send size={14} />
                      提交负荷核对
                    </Button>
                    {canDispatch && (
                      <Button size="sm" type="button" disabled={busy} onClick={dispatch}>
                        <Check size={14} />
                        正式派工
                      </Button>
                    )}
                  </div>
                }
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border/60 bg-surface-secondary/45 px-5 py-2.5 text-supporting">
              <ol className="flex flex-wrap items-center gap-2" aria-label="派工流程阶段">
                <li className="inline-flex items-center gap-1.5 font-medium text-foreground">
                  <span className="grid size-4 place-items-center rounded-full bg-primary text-caption font-semibold text-primary-foreground">
                    1
                  </span>
                  专业分解
                </li>
                <li aria-hidden="true" className="h-px w-4 shrink-0 bg-border" />
                <li className={cn('inline-flex items-center gap-1.5', step2Completed ? 'font-medium text-foreground' : 'text-muted-foreground')}>
                  <span
                    className={cn(
                      'grid size-4 place-items-center rounded-full text-caption font-semibold',
                      step2Completed ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground',
                    )}
                  >
                    2
                  </span>
                  跨项目核对
                </li>
                <li aria-hidden="true" className="h-px w-4 shrink-0 bg-border" />
                <li className={cn('inline-flex items-center gap-1.5', step3Completed ? 'font-medium text-foreground' : 'text-muted-foreground')}>
                  <span
                    className={cn(
                      'grid size-4 place-items-center rounded-full text-caption font-semibold',
                      step3Completed ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground',
                    )}
                  >
                    3
                  </span>
                  正式派工
                </li>
              </ol>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-supporting text-muted-foreground">
                <span>
                  {dispatchStateLabel}
                  {canManage && tasks.length > 0 && !submittableLeafCount ? ' · 已派工任务可在「任务办理」继续' : ''}
                </span>
                {review && (
                  <>
                    <span className="hidden text-border sm:inline" aria-hidden="true">
                      |
                    </span>
                    <span className="hidden sm:inline">
                      快照 {review.arrangementSnapshot.length} 项 · 资源版本 {review.resourceRevision}
                    </span>
                    <Button asChild variant="link" size="sm" className="h-auto p-0 text-supporting font-medium text-primary">
                      <Link to={`/resources?reviewId=${encodeURIComponent(review.id)}`}>查看负荷核对</Link>
                    </Button>
                  </>
                )}
              </div>
            </div>

            {(!canManage || (canManage && submittableLeafCount > 0 && !canSubmitReview)) && (
              <div
                className={cn(
                  'border-t border-border/60 px-5 py-2 text-supporting leading-relaxed',
                  !canManage ? 'bg-muted/30 text-muted-foreground' : 'bg-warning-soft/65 text-warning',
                )}
              >
                {!canManage
                  ? '仅当前工作包的有效负责人可调整任务与岗位安排。'
                  : `当前负荷核对状态为“${review?.status}”；完成本轮处理后才能提交新安排。`}
              </div>
            )}
          </header>

          <div className="grid min-h-0 flex-1 grid-cols-1 max-xl:auto-rows-max xl:grid-cols-[minmax(0,1fr)_minmax(360px,1.06fr)] xl:grid-rows-[minmax(0,1fr)]">
            <section className="flex min-h-0 min-w-0 flex-col" aria-label="专业任务树">
              <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-border/70 px-4">
                <div className="flex min-w-0 items-center gap-2">
                  <h3 className="truncate text-supporting font-semibold text-foreground">任务与岗位安排</h3>
                  <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-supporting tabular text-muted-foreground">
                    {rows.length} 项
                  </span>
                </div>
                <span className="shrink-0 text-supporting text-muted-foreground">预计工日 / 状态</span>
              </div>

              <ScrollArea
                className="min-h-0 flex-1"
                contentClassName="p-2.5"
                viewportProps={{
                  role: 'region',
                  tabIndex: 0,
                  onKeyDown: onTableViewportKeyDown,
                  'aria-label': '专业任务树滚动区域',
                }}
              >
                {rows.length ? (
                  <div role="list" aria-label="专业任务树" className="space-y-1">
                    {rows.map(({ task, depth }) => {
                      const assignmentRows = dispatchData.assignments.filter((item) => item.taskId === task.id)
                      const selected = task.id === selectedTaskIdForPackage
                      const parent = tasks.some((item) => item.parentTaskId === task.id)
                      return (
                        <div role="listitem" key={task.id}>
                          <WorkspaceChoice
                            className="flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left data-[selected=true]:ring-1 data-[selected=true]:ring-inset data-[selected=true]:ring-primary/20"
                            selected={selected}
                            onClick={() => {
                              const applyTaskSwitch = () => {
                                setSelectedTaskId(task.id)
                                setEditing(false)
                                if (window.matchMedia('(max-width: 1279px)').matches) {
                                  window.setTimeout(
                                    () =>
                                      detailRef.current?.scrollIntoView({
                                        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
                                          ? 'auto'
                                          : 'smooth',
                                        block: 'start',
                                      }),
                                    40,
                                  )
                                }
                              }
                              if (!editing || task.id === selectedTaskIdForPackage) {
                                applyTaskSwitch()
                                return
                              }
                              void confirm({
                                title: '放弃当前编辑并切换任务？',
                                description: '当前任务草稿的未保存修改将会丢失。',
                                confirmLabel: '放弃并切换',
                                tone: 'danger',
                              }).then((confirmed) => {
                                if (confirmed) applyTaskSwitch()
                              })
                            }}
                          >
                            <span className="flex min-w-0 flex-1 items-start gap-2" style={{ paddingLeft: depth * 16 }}>
                              <span className={cn('mt-1 h-4 w-px shrink-0 bg-border', depth === 0 && 'hidden')} aria-hidden="true" />
                              {parent ? (
                                <ChevronDown size={14} className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                              ) : (
                                <span
                                  className={cn(
                                    'mt-1.5 size-1.5 shrink-0 rounded-full',
                                    selected ? 'bg-primary' : 'bg-muted-foreground/55',
                                  )}
                                  aria-hidden="true"
                                />
                              )}
                              <span className="min-w-0">
                                <strong className="line-clamp-2 text-control font-semibold leading-5 text-foreground">
                                  {task.title}
                                </strong>
                                <small className="mt-0.5 block truncate text-supporting text-muted-foreground">
                                  {personName(assignmentRows, '设计主办', people)} /{' '}
                                  {personName(assignmentRows, '校核主办', people)} /{' '}
                                  {personName(assignmentRows, '审查主办', people)}
                                </small>
                              </span>
                            </span>
                            <span className="flex shrink-0 flex-col items-end gap-1">
                              <strong className="tabular text-control font-semibold text-foreground">
                                {parent ? '汇总' : `${task.plannedDays || 0} 工日`}
                              </strong>
                              {parent ? <ToneBadge tone="neutral">父任务</ToneBadge> : <Status value={task.dispatchState ?? '编制中'} />}
                            </span>
                          </WorkspaceChoice>
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <div className="p-4">
                    <Empty
                      title="还没有专业任务"
                      detail="从批准工作包开始，先拆分可交付的专业任务；一个成果组只建立一条任务主记录。"
                      action={
                        <Button size="sm" type="button" disabled={!canManage} onClick={() => startNew()}>
                          <Plus size={14} />
                          新增任务
                        </Button>
                      }
                    />
                  </div>
                )}
              </ScrollArea>
            </section>

            <TaskDispatchDetailSection
              detailRef={detailRef}
              editing={editing}
              onCancelEditing={() => setEditing(false)}
              selectedTask={selectedTask}
              parentTaskId={parentTaskId}
              publishedPlan={publishedPlan}
              allPlanNodes={allPlanNodes}
              selectedAssignments={selectedAssignments}
              selectedCollaborators={selectedCollaborators}
              editableTask={editableTask}
              people={people}
              onEditSelected={editSelected}
              onStartNew={startNew}
              onClearSelectedTask={() => setSelectedTaskId('')}
              onRemoveTask={removeTask}
              form={form}
              formTotalDays={formTotalDays}
              selectedPackage={selectedPackage}
              selectedIsParent={selectedIsParent}
              objectRefOptions={objectRefOptions}
              canManage={canManage}
              busy={busy}
              candidatesFor={candidatesFor}
              patchForm={patchForm}
              updateTaskDates={updateTaskDates}
              patchAssignment={patchAssignment}
              addCollaborator={addCollaborator}
              onSubmit={save}
            />
          </div>

          <footer className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-border bg-surface-secondary/25 px-5 py-2.5 text-supporting text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays size={14} aria-hidden="true" />
              批准工作包：{dateText(selectedPackage.startDate)} – {dateText(selectedPackage.endDate)} · 叶任务{' '}
              <span className="tabular font-medium text-foreground">{leafCount}</span> 项
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Users size={14} aria-hidden="true" />
              人员任命按岗位记录；父任务只汇总，叶任务进入负荷核对
            </span>
          </footer>
        </Panel>
      </WorkspaceSplit>
    </AppPage>
  )
}
