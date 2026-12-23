import type { SpatialGeometry } from '@/types/domain'

export type Vertex = [number, number]
export type Shape = '点' | '线' | '面'

function equal(a: Vertex, b: Vertex) {
  return a[0] === b[0] && a[1] === b[1]
}

// Compare turns relative to the local edge lengths, in WGS84 degrees.
function turn(a: Vertex, b: Vertex, c: Vertex) {
  const left = (b[0] - a[0]) * (c[1] - a[1])
  const right = (b[1] - a[1]) * (c[0] - a[0])
  return Math.abs(left - right) <= 1e-12 * (Math.abs(left) + Math.abs(right)) ? 0 : Math.sign(left - right)
}

function intersects(a: Vertex, b: Vertex, c: Vertex, d: Vertex) {
  for (const axis of [0, 1]) {
    if (Math.max(a[axis], b[axis]) < Math.min(c[axis], d[axis]) ||
        Math.max(c[axis], d[axis]) < Math.min(a[axis], b[axis])) return false
  }
  return turn(a, b, c) * turn(a, b, d) <= 0 && turn(c, d, a) * turn(c, d, b) <= 0
}

export function finishShape(shape: Shape, input: Vertex[]): SpatialGeometry | string {
  const points = input.filter((p, i) => !i || !equal(p, input[i - 1]))
  if (points.some(([x, y]) => !(Math.abs(x) <= 180 && Math.abs(y) <= 90))) return '坐标超出有效范围，请撤销后重新选点。'
  if (shape === '点') return points.length === 1 ? { type: 'Point', coordinates: points[0] } : '请单击地图选择一个位置。'
  if (shape === '线') return points.length < 2 ? '线至少需要两个不同顶点。' : { type: 'LineString', coordinates: points }

  if (points.length > 1 && equal(points[0], points[points.length - 1])) points.pop()
  const n = points.length
  if (n < 3 || points.every(p => !turn(points[0], points[1], p))) return '面至少需要三个不共线顶点。'
  let area = 0
  for (let i = 0; i < n; i++) {
    const a = points[i], b = points[(i + 1) % n], c = points[(i + 2) % n]
    if (!turn(a, b, c) && (a[0] - b[0]) * (c[0] - b[0]) + (a[1] - b[1]) * (c[1] - b[1]) > 0) {
      return '相邻边重叠，请撤销后调整顶点。'
    }
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue
      if (intersects(a, b, points[j], points[(j + 1) % n])) return '边界自相交，请撤销后调整顶点。'
    }
    area += (a[0] - points[0][0]) * (b[1] - points[0][1]) - (b[0] - points[0][0]) * (a[1] - points[0][1])
  }
  if (Math.abs(area) < 1e-16) return '没有有效面积，请调整边界。'
  return { type: 'Polygon', coordinates: [[...points, points[0]]] }
}
