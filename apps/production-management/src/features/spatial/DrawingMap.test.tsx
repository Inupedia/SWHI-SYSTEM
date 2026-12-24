// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { DrawingMap } from './DrawingMap'
import { finishShape } from './drawingGeometry'

it('点与线只接受有效坐标，折线需有两个不同顶点', () => {
  expect(finishShape('点', [[120, 30]])).toEqual({ type: 'Point', coordinates: [120, 30] })
  expect(finishShape('点', [[NaN, 30]])).toBeTypeOf('string')
  expect(finishShape('线', [[1, 1], [1, 1]])).toBeTypeOf('string')
  expect(finishShape('线', [[0, 1], [1, 2], [0, 1]])).toEqual({
    type: 'LineString', coordinates: [[0, 1], [1, 2], [0, 1]],
  })
})

it('自动闭合面，拒绝共线、交叉、折返与无效面积', () => {
  expect(finishShape('面', [[0, 0], [1, 0], [0, 1]])).toEqual({
    type: 'Polygon', coordinates: [[[0, 0], [1, 0], [0, 1], [0, 0]]],
  })
  expect(finishShape('面', [[0, 0], [1, 1], [2, 2]])).toContain('不共线')
  expect(finishShape('面', [[0, 0], [2, 2], [0, 2], [2, 0]])).toContain('自相交')
  expect(finishShape('面', [[0, 0], [2, 0], [1, 0], [0, 2]])).toContain('重叠')
  expect(finishShape('面', [[0, 0], [1e-9, 0], [0, 1e-9]])).toContain('面积')
})

it('绘制时拖动不取点，保留错误草稿，完成后仅产生一条临时预览，取消不新增', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  })
  const el = document.createElement('div')
  document.body.append(el)
  const root = createRoot(el)
  function click(text: string) {
    const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent === text || b.getAttribute("aria-label") === text)
    expect(btn).toBeDefined()
    act(() => btn!.click())
  }
  function pointer(type: string, x: number, y: number) {
    const event = new MouseEvent('pointer' + type, { bubbles: true, clientX: x, clientY: y })
    act(() => { el.querySelector('[role="application"]')!.dispatchEvent(event) })
  }
  try {
    act(() => root.render(<DrawingMap layers={[]} objects={[]} onSelectObject={() => undefined}
      basemap={{ serviceType: '演示底图', serviceName: '', crs: 'EPSG:3857', token: '', urlTemplate: '',
        layerName: '', isDefault: false, status: '未配置' }}
      onOpenBasemapConfig={() => undefined} onQuickBasemapChange={() => undefined}
      layerOpacityById={new Map()} objectRoute={() => null} />))
    click('绘制线')
    pointer('down', 10, 10)
    pointer('move', 40, 40)
    pointer('up', 40, 40)
    expect(el.textContent).toContain('已选 0 个顶点')
    function end() {
      const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: 200 })
      act(() => { el.querySelector('[role="application"]')!.dispatchEvent(event) })
      expect(event.defaultPrevented).toBe(true)
    }
    expect(document.querySelector('#drawing-details')).toBeNull()
    for (const x of [10, 40]) {
      pointer('down', x, 30)
      pointer('up', x, 30)
    }
    click('撤销上一步')
    end()
    expect(el.textContent).toContain('至少需要两个不同顶点')
    pointer('down', 70, 45)
    pointer('up', 70, 45)
    end()
    expect(el.querySelectorAll('[data-feature] circle')).toHaveLength(2)
    const input = document.querySelector('input[aria-label="绘制对象名称"]')!
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '输水渠')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const done = Array.from(document.querySelectorAll('button')).find(b => b.textContent === '完成绘制')!
    act(() => { done.click(); done.click() })
    expect(el.textContent).toContain('临时对象 · 1')
    expect(el.querySelectorAll('[data-feature][aria-label="输水渠"]')).toHaveLength(1)
    click('绘制点')
    pointer('down', 80, 20)
    pointer('up', 80, 20)
    click('取消')
    expect(el.querySelectorAll('[data-feature]')).toHaveLength(1)
    click('移除选中')
    expect(el.querySelector('[data-feature]')).toBeNull()
  } finally {
    act(() => root.unmount())
    el.remove()
    vi.unstubAllGlobals()
  }
})
