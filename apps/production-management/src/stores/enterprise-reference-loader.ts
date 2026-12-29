import { classifyEnterpriseApiError, enterpriseApi } from '@/integration/enterprise-api'
import {
  buildFallbackDictionaries,
  buildFallbackUsersAndDeptTree,
  ENTERPRISE_DICT_TYPES,
  mapDeptAndUserTreeVos,
  mapDictDataVosToOptions,
  mapSysUserVosToOptions,
  type EnterpriseDictOption,
  type EnterpriseUserOption,
} from '@/services/enterprise-archiving'
import type { ArchivingStatusKind, EnterpriseArchivingState } from './enterprise-archiving'
import { isStandaloneOfflineMode } from './enterprise-archiving-state'

type StoreSetter = (
  partial:
    | Partial<EnterpriseArchivingState>
    | ((state: EnterpriseArchivingState) => Partial<EnterpriseArchivingState>),
) => void

export async function performLoadSystemReferenceData(
  set: StoreSetter,
  get: () => EnterpriseArchivingState,
  nextSeq: () => number,
  isLatestSeq: (seq: number) => boolean,
  force = false,
): Promise<void> {
  if (!force && (get().referenceLoaded || get().referenceLoading)) {
    return
  }
  const seq = nextSeq()
  if (isStandaloneOfflineMode()) {
    const fallbackUsers = buildFallbackUsersAndDeptTree()
    set({
      referenceSource: 'fallback',
      referenceLoaded: true,
      referenceLoading: false,
      dictionaries: buildFallbackDictionaries(),
      users: fallbackUsers.users,
      deptUserTree: fallbackUsers.deptUserTree,
    })
    return
  }

  set((state) => ({
    referenceLoading: true,
    ...(force
      ? {
          referenceLoaded: false,
          ...(state.statusKind === 'unavailable' ||
          state.statusKind === 'unauthorized' ||
          state.statusKind === 'forbidden'
            ? { statusKind: 'idle' as ArchivingStatusKind, statusMessage: null }
            : {}),
        }
      : {}),
  }))
  const dictTypes = Object.values(ENTERPRISE_DICT_TYPES)
  const fallbackDicts = buildFallbackDictionaries()

  try {
    const [deptTreeResult, userListResult, ...dictResults] = await Promise.allSettled([
      enterpriseApi.system.dept.getDeptAndUserTree(),
      enterpriseApi.system.user.list({
        pageQuery: { pageNum: 1, pageSize: 200 },
        user: { nickName: '', phonenumber: '', userName: '' },
      }),
      ...dictTypes.map((dictType) => enterpriseApi.system.dict.dataTypeByDictType({ dictType })),
    ])

    if (!isLatestSeq(seq)) {
      return
    }

    const allRejected = [deptTreeResult, userListResult, ...dictResults].every(
      (res) => res.status === 'rejected',
    )

    if (allRejected) {
      const firstReason = deptTreeResult.status === 'rejected' ? deptTreeResult.reason : null
      const classified = classifyEnterpriseApiError(firstReason)
      const fallbackUsers = buildFallbackUsersAndDeptTree()
      set({
        referenceSource: 'fallback',
        referenceLoaded: true,
        referenceLoading: false,
        dictionaries: fallbackDicts,
        users: fallbackUsers.users,
        deptUserTree: fallbackUsers.deptUserTree,
        ...(classified.kind === 'locked' || classified.kind === 'unauthorized'
          ? { statusKind: classified.kind, statusMessage: classified.message }
          : {}),
      })
      return
    }

    const nextDicts: Record<string, EnterpriseDictOption[]> = { ...fallbackDicts }
    dictTypes.forEach((dictType, idx) => {
      const res = dictResults[idx]
      if (res && res.status === 'fulfilled') {
        const mapped = mapDictDataVosToOptions(dictType, res.value)
        if (mapped.length > 0) {
          nextDicts[dictType] = mapped
        }
      }
    })

    const deptUserTree =
      deptTreeResult.status === 'fulfilled'
        ? mapDeptAndUserTreeVos(deptTreeResult.value)
        : buildFallbackUsersAndDeptTree().deptUserTree

    let users: EnterpriseUserOption[] =
      userListResult.status === 'fulfilled' ? mapSysUserVosToOptions(userListResult.value.rows) : []

    if (users.length === 0) {
      const deduped = new Map<string, EnterpriseUserOption>()
      for (const dept of deptUserTree) {
        for (const user of dept.users) {
          if (!deduped.has(user.userId)) {
            deduped.set(user.userId, user)
          }
        }
      }
      users = deduped.size > 0 ? [...deduped.values()] : buildFallbackUsersAndDeptTree().users
    }

    set((state) => ({
      referenceSource: 'enterprise',
      referenceLoaded: true,
      referenceLoading: false,
      dictionaries: nextDicts,
      users,
      deptUserTree,
      ...(state.statusKind === 'idle' ||
      state.statusKind === 'unavailable' ||
      state.statusKind === 'unauthorized' ||
      state.statusKind === 'forbidden'
        ? { statusKind: 'ready' as ArchivingStatusKind, statusMessage: null }
        : {}),
    }))
  } catch {
    if (!isLatestSeq(seq)) {
      return
    }
    const fallbackUsers = buildFallbackUsersAndDeptTree()
    set({
      referenceSource: 'fallback',
      referenceLoaded: true,
      referenceLoading: false,
      dictionaries: fallbackDicts,
      users: fallbackUsers.users,
      deptUserTree: fallbackUsers.deptUserTree,
    })
  }
}
