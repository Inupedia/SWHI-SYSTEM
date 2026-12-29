import { ListFilter } from '@swhi/system-ui/icons'
import {
  Button,
  ControlSizeProvider,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  SelectControl,
} from '@swhi/system-ui'
import { FilterPanel, Select } from '@swhi/system-ui/patterns'
import { SavedViews } from '@/components/SavedViews'
import type { Person, ProjectQuery } from '@/types/domain'

export interface ProjectFilterDraft {
  search: string
  status: string
  type: string
  region: string
  basin: string
  leadId: string
  stage: string
  sort: 'updated' | 'name'
}

const SORT_OPTIONS = [
  { value: 'updated', label: '最近更新' },
  { value: 'name', label: '项目名称 A–Z' },
]

export function ProjectFilterDialog({
  isCompact,
  activeFilterCount,
  draft,
  regions,
  basins,
  people,
  stageNames,
  actorId,
  savedParams,
  onUpdateDraft,
  onChangeQuery,
  onApplySearch,
  onApplySavedView,
}: {
  isCompact: boolean
  activeFilterCount: number
  draft: ProjectFilterDraft
  regions: string[]
  basins: string[]
  people: Person[]
  stageNames: string[]
  actorId: string
  savedParams: Record<string, string>
  onUpdateDraft: (patch: Partial<ProjectFilterDraft>) => void
  onChangeQuery: (patch: Partial<ProjectQuery>) => void
  onApplySearch: () => void
  onApplySavedView: (saved: Record<string, string>) => void
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="relative shrink-0"
          aria-label={
            activeFilterCount ? `更多筛选，已启用 ${activeFilterCount} 项` : '更多筛选'
          }
        >
          <ListFilter size={16} aria-hidden="true" />
          {isCompact ? '筛选' : '更多筛选'}
          {activeFilterCount > 0 && (
            <span
              key={activeFilterCount}
              className="app-view grid size-5 place-items-center rounded-full bg-primary text-caption text-primary-foreground tabular"
              aria-hidden="true"
            >
              {activeFilterCount}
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
                onClick={() => {
                  const cleared = {
                    status: '',
                    type: '',
                    region: '',
                    basin: '',
                    leadId: '',
                    stage: '',
                  }
                  onUpdateDraft(cleared)
                  onChangeQuery(cleared)
                }}
              >
                清除筛选
              </Button>
              <DialogClose asChild>
                <Button type="button" onClick={onApplySearch}>
                  应用筛选
                </Button>
              </DialogClose>
            </DialogFooter>
          }
        >
          <DialogHeader>
            <DialogTitle>更多筛选</DialogTitle>
            <DialogDescription className="sr-only">
              调整筛选条件后，点击应用筛选更新结果。
            </DialogDescription>
          </DialogHeader>
          <FilterPanel>
            {isCompact ? (
              <>
                <Select
                  label="状态"
                  width="standard"
                  value={draft.status}
                  onChange={(status) => onUpdateDraft({ status })}
                  options={['全部状态', '进行中', '已关闭'].map((label, index) => ({
                    value: index ? label : '',
                    label,
                  }))}
                />
                <Select
                  label="工程类型"
                  width="standard"
                  value={draft.type}
                  onChange={(type) => onUpdateDraft({ type })}
                  options={['全部类型', '水库工程', '河道治理', '灌区工程'].map((label, index) => ({
                    value: index ? label : '',
                    label,
                  }))}
                />
              </>
            ) : null}
            <Select
              label="区域"
              width="standard"
              value={draft.region}
              onChange={(region) => onUpdateDraft({ region })}
              options={[
                { value: '', label: '全部区域' },
                ...regions.map((value) => ({ value, label: value })),
              ]}
            />
            <Select
              label="流域"
              width="standard"
              value={draft.basin}
              onChange={(basin) => onUpdateDraft({ basin })}
              options={[
                { value: '', label: '全部流域' },
                ...basins.map((value) => ({ value, label: value })),
              ]}
            />
            <Select
              label="设总"
              width="standard"
              value={draft.leadId}
              onChange={(leadId) => onUpdateDraft({ leadId })}
              options={[
                { value: '', label: '全部设总' },
                ...people.map((person) => ({ value: person.id, label: person.name })),
              ]}
            />
            <Select
              label="包含阶段"
              width="standard"
              value={draft.stage}
              onChange={(stage) => onUpdateDraft({ stage })}
              options={[
                { value: '', label: '全部阶段' },
                ...stageNames.map((value) => ({ value, label: value })),
              ]}
            />
          </FilterPanel>
          <div className="space-y-3 border-t border-border pt-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <SavedViews
                storageKey={`swhi:saved-project-views:${actorId}`}
                label="已保存的项目视图"
                current={savedParams}
                onApply={onApplySavedView}
              />
              <div className="flex items-center gap-2">
                <span className="text-supporting font-medium text-muted-foreground">排序</span>
                <SelectControl
                  label="项目排序"
                  value={draft.sort}
                  onChange={(value) => {
                    const nextSort = value === 'name' ? 'name' : 'updated'
                    onUpdateDraft({ sort: nextSort })
                    onChangeQuery({ sort: nextSort })
                  }}
                  options={SORT_OPTIONS}
                  width="standard"
                />
              </div>
            </div>
          </div>
        </DialogContent>
      </ControlSizeProvider>
    </Dialog>
  )
}
