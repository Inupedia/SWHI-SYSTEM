import { IfcAPI } from 'web-ifc';
import wasmAsset from 'web-ifc/web-ifc.wasm?url';
import { maxBimFileBytes, type BimGeometry, type BimPlacement, type BimRequest, type BimResponse } from './bim-data';

const scope = self as unknown as {
  postMessage: (message: BimResponse, transfer?: Transferable[]) => void;
  addEventListener: (name: 'message', listener: (event: MessageEvent<BimRequest>) => void) => void;
};
const maxGeometryBytes = 180 * 1024 * 1024;
const maxPlacements = 100_000;
let api: IfcAPI | undefined;
let modelId: number | undefined;

async function fetchModel(url: string, fileSize: number) {
  const response = await fetch(url, { credentials: 'include' });
  if (!response.ok || !response.body) throw new Error('无法读取 IFC 文件');
  const size = Number(response.headers.get('content-length')) || fileSize;
  if (size < 1 || size > maxBimFileBytes) {
    await response.body.cancel();
    throw new Error('IFC 文件需要小于 128 MiB 才能在浏览器中打开');
  }
  const bytes = new Uint8Array(size);
  const reader = response.body.getReader();
  let offset = 0;
  let reported = -1;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      if (offset + chunk.value.byteLength > size) throw new Error('IFC 文件大小已变化，请刷新后重试');
      bytes.set(chunk.value, offset);
      offset += chunk.value.byteLength;
      const percent = Math.floor(offset * 100 / size);
      if (percent !== reported) {
        scope.postMessage({ kind: 'progress', stage: 'download', current: offset, total: size });
        reported = percent;
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  if (offset !== size) throw new Error('IFC 文件未完整读取');
  return bytes;
}

async function loadModel(url: string, size: number) {
  const bytes = await fetchModel(url, size);
  const instance = new IfcAPI();
  api = instance;
  await instance.Init(() => new URL(wasmAsset, self.location.href).href, true);
  const index = instance.OpenModel(bytes, { COORDINATE_TO_ORIGIN: true, CIRCLE_SEGMENTS: 16 });
  if (index < 0) throw new Error('IFC 格式无法读取');
  modelId = index;

  const geometries = new Map<number, BimGeometry>();
  const placements: BimPlacement[] = [];
  let allocated = 0;
  let truncated = false;
  instance.StreamAllMeshes(index, (mesh, current, total) => {
    if (truncated) return;
    if (current % 32 === 0) scope.postMessage({ kind: 'progress', stage: 'geometry', current, total });
    const items = mesh.geometries;
    for (let i = 0; i < items.size(); i += 1) {
      const placed = items.get(i);
      if (placed.geomType !== 0) continue;
      if (placements.length >= maxPlacements) { truncated = true; break; }
      const id = placed.geometryExpressID;
      if (!geometries.has(id)) {
        const geometry = instance.GetGeometry(index, id);
        try {
          const vertexSize = geometry.GetVertexDataSize();
          const indexSize = geometry.GetIndexDataSize();
          if (!vertexSize || !indexSize) continue;
          allocated += (vertexSize + indexSize) * 4;
          if (allocated > maxGeometryBytes) { truncated = true; break; }
          const vertices = instance.GetVertexArray(geometry.GetVertexData(), vertexSize).slice();
          const indices = instance.GetIndexArray(geometry.GetIndexData(), indexSize).slice();
          geometries.set(id, { id, vertices, indices });
        } finally {
          geometry.delete();
        }
      }
      const { x, y, z, w } = placed.color;
      placements.push({ geometry: id, expressId: mesh.expressID, transform: [...placed.flatTransformation], color: [x, y, z, w] });
    }
  });
  if (!placements.length) throw new Error('此 IFC 没有可查看的三维实体');
  const geometryData = [...geometries.values()];
  scope.postMessage({ kind: 'scene', schema: instance.GetModelSchema(index), geometries: geometryData, placements, truncated },
    geometryData.flatMap((geometry) => [geometry.vertices.buffer, geometry.indices.buffer]));
}

function valueText(value: unknown): string | undefined {
  const raw = typeof value === 'object' && value && 'value' in value ? value.value : value;
  return typeof raw === 'string' ? raw.slice(0, 1024) : undefined;
}

scope.addEventListener('message', (event) => {
  const data = event.data;
  if (data.kind === 'load') {
    void loadModel(data.url, data.size).catch((reason: unknown) => {
      if (modelId !== undefined) api?.CloseModel(modelId);
      modelId = undefined;
      scope.postMessage({ kind: 'error', message: reason instanceof Error ? reason.message : '无法打开 IFC 模型' });
    });
    return;
  }
  if (!api || modelId === undefined) return;
  try {
    const line = api.GetLine(modelId, data.id) as Record<string, unknown>;
    scope.postMessage({ kind: 'object', object: {
      id: data.id, type: api.GetNameFromTypeCode(Number(line.type)), name: valueText(line.Name),
      globalId: valueText(line.GlobalId), description: valueText(line.Description),
    } });
  } catch {
    scope.postMessage({ kind: 'object', object: { id: data.id, type: 'IFC' } });
  }
});
