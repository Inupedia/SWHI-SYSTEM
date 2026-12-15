import { useEffect, useRef, useState } from 'react';
import { DxfViewer } from 'dxf-viewer';
import { Color } from 'three';
import { FileGlyph } from '@swhi/system-ui';
import { detectDxfEncoding } from '../dxf-encoding';
import type { FsPreviewSource } from '../useFsPreview';
import { isDwgEntry, isDxfEntry } from '../handlers';

const MAX_DRAWING_BYTES = 96 * 1024 * 1024;

function fitDrawing(
  viewer: DxfViewer,
  bounds: NonNullable<ReturnType<DxfViewer['GetBounds']>>
) {
  const { x, y } = viewer.GetOrigin();
  viewer.FitView(bounds.minX - x, bounds.maxX - x, bounds.minY - y, bounds.maxY - y);
}

function dwgStubMessage(entry: FsPreviewSource['entry']): string {
  const local = entry.id.startsWith('local:') || entry.sourceKind === 'local_browser';
  return local
    ? '本机 DWG 不自动转换；请导出为 DXF，或待企业转换服务接入。'
    : 'DWG 转换预览待接入（FS-S5）。';
}

export interface CadPreviewProps {
  source: FsPreviewSource;
  compact?: boolean;
}

export function CadPreview({ source, compact = false }: CadPreviewProps) {
  const host = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState(false);
  const [message, setMessage] = useState('正在加载图纸…');
  const [error, setError] = useState('');

  const entry = source.entry;
  const isDwg = isDwgEntry(entry);
  const isDxf = isDxfEntry(entry);
  const url = source.url;
  const sizeBytes = entry.sizeBytes ?? 0;

  useEffect(() => {
    const node = host.current;
    if (!node || !url || isDwg || !isDxf) return;
    if (sizeBytes > MAX_DRAWING_BYTES) return;

    const controller = new AbortController();
    let instance: DxfViewer | undefined;
    let worker: Worker | undefined;

    const load = async () => {
      const fileEncoding = await detectDxfEncoding(url, source.localFile, controller.signal);
      controller.signal.throwIfAborted();
      instance = new DxfViewer(node, {
        autoResize: true,
        clearColor: new Color('#f4f4f5'),
        colorCorrection: true,
        fileEncoding,
        sceneOptions: { suppressPaperSpace: true },
      });
      if (!instance.HasRenderer()) throw new Error('当前浏览器无法启动 WebGL 图纸查看器');
      const canvas = instance.GetCanvas();
      canvas.setAttribute('aria-label', 'CAD 图纸画布');
      canvas.setAttribute('role', 'img');
      await instance.Load({
        url,
        fonts: ['/cad-font/NotoSansSC-Regular.otf'],
        workerFactory: () => {
          worker = new Worker(new URL('../cad.worker.ts', import.meta.url), { type: 'module' });
          return worker;
        },
        progressCbk: (phase, bytes, total) => {
          if (controller.signal.aborted) return;
          if (phase === 'fetch') {
            setMessage(
              total > 0 ? `正在读取图纸 ${Math.round((100 * bytes) / total)}%` : '正在读取图纸…'
            );
          }
          if (phase === 'parse' || phase === 'prepare') setMessage('正在解析图纸…');
          if (phase === 'font') setMessage('正在准备图纸字体…');
        },
      });
      if (controller.signal.aborted) return;
      const bounds = instance.GetBounds();
      if (!bounds) throw new Error('此图纸没有可显示的模型空间几何');
      fitDrawing(instance, bounds);
      instance.Render();
      setLoaded(true);
    };

    void load().catch((reason: unknown) => {
      if (!controller.signal.aborted) {
        setError(reason instanceof Error ? reason.message : '图纸无法解析');
      }
    });

    return () => {
      controller.abort();
      const renderer = instance?.GetRenderer();
      instance?.Destroy();
      renderer?.forceContextLoss();
      worker?.terminate();
    };
  }, [url, sizeBytes, isDwg, isDxf, source.localFile]);

  if (isDwg) {
    return (
      <div className="flex h-full min-h-[8rem] flex-col items-center justify-center gap-2 px-3 py-6">
        <FileGlyph kind="file" name={entry.name} mimeType={entry.mimeType} size="lg" />
        <p className="text-center text-caption text-muted-foreground">{dwgStubMessage(entry)}</p>
      </div>
    );
  }

  if (sizeBytes > MAX_DRAWING_BYTES) {
    return (
      <p role="alert" className="px-3 py-6 text-center text-caption text-muted-foreground">
        图纸超出在线查看的 96 MiB 上限。
      </p>
    );
  }

  if (!url) {
    return (
      <p className="px-3 py-6 text-center text-caption text-muted-foreground">无法加载 DXF 预览</p>
    );
  }

  return (
    <div
      className={
        compact
          ? 'relative min-h-[11rem] w-full overflow-hidden bg-muted/20'
          : 'relative flex min-h-0 w-full flex-1 flex-col overflow-hidden bg-muted/20'
      }
      data-testid="cad-preview"
    >
      <div ref={host} className={compact ? 'h-48 w-full' : 'min-h-[20rem] flex-1'} />
      {!loaded ? (
        <div
          role={error ? 'alert' : 'status'}
          className="pointer-events-none absolute inset-0 grid place-items-center p-4 text-center text-caption text-muted-foreground"
        >
          {error || message}
        </div>
      ) : null}
    </div>
  );
}
