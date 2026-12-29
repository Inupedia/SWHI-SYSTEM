import {
  Button,
  PageToolbar,
  SearchInput,
  SelectControl,
  ToolbarFilterPopover,
  ToolbarGroup,
} from '@swhi/system-ui'
import { Select } from '@swhi/system-ui/patterns'
import type { Person, Project } from '@/types/domain'
import { peopleOptions } from './spatial-workspace-helpers'

export interface SpatialFilterDraft {
  q: string
  region: string
  basin: string
  stage: string
  status: string
  projectType: string
  lead: string
}

export interface SpatialToolbarFiltersProps {
  projects: Project[]
  people: Person[]
  draft: SpatialFilterDraft
  updateDraft: (patch: Partial<SpatialFilterDraft>) => void
  onUpdateParam: (key: string, value: string) => void
  stageName: (projectId: string) => string
  extraFilterCount: number
  totalFilterCount: number
  onResetToolbarFilters: () => void
  onApplySearch: () => void
}

export function SpatialToolbarFilters({
  projects,
  people,
  draft,
  updateDraft,
  onUpdateParam,
  stageName,
  extraFilterCount,
  totalFilterCount,
  onResetToolbarFilters,
  onApplySearch,
}: SpatialToolbarFiltersProps) {
  return (
    <PageToolbar
      variant="standalone"
      collapseBelow={760}
      aria-label="项目一张图筛选"
      search={
        <SearchInput
          id="spatial-project-search"
          aria-label="搜索项目"
          placeholder="项目名称、编号、业主（回车筛选）"
          value={draft.q}
          onValueChange={(q) => {
            updateDraft({ q })
            if (!q.trim()) onUpdateParam('q', '')
          }}
          onSubmit={onApplySearch}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              onApplySearch()
            }
          }}
        />
      }
      filters={({ isCompact }) => {
        const regionOptions = [
          { value: '', label: '全部区域' },
          ...[...new Set(projects.map((item) => item.region).filter(Boolean))].map((value) => ({
            value,
            label: value,
          })),
        ]
        return (
          <ToolbarGroup>
            {!isCompact ? (
              <SelectControl
                width="compact"
                label="项目区域"
                value={draft.region}
                onChange={(region) => {
                  updateDraft({ region })
                  onUpdateParam('region', region)
                }}
                options={regionOptions}
              />
            ) : null}
            <ToolbarFilterPopover
              label={isCompact ? '筛选' : '更多筛选'}
              title="筛选项目范围"
              activeCount={isCompact ? totalFilterCount : extraFilterCount}
              onReset={onResetToolbarFilters}
              resetLabel="重置筛选"
            >
              {isCompact ? (
                <Select
                  label="区域"
                  ariaLabel="项目区域"
                  value={draft.region}
                  onChange={(region) => updateDraft({ region })}
                  options={regionOptions}
                />
              ) : null}
              <div className="grid gap-3 sm:grid-cols-2">
                <Select
                  label="流域"
                  ariaLabel="项目流域"
                  value={draft.basin}
                  onChange={(basin) => updateDraft({ basin })}
                  options={[
                    { value: '', label: '全部流域' },
                    ...[...new Set(projects.map((item) => item.basin).filter(Boolean))].map((value) => ({
                      value,
                      label: value,
                    })),
                  ]}
                />
                <Select
                  label="阶段"
                  ariaLabel="当前阶段"
                  value={draft.stage}
                  onChange={(stage) => updateDraft({ stage })}
                  options={[
                    { value: '', label: '全部阶段' },
                    ...[...new Set(projects.map((item) => stageName(item.id)))].map((value) => ({
                      value,
                      label: value,
                    })),
                  ]}
                />
                <Select
                  label="项目状态"
                  ariaLabel="项目状态"
                  value={draft.status}
                  onChange={(status) => updateDraft({ status })}
                  options={[
                    { value: '', label: '全部状态' },
                    ...['进行中', '已关闭'].map((value) => ({ value, label: value })),
                  ]}
                />
                <Select
                  label="工程类型"
                  ariaLabel="工程类型"
                  value={draft.projectType}
                  onChange={(projectType) => updateDraft({ projectType })}
                  options={[
                    { value: '', label: '全部类型' },
                    ...[...new Set(projects.map((item) => item.type).filter(Boolean))].map((value) => ({
                      value,
                      label: value,
                    })),
                  ]}
                />
              </div>
              <Select
                label="设总"
                ariaLabel="项目设总"
                value={draft.lead}
                onChange={(lead) => updateDraft({ lead })}
                options={[{ value: '', label: '全部设总' }, ...peopleOptions(people)]}
              />
              <div className="flex items-center justify-end border-t border-border pt-2">
                <Button type="button" size="sm" onClick={onApplySearch}>
                  应用筛选
                </Button>
              </div>
            </ToolbarFilterPopover>
          </ToolbarGroup>
        )
      }}
    />
  )
}
