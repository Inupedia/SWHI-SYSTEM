import { maskApiToken, changeService, tiandituTileUrls, withDefaultToken } from './basemap'
import { useState, type FormEvent } from 'react'
import { Check, RefreshCw, ShieldCheck } from '@swhi/system-ui/icons'
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  notify,
} from '@swhi/system-ui'
import { FormField, Select, Status } from '@swhi/system-ui/patterns'
import type { BasemapConfig } from '@/types/domain'

const DEFAULT_BASEMAP: BasemapConfig = {
  serviceType: '演示底图',
  serviceName: '天地图矢量底图（待配置授权）',
  urlTemplate:
    'https://t{s}.tianditu.gov.cn/vec_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=vec&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&tk={tk}',
  layerName: 'vec_w + cva_w',
  crs: 'EPSG:3857',
  token: '',
  isDefault: true,
  status: '未配置',
  statusMessage: '当前使用演示底图，选择在线底图后可测试连接。',
}

function probeTiandituTile(config: BasemapConfig): Promise<{ ok: boolean; status: BasemapConfig['status']; message: string }> {
  if (config.serviceType === '演示底图') {
    return Promise.resolve({
      ok: false,
      status: '未配置',
      message: '当前为演示底图模式，未发起真实底图连通测试。请切换天地图服务并填写 API 授权参数后测试。',
    })
  }
  if (!config.token.trim()) {
    return Promise.resolve({
      ok: false,
      status: '授权参数无效',
      message: '请先填写有效的天地图 API 授权参数（tk）。',
    })
  }
  const [url] = tiandituTileUrls(config, 4, 13, 6)
  if (!url) return Promise.resolve({ ok: false, status: '服务不可达', message: '请填写瓦片地址。' })
  return new Promise((resolve) => {
    const img = new Image()
    const timer = window.setTimeout(() => {
      resolve({
        ok: false,
        status: '服务不可达',
        message: '连接超时（5秒）；当前网络可能处于内网离线环境或底图服务不可达，将自动回退演示底图。',
      })
    }, 5000)
    img.onload = () => {
      window.clearTimeout(timer)
      resolve({
        ok: true,
        status: '可用',
        message: `真实瓦片探测成功（${config.serviceType} · 授权 ${maskApiToken(config.token)}）。`,
      })
    }
    img.onerror = () => {
      window.clearTimeout(timer)
      resolve({
        ok: false,
        status: '授权参数无效',
        message: '底图瓦片加载失败，请核对天地图 API 授权参数（tk）或网络连通性。',
      })
    }
    img.src = url
  })
}

