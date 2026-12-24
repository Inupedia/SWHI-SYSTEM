import { useEffect, useRef, useState } from 'react';
import { FeedbackModal } from '@swhi/system-ui';
import { Empty } from '@swhi/system-ui/patterns';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { PreviewTarget } from './types';

export function usePdfDocument(target: PreviewTarget) {
  const { id, contentUrl, localFile: file } = target;
  const [state, setState] = useState<{ id: string; pdf?: PDFDocumentProxy; error?: string }>();
  useEffect(() => {
    let canceled = false;
    let task: PDFDocumentLoadingTask | undefined;

    const open = async () => {
      const lib = await import('pdfjs-dist');
      if (canceled) return;
      lib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
      const options = { disableAutoFetch: true, disableStream: true, isEvalSupported: false };
      if (file) {
        const transport = new lib.PDFDataRangeTransport(file.size, new Uint8Array());
        transport.requestDataRange = (begin, end) => {
          void file.slice(begin, end).arrayBuffer().then((buffer) => {
            if (!canceled) transport.onDataRange(begin, new Uint8Array(buffer));
          }).catch(() => {
            if (canceled) return;
            setState({ id, error: '无法读取本地 PDF' });
            void task?.destroy().catch(() => {});
          });
        };
        task = lib.getDocument({ ...options, range: transport });
      } else {
        task = lib.getDocument({ ...options, url: contentUrl, withCredentials: true });
      }
      const pdf = await task.promise;
      if (!canceled) setState({ id, pdf });
    };

    void open().catch((error: unknown) => {
      if (canceled) return;
      const status =
        error && typeof error === 'object' && 'status' in error && typeof error.status === 'number'
          ? error.status
          : undefined;
      const msg =
        status === 410
          ? '该文件已按合规要求销毁或历史版本已失效，不再提供预览'
          : status === 403
            ? '您当前无权预览该 PDF 文档'
            : error instanceof Error
              ? error.message
              : '无法读取 PDF';
      setState({ id, error: msg });
    });
    return () => {
      canceled = true;
      void task?.destroy().catch(() => {});
    };
  }, [id, contentUrl, file]);
  return state?.id === id ? state : undefined;
}

export function PdfPageCanvas({
  pdf, pageNumber, scale, label, testId,
}: {
  pdf: PDFDocumentProxy;
  pageNumber: number;
  scale: number;
  label?: string;
  testId?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let active = true;
    let task: RenderTask | undefined;
    void pdf.getPage(pageNumber).then((page) => {
      if (!active) return;
      const viewport = page.getViewport({ scale });
      const pixels = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(16_000_000 / (viewport.width * viewport.height)));
      element.width = Math.max(1, Math.floor(viewport.width * pixels));
      element.height = Math.max(1, Math.floor(viewport.height * pixels));
      element.style.width = `${Math.floor(viewport.width)}px`;
      const context = element.getContext('2d');
      if (!context) return;
      task = page.render({ canvasContext: context, viewport, transform: [pixels, 0, 0, pixels, 0, 0] });
      return task.promise;
    }).catch(() => {/* A page render can be canceled during navigation. */});

    return () => {
      active = false;
      task?.cancel();
      element.width = 0;
      element.height = 0;
    };
  }, [pdf, pageNumber, scale]);

  return <canvas ref={canvas} role="img" aria-label={label ?? `PDF 第 ${pageNumber} 页`}
    data-testid={testId} className="block max-w-none rounded bg-white" />;
}

export function PdfCanvasPreview({
  target, zoom, pageNum, onNumPages,
}: {
  target: PreviewTarget;
  zoom: number;
  pageNum: number;
  onNumPages: (pageCount: number) => void;
}) {
  const document = usePdfDocument(target);
  const pdf = document?.pdf;
  useEffect(() => {
    if (pdf) onNumPages(pdf.numPages);
  }, [pdf, onNumPages]);

  return (
    <div className="flex min-h-full items-start justify-center p-6">
      {document?.error ? (
        <>
          <Empty title="PDF 预览失败" detail="请关闭预览后重试，或下载原文件查看。" />
          <FeedbackModal open tone="error" title="PDF 预览失败" message={document.error} />
        </>
      ) : pdf ? <PdfPageCanvas pdf={pdf} pageNumber={Math.min(pageNum, pdf.numPages)} scale={1.25 * zoom} testId="quicklook-pdf-canvas" />
        : <p role="status" className="text-muted-foreground">正在加载 PDF…</p>}
    </div>
  );
}
