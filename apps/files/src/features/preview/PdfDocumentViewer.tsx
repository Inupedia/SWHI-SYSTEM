import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { Button, FeedbackModal, Input } from '@swhi/system-ui';
import { Empty } from '@swhi/system-ui/patterns';
import { ChevronLeft, ChevronRight, Printer, Search, ZoomIn, ZoomOut } from '@swhi/system-ui/icons';
import type { PreviewTarget } from './types';
import { PdfPageCanvas, usePdfDocument } from './PdfPreview';

const eagerThumbnailLimit = 32 * 1024 * 1024;

export async function appendPdfPrintPages(
  pdf: PDFDocumentProxy, container: HTMLElement, signal: AbortSignal, progress: (page: number) => void
): Promise<string[]> {
  const urlList: string[] = [];
  try {
    for (let number = 1; number <= pdf.numPages; number += 1) {
      signal.throwIfAborted();
      progress(number);
      const page = await pdf.getPage(number);
      const original = page.getViewport({ scale: 1 });
      const scale = Math.min(2, Math.sqrt(16_000_000 / (original.width * original.height)));
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const canvasContext = canvas.getContext('2d');
      if (!canvasContext) throw new Error('无法准备 PDF 打印页面');

      const task = page.render({ canvasContext, viewport, intent: 'print' });
      const cancel = () => task.cancel();
      signal.addEventListener('abort', cancel, { once: true });
      try {
        await task.promise;
        signal.throwIfAborted();
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
        if (!blob) throw new Error(`无法准备第 ${number} 页`);
        signal.throwIfAborted();
        const url = URL.createObjectURL(blob);
        urlList.push(url);
        const paper = document.createElement('img');
        paper.src = url;
        paper.alt = `PDF 第 ${number} 页`;
        paper.dataset.printPage = String(number);
        await paper.decode();
        container.append(paper);
      } finally {
        signal.removeEventListener('abort', cancel);
        canvas.width = canvas.height = 0;
      }
    }
    return urlList;
  } catch (error) {
    urlList.forEach((url) => URL.revokeObjectURL(url));
    container.replaceChildren();
    throw error;
  }
}

