import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Button, FeedbackModal } from '@swhi/system-ui';
import { Empty } from '@swhi/system-ui/patterns';
import { maxBimFileBytes, type BimObject, type BimPlacement, type BimRequest, type BimResponse } from './bim-data';
import { capturePreviewFrame, type PreviewFrame } from './preview-frame';
import type { PreviewTarget } from './types';

interface MeshGroup {
  geometry: number;
  color: BimPlacement['color'];
  items: BimPlacement[];
}

function groupMeshPlacements(placements: BimPlacement[]): MeshGroup[] {
  const groups = new Map<string, MeshGroup>();
  for (const placement of placements) {
    const key = `${placement.geometry}:${placement.color.map((value) => Math.round(value * 255)).join(',')}`;
    const group = groups.get(key);
    if (group) group.items.push(placement);
    else groups.set(key, { geometry: placement.geometry, color: placement.color, items: [placement] });
  }
  return [...groups.values()];
}

export function BimViewer({ target, compact = false, onFrame }: {
  target: PreviewTarget;
  compact?: boolean;
  onFrame?: PreviewFrame;
}) {
  const host = useRef<HTMLDivElement>(null);
  const zoomToModel = useRef<(() => void) | undefined>(undefined);
  const capture = useRef(onFrame);
  const [state, setState] = useState<{ schema: string; count: number; truncated: boolean }>();
  const [message, setMessage] = useState('正在读取 IFC…');
  const [error, setError] = useState('');
  const [selection, setSelection] = useState<BimObject | null>(null);
  useEffect(() => { capture.current = onFrame; }, [onFrame]);

  useEffect(() => {
    const node = host.current;
    if (!node || target.sizeBytes > maxBimFileBytes) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: !compact });
    } catch {
      setError('当前浏览器无法启动 WebGL 三维查看器');
      return;
    }

    let closed = false;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#172331');
    const camera = new THREE.PerspectiveCamera(42, 1, 0.01, 100_000);
    const canvas = renderer.domElement;
    canvas.setAttribute('aria-label', 'IFC 三维模型');
    canvas.setAttribute('role', 'img');
    canvas.style.display = 'block';
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, compact ? 1.5 : 2));
    node.appendChild(canvas);
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = false;
    controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    scene.add(new THREE.HemisphereLight('#f2f8ff', '#27394a', 2));
    const light = new THREE.DirectionalLight('#ffffff', 2);
    light.position.set(4, 7, 3);
    scene.add(light);
    const model = new THREE.Group();
    scene.add(model);
    const bounds = new THREE.Box3();
    const geometries = new Map<number, THREE.BufferGeometry>();
    const materials = new Map<string, THREE.MeshLambertMaterial>();
    const meshes: THREE.InstancedMesh[] = [];
    const ids = new Map<THREE.InstancedMesh, number[]>();
    const render = () => { if (!closed) renderer.render(scene, camera); };
    const fit = () => {
      if (bounds.isEmpty()) return;
      const center = bounds.getCenter(new THREE.Vector3());
      const size = bounds.getSize(new THREE.Vector3()).length();
      const angle = THREE.MathUtils.degToRad(camera.fov / 2);
      const radius = Math.max(0.001, size / 2);
      const distance = radius / Math.sin(Math.atan(Math.tan(angle) * Math.min(1, camera.aspect))) * 1.15;
      camera.near = Math.max(distance / 10_000, 0.00001);
      camera.far = distance * 12 + radius;
      camera.position.copy(new THREE.Vector3(1, 0.8, 1).normalize().multiplyScalar(distance).add(center));
      camera.updateProjectionMatrix();
      controls.target.copy(center);
      controls.maxDistance = camera.far * 0.8;
      controls.update();
      render();
    };
    zoomToModel.current = fit;
    controls.addEventListener('change', render);
    const resize = () => {
      if (closed || !node.clientWidth || !node.clientHeight) return;
      renderer.setSize(node.clientWidth, node.clientHeight);
      camera.aspect = node.clientWidth / node.clientHeight;
      camera.updateProjectionMatrix();
      render();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(node);
    resize();

    const worker = new Worker(new URL('./bim.worker.ts', import.meta.url), { type: 'module' });
    const request = (data: BimRequest) => worker.postMessage(data);
    let selected: number | undefined;
    let highlight: THREE.Box3Helper | undefined;
    let down: { x: number; y: number } | undefined;
    const pointerDown = (event: PointerEvent) => {
      down = event.button === 0 ? { x: event.clientX, y: event.clientY } : undefined;
    };
    const pointerUp = (event: PointerEvent) => {
      if (compact || !down || !meshes.length || Math.hypot(event.clientX - down.x, event.clientY - down.y) > 5) return;
      const rect = canvas.getBoundingClientRect();
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2), camera);
      const hit = ray.intersectObjects(meshes, false)[0];
      if (highlight) {
        scene.remove(highlight);
        highlight.dispose();
        highlight = undefined;
      }
      const object = hit?.object as THREE.InstancedMesh | undefined;
      const instance = hit?.instanceId;
      selected = object && instance !== undefined ? ids.get(object)?.[instance] : undefined;
      if (object && instance !== undefined && selected !== undefined && object.geometry.boundingBox) {
        const transform = new THREE.Matrix4();
        object.getMatrixAt(instance, transform);
        const selectedBox = object.geometry.boundingBox.clone().applyMatrix4(transform.premultiply(object.matrixWorld));
        highlight = new THREE.Box3Helper(selectedBox, '#f6c463');
        scene.add(highlight);
        setSelection({ id: selected, type: 'IFC' });
        request({ kind: 'inspect', id: selected });
      } else {
        setSelection(null);
      }
      render();
    };
    canvas.addEventListener('pointerdown', pointerDown);
    canvas.addEventListener('pointerup', pointerUp);

    worker.onmessage = (event: MessageEvent<BimResponse>) => {
      if (closed) return;
      const data = event.data;
      if (data.kind === 'error') { setError(data.message); return; }
      if (data.kind === 'object') {
        if (selected === data.object.id) setSelection(data.object);
        return;
      }
      if (data.kind === 'progress') {
        const label = data.stage === 'download' ? '正在读取 IFC' : '正在生成几何';
        setMessage(`${label}${data.total > 0 ? ` ${Math.round(data.current / data.total * 100)}%` : '…'}`);
        return;
      }

      const populate = async () => {
        setMessage('正在绘制模型…');
        for (const item of data.geometries) {
          const buffer = new THREE.InterleavedBuffer(item.vertices, 6);
          const geometry = new THREE.BufferGeometry();
          geometry.setAttribute('position', new THREE.InterleavedBufferAttribute(buffer, 3, 0));
          geometry.setAttribute('normal', new THREE.InterleavedBufferAttribute(buffer, 3, 3));
          geometry.setIndex(new THREE.BufferAttribute(item.indices, 1));
          geometry.computeBoundingBox();
          geometries.set(item.id, geometry);
        }

        for (const [groupIndex, group] of groupMeshPlacements(data.placements).entries()) {
          if (closed) return;
          if (groupIndex > 0 && groupIndex % 300 === 0) await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
          if (closed) return;
          const geometry = geometries.get(group.geometry);
          if (!geometry) continue;
          const [r, g, b, alpha] = group.color;
          const key = group.color.join(',');
          let material = materials.get(key);
          if (!material) {
            material = new THREE.MeshLambertMaterial({ color: new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace),
              opacity: THREE.MathUtils.clamp(alpha, 0.06, 1), transparent: alpha < 0.995, side: THREE.DoubleSide });
            materials.set(key, material);
          }
          const mesh = new THREE.InstancedMesh(geometry, material, group.items.length);
          const transform = new THREE.Matrix4();
          for (const [index, item] of group.items.entries()) mesh.setMatrixAt(index, transform.fromArray(item.transform));
          mesh.computeBoundingBox();
          if (mesh.boundingBox) bounds.union(mesh.boundingBox);
          ids.set(mesh, group.items.map((item) => item.expressId));
          meshes.push(mesh);
          model.add(mesh);
        }
        if (bounds.isEmpty()) throw new Error('模型中没有可显示的有效几何');
        fit();
        setState({ schema: data.schema, count: ids.size ? new Set(data.placements.map((item) => item.expressId)).size : 0,
          truncated: data.truncated });
        const frame = capture.current && capturePreviewFrame(canvas);
        if (frame) capture.current?.(frame);
      };
      void populate().catch((reason: unknown) => {
        if (!closed) setError(reason instanceof Error ? reason.message : '无法显示 IFC 模型');
      });
    };
    worker.onerror = () => { if (!closed) setError('IFC 解析进程已中止'); };
    request({ kind: 'load', url: new URL(target.contentUrl, window.location.href).href, size: target.sizeBytes });

    return () => {
      closed = true;
      zoomToModel.current = undefined;
      worker.terminate();
      canvas.removeEventListener('pointerdown', pointerDown);
      canvas.removeEventListener('pointerup', pointerUp);
      observer.disconnect();
      controls.dispose();
      highlight?.dispose();
      meshes.forEach((mesh) => mesh.dispose());
      for (const geometry of geometries.values()) geometry.dispose();
      for (const material of materials.values()) material.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      scene.clear();
    };
  }, [target.contentUrl, target.sizeBytes, compact]);

  if (target.sizeBytes > maxBimFileBytes) {
    return (
      <div className="flex flex-1 items-center justify-center p-5">
        <Empty fill title="模型超出在线预览上限" detail="请下载到本地 BIM 软件中查看。" />
        <FeedbackModal open tone="warning" title="模型超出在线预览上限" message="模型超出浏览器预览的 128 MiB 上限。" />
      </div>
    );
  }
  return (
    <section className="flex min-h-0 w-full flex-1 flex-col bg-[#172331] text-white" data-testid="bim-viewer">
      {!compact && state && <div className="flex flex-wrap items-center gap-3 bg-background px-4 py-2 text-foreground">
        <Button type="button" variant="outline" size="sm" onClick={() => zoomToModel.current?.()}>适应模型</Button>
        <span className="text-caption text-muted-foreground">{state.schema} · {state.count.toLocaleString()} 个构件</span>
        {state.truncated && <span role="status" className="text-caption text-muted-foreground">模型超出渲染容量，当前显示部分构件</span>}
      </div>}
      <div className="relative flex min-h-44 flex-1 overflow-hidden">
        <div ref={host} className="min-w-0 flex-1 overflow-hidden" />
        {!state && <div role={error ? 'alert' : 'status'} className="pointer-events-none absolute inset-0 grid place-items-center p-5 text-center text-control">{error || message}</div>}
        {selection && <aside aria-label="构件属性" className="w-56 shrink-0 space-y-2 overflow-auto border-s bg-background p-4 text-control text-foreground">
          <div className="font-medium">{selection.name || `构件 #${selection.id}`}</div>
          <p className="break-words text-caption text-muted-foreground">{selection.type}</p>
          {selection.globalId && <p className="break-all font-mono text-caption">{selection.globalId}</p>}
          {selection.description && <p className="break-words text-caption">{selection.description}</p>}
        </aside>}
      </div>
    </section>
  );
}
