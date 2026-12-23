import { useState } from 'react'
import type { BasemapConfig } from '@/types/domain'
import { changeService } from './basemap'

export function useBasemap(initial: BasemapConfig, preview?: { basemapConfig: BasemapConfig }) {
  const [basemap, setBasemap] = useState(initial)
  const [pending, configure] = useState<BasemapConfig | null>(null)
  function saveBasemap(next: BasemapConfig) {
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
