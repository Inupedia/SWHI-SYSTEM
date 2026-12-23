import { useState } from 'react'
import type { BasemapConfig } from '@/types/domain'
import { changeService, withDefaultToken } from './basemap'

export function useBasemap(initial: BasemapConfig, preview?: { basemapConfig: BasemapConfig }) {
  const [basemap, setBasemap] = useState(() => {
    const config = withDefaultToken(initial)
    return config.token.trim() && config.serviceType !== '自定义WMTS'
      ? changeService(config, '天地图地形')
      : config
  })
  const [pending, configure] = useState<BasemapConfig | null>(null)
  function saveBasemap(next: BasemapConfig) {
    next = withDefaultToken(next)
    if (preview && !Object.isFrozen(preview)) preview.basemapConfig = { ...next }
    setBasemap(next)
  }
  function switchBasemap(mode: BasemapConfig['serviceType']) {
    const next = changeService(basemap, mode)
    if (mode !== '演示底图' && !next.token.trim()) configure(next)
    else saveBasemap(next)
  }
  return { basemap, pending, configure, saveBasemap, switchBasemap }
}
