import { useMemo } from 'react'
import type { BasemapConfig } from '@/types/domain'
import { tiandituTileUrls } from './basemap'
import { TILE_SIZE } from './mapGeometry'

export function useBasemapTiles(basemap: BasemapConfig, centerWorldX: number, centerWorldY: number,
  zoom: number, width: number, height: number, useRealTiles: boolean) {
  return useMemo(() => {
    if (!useRealTiles) return []
    const z = basemap.serviceType === '天地图地形' ? Math.min(zoom, 14) : zoom
    const size = TILE_SIZE * 2 ** (zoom - z)
    const maxTile = Math.pow(2, z)
    const minTileX = Math.floor((centerWorldX - width / 2) / size)
    const maxTileX = Math.floor((centerWorldX + width / 2) / size)
    const minTileY = Math.floor((centerWorldY - height / 2) / size)
    const maxTileY = Math.floor((centerWorldY + height / 2) / size)
    const result: Array<{ key: string; size: number; left: number; top: number; urls: string[] }> = []
    for (let tx = minTileX; tx <= maxTileX; tx += 1) {
      for (let ty = minTileY; ty <= maxTileY; ty += 1) {
        if (ty < 0 || ty >= maxTile) continue
        const wrappedX = ((tx % maxTile) + maxTile) % maxTile
        const left = width / 2 + (tx * size - centerWorldX)
        const top = height / 2 + (ty * size - centerWorldY)
        result.push({
          key: `${z}-${tx}-${ty}`,
          size,
          left,
          top,
          urls: tiandituTileUrls(basemap, z, wrappedX, ty),
        })
      }
    }
    return result
  }, [basemap, centerWorldX, centerWorldY, useRealTiles, zoom, width, height])
}
