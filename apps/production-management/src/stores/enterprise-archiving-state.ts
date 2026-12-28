import { useSystemHostStatus } from '@/integration/host-status'
import {
  buildFallbackDictionaries,
  buildFallbackUsersAndDeptTree,
  isEnterpriseOssId,
  type EngineeringArchiveRecord,
  type EnterpriseAttachment,
  type ProjectArchiveRecord,
} from '@/services/enterprise-archiving'
import type { ArchivingDataMode, ArchivingStatusKind } from './enterprise-archiving'

export function initialReferenceState() {
  const { users, deptUserTree } = buildFallbackUsersAndDeptTree()
  return {
    referenceSource: 'fallback' as ArchivingDataMode,
    referenceLoaded: false,
    referenceLoading: false,
    dictionaries: buildFallbackDictionaries(),
    users,
    deptUserTree,
  }
}

export function buildInitialState() {
  return {
    mode: 'fallback' as ArchivingDataMode,
    statusKind: 'idle' as ArchivingStatusKind,
    statusMessage: null as string | null,

    engineerings: [] as EngineeringArchiveRecord[],
    engineeringTotal: 0,
    engineeringPage: 1,
    engineeringPageSize: 10,
    engineeringSearch: '',
    engineeringLoading: false,
    selectedEngineeringId: null as string | null,
    selectedEngineering: null as EngineeringArchiveRecord | null,

    projects: [] as ProjectArchiveRecord[],
    projectTotal: 0,
    projectPage: 1,
    projectPageSize: 10,
    projectSearch: '',
    projectLoading: false,
    selectedProject: null as ProjectArchiveRecord | null,

    ...initialReferenceState(),

    attachmentsByOssId: {} as Record<string, EnterpriseAttachment>,
    attachmentsCacheVersion: 0,
    uploadingAttachment: false,
  }
}

export function isStandaloneOfflineMode(): boolean {
  const host = useSystemHostStatus.getState()
  return !host.hosted && host.businessAuth === 'idle'
}

export function ossIdsForPostSaveSync(
  recordOssIds: readonly string[],
  submittedOssIds?: readonly string[],
): string[] {
  const fromRecord = recordOssIds.map((id) => id.trim()).filter(isEnterpriseOssId)
  if (fromRecord.length > 0) return fromRecord
  return (submittedOssIds ?? []).map((id) => id.trim()).filter(isEnterpriseOssId)
}

export function filterFallbackEngineerings(
  records: EngineeringArchiveRecord[],
  search: string,
  page: number,
  pageSize: number,
) {
  const needle = search.trim().toLowerCase()
  const filtered = needle
    ? records.filter(
        (item) =>
          item.engineeringName.toLowerCase().includes(needle) ||
          item.engineeringCode.toLowerCase().includes(needle) ||
          item.ownerName.toLowerCase().includes(needle),
      )
    : records
  const start = (page - 1) * pageSize
  return {
    rows: filtered.slice(start, start + pageSize),
    total: filtered.length,
  }
}

export function filterFallbackProjects(
  records: ProjectArchiveRecord[],
  engineeringId: string | null,
  search: string,
  page: number,
  pageSize: number,
) {
  const needle = search.trim().toLowerCase()
  const filtered = records.filter((item) => {
    if (engineeringId && item.engineeringId !== engineeringId) return false
    if (!needle) return true
    return (
      item.projectName.toLowerCase().includes(needle) ||
      item.projectCode.toLowerCase().includes(needle) ||
      item.engineeringName.toLowerCase().includes(needle)
    )
  })
  const start = (page - 1) * pageSize
  return {
    rows: filtered.slice(start, start + pageSize),
    total: filtered.length,
  }
}
