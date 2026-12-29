import { Link } from 'react-router-dom'
import { FileDown, FilePlus2, LayoutGrid, List, RefreshCw, Table2 } from '@swhi/system-ui/icons'
import {
  AppPage,
  Button,
  ContentSurface,
  PageHeader,
  PageToolbar,
  RecordDrawer,
  ScrollArea,
  SearchInput,
  SegmentedControl,
  SelectControl,
  ToneBadge,
  ToolbarGroup,
  cn,
} from '@swhi/system-ui'
import {
  Empty,
  Failure,
  KeyValue,
  Loading,
  Pager,
  ProjectStatus,
  TaskProgress,
  onTableViewportKeyDown,
} from '@swhi/system-ui/patterns'
import { dateText, stagePath } from '@/app/utils'
import { EnterpriseArchivingPanel } from './projects/enterprise/EnterpriseArchivingPanel'
import { ProjectFilterDialog } from './projects/ProjectFilterDialog'
import {
  ProjectCardsView,
  ProjectListView,
  ProjectTableView,
} from './projects/ProjectResultsViews'
import { useProjectsWorkspace } from './projects/useProjectsWorkspace'

export function Projects() {
  const ws = useProjectsWorkspace()
  if (!ws.data) return null

  const {
    data,
    list,
    listSource,
    listLoading,
    listError,
    actorId,
    params,
    scrollRootRef,
    selectedIds,
    exporting,
    preview,
    query,
    workspaceTab,
    view,
    draft,
    updateDraft,
    savedParams,
    visibleProjects,
    activeFilterCount,
    regions,
    basins,
    stageNames,
  } = ws

  const previewProject =
    view === 'table'
      ? visibleProjects.find(({ project }) => project.id === preview.record.id)
      : undefined
  const selectedPageCount = visibleProjects.filter(({ project }) =>
    selectedIds.includes(project.id),
  ).length
  const allVisibleSelected =
    visibleProjects.length > 0 && selectedPageCount === visibleProjects.length
  const hasSomeSelected = selectedPageCount > 0 && !allVisibleSelected
  const isFiltered = Boolean(query.search) || activeFilterCount > 0
  const paramsString = params.toString()

  return (
    <AppPage layout="viewport">
      <PageHeader
        title="全部项目"
        meta={
          <ToneBadge tone="brand">
            {listLoading ? '正在核对访问范围' : `${list.total} 个授权项目`}
          </ToneBadge>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl
              ariaLabel="项目工作区模式"
              value={workspaceTab}
              onValueChange={(next) =>
                ws.changeWorkspaceTab(next === 'archiving' ? 'archiving' : 'projects')
              }
              options={[
                { value: 'projects', label: '项目列表' },
                { value: 'archiving', label: '工程与项目建档' },
              ]}
            />
            {workspaceTab !== 'archiving' ? (
              <>
                <Button
                  variant="outline"
                  className="max-sm:w-(--control-height-sm) max-sm:gap-0 max-sm:px-0"
                  onClick={ws.refreshProjects}
                  disabled={listLoading}
                  tooltip="刷新项目列表"
                >
                  <RefreshCw size={14} className={listLoading ? 'animate-spin' : ''} />
                  <span className="max-sm:sr-only">刷新</span>
                </Button>
                <Button
                  variant="outline"
                  className="max-sm:w-(--control-height-sm) max-sm:gap-0 max-sm:px-0"
                  type="button"
                  onClick={() => void ws.downloadProjectCsv()}
                  disabled={exporting}
                  tooltip={exporting ? '正在导出筛选结果' : '导出筛选结果'}
                >
                  <FileDown size={14} />
                  <span className="max-sm:sr-only">{exporting ? '正在导出' : '导出清单'}</span>
                </Button>
                <Button asChild>
                  <Link to="/applications/new">
                    <FilePlus2 size={14} />
                    发起立项
                  </Link>
                </Button>
              </>
            ) : null}
          </div>
        }
      />

      {workspaceTab === 'archiving' ? (
        <EnterpriseArchivingPanel />
      ) : (
        <>
          <ContentSurface
            variant="card"
            data-list-source={listSource}
            aria-label="项目浏览与筛选"
          >
            <PageToolbar
              variant="attached"
              collapseBelow={900}
              aria-label="项目筛选与视图"
              search={
                <SearchInput
                  id="project-search"
                  aria-label="项目名称或编码"
                  shortcut="/"
                  placeholder="搜索项目名称、编码（回车筛选）"
                  value={draft.search}
                  onChange={(search) => {
                    updateDraft({ search })
                    if (!search.trim() && query.search) ws.change({ search: '' })
                  }}
                  onSubmit={() => ws.applySearch()}
                />
              }
              filters={({ isCompact }) => (
                <ToolbarGroup>
                  {!isCompact ? (
                    <>
                      <SelectControl
                        label="状态"
                        width="narrow"
                        value={draft.status}
                        onChange={(status) => {
                          updateDraft({ status })
                          ws.change({ status })
                        }}
                        options={['全部状态', '进行中', '已关闭'].map((label, index) => ({
                          value: index ? label : '',
                          label,
                        }))}
                      />
                      <SelectControl
                        label="工程类型"
                        width="narrow"
                        value={draft.type}
                        onChange={(type) => {
                          updateDraft({ type })
                          ws.change({ type })
                        }}
                        options={['全部类型', '水库工程', '河道治理', '灌区工程'].map(
                          (label, index) => ({
                            value: index ? label : '',
                            label,
                          }),
                        )}
                      />
                    </>
                  ) : null}
                  <ProjectFilterDialog
                    isCompact={isCompact}
                    activeFilterCount={activeFilterCount}
                    draft={draft}
                    regions={regions}
                    basins={basins}
                    people={data.people}
                    stageNames={stageNames}
                    actorId={actorId}
                    savedParams={savedParams}
                    onUpdateDraft={updateDraft}
                    onChangeQuery={ws.change}
                    onApplySearch={ws.applySearch}
                    onApplySavedView={ws.applySavedView}
                  />
                </ToolbarGroup>
              )}
              end={
                <SegmentedControl
                  ariaLabel="项目显示方式"
                  value={view}
                  onValueChange={ws.changeView}
                  options={[
                    { value: 'cards', label: '卡片', icon: <LayoutGrid size={14} aria-hidden="true" /> },
                    { value: 'list', label: '列表', icon: <List size={14} aria-hidden="true" /> },
                    { value: 'table', label: '表格', icon: <Table2 size={14} aria-hidden="true" /> },
                  ]}
                />
              }
            />

            {listError ? (
              <Failure testId="projects-list-error" error={listError} retry={ws.refreshProjects} />
            ) : null}

            {view === 'table' && selectedIds.length > 0 && (
              <div
                className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-border bg-surface-secondary/60 px-3.5 py-2"
                aria-live="polite"
              >
                <strong className="text-control font-semibold tabular text-foreground">
                  {selectedIds.length} 个项目已选
                </strong>
                <Button
                  size="xs"
                  type="button"
                  onClick={() => void ws.downloadProjectCsv(true)}
                  disabled={exporting}
                >
                  <FileDown size={13} />
                  导出已选项目
                </Button>
                <Button
                  variant="ghost"
                  size="xs"
                  className="text-muted-foreground"
                  type="button"
                  onClick={() => ws.setSelectedIds([])}
                >
                  清除选择
                </Button>
              </div>
            )}

            <ScrollArea
              ref={scrollRootRef}
              className={cn('flex-1', view === 'table' && 'lg:[&>[data-orientation=vertical]]:hidden')}
              contentClassName={cn(view === 'cards' ? 'p-4' : 'p-0', view === 'table' && 'lg:h-full')}
              viewportProps={{
                className: view === 'table' ? 'lg:overflow-y-hidden!' : undefined,
                'aria-busy': listLoading,
                role: 'region',
                'aria-label': '授权项目结果',
                tabIndex: 0,
                onKeyDown: onTableViewportKeyDown,
              }}
            >
              {listLoading && !list.ids.length ? (
                <div className="p-4">
                  <Loading />
                </div>
              ) : !listLoading && !listError && list.total === 0 ? (
                <Empty
                  fill
                  variant={isFiltered ? 'search' : 'locked'}
                  title={isFiltered ? '没有符合条件的项目' : '暂无授权项目'}
                  detail={
                    isFiltered
                      ? '调整项目名称、状态或工程类型、区域与流域筛选后重试。'
                      : '可点击右上角“发起立项”申请新项目，或等待管理员授予项目权限。'
                  }
                  action={
                    isFiltered ? (
                      <Button variant="outline" size="sm" type="button" onClick={ws.clearFilters}>
                        清除筛选
                      </Button>
                    ) : undefined
                  }
                />
              ) : !listLoading && !listError && !visibleProjects.length ? (
                <Empty
                  fill
                  variant="locked"
                  title="项目阶段暂不可见"
                  detail="当前身份的项目权限已变化，请刷新列表后重试。"
                />
              ) : (
                <div
                  key={view}
                  data-project-view={view}
                  className={cn(
                    'app-view',
                    view === 'table' && 'lg:flex lg:h-full lg:min-h-0 lg:flex-col',
                  )}
                >
                  {view === 'cards' ? (
                    <ProjectCardsView items={visibleProjects} paramsString={paramsString} />
                  ) : view === 'list' ? (
                    <ProjectListView items={visibleProjects} paramsString={paramsString} />
                  ) : (
                    <ProjectTableView
                      items={visibleProjects}
                      paramsString={paramsString}
                      selectedIds={selectedIds}
                      allVisibleSelected={allVisibleSelected}
                      hasSomeSelected={hasSomeSelected}
                      onToggleAll={ws.toggleVisibleProjects}
                      onToggleRow={ws.toggleProject}
                      onOpenPreview={preview.openPreview}
                    />
                  )}
                </div>
              )}
            </ScrollArea>

            {list.total > 0 ? (
              <Pager
                page={query.page}
                size={query.pageSize}
                total={list.total}
                onPage={(page) => ws.change({ page })}
                onSize={(pageSize) => ws.change({ pageSize })}
              />
            ) : null}
          </ContentSurface>

          {previewProject ? (
            <RecordDrawer
              open={preview.record.open}
              onClose={preview.closePreview}
              triggerRef={preview.triggerRef}
              title={previewProject.project.name}
              description={`项目快览 · ${previewProject.project.code}`}
              action={
                <Button asChild className="w-full">
                  <Link
                    to={stagePath(previewProject.project.id, previewProject.stage.id)}
                    state={{ from: `/projects?${paramsString}` }}
                  >
                    打开项目
                  </Link>
                </Button>
              }
            >
              <ProjectStatus value={previewProject.project.status} />
              <TaskProgress
                className="mt-4"
                value={previewProject.summary.rate}
                label="阶段任务完成率"
                emptyLabel="暂无任务"
                detail={
                  <span className="tabular">
                    {previewProject.summary.done} / {previewProject.summary.total} 项已完成
                  </span>
                }
              />
              <dl className="mt-4 grid gap-4">
                <KeyValue label="当前阶段">{previewProject.stage.name}</KeyValue>
                <KeyValue label="项目设总">{previewProject.lead?.name ?? '待任命'}</KeyValue>
                <KeyValue label="下个计划节点">
                  {previewProject.node
                    ? `${previewProject.node.title} · ${dateText(previewProject.node.date)}`
                    : '暂无待完成节点'}
                </KeyValue>
              </dl>
            </RecordDrawer>
          ) : null}
        </>
      )}
    </AppPage>
  )
}
