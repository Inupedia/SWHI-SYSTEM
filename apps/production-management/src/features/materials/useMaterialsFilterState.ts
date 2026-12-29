import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { MaterialRootCategory } from '@/types/dictionaries'
import type { MaterialType } from '@/types/domain'

export function useMaterialsFilterState() {
  const [selectedCategory, setSelectedCategory] = useState<'' | MaterialRootCategory>('')
  const [selectedFolderId, setSelectedFolderId] = useState('')
  const [usageFilter, setUsageFilter] = useState('')
  const [formatFilter, setFormatFilter] = useState('')
  const [overviewModuleFilter, setOverviewModuleFilter] = useState('')
  const [params, setParams] = useSearchParams()

  const search = params.get('q') ?? ''
  const updateMaterialParam = (key: string, value: string) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (value) next.set(key, value)
        else next.delete(key)
        return next
      },
      { replace: true },
    )
  const setSearch = (value: string) => updateMaterialParam('q', value)
  const typeFilter = params.get('type') ?? ''
  const disciplineFilter = params.get('discipline') ?? ''
  const stateFilter = params.get('state') ?? ''
  const dateFrom = params.get('from') ?? ''
  const dateTo = params.get('to') ?? ''
  const materialParam = params.get('material') ?? ''

  const setTypeFilter = (value: MaterialType | '') => updateMaterialParam('type', value)
  const setDisciplineFilter = (value: string) => updateMaterialParam('discipline', value)
  const setStateFilter = (value: string) => updateMaterialParam('state', value)
  const setDateFrom = (value: string) => updateMaterialParam('from', value)
  const setDateTo = (value: string) => updateMaterialParam('to', value)

  const filtersActive = Boolean(
    search.trim() ||
      selectedCategory ||
      selectedFolderId ||
      usageFilter ||
      formatFilter ||
      typeFilter ||
      disciplineFilter ||
      stateFilter ||
      dateFrom ||
      dateTo,
  )

  const clearDirectoryFilters = () => {
    setSelectedCategory('')
    setSelectedFolderId('')
    setUsageFilter('')
    setFormatFilter('')
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        for (const key of ['type', 'discipline', 'state', 'from', 'to']) next.delete(key)
        return next
      },
      { replace: true },
    )
  }

  const clearFilters = () => {
    setSelectedCategory('')
    setSelectedFolderId('')
    setUsageFilter('')
    setFormatFilter('')
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        for (const key of ['q', 'type', 'discipline', 'state', 'from', 'to']) next.delete(key)
        return next
      },
      { replace: true },
    )
  }

  return {
    search,
    setSearch,
    selectedCategory,
    setSelectedCategory,
    selectedFolderId,
    setSelectedFolderId,
    usageFilter,
    setUsageFilter,
    formatFilter,
    setFormatFilter,
    overviewModuleFilter,
    setOverviewModuleFilter,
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
    materialParam,
    updateMaterialParam,
    filtersActive,
    clearDirectoryFilters,
    clearFilters,
    overviewFilterCount: [overviewModuleFilter, usageFilter, formatFilter, disciplineFilter].filter(
      Boolean,
    ).length,
    directoryAdvancedFilterCount: [typeFilter, disciplineFilter, stateFilter, dateFrom, dateTo].filter(
      Boolean,
    ).length,
  }
}
