// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { InteractiveMapCanvas } from '../features/spatial/InteractiveMapCanvas'
import { useBasemap } from '../features/spatial/useBasemap'
import { expect, it, vi } from 'vitest'
import type { BasemapConfig } from '@/types/domain'
import { changeService, tiandituTileUrls } from '../features/spatial/basemap'

const initial: BasemapConfig = {
  serviceType: '演示底图', serviceName: '', urlTemplate: '', layerName: '',
  crs: 'EPSG:4326', token: 'a+b', isDefault: false, status: '未配置',
}

it('切换天地图底图和配套注记时复用授权和瓦片坐标', () => {
  let current = initial
  for (const [mode, base, labels] of [
    ['天地图矢量', 'vec', 'cva'], ['天地图影像', 'img', 'cia'], ['天地图地形', 'ter', 'cta'],
  ] as const) {
    current = changeService(current, mode)
    const urls = tiandituTileUrls(current, 4, 13, 6).map(url => new URL(url))
    expect(urls.map(url => url.pathname)).toEqual([`/${base}_w/wmts`, `/${labels}_w/wmts`])
    for (const url of urls) {
      expect(url.hostname).toMatch(/^t[0-7]\.tianditu\.gov\.cn$/)
      expect(Object.fromEntries(url.searchParams)).toMatchObject({
        TILEMATRIX: '4', TILECOL: '13', TILEROW: '6', tk: initial.token,
      })
    }
  }
  expect(tiandituTileUrls(changeService(current, '演示底图'), 4, 13, 6)).toEqual([])
})

it('不向自定义服务转发天地图授权，无授权时不请求瓦片', () => {
  expect(changeService(initial, '自定义WMTS').token).toBe('')
  expect(tiandituTileUrls(changeService({ ...initial, token: ' ' }, '天地图影像'), 4, 13, 6)).toEqual([])
})

it.each(['', 'configured-key'])('底图切换与授权配置，默认 Key 为 %s', (key) => {
  vi.stubEnv('VITE_TIANDITU_TOKEN', key)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const container = document.createElement('div')
  const root = createRoot(container)
  function MapTest() {
    const { basemap, pending, configure, saveBasemap, switchBasemap } = useBasemap({ ...initial, token: '' })
    return <>
      <InteractiveMapCanvas objects={[]} onSelectObject={() => undefined} basemap={basemap}
        onOpenBasemapConfig={() => configure(basemap)} onQuickBasemapChange={switchBasemap}
        layerOpacityById={new Map()} objectRoute={() => null} />
      <output>{basemap.token}</output>
      {pending && <>
        <button onClick={() => configure(null)}>取消</button>
        <button onClick={() => {
          saveBasemap({ ...pending, token: initial.token })
          configure(null)
        }}>授权{pending.serviceType}</button>
      </>}
    </>
  }
  function click(text: string) {
    const button = Array.from(container.querySelectorAll('button')).find(el => el.textContent === text)
    expect(button).toBeDefined()
    act(() => button!.click())
  }
  try {
    act(() => root.render(<MapTest />))
    expect(container.querySelector('output')?.textContent).toBe(key)
    expect(container.querySelector('[aria-pressed=true]')?.textContent).toBe(key ? '地形' : '演示底图')
    if (key) {
      expect(container.querySelector('img')?.src).toContain('/ter_w/')
      expect(container.querySelector('img[src*="/cta_w/"]')).not.toBeNull()
    } else {
      click('影像')
      click('取消')
      expect(container.querySelector('[aria-pressed=true]')?.textContent).toBe('演示底图')
    }
    click('地形')
    if (!key) click('授权天地图地形')
    else expect(container.textContent).not.toContain('授权天地图地形')
    expect(container.querySelector('img')?.src).toContain('/ter_w/')
    click('矢量')
    expect(container.querySelector('img')?.src).toContain('/vec_w/')
    click('影像')
    expect(container.querySelector('img')?.src).toContain('/img_w/')
    click('演示底图')
    expect(container.querySelector('img')).toBeNull()
  } finally {
    act(() => root.unmount())
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  }
})

it('地图内滚轮只缩放，到达极限也不滚动页面，地图外保持默认滚动', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const container = document.createElement('div')
  const root = createRoot(container)
  const wheel = (target: Element, deltaY: number) => {
    const event = new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true })
    act(() => { target.dispatchEvent(event) })
    return event.defaultPrevented
  }
  try {
    act(() => root.render(<InteractiveMapCanvas objects={[]} basemap={initial}
      onSelectObject={() => undefined} onOpenBasemapConfig={() => undefined}
      onQuickBasemapChange={() => undefined} layerOpacityById={new Map()} objectRoute={() => null} />))
    const map = container.querySelector('[role="application"]')!
    const close = map.querySelector<HTMLButtonElement>('[aria-label="关闭待定位提示"]')!
    expect(wheel(close, -100)).toBe(true)
    expect(map.textContent).toContain('Z13')
    act(() => close.click())
    expect(map.textContent).not.toContain('当前筛选下无已定位空间对象')
    for (let i = 0; i < 10; i++) expect(wheel(map, 100)).toBe(true)
    expect(map.textContent).toContain('Z4 ')
    expect(wheel(container, -100)).toBe(false)
    expect(map.querySelector('[aria-label="关闭待定位提示"]')).toBeNull()
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})
