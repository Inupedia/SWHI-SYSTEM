import { Building2, Eye, FolderKanban, Pencil, Plus, RefreshCw, Trash2 } from '@swhi/system-ui/icons'
import {
  Button,
  ContentSurface,
  IconButton,
  PageToolbar,
  SearchInput,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  ToneBadge,
  ToolbarGroup,
} from '@swhi/system-ui'
import { Empty, Loading, Pager, RecordTableRow, TableViewport } from '@swhi/system-ui/patterns'
import type {
  EngineeringArchiveRecord,
  ProjectArchiveRecord,
} from '@/services/enterprise-archiving'
import { ArchiveProjectEnterLink } from './ArchiveProjectEnterLink'

export function EngineeringArchiveCard({
  mode,
  canWriteEnterprise,
  engSearchDraft,
  setEngSearchDraft,
  engineeringLoading,
  engineerings,
  selectedEngineeringId,
  engineeringPage,
  engineeringPageSize,
  engineeringTotal,
  onSearch,
  onRefresh,
  onCreate,
  onSelectEngineering,
  onInspect,
  onEdit,
  onPage,
  onPageSize,
}: {
  mode: string
  canWriteEnterprise: boolean
  engSearchDraft: string
  setEngSearchDraft: (val: string) => void
  engineeringLoading: boolean
  engineerings: EngineeringArchiveRecord[]
  selectedEngineeringId: string | null
  engineeringPage: number
  engineeringPageSize: number
  engineeringTotal: number
  onSearch: () => void
  onRefresh: () => void
  onCreate: () => void
  onSelectEngineering: (id: string | null) => void
  onInspect: (record: EngineeringArchiveRecord) => void
  onEdit: (record: EngineeringArchiveRecord) => void
  onPage: (page: number) => void
  onPageSize: (size: number) => void
}) {
  return (
    <ContentSurface variant="card" className="flex min-h-0 flex-col" aria-label="工程建档列表">
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Building2 size={15} className="shrink-0 text-muted-foreground" aria-hidden="true" />
          <strong className="whitespace-nowrap text-section-title font-semibold text-foreground">
            工程建档
          </strong>
          <ToneBadge tone={mode === 'enterprise' ? 'success' : 'neutral'}>
            {mode === 'enterprise' ? '企业在线' : '离线只读'}
          </ToneBadge>
        </div>
        <div className="flex items-center gap-1.5">
          <IconButton
            type="button"
            variant="outline"
            size="sm"
            aria-label="刷新工程列表"
            tooltip="刷新"
            onClick={onRefresh}
            disabled={engineeringLoading}
          >
            <RefreshCw
              size={13}
              className={engineeringLoading ? 'animate-spin' : ''}
              aria-hidden="true"
            />
          </IconButton>
          <Button type="button" size="sm" disabled={!canWriteEnterprise} onClick={onCreate}>
            <Plus size={14} aria-hidden="true" />
            新建工程
          </Button>
        </div>
      </div>
      <PageToolbar
        variant="attached"
        aria-label="工程建档筛选"
        search={
          <SearchInput
            id="enterprise-engineering-search"
            aria-label="搜索工程名称"
            placeholder="搜索工程名称（回车查询）"
            value={engSearchDraft}
            onChange={setEngSearchDraft}
            onSubmit={onSearch}
          />
        }
      />

      <div className="min-h-0 flex-1">
        {engineeringLoading ? (
          <Loading />
        ) : engineerings.length === 0 ? (
          <Empty
            fill
            title="暂无工程档案"
            detail="可点击右上角“新建工程”发起企业工程建档，或调整搜索条件。"
          />
        ) : (
          <TableViewport className="h-full rounded-none border-0" aria-label="工程档案表">
            <Table containerProps={null} className="min-w-[520px]">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>工程编码 / 名称</TableHead>
                  <TableHead>类型 / 等别</TableHead>
                  <TableHead className="text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {engineerings.map((eng) => {
                  const active = selectedEngineeringId === eng.id
                  return (
                    <RecordTableRow
                      key={eng.id}
                      data-selected={active ? 'true' : undefined}
                      className={active ? 'bg-accent/40' : undefined}
                    >
                      <TableCell>
                        <div className="space-y-0.5">
                          <p className="text-control font-medium text-foreground">
                            {eng.engineeringName}
                          </p>
                          <p className="text-caption tabular text-muted-foreground">
                            {eng.engineeringCode || '待生成编码'} · ID: {eng.id}
                          </p>
                        </div>
                      </TableCell>
                      <TableCell className="text-supporting text-muted-foreground">
                        <div>{eng.engineeringTypeName || eng.engineeringType || '未设置'}</div>
                        <div className="text-caption">
                          {[eng.engineeringGrade, eng.engineeringScale].filter(Boolean).join(' · ') ||
                            '—'}
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            type="button"
                            variant={active ? 'default' : 'outline'}
                            size="sm"
                            onClick={() => onSelectEngineering(active ? null : eng.id)}
                          >
                            {active ? '查看全部' : `项目 (${eng.projectCount || '0'})`}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={`查看工程 ${eng.engineeringName} 详情`}
                            onClick={() => onInspect(eng)}
                          >
                            <Eye size={14} aria-hidden="true" />
                          </Button>
                          {mode === 'enterprise' && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              aria-label={`编辑工程 ${eng.engineeringName}`}
                              onClick={() => onEdit(eng)}
                            >
                              <Pencil size={14} aria-hidden="true" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </RecordTableRow>
                  )
                })}
              </TableBody>
            </Table>
          </TableViewport>
        )}
      </div>

      <div className="border-t border-border px-3 py-2">
        <Pager
          page={engineeringPage}
          size={engineeringPageSize}
          total={engineeringTotal}
          onPage={onPage}
          onSize={onPageSize}
        />
      </div>
    </ContentSurface>
  )
}

