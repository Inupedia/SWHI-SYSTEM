import { Link } from 'react-router-dom'
import { ArrowRight, FolderPlus } from '@swhi/system-ui/icons'
import {
  Button,
  ContentSurface,
  ControlSizeProvider,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Input,
  PageToolbar,
  ScrollArea,
  SearchInput,
  SelectControl,
  ToneBadge,
  ToolbarFilterPopover,
  ToolbarGroup,
} from '@swhi/system-ui'
import { Empty, FormField, Select, Status } from '@swhi/system-ui/patterns'
import type { AggregatedMaterialItem } from '@/services/materials'
import {
  MATERIAL_BUSINESS_USAGES,
  MATERIAL_FILE_FORMATS,
  MATERIAL_ROOT_CATEGORIES,
  type MaterialRootCategory,
} from '@/types/dictionaries'
import type { Discipline } from '@/types/domain'

export function NewMaterialFolderDialog({
  open,
  onOpenChange,
  category,
  setCategory,
  name,
  setName,
  onSave,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  category: MaterialRootCategory
  setCategory: (cat: MaterialRootCategory) => void
  name: string
  setName: (name: string) => void
  onSave: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline" className="gap-1.5" type="button">
          <FolderPlus size={14} />
          新建子目录
        </Button>
      </DialogTrigger>
      <ControlSizeProvider value="default">
        <DialogContent
          className="sm:max-w-md"
          footer={
            <DialogFooter>
              <Button variant="outline" type="button" onClick={() => onOpenChange(false)}>
                取消
              </Button>
              <Button type="button" disabled={!name.trim()} onClick={onSave}>
                保存目录
              </Button>
            </DialogFooter>
          }
        >
          <DialogHeader>
            <DialogTitle>新建来源材料子目录</DialogTitle>
            <DialogDescription className="sr-only">
              在「商务」或「设计」分类下建立项目所需子目录。
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Select
              label="所属根目录"
              width="standard"
              value={category}
              onChange={(value) => setCategory(value as MaterialRootCategory)}
              options={MATERIAL_ROOT_CATEGORIES.map((value) => ({ value, label: `${value}类` }))}
            />
            <FormField label="子目录名称" htmlFor="new-material-folder-name" required>
              <Input
                id="new-material-folder-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="例如：地勘基础资料、水文测验成果"
                maxLength={60}
              />
            </FormField>
          </div>
        </DialogContent>
      </ControlSizeProvider>
    </Dialog>
  )
}

export function MaterialsOverviewPanel({
  items,
  disciplines,
  search,
  setSearch,
  overviewModuleFilter,
  setOverviewModuleFilter,
  usageFilter,
  setUsageFilter,
  formatFilter,
  setFormatFilter,
  setDisciplineFilter,
  overviewFilterCount,
}: {
  items: AggregatedMaterialItem[]
  disciplines: Discipline[]
  search: string
  setSearch: (val: string) => void
  overviewModuleFilter: string
  setOverviewModuleFilter: (val: string) => void
  usageFilter: string
  setUsageFilter: (val: string) => void
  formatFilter: string
  setFormatFilter: (val: string) => void
  setDisciplineFilter: (val: string) => void
  overviewFilterCount: number
}) {
  const resetOverviewFilters = () => {
    setOverviewModuleFilter('')
    setUsageFilter('')
    setFormatFilter('')
    setDisciplineFilter('')
  }

  const sourceOptions = [
    { value: '', label: '全部来源' },
    ...['来源材料', '跨专业协同', '任务成果', '成果交付归档', '标准表单'].map((v) => ({
      value: v,
      label: v,
    })),
  ]
  const usageOptions = [
    { value: '', label: '全部用途' },
    ...MATERIAL_BUSINESS_USAGES.map((v) => ({ value: v, label: v })),
  ]
  const formatOptions = [
    { value: '', label: '全部形式' },
    ...MATERIAL_FILE_FORMATS.map((v) => ({ value: v, label: v })),
  ]

  return (
    <ContentSurface variant="card" className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <PageToolbar
        variant="attached"
        collapseBelow={860}
        aria-label="资料总览筛选"
        search={
          <SearchInput
            id="materials-overview-search"
            aria-label="搜索资料总览"
            shortcut="/"
            placeholder="资料名称、来源模块或版本号"
            value={search}
            onChange={setSearch}
          />
        }
        filters={({ isCompact }) =>
          !isCompact ? (
            <ToolbarGroup>
              <SelectControl
                label="来源模块"
                width="narrow"
                value={overviewModuleFilter}
                onChange={setOverviewModuleFilter}
                options={sourceOptions}
              />
              <SelectControl
                label="业务用途"
                width="narrow"
                value={usageFilter}
                onChange={setUsageFilter}
                options={usageOptions}
              />
              <SelectControl
                label="文件形式"
                width="narrow"
                value={formatFilter}
                onChange={setFormatFilter}
                options={formatOptions}
              />
            </ToolbarGroup>
          ) : (
            <ToolbarFilterPopover
              label="筛选"
              title="筛选资料总览"
              activeCount={overviewFilterCount}
              onReset={resetOverviewFilters}
            >
              <Select
                label="来源模块"
                value={overviewModuleFilter}
                onChange={setOverviewModuleFilter}
                options={sourceOptions}
              />
              <Select
                label="业务用途"
                value={usageFilter}
                onChange={setUsageFilter}
                options={usageOptions}
              />
              <Select
                label="文件形式"
                value={formatFilter}
                onChange={setFormatFilter}
                options={formatOptions}
              />
            </ToolbarFilterPopover>
          )
        }
        end={({ isCompact }) =>
          !isCompact && overviewFilterCount > 0 ? (
            <Button type="button" variant="ghost" onClick={resetOverviewFilters}>
              清除筛选
            </Button>
          ) : undefined
        }
      />
      <ScrollArea className="min-h-0 flex-1" contentClassName="divide-y divide-border/80">
        {items.length ? (
          items.map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-muted/30"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <ToneBadge tone="brand">{item.sourceModule}</ToneBadge>
                  <strong className="text-control font-semibold break-words text-foreground">
                    {item.name}
                  </strong>
                  <ToneBadge tone="neutral">{item.versionNo}</ToneBadge>
                  <Status value={item.status} />
                </div>
                <p className="text-supporting text-muted-foreground">
                  {item.summary} · 用途：{item.businessUsage} · 形式：{item.fileFormat}
                  {item.disciplineId
                    ? ` · 专业：${disciplines.find((d) => d.id === item.disciplineId)?.name ?? item.disciplineId}`
                    : ''}
                </p>
              </div>
              <Button asChild variant="outline" size="xs" className="shrink-0 gap-1">
                <Link to={item.routeTo}>
                  前往原业务
                  <ArrowRight size={13} />
                </Link>
              </Button>
            </div>
          ))
        ) : (
          <Empty
            fill
            title="没有匹配的引用资料"
            detail="调整筛选条件，或在对应业务模块登记资料与成果后会自动汇入。"
          />
        )}
      </ScrollArea>
    </ContentSurface>
  )
}