export function PdfDocumentViewer({ target }: { target: PreviewTarget }) {
  const state = usePdfDocument(target);
  const pdf = state?.pdf;
  const [page, setPage] = useState(1);
  const [pageDraft, setPageDraft] = useState('1');
  const [zoom, setZoom] = useState(1);
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<{ page: number; text: string }[]>([]);
  const [status, setStatus] = useState('');
  const [printing, setPrinting] = useState(false);
  // Rendering a thumbnail may read and decode the page's full embedded images.
  const [thumbs, setThumbs] = useState(target.sizeBytes <= eagerThumbnailLimit);
  const search = useRef<AbortController | null>(null);
  const print = useRef<AbortController | null>(null);
  const cleanupPrint = useRef<(() => void) | null>(null);
  useEffect(() => () => {
    search.current?.abort();
    print.current?.abort();
    cleanupPrint.current?.();
  }, []);

  useEffect(() => {
    setPageDraft(String(page));
  }, [page]);

  const changePage = (next: number) => {
    if (pdf && Number.isFinite(next)) {
      const clamped = Math.max(1, Math.min(pdf.numPages, Math.floor(next)));
      setPage(clamped);
      setPageDraft(String(clamped));
    }
  };

  const commitPageDraft = () => {
    const parsed = Number.parseInt(pageDraft.trim(), 10);
    if (pdf && Number.isFinite(parsed) && parsed >= 1) {
      changePage(parsed);
    } else {
      setPageDraft(String(page));
    }
  };

  useEffect(() => {
    if (!pdf) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
      const el = event.target as HTMLElement | null;
      if (el?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        setPage((current) => Math.max(1, current - 1));
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        setPage((current) => Math.min(pdf.numPages, current + 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pdf]);

  const find = async (event: FormEvent) => {
    event.preventDefault();
    if (!pdf) return;
    search.current?.abort();
    const request = new AbortController();
    search.current = request;
    const text = query.trim().toLocaleLowerCase();
    setMatches([]);
    if (!text) { setStatus(''); return; }
    setStatus('正在搜索全文…');
    const found: { page: number; text: string }[] = [];
    try {
      for (let i = 1; i <= pdf.numPages && !request.signal.aborted; i += 1) {
        const content = (await (await pdf.getPage(i)).getTextContent()).items
          .flatMap((item) => 'str' in item ? [item.str] : []).join(' ');
        const offset = content.toLocaleLowerCase().indexOf(text);
        if (offset >= 0) found.push({ page: i, text: content.slice(Math.max(0, offset - 24), offset + text.length + 28) });
      }
      if (request.signal.aborted) return;
      setMatches(found);
      setStatus(found.length ? `${found.length} 页有匹配` : '没有匹配项');
      if (found[0]) setPage(found[0].page);
    } catch {
      if (!request.signal.aborted) setStatus('无法完成 PDF 搜索');
    }
  };

  const printAllPages = async () => {
    if (!pdf || printing) return;
    const controller = new AbortController();
    print.current = controller;
    const root = document.createElement('section');
    root.className = 'files-print-document';
    document.body.append(root);
    let urls: string[] = [];
    const cleanup = () => {
      window.removeEventListener('afterprint', cleanup);
      document.body.classList.remove('files-printing');
      root.remove();
      urls.forEach((url) => URL.revokeObjectURL(url));
      cleanupPrint.current = null;
      if (!controller.signal.aborted) setPrinting(false);
    };
    cleanupPrint.current = cleanup;
    setPrinting(true);
    try {
      urls = await appendPdfPrintPages(pdf, root, controller.signal, (through) => setStatus(`准备打印 ${through} / ${pdf.numPages} 页`));
      controller.signal.throwIfAborted();
      setStatus('');
      document.body.classList.add('files-printing');
      window.addEventListener('afterprint', cleanup, { once: true });
      window.print();
    } catch (err) {
      cleanup();
      if (!controller.signal.aborted) setStatus(err instanceof Error ? err.message : '打印准备失败');
    }
  };

  if (state?.error) {
    return (
      <div className="flex flex-1 items-center justify-center p-5">
        <Empty fill title="无法加载 PDF 文档" detail="请关闭预览后重试，或下载原文件查看。" />
        <FeedbackModal open tone="error" title="PDF 预览失败" message={state.error} />
      </div>
    );
  }
  if (!pdf) return <p role="status" className="p-5">正在加载 PDF…</p>;
  const firstThumbnail = Math.floor((page - 1) / 12) * 12 + 1;
  const thumbnails = Array.from({ length: Math.min(12, pdf.numPages - firstThumbnail + 1) }, (_, i) => firstThumbnail + i);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-border p-2">
        <Button type="button" variant="ghost" size="icon-sm" aria-label="上一页" disabled={page === 1} onClick={() => changePage(page - 1)}><ChevronLeft className="size-4" /></Button>
        <Input
          type="text"
          inputMode="numeric"
          aria-label="当前页"
          value={pageDraft}
          className="tabular w-16 text-center"
          onChange={(event) => setPageDraft(event.target.value)}
          onBlur={commitPageDraft}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              commitPageDraft();
            } else if (event.key === 'Escape') {
              setPageDraft(String(page));
            }
          }}
        />
        <span className="px-1 text-control">/ {pdf.numPages}</span>
        <Button type="button" variant="ghost" size="icon-sm" aria-label="下一页" disabled={page === pdf.numPages} onClick={() => changePage(page + 1)}><ChevronRight className="size-4" /></Button>
        <Button type="button" variant="ghost" size="icon-sm" aria-label="缩小" onClick={() => setZoom((old) => Math.max(0.5, old / 1.2))}><ZoomOut className="size-4" /></Button>
        <Button type="button" variant="ghost" size="icon-sm" aria-label="放大" onClick={() => setZoom((old) => Math.min(3, old * 1.2))}><ZoomIn className="size-4" /></Button>
        <Button type="button" variant="ghost" aria-expanded={thumbs} onClick={() => setThumbs(!thumbs)}>
          {thumbs ? '隐藏缩略图' : '显示缩略图'}
        </Button>
        {target.allowDownload !== false && (
          <Button type="button" variant="outline" disabled={printing} onClick={() => void printAllPages()}>
            <Printer className="size-4" />
            打印全部页面
          </Button>
        )}
        <form onSubmit={(event) => void find(event)} className="ms-auto flex items-center gap-1">
          <Input aria-label="搜索 PDF 正文" placeholder="搜索正文" value={query} onChange={(event) => setQuery(event.target.value)} className="w-36" />
          <Button type="submit" variant="ghost" size="icon-sm" aria-label="搜索"><Search className="size-4" /></Button>
        </form>
      </div>
      {status && <div role="status" className="shrink-0 border-b border-border px-3 py-1 text-control text-muted-foreground">{status}</div>}
      <div className="flex min-h-0 flex-1">
        {thumbs && (
          <aside aria-label="页面缩略图" className="w-28 shrink-0 overflow-auto border-e border-border p-2">
            {thumbnails.map((item) => (
              <Button key={item} type="button" variant="ghost" aria-label={`前往第 ${item} 页`} aria-current={item === page ? 'page' : undefined}
                className="mb-2 flex h-auto w-full flex-col rounded border border-border p-1 text-caption aria-[current=page]:border-primary"
                onClick={() => changePage(item)}>
                <PdfPageCanvas pdf={pdf} pageNumber={item} scale={0.1} />
                {item}
              </Button>
            ))}
          </aside>
        )}
        <div role="region" aria-label="PDF 页面视口" className="min-w-0 flex-1 overflow-auto bg-secondary/35 p-4">
          <div className="mx-auto w-fit">
            <PdfPageCanvas pdf={pdf} pageNumber={page} scale={zoom} testId="document-pdf-canvas" />
          </div>
        </div>
        {!!matches.length && (
          <aside aria-label="搜索结果" className="w-48 shrink-0 overflow-auto border-s border-border p-2">
            {matches.map((match) => (
              <Button type="button" variant="ghost" key={match.page} onClick={() => changePage(match.page)}
                className="block h-auto w-full justify-start rounded px-2 py-1.5 text-start text-control hover:bg-accent">
                <strong>第 {match.page} 页</strong><span className="block text-caption text-muted-foreground">{match.text}</span>
              </Button>
            ))}
          </aside>
        )}
      </div>
    </div>
  );
}