export function ProjectArchiveCard({
  mode,
  referenceSource,
  canWriteEnterprise,
  selectedEngineeringId,
  projSearchDraft,
  setProjSearchDraft,
  projectLoading,
  projects,
  projectPage,
  projectPageSize,
  projectTotal,
  onSearch,
  onClearEngineering,
  onRefresh,
  onCreate,
  onInspect,
  onEdit,
  onPage,
  onPageSize,
}: {
  mode: string
  referenceSource: string
  canWriteEnterprise: boolean
  selectedEngineeringId: string | null
  projSearchDraft: string
  setProjSearchDraft: (val: string) => void
  projectLoading: boolean
  projects: ProjectArchiveRecord[]
  projectPage: number
  projectPageSize: number
  projectTotal: number
  onSearch: () => void
  onClearEngineering: () => void
  onRefresh: () => void
  onCreate: () => void
  onInspect: (record: ProjectArchiveRecord) => void
  onEdit: (record: ProjectArchiveRecord) => void
  onPage: (page: number) => void
  onPageSize: (size: number) => void
}) {
  return (
    <ContentSurface variant="card" className="flex min-h-0 flex-col" aria-label="项目建档列表">
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2.5">
        <div className="flex items-center gap-2">
          <FolderKanban size={15} className="shrink-0 text-muted-foreground" aria-hidden="true" />
          <strong className="whitespace-nowrap text-section-title font-semibold text-foreground">
            {selectedEngineeringId ? '工程下项目建档' : '全部项目建档'}
          </strong>
          <ToneBadge tone={referenceSource === 'enterprise' ? 'info' : 'neutral'}>
            {referenceSource === 'enterprise' ? '企业同步' : '内置参照'}
          </ToneBadge>
        </div>
        <div className="flex items-center gap-1.5">
          <IconButton
            type="button"
            variant="outline"
            size="sm"
            aria-label="刷新项目列表"
            tooltip="刷新"
            onClick={onRefresh}
            disabled={projectLoading}
          >
            <RefreshCw
              size={13}
              className={projectLoading ? 'animate-spin' : ''}
              aria-hidden="true"
            />
          </IconButton>
          <Button
            type="button"
            size="sm"
            disabled={!canWriteEnterprise || !selectedEngineeringId}
            tooltip={
              selectedEngineeringId
                ? '在所选工程下新建项目'
                : '请先在左侧工程建档中选择工程'
            }
            onClick={onCreate}
          >
            <Plus size={14} aria-hidden="true" />
            新建项目
          </Button>
        </div>
      </div>
      <PageToolbar
        variant="attached"
        aria-label="项目建档筛选"
        search={
          <SearchInput
            id="enterprise-project-search"
            aria-label="搜索项目名称"
            placeholder="搜索项目名称（回车查询）"
            value={projSearchDraft}
            onChange={setProjSearchDraft}
            onSubmit={onSearch}
          />
        }
        end={
          selectedEngineeringId ? (
            <ToolbarGroup>
              <Button type="button" variant="outline" onClick={onClearEngineering}>
                清除工程筛选
              </Button>
            </ToolbarGroup>
          ) : undefined
        }
      />

      <div className="min-h-0 flex-1">
        {projectLoading ? (
          <Loading />
        ) : projects.length === 0 ? (
          <Empty
            fill
            title="暂无项目档案"
            detail="可选择左侧工程后点击“新建项目”完成项目建档。"
          />
        ) : (
          <TableViewport className="h-full rounded-none border-0" aria-label="项目档案表">
            <Table containerProps={null} className="min-w-[520px]">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>项目编码 / 名称</TableHead>
                  <TableHead>建设阶段 / 设总</TableHead>
                  <TableHead className="text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {projects.map((proj) => (
                  <RecordTableRow key={proj.id}>
                    <TableCell>
                      <div className="space-y-0.5">
                        <p className="text-control font-medium text-foreground">{proj.projectName}</p>
                        <p className="text-caption tabular text-muted-foreground">
                          {proj.projectCode || '待生成编码'} · ID: {proj.id}
                        </p>
                      </div>
                    </TableCell>
                    <TableCell className="text-supporting text-muted-foreground">
                      <div>{proj.constructionStage || '未设置阶段'}</div>
                      <div className="text-caption">
                        {proj.chiefUserName ||
                          (proj.chiefUserId ? `用户 ${proj.chiefUserId}` : '未指派设总')}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label={`查看项目 ${proj.projectName} 详情`}
                          onClick={() => onInspect(proj)}
                        >
                          <Eye size={14} aria-hidden="true" />
                        </Button>
                        <ArchiveProjectEnterLink projectId={proj.id} projectName={proj.projectName} />
                        {mode === 'enterprise' && (
                          <>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              aria-label={`编辑项目 ${proj.projectName}`}
                              onClick={() => onEdit(proj)}
                            >
                              <Pencil size={14} aria-hidden="true" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              aria-label={`删除项目 ${proj.projectName}`}
                              disabled
                              tooltip="企业接口标注本期不支持项目删除"
                            >
                              <Trash2 size={14} aria-hidden="true" />
                            </Button>
                          </>
                        )}
                      </div>
                    </TableCell>
                  </RecordTableRow>
                ))}
              </TableBody>
            </Table>
          </TableViewport>
        )}
      </div>

      <div className="border-t border-border px-3 py-2">
        <Pager
          page={projectPage}
          size={projectPageSize}
          total={projectTotal}
          onPage={onPage}
          onSize={onPageSize}
        />
      </div>
    </ContentSurface>
  )
}
