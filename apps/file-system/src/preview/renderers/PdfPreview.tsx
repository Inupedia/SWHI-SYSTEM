import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

export interface PdfPreviewProps {
  url: string | null;
  localFile: File | null;
  scale?: number;
  maxPages?: number;
  className?: string;
}

export function PdfPreview({
  url,
  localFile,
  scale = 1,
  maxPages = 2,
  className,
}: PdfPreviewProps) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pageCount, setPageCount] = useState(0);

  useEffect(() => {
    let canceled = false;
    let task: { destroy: () => Promise<void> } | undefined;
    setPdf(null);
    setError(null);

    void (async () => {
      try {
        const lib = await import('pdfjs-dist');
        if (canceled) return;
        lib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
        const options = { disableAutoFetch: true, disableStream: true, isEvalSupported: false };
        const loading = localFile
          ? lib.getDocument({ ...options, data: await localFile.arrayBuffer() })
          : lib.getDocument({ ...options, url: url ?? undefined, withCredentials: true });
        task = loading;
        const doc = await loading.promise;
        if (canceled) {
          void doc.destroy();
          return;
        }
        setPdf(doc);
        setPageCount(doc.numPages);
      } catch (err) {
        if (!canceled) setError(err instanceof Error ? err.message : '无法打开 PDF');
      }
    })();

    return () => {
      canceled = true;
      void task?.destroy().catch(() => undefined);
    };
  }, [url, localFile]);

  if (error) {
    return <p className="p-3 text-center text-caption text-muted-foreground">{error}</p>;
  }
  if (!pdf) {
    return <p className="p-3 text-center text-caption text-muted-foreground">加载 PDF…</p>;
  }

  const pages = Math.min(pageCount, maxPages);
  return (
    <div className={className ?? 'flex flex-col gap-2 overflow-auto p-2'}>
      {Array.from({ length: pages }, (_, i) => (
        <PdfPage key={i + 1} pdf={pdf} pageNumber={i + 1} scale={scale} />
      ))}
      {pageCount > maxPages ? (
        <p className="text-center text-caption text-muted-foreground">共 {pageCount} 页 · 快览可查看更多</p>
      ) : null}
    </div>
  );
}

function PdfPage({
  pdf,
  pageNumber,
  scale,
}: {
  pdf: PDFDocumentProxy;
  pageNumber: number;
  scale: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let active = true;
    let task: RenderTask | undefined;
    void pdf.getPage(pageNumber).then((page) => {
      if (!active) return;
      const viewport = page.getViewport({ scale });
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${Math.floor(viewport.width)}px`;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      task = page.render({
        canvasContext: ctx,
        viewport,
        transform: [dpr, 0, 0, dpr, 0, 0],
      });
      return task.promise;
    });
    return () => {
      active = false;
      task?.cancel();
    };
  }, [pdf, pageNumber, scale]);

  return (
    <canvas
      ref={canvasRef}
      className="mx-auto max-w-full rounded-[2px] border border-border/40 bg-white shadow-sm"
      aria-label={`第 ${pageNumber} 页`}
    />
  );
}
