import {
  DatePicker,
  PageToolbar,
  SearchInput,
  SegmentedControl,
  SelectControl,
  ToolbarFilterPopover,
  ToolbarGroup,
} from '@swhi/system-ui'
import { FormField, Select } from '@swhi/system-ui/patterns'
import type { Person, Stage } from '@/types/domain'

export type ReviewTab = 'verification' | 'approval' | 'history'

export function HoursReviewToolbar({
  activeTab,
  verificationCount,
  approvalCount,
  historyCount,
  search,
  departmentFilter,
  personFilter,
  stageFilter,
  periodFilter,
  people,
  stages,
  projectById,
  onChooseTab,
  onUpdateParam,
  onClearFilters,
}: {
  activeTab: ReviewTab
  verificationCount: number
  approvalCount: number
  historyCount: number
  search: string
  departmentFilter: string
  personFilter: string
  stageFilter: string
  periodFilter: string
  people: Person[]
  stages: Stage[]
  projectById: Map<string, string>
  onChooseTab: (value: string) => void
  onUpdateParam: (key: string, value: string) => void
  onClearFilters: () => void
}) {
  const extraFilterCount = [personFilter, stageFilter, periodFilter].filter(Boolean).length
  const totalFilterCount = [departmentFilter, personFilter, stageFilter, periodFilter].filter(
    Boolean,
  ).length

  const departmentOptions = [
    { value: '', label: '全部部门' },
    ...[...new Set(people.map((person) => person.department))].map((value) => ({
      value,
      label: value,
    })),
  ]

  return (
    <PageToolbar
      variant="attached"
      collapseBelow={860}
      aria-label="工时批次筛选与视图"
      start={
        <SegmentedControl
          ariaLabel="工时办理列表"
          value={activeTab}
          onValueChange={onChooseTab}
          options={[
            { value: 'verification', label: `专业核对 ${verificationCount}` },
            { value: 'approval', label: `正式审批 ${approvalCount}` },
            { value: 'history', label: `我参与 ${historyCount}` },
          ]}
        />
      }
      search={
        <SearchInput
          id="hours-review-search"
          aria-label="搜索工时批次"
          placeholder="人员、项目或日期"
          value={search}
          onValueChange={(v) => onUpdateParam('q', v)}
        />
      }
      filters={({ isCompact }) => (
        <ToolbarGroup>
          {!isCompact ? (
            <SelectControl
              label="提交部门"
              width="compact"
              value={departmentFilter}
              onChange={(v) => onUpdateParam('department', v)}
              options={departmentOptions}
            />
          ) : null}
          <ToolbarFilterPopover
            label={isCompact ? '筛选' : '更多筛选'}
            title="筛选工时批次"
            activeCount={isCompact ? totalFilterCount : extraFilterCount}
            onReset={onClearFilters}
            resetLabel="重置筛选"
          >
            {isCompact ? (
              <Select
                label="提交部门"
                value={departmentFilter}
                onChange={(v) => onUpdateParam('department', v)}
                options={departmentOptions}
              />
            ) : null}
            <Select
              label="提交人员"
              value={personFilter}
              onChange={(v) => onUpdateParam('person', v)}
              options={[
                { value: '', label: '全部人员' },
                ...people.map((person) => ({ value: person.id, label: person.name })),
              ]}
            />
            <Select
              label="项目阶段"
              value={stageFilter}
              onChange={(v) => onUpdateParam('stage', v)}
              options={[
                { value: '', label: '全部项目阶段' },
                ...stages.map((item) => ({
                  value: `${item.projectId}::${item.id}`,
                  label: `${projectById.get(item.projectId) ?? ''} · ${item.name}`,
                })),
              ]}
            />
            <FormField label="核算期间" htmlFor="hours-review-period">
              <DatePicker
                id="hours-review-period"
                type="month"
                value={periodFilter}
                onChange={(v) => onUpdateParam('period', v)}
              />
            </FormField>
          </ToolbarFilterPopover>
        </ToolbarGroup>
      )}
    />
  )
}
