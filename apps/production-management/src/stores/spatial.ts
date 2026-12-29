import { create } from 'zustand'
import { ServiceError } from '../services/production'
import { spatialService } from '../services/spatial'
import type { Scenario } from '../types/domain'
import { useProduction } from './production'

type SpatialData = ReturnType<typeof spatialService.snapshot>

interface SpatialState {
  data: SpatialData | null
  loading: boolean
  error: ServiceError | null
  load: (actorId: string, scenario?: Scenario) => Promise<void>
  importGeoJson: typeof spatialService.importGeoJson
  saveLayerPreference: typeof spatialService.saveViewPreference
}

let loadVersion = 0

function wrapError(error: unknown) {
  return error instanceof ServiceError
    ? error
    : new ServiceError('SERVICE_ERROR', '空间地图数据加载失败，请稍后重试。')
}

export const useSpatial = create<SpatialState>((set) => {
  const run = <T,>(command: () => T): T => {
    const result = command()
    const actorId = useProduction.getState().actorId
    set({ data: spatialService.snapshot(actorId) })
    return result
  }

  return {
    data: null,
    loading: false,
    error: null,
    async load(actorId, scenario = useProduction.getState().scenario) {
      const version = ++loadVersion
      set({ loading: true, error: null })
      try {
        const data = await spatialService.listAll(actorId, scenario)
        if (version !== loadVersion) return
        set({ data, loading: false })
      } catch (error) {
        if (version === loadVersion) {
          set({ error: wrapError(error), loading: false })
        }
      }
    },
    importGeoJson: (...args) => run(() => spatialService.importGeoJson(...args)),
    saveLayerPreference: (...args) => run(() => spatialService.saveViewPreference(...args)),
  }
})
