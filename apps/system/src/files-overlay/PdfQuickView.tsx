import React, { useEffect, useRef, useState } from 'react';
import { Button, Spinner } from '@swhi/system-ui';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

export function PdfQuickView({ url, zoom, onError }: {
  url: string;
  zoom: number;
  onError: (message: string) => void;
}) {
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [page, setPage] = useState(1);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.floor(entry.contentRect.width));
    });
    observer.observe(scroll.current!);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let stopped = false;
    let task: PDFDocumentLoadingTask | undefined;
    async function open() {
      const lib = await import('pdfjs-dist');
      if (stopped) return;
      lib.GlobalWorkerOptions.workerSrc = workerUrl;
      task = lib.getDocument({ url, withCredentials: true, isEvalSupported: false,
        disableAutoFetch: true, disableStream: true });
      const doc = await task.promise;
      if (!stopped) setPdf(doc);
    }
    void open().catch(() => {
      if (!stopped) onError('无法载入文档，请重试或下载原文件查看');
    });
    return () => {
      stopped = true;
      void task?.destroy().catch(() => {});
    };
  }, [url, onError]);

  useEffect(() => {
    const el = canvas.current;
    if (!el || !pdf || !width) return;
    let stopped = false;
    let render: RenderTask | undefined;
    void pdf.getPage(page).then((source) => {
      if (stopped) return;
      const { width: w } = source.getViewport({ scale: 1 });
      const viewport = source.getViewport({ scale: zoom * width / w });
      const ratio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(16000000 / (viewport.width * viewport.height)));
      el.width = Math.ceil(viewport.width * ratio);
      el.height = Math.ceil(viewport.height * ratio);
      el.style.width = viewport.width + 'px';
      const context = el.getContext('2d');
      if (!context) throw new Error();
      render = source.render({ canvasContext: context, viewport, transform: [ratio, 0, 0, ratio, 0, 0] });
      return render.promise;
    }).catch(() => {
      if (!stopped) onError('此页无法显示，请下载原文件查看');
    });
    return () => {
      stopped = true;
      render?.cancel();
    };
  }, [pdf, width, page, zoom, onError]);

  return (
    <>
      <div ref={scroll} className="min-h-0 flex-1 overflow-auto p-4">
        {!pdf ? <div role="status" className="flex h-full items-center justify-center gap-2 text-control"><Spinner />正在载入文档…</div> :
          <canvas ref={canvas} aria-label={`第 ${page} 页`} role="img" className="mx-auto block max-w-none bg-white shadow-soft" />}
      </div>
      {pdf && pdf.numPages > 1 && (
        <div className="flex items-center justify-center gap-4 border-t bg-card py-2 text-control tabular">
          <Button size="xs" variant="ghost" disabled={page <= 1} onClick={() => { setPage(page - 1); scroll.current?.scrollTo(0, 0); }}>上一页</Button>
          <span aria-live="polite">{page} / {pdf.numPages}</span>
          <Button size="xs" variant="ghost" disabled={page >= pdf.numPages} onClick={() => { setPage(page + 1); scroll.current?.scrollTo(0, 0); }}>下一页</Button>
        </div>
      )}
    </>
  );
}
