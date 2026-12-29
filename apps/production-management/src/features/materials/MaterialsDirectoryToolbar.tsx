import { ListFilter } from '@swhi/system-ui/icons'
import {
  Button,
  ControlSizeProvider,
  DatePicker,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  PageToolbar,
  SearchInput,
  SelectControl,
  ToolbarGroup,
} from '@swhi/system-ui'
import { FilterPanel, FormField, Select } from '@swhi/system-ui/patterns'
import type { MaterialDirectoryEntry } from '@/services/materials'
import {
  MATERIAL_BUSINESS_USAGES,
  MATERIAL_FILE_FORMATS,
  MATERIAL_ROOT_CATEGORIES,
  type MaterialRootCategory,
} from '@/types/dictionaries'
import type { Discipline, MaterialFolder, MaterialType } from '@/types/domain'
import { materialTypes } from './shared'

export function MaterialsDirectoryToolbar({
  directory,
  folders,
  disciplines,
  selectedCategory,
  setSelectedCategory,
  selectedFolderId,
  setSelectedFolderId,
  search,
  setSearch,
  usageFilter,
  setUsageFilter,
  formatFilter,
  setFormatFilter,
  typeFilter,
  setTypeFilter,
  disciplineFilter,
  setDisciplineFilter,
  stateFilter,
  setStateFilter,
  dateFrom,
  setDateFrom,
  dateTo,
  setDateTo,
  directoryAdvancedFilterCount,
  onClearDirectoryFilters,
}: {
  directory: MaterialDirectoryEntry[]
  folders: MaterialFolder[]
  disciplines: Discipline[]
  selectedCategory: '' | MaterialRootCategory
  setSelectedCategory: (val: '' | MaterialRootCategory) => void
  selectedFolderId: string
  setSelectedFolderId: (val: string) => void
  search: string
  setSearch: (val: string) => void
  usageFilter: string
  setUsageFilter: (val: string) => void
  formatFilter: string
  setFormatFilter: (val: string) => void
  typeFilter: string
  setTypeFilter: (val: MaterialType | '') => void
  disciplineFilter: string
  setDisciplineFilter: (val: string) => void
  stateFilter: string
  setStateFilter: (val: string) => void
  dateFrom: string
  setDateFrom: (val: string) => void
  dateTo: string
  setDateTo: (val: string) => void
  directoryAdvancedFilterCount: number
  onClearDirectoryFilters: () => void
}) {
  const scopeValue = selectedFolderId
    ? `folder:${selectedFolderId}`
    : selectedCategory
      ? `cat:${selectedCategory}`
      : ''
  const scopeOptions = [
    { value: '', label: `全部目录 (${directory.length})` },
    ...MATERIAL_ROOT_CATEGORIES.flatMap((category) => {
      const catCount = directory.filter((e) => e.directoryCategory === category).length
      const subFolders = folders.filter((f) => f.rootCategory === category)
      return [
        { value: `cat:${category}`, label: `${category} (${catCount})` },
        ...subFolders.map((folder) => {
          const subCount = directory.filter((e) => e.folderId === folder.id).length
          return {
            value: `folder:${folder.id}`,
            label: `  └ ${folder.name}${subCount > 0 ? ` (${subCount})` : ''}`,
          }
        }),
      ]
    }),
  ]
  const handleScopeChange = (next: string) => {
    if (!next) {
      setSelectedCategory('')
      setSelectedFolderId('')
    } else if (next.startsWith('cat:')) {
      setSelectedCategory(next.slice(4) as MaterialRootCategory)
      setSelectedFolderId('')
    } else if (next.startsWith('folder:')) {
      const folderId = next.slice(7)
      const folder = folders.find((f) => f.id === folderId)
      setSelectedCategory(folder?.rootCategory ?? '')
      setSelectedFolderId(folderId)
    }
  }

  return (
    <PageToolbar
      variant="attached"
      collapseBelow={860}
      aria-label="材料目录筛选"
      start={
        <SelectControl
          label="材料目录"
          width="standard"
          value={scopeValue}
          onChange={handleScopeChange}
          options={scopeOptions}
        />
      }
      search={
        <SearchInput
          id="material-search"
          aria-label="搜索材料"
          shortcut="/"
          placeholder="编号、名称、用途或负责人"
          value={search}
          onChange={setSearch}
        />
      }
      filters={({ isCompact }) => {
          const foldedCount =
            directoryAdvancedFilterCount + (usageFilter ? 1 : 0) + (formatFilter ? 1 : 0)
          const badgeCount = isCompact ? foldedCount : directoryAdvancedFilterCount
          return (
            <ToolbarGroup>
              {!isCompact ? (
                <>
                  <SelectControl
                    label="业务用途"
                    width="narrow"
                    value={usageFilter}
                    onChange={setUsageFilter}
                    options={[
                      { value: '', label: '全部用途' },
                      ...MATERIAL_BUSINESS_USAGES.map((value) => ({ value, label: value })),
                    ]}
                  />
                  <SelectControl
                    label="文件形式"
                    width="narrow"
                    value={formatFilter}
                    onChange={setFormatFilter}
                    options={[
                      { value: '', label: '全部形式' },
                      ...MATERIAL_FILE_FORMATS.map((value) => ({ value, label: value })),
                    ]}
                  />
                </>
              ) : null}
              <Dialog>
                <DialogTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    className="relative shrink-0"
                    aria-label={badgeCount ? `更多筛选，已启用 ${badgeCount} 项` : '更多筛选'}
                  >
                    <ListFilter size={16} aria-hidden="true" />
                    {isCompact ? '筛选' : '更多筛选'}
                    {badgeCount > 0 && (
                      <span
                        key={badgeCount}
                        className="app-view grid size-5 place-items-center rounded-full bg-primary text-caption text-primary-foreground"
                        aria-hidden="true"
                      >
                        {badgeCount}
                      </span>
                    )}
                  </Button>
                </DialogTrigger>
                <ControlSizeProvider value="default">
                  <DialogContent
                    className="sm:max-w-xl"
                    footer={
                      <DialogFooter>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={onClearDirectoryFilters}
                        >
                          清除筛选
                        </Button>
                        <DialogClose asChild>
                          <Button type="button">完成</Button>
                        </DialogClose>
                      </DialogFooter>
                    }
                  >
                    <DialogHeader>
                      <DialogTitle>更多筛选</DialogTitle>
                      <DialogDescription className="sr-only">
                        调整筛选条件，结果会随选择更新。
                      </DialogDescription>
                    </DialogHeader>
                    <FilterPanel>
                      {isCompact ? (
                        <>
                          <Select
                            label="业务用途"
                            width="standard"
                            value={usageFilter}
                            onChange={setUsageFilter}
                            options={[
                              { value: '', label: '全部用途' },
                              ...MATERIAL_BUSINESS_USAGES.map((value) => ({
                                value,
                                label: value,
                              })),
                            ]}
                          />
                          <Select
                            label="文件形式"
                            width="standard"
                            value={formatFilter}
                            onChange={setFormatFilter}
                            options={[
                              { value: '', label: '全部形式' },
                              ...MATERIAL_FILE_FORMATS.map((value) => ({
                                value,
                                label: value,
                              })),
                            ]}
                          />
                        </>
                      ) : null}
                      <Select
                        label="材料类型"
                        width="standard"
                        value={typeFilter}
                        onChange={(value) => setTypeFilter(value as MaterialType | '')}
                        options={[
                          { value: '', label: '全部类型' },
                          ...materialTypes.map((value) => ({ value, label: value })),
                        ]}
                      />
                      <Select
                        label="专业"
                        width="compact"
                        value={disciplineFilter}
                        onChange={setDisciplineFilter}
                        options={[
                          { value: '', label: '全部专业' },
                          ...disciplines.map((item) => ({ value: item.id, label: item.name })),
                        ]}
                      />
                      <Select
                        label="核对状态"
                        width="standard"
                        value={stateFilter}
                        onChange={setStateFilter}
                        options={[
                          { value: '', label: '全部状态' },
                          ...['草稿', '待核对', '已核对', '待补充'].map((value) => ({
                            value,
                            label: value,
                          })),
                        ]}
                      />
                      <FormField label="收发日期起" htmlFor="material-date-from">
                        <DatePicker
                          id="material-date-from"
                          value={dateFrom}
                          onChange={setDateFrom}
                        />
                      </FormField>
                      <FormField label="收发日期止" htmlFor="material-date-to">
                        <DatePicker id="material-date-to" value={dateTo} onChange={setDateTo} />
                      </FormField>
                    </FilterPanel>
                  </DialogContent>
                </ControlSizeProvider>
              </Dialog>
            </ToolbarGroup>
          )
        }}
      />
  )
}