export function BasemapConfigDialog({
  open,
  onOpenChange,
  value,
  onSave,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  value: BasemapConfig
  onSave: (next: BasemapConfig) => void
}) {
  const [draft, setDraft] = useState<BasemapConfig>(value)
  const [testing, setTesting] = useState(false)

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) setDraft(value)
    onOpenChange(nextOpen)
  }

  const handleTest = async () => {
    setTesting(true)
    setDraft((c) => ({ ...c, status: '测试中', statusMessage: '正在探测底图瓦片服务连通性…' }))
    const result = await probeTiandituTile(draft)
    const checkedAt = new Date().toISOString()
    setDraft((c) => ({
      ...c,
      status: result.status,
      statusMessage: result.message,
      lastCheckedAt: checkedAt,
    }))
    setTesting(false)
    if (result.ok) notify.success(result.message)
    else notify.warning(result.message)
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (draft.serviceType !== '演示底图' && !draft.token.trim()) {
      notify.error('请填写有效的授权参数')
      return
    }
    const normalized: BasemapConfig = {
      ...draft,
      serviceName: draft.serviceName.trim() || `${draft.serviceType}底图`,
      status:
        draft.serviceType === '演示底图'
          ? '未配置'
          : !draft.token.trim()
            ? '未配置'
            : draft.status === '未配置'
              ? '未配置'
              : draft.status,
    }
    onSave(normalized)
    onOpenChange(false)
    notify.success('底图服务配置已保存', {
      description: `授权参数已按掩码保护（${maskApiToken(normalized.token)}），不会在业务列表中明文回显。`,
    })
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className="sm:max-w-xl"
        footer={
          <DialogFooter className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={testing}
                onClick={() => void handleTest()}
                className="gap-1.5"
              >
                <RefreshCw size={13} className={testing ? 'animate-spin' : undefined} />
                {testing ? '测试中…' : '测试连通'}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setDraft(withDefaultToken(DEFAULT_BASEMAP))}
              >
                恢复默认
              </Button>
            </div>
            <Button type="submit" form="basemap-config-form" size="sm" className="gap-1">
              <Check size={14} />
              保存配置
            </Button>
          </DialogFooter>
        }
      >
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <span>底图服务与天地图授权配置</span>
            <Status value={draft.status} />
          </DialogTitle>
          <DialogDescription className="sr-only">配置底图服务与天地图授权参数。</DialogDescription>
        </DialogHeader>

        <form id="basemap-config-form" className="space-y-3.5" onSubmit={handleSubmit}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label="服务类型"
              value={draft.serviceType}
              onChange={(v) => {
                setDraft((c) => changeService(c, v as BasemapConfig['serviceType']))
              }}
              options={[
                { value: '演示底图', label: '演示底图（无需授权）' },
                { value: '天地图矢量', label: '天地图矢量（vec_w）' },
                { value: '天地图影像', label: '天地图影像（img_w）' },
                { value: '天地图地形', label: '天地图地形（ter_w）' },
                { value: '自定义WMTS', label: '自定义公共地图 WMTS/XYZ' },
              ]}
            />
            <Select
              label="坐标系"
              value={draft.crs}
              onChange={(v) => setDraft((c) => ({ ...c, crs: v as BasemapConfig['crs'] }))}
              options={[
                { value: 'EPSG:3857', label: 'EPSG:3857（球面墨卡托）' },
                { value: 'EPSG:4490', label: 'EPSG:4490（CGCS2000）' },
                { value: 'EPSG:4326', label: 'EPSG:4326（WGS84）' },
              ]}
            />
            <FormField label="服务名称" htmlFor="basemap-name">
              <Input
                id="basemap-name"
                value={draft.serviceName}
                onChange={(e) => setDraft((c) => ({ ...c, serviceName: e.target.value }))}
              />
            </FormField>
            <FormField label="图层标识" htmlFor="basemap-layer">
              <Input
                id="basemap-layer"
                value={draft.layerName}
                onChange={(e) => setDraft((c) => ({ ...c, layerName: e.target.value }))}
              />
            </FormField>
          </div>

          {draft.serviceType === '自定义WMTS' && <FormField
            label="服务地址模板（WMTS / XYZ）"
            htmlFor="basemap-url"
            hint="支持 {s}、{z}、{x}、{y}、{tk} 占位符"
          >
            <Input
              id="basemap-url"
              value={draft.urlTemplate}
              onChange={(e) => setDraft((c) => ({ ...c, urlTemplate: e.target.value }))}
              className="font-mono text-supporting"
              required
            />
          </FormField>}

          <FormField
            label="天地图 API 授权参数（tk，掩码保护）"
            htmlFor="basemap-token"
            hint={`矢量、影像、地形共用一个天地图浏览器端 Key。当前摘要：${maskApiToken(draft.token)}；业务列表与日志不回显完整授权参数`}
          >
            <Input
              id="basemap-token"
              required={draft.serviceType !== '演示底图'}
              type="password"
              autoComplete="off"
              value={draft.token}
              onChange={(e) => setDraft((c) => ({ ...c, token: e.target.value }))}
              placeholder="输入您已获授权的天地图 API Key（tk）"
            />
          </FormField>

          <label className="flex items-center gap-2 text-control text-foreground">
            <Checkbox
              checked={draft.isDefault}
              onCheckedChange={(v) => setDraft((c) => ({ ...c, isDefault: v === true }))}
            />
            <span>设为项目一张图默认底图</span>
          </label>

          {draft.statusMessage && (
            <div className="flex items-start gap-2 rounded-xl border border-border bg-muted/30 px-3 py-2 text-supporting text-muted-foreground">
              <ShieldCheck size={15} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
              <div>
                <p className="text-foreground">{draft.statusMessage}</p>
                {draft.lastCheckedAt && (
                  <p className="mt-0.5 tabular">最近检查：{draft.lastCheckedAt.slice(0, 19).replace('T', ' ')}</p>
                )}
              </div>
            </div>
          )}
        </form>
      </DialogContent>
    </Dialog>
  )
}
