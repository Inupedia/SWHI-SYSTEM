import type { BasemapConfig } from '@/types/domain'

const pairs: Record<string, [string, string]> = {
  天地图矢量: ['vec', 'cva'],
  天地图影像: ['img', 'cia'],
  天地图地形: ['ter', 'cta'],
}

export function withDefaultToken(config: BasemapConfig): BasemapConfig {
  if (config.serviceType === '自定义WMTS' || config.token.trim()) return config
  const token = import.meta.env.VITE_TIANDITU_TOKEN?.trim()
  return token ? { ...config, token } : config
}

export function changeService(c: BasemapConfig, serviceType: BasemapConfig['serviceType']): BasemapConfig {
  const custom = serviceType === '自定义WMTS'
  return withDefaultToken({
    ...c, serviceType,
    serviceName: serviceType === '演示底图' ? '演示底图（离线示意）' : `${serviceType}服务`,
    layerName: pairs[serviceType]?.map(id => id + '_w').join(' + ') ?? '',
    crs: pairs[serviceType] ? 'EPSG:3857' : c.crs,
    token: custom === (c.serviceType === '自定义WMTS') ? c.token : '',
    status: '未配置', statusMessage: undefined, lastCheckedAt: undefined,
  })
}

export function tiandituTileUrls(config: BasemapConfig, z: number, x: number, y: number): string[] {
  if (config.serviceType === '演示底图' || !config.token.trim()) return []
  const sub = ((x + y) & 7).toString()
  const tk = encodeURIComponent(config.token.trim())
  if (config.serviceType === '自定义WMTS') {
    if (!config.urlTemplate) return []
    return [
      config.urlTemplate
        .replace('{s}', sub)
        .replace('{z}', String(z))
        .replace('{x}', String(x))
        .replace('{y}', String(y))
        .replace('{tk}', tk),
    ]
  }
  return pairs[config.serviceType].map(layer =>
    `https://t${sub}.tianditu.gov.cn/${layer}_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${layer}&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}&tk=${tk}`,
  )
}

export function maskApiToken(token: string): string {
  const trimmed = token.trim()
  if (!trimmed) return '未配置'
  if (trimmed.length <= 6) return '******'
  return `${trimmed.slice(0, 3)}***${trimmed.slice(-3)}`
}
