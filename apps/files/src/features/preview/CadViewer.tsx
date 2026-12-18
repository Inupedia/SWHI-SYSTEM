import { useEffect, useRef, useState } from 'react';
import { DxfViewer, type LayerInfo } from 'dxf-viewer';
import { Color } from 'three';
import { Button, Checkbox, FeedbackModal } from '@swhi/system-ui';
import { Empty } from '@swhi/system-ui/patterns';
import type { PreviewTarget } from './types';
import { capturePreviewFrame, type PreviewFrame } from './preview-frame';
import { detectDxfEncoding } from './dxf-encoding';

const maxDrawingBytes = 96 * 1024 * 1024;
type Point = { x: number; y: number };

function fitDrawing(viewer: DxfViewer, bounds: NonNullable<ReturnType<DxfViewer['GetBounds']>>) {
  const { x, y } = viewer.GetOrigin();
  viewer.FitView(bounds.minX - x, bounds.maxX - x, bounds.minY - y, bounds.maxY - y);
}

export function CadViewer({ target, compact = false, onFrame }: {
  target: PreviewTarget;
  compact?: boolean;
  onFrame?: PreviewFrame;
}) {
  const host = useRef<HTMLDivElement>(null);
  const viewer = useRef<DxfViewer | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [message, setMessage] = useState('正在加载图纸…');
  const [error, setError] = useState('');
  const [layers, setLayers] = useState<LayerInfo[]>([]);
  const [showLayers, setShowLayers] = useState(false);
  const [measure, setMeasure] = useState(false);
  const [points, setPoints] = useState<Point[]>([]);
  const capture = useRef(onFrame);
  useEffect(() => { capture.current = onFrame; }, [onFrame]);

  const url = target.drawingPreviewUrl ?? (target.extension === 'dxf' ? target.contentUrl : undefined);
  const localFile = target.localFile;
  const rawDrawing = target.extension === 'dxf';
  useEffect(() => {
    const node = host.current;
    if (!node || !url || target.sizeBytes > maxDrawingBytes) return;
    const controller = new AbortController();
    let instance: DxfViewer | undefined;
    let worker: Worker | undefined;
    const load = async () => {
      const fileEncoding = rawDrawing ? await detectDxfEncoding(url, localFile, controller.signal) : 'utf-8';
      controller.signal.throwIfAborted();
      instance = new DxfViewer(node, {
        autoResize: true, clearColor: new Color('#14202e'), colorCorrection: true, fileEncoding,
        sceneOptions: { suppressPaperSpace: true },
      });
      viewer.current = instance;
      if (!instance.HasRenderer()) throw new Error('当前浏览器无法启动 WebGL 图纸查看器');
      const canvas = instance.GetCanvas();
      canvas.setAttribute('aria-label', 'CAD 图纸画布');
      canvas.setAttribute('role', 'img');
      await instance.Load({
        url, fonts: ['/cad-font/NotoSansSC-Regular.otf'], workerFactory: () => {
          worker = new Worker(new URL('./cad.worker.ts', import.meta.url), { type: 'module' });
          return worker;
        },
        progressCbk: (phase, bytes, total) => {
          if (controller.signal.aborted) return;
          if (phase === 'fetch') setMessage(total > 0 ? `正在读取图纸 ${Math.round(100 * bytes / total)}%` : '正在读取图纸…');
          if (phase === 'parse' || phase === 'prepare') setMessage('正在解析图纸…');
          if (phase === 'font') setMessage('正在准备图纸字体…');
        },
      });
      if (controller.signal.aborted) return;
      const bounds = instance.GetBounds();
      if (!bounds) throw new Error('此图纸没有可显示的模型空间几何');
      fitDrawing(instance, bounds);
      instance.Render();
      setLayers([...instance.GetLayers(true)]);
      setLoaded(true);
      const frame = capture.current && capturePreviewFrame(canvas);
      if (frame) capture.current?.(frame);
    };
    void load().catch((reason: unknown) => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : '图纸无法解析');
    });
    return () => {
      controller.abort();
      viewer.current = null;
      const renderer = instance?.GetRenderer();
      instance?.Destroy();
      renderer?.forceContextLoss();
      worker?.terminate();
    };
  }, [url, target.sizeBytes, rawDrawing, localFile]);

  useEffect(() => {
    const instance = viewer.current;
    if (!measure || !loaded || !instance) return;
    const canvas = instance.GetCanvas();
    let downPos: { x: number; y: number } | null = null;
    const onPointerDown = (event: PointerEvent) => {
      downPos = { x: event.clientX, y: event.clientY };
    };
    const onClick = (event: MouseEvent) => {
      if (downPos && Math.hypot(event.clientX - downPos.x, event.clientY - downPos.y) >= 5) {
        downPos = null;
        return;
      }
      downPos = null;
      const { left, top } = canvas.getBoundingClientRect();
      const point = instance.CanvasToSceneCoord(event.clientX - left, event.clientY - top);
      setPoints((current) => current.length === 1 ? [...current, point] : [point]);
    };
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('click', onClick);
    return () => {
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('click', onClick);
    };
  }, [loaded, measure]);

  if (!url) return <p role="status" className="p-5 text-muted-foreground">本地 DWG 可在主动上传后转换并预览。DXF 可直接在本地打开。</p>;
  if (target.sizeBytes > maxDrawingBytes) {
    return (
      <div className="flex flex-1 items-center justify-center p-5">
        <Empty fill title="图纸超出在线查看上限" detail="请下载到本地 CAD 软件中打开。" />
        <FeedbackModal open tone="warning" title="图纸超出在线查看上限" message="图纸超出在线查看的 96 MiB 上限。" />
      </div>
    );
  }

  const distance = points.length === 2 ? Math.hypot(points[0]!.x - points[1]!.x, points[0]!.y - points[1]!.y) : undefined;
  return (
    <section className="flex min-h-0 w-full flex-1 flex-col bg-[#14202e] text-white" data-testid="cad-viewer">
      {!compact && loaded && <div className="flex flex-wrap items-center gap-2 bg-background px-4 py-2 text-foreground">
        <Button type="button" size="sm" variant="outline" onClick={() => {
          const instance = viewer.current;
          const bounds = instance?.GetBounds();
          if (instance && bounds) fitDrawing(instance, bounds);
        }}>适应图纸</Button>
        <Button type="button" size="sm" variant="outline" aria-expanded={showLayers} onClick={() => setShowLayers(!showLayers)}>图层</Button>
        <Button type="button" size="sm" variant="outline" aria-pressed={measure} onClick={() => { setMeasure(!measure); setPoints([]); }}>测量距离</Button>
        {measure && <span aria-live="polite" className="text-caption text-muted-foreground">
          {distance === undefined ? `选择${points.length ? '第二个' : '第一个'}测量点` : `${distance.toLocaleString(undefined, { maximumFractionDigits: 3 })} 图纸单位`}
        </span>}
      </div>}
      <div className="relative flex min-h-44 flex-1 overflow-hidden">
        {showLayers && <div className="w-52 shrink-0 overflow-auto border-e bg-background p-3 text-foreground">
          {layers.map((layer) => <label key={layer.name} className="mb-2 flex items-center gap-2 text-control">
            <Checkbox
              checked={layer.visible}
              onCheckedChange={(checked) => {
                const visible = checked === true;
                viewer.current?.ShowLayer(layer.name, visible);
                setLayers((all) => all.map((item) => item.name === layer.name ? { ...item, visible } : item));
              }}
            />
            <span className="truncate" title={layer.displayName}>{layer.displayName}</span>
          </label>)}
        </div>}
        <div ref={host} className={`min-w-0 flex-1 ${measure ? 'cursor-crosshair' : ''}`} />
        {!loaded && <div role={error ? 'alert' : 'status'} className="pointer-events-none absolute inset-0 grid place-items-center p-5 text-center text-control">{error || message}</div>}
      </div>
    </section>
  );
}
