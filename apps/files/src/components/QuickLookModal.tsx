import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { Button, ScrollArea, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@swhi/system-ui';
import { ToneBadge } from '@swhi/system-ui/patterns';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileWarning,
  Printer,
  X,
  ZoomIn,
  ZoomOut,
} from '@swhi/system-ui/icons';
import { formatBytes, resolveFileHandler } from '../file-handlers';

export interface PreviewTarget {
  id: string;
  name: string;
  extension: string;
  mimeType: string;
  sizeBytes: number;
  sourceLabel: string;
  readOnly: boolean;
  /** Authorized HTTP URL (Range 206 supported) OR local Blob Object URL */
  contentUrl: string;
  downloadUrl?: string;
  isLocalFile?: boolean;
  localFile?: File;
  resourceRefJson?: string;
  sha256?: string | null;
}

export interface QuickLookModalProps {
  target: PreviewTarget | null;
  onClose: () => void;
}

function parseCsvRows(text: string): string[][] {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);
  return lines.slice(0, 200).map((line) => {
    const cols: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]!;
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        cols.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    cols.push(cur);
    return cols;
  });
}

const PdfCanvasPreview: React.FC<{
  target: PreviewTarget;
  zoom: number;
  pageNum: number;
  onNumPages: (n: number) => void;
}> = ({ target, zoom, pageNum, onNumPages }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const docRef = useRef<PDFDocumentProxy | null>(null);

  useEffect(() => {
    let cancelled = false;
    let task: PDFDocumentLoadingTask | undefined;
    setLoading(true);
    setError(null);

    const load = async () => {
      try {
        const pdfjsLib = await import('pdfjs-dist');
        if (cancelled) return;
        pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
        if (target.localFile) {
          const file = target.localFile;
          const transport = new pdfjsLib.PDFDataRangeTransport(file.size, new Uint8Array());
          transport.requestDataRange = (begin, end) => {
            void file.slice(begin, end).arrayBuffer().then((buffer) => {
              if (!cancelled) transport.onDataRange(begin, new Uint8Array(buffer));
            }).catch(() => {
              if (cancelled) return;
              setError('无法继续读取本地 PDF');
              setLoading(false);
              void task?.destroy();
            });
          };
          task = pdfjsLib.getDocument({ range: transport, disableAutoFetch: true, disableStream: true, isEvalSupported: false });
        } else {
          task = pdfjsLib.getDocument({
            url: target.contentUrl,
            withCredentials: true,
            disableAutoFetch: true,
            disableStream: true,
            isEvalSupported: false,
          });
        }
        const pdf = await task.promise;
        if (cancelled) return;
        docRef.current = pdf;
        onNumPages(pdf.numPages);
        setLoading(false);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'PDF 加载失败');
          setLoading(false);
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
      docRef.current = null;
      void task?.destroy();
    };
  }, [target, onNumPages]);

  useEffect(() => {
    const pdf = docRef.current;
    const canvas = canvasRef.current;
    if (!pdf || !canvas || loading) return;

    let cancelled = false;
    let renderTask: RenderTask | null = null;

    const renderPage = async () => {
      try {
        const safePage = Math.max(1, Math.min(pageNum, pdf.numPages));
        const page = await pdf.getPage(safePage);
        if (cancelled) return;
        const viewport = page.getViewport({ scale: 1.25 * zoom });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderTask = page.render({ canvasContext: ctx, viewport });
        await renderTask.promise;
      } catch {
        // Ignore cancellation errors during rapid page/zoom changes
      }
    };

    void renderPage();
    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [pageNum, zoom, loading]);

  if (error) {
    return (
      <div className="flex flex-col items-center gap-2 p-8 text-center text-control text-danger">
        <FileWarning className="size-8" />
        <span>PDF 预览失败：{error}</span>
      </div>
    );
  }

  return (
    <div className="flex min-h-full items-start justify-center p-6">
      {loading ? (
        <div className="rounded-xl border border-border bg-card px-4 py-3 text-supporting text-muted-foreground shadow-soft">
          正在通过 HTTP Range 流式加载 PDF…
        </div>
      ) : (
        <canvas
          ref={canvasRef}
          data-testid="quicklook-pdf-canvas"
          className="rounded-xl bg-white shadow-card ring-1 ring-black/10"
        />
      )}
    </div>
  );
};

export const QuickLookModal: React.FC<QuickLookModalProps> = ({ target, onClose }) => {
  const [textContent, setTextContent] = useState<string | null>(null);
  const [textError, setTextError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pdfPage, setPdfPage] = useState(1);
  const [pdfNumPages, setPdfNumPages] = useState(1);
  const [copiedRef, setCopiedRef] = useState(false);

  const resolved = useMemo(
    () => {
      if (!target || (!target.localFile && target.extension === 'svg')) return null;
      return resolveFileHandler(target.extension, target.mimeType);
    },
    [target]
  );

  useEffect(() => {
    setZoom(1);
    setPdfPage(1);
    setPdfNumPages(1);
    setTextContent(null);
    setTextError(null);
    setCopiedRef(false);
  }, [target]);

  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === ' ') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [target, onClose]);

  useEffect(() => {
    if (!target || !resolved) return;
    if (!['markdown', 'csv', 'json', 'text'].includes(resolved.renderer)) return;

    const controller = new AbortController();
    const maxBytes = 512 * 1024;
    const loadText = async () => {
      try {
        let raw = '';
        if (target.localFile) {
          raw = await target.localFile.slice(0, maxBytes).text();
        } else if (target.sizeBytes > 0) {
          const res = await fetch(target.contentUrl, {
            credentials: 'include',
            headers: { Range: `bytes=0-${maxBytes - 1}` },
            signal: controller.signal,
          });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          if (res.status !== 206) {
            await res.body?.cancel();
            throw new Error('文件服务未返回预览范围');
          }
          raw = await res.text();
        }
        if (!controller.signal.aborted) setTextContent(raw);
      } catch (err) {
        if (!controller.signal.aborted) setTextError(err instanceof Error ? err.message : '读取文本失败');
      }
    };
    void loadText();
    return () => controller.abort();
  }, [target, resolved]);

  const csvRows = useMemo(
    () => (resolved?.renderer === 'csv' && textContent ? parseCsvRows(textContent) : []),
    [resolved, textContent]
  );

  const formattedJson = useMemo(() => {
    if (resolved?.renderer !== 'json' || !textContent) return null;
    try {
      return JSON.stringify(JSON.parse(textContent), null, 2);
    } catch {
      return textContent;
    }
  }, [resolved, textContent]);

  if (!target) return null;

  const renderer = resolved?.renderer ?? 'unsupported';

  const handleCopyRef = async () => {
    if (!target.resourceRefJson) return;
    try {
      await navigator.clipboard.writeText(target.resourceRefJson);
      setCopiedRef(true);
      window.setTimeout(() => setCopiedRef(false), 1800);
    } catch {
      // Clipboard may be unavailable in restricted iframe contexts
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`快速预览 ${target.name}`}
      data-testid="quicklook-modal"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4 backdrop-blur-sm sm:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-[min(86vh,780px)] w-[min(92vw,1060px)] flex-col overflow-hidden rounded-2xl border border-border bg-card text-foreground shadow-modal sm:rounded-3xl"
      >
        {/* Quick Look Top Bar */}
        <div className="no-print flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border/80 bg-card/90 px-4 backdrop-blur-xl">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="truncate text-section-title font-semibold">{target.name}</span>
            <ToneBadge tone="brand">{target.sourceLabel}</ToneBadge>
            {resolved && (
              <span className="hidden shrink-0 text-supporting text-muted-foreground sm:inline">
                {resolved.handler.label}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {renderer === 'pdf' && (
              <div className="mr-1 inline-flex h-9 items-center gap-0.5 rounded-[10px] border border-border bg-card px-1 text-supporting shadow-soft">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label="上一页"
                  disabled={pdfPage <= 1}
                  onClick={() => setPdfPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="size-4" />
                </Button>
                <span className="tabular px-1.5 font-mono text-supporting" data-testid="quicklook-pdf-page">
                  第 {pdfPage} / {pdfNumPages} 页
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label="下一页"
                  disabled={pdfPage >= pdfNumPages}
                  onClick={() => setPdfPage((p) => Math.min(pdfNumPages, p + 1))}
                >
                  <ChevronRight className="size-4" />
                </Button>
              </div>
            )}

            {(renderer === 'pdf' || renderer === 'image') && (
              <div className="mr-1 inline-flex h-9 items-center gap-0.5 rounded-[10px] border border-border bg-card px-1 text-supporting shadow-soft">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label="缩小"
                  onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                >
                  <ZoomOut className="size-4" />
                </Button>
                <span className="tabular w-11 text-center font-mono text-supporting">
                  {Math.round(zoom * 100)}%
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label="放大"
                  onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                >
                  <ZoomIn className="size-4" />
                </Button>
              </div>
            )}

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => window.print()}
              title="使用浏览器打印对话框打印"
            >
              <Printer className="size-4" />
              <span className="hidden sm:inline">打印</span>
            </Button>

            {target.downloadUrl && (
              <Button asChild variant="outline" size="sm">
                <a href={target.downloadUrl} download={target.name}>
                  <Download className="size-4" />
                  <span className="hidden sm:inline">下载</span>
                </a>
              </Button>
            )}

            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="关闭快速预览"
              onClick={onClose}
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="size-4" />
            </Button>
          </div>
        </div>

        {/* Main Preview Viewport */}
        <ScrollArea className="min-h-0 flex-1 bg-canvas [--scroll-fade-color:var(--canvas)]">
          {renderer === 'pdf' && (
            <PdfCanvasPreview
              target={target}
              zoom={zoom}
              pageNum={pdfPage}
              onNumPages={setPdfNumPages}
            />
          )}

          {renderer === 'image' && (
            <div className="flex min-h-full items-center justify-center p-6">
              <img
                src={target.contentUrl}
                alt={target.name}
                data-testid="quicklook-image"
                style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
                className="max-h-[68vh] max-w-full rounded-2xl border border-border bg-white object-contain shadow-card transition-transform"
              />
            </div>
          )}

          {renderer === 'csv' && (
            <div className="p-5">
              {textError ? (
                <div className="text-control text-danger">{textError}</div>
              ) : textContent === null ? (
                <div className="text-supporting text-muted-foreground">正在解析表格…</div>
              ) : (
                <div data-testid="quicklook-csv-table" className="surface-frame overflow-hidden">
                  <Table>
                    {csvRows[0] && (
                      <TableHeader>
                        <TableRow>
                          {csvRows[0].map((cell, idx) => (
                            <TableHead key={idx}>{cell}</TableHead>
                          ))}
                        </TableRow>
                      </TableHeader>
                    )}
                    <TableBody>
                      {csvRows.slice(1).map((row, rIdx) => (
                        <TableRow key={rIdx}>
                          {row.map((cell, cIdx) => (
                            <TableCell key={cIdx} className="tabular">
                              {cell}
                            </TableCell>
                          ))}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
          )}

          {(renderer === 'markdown' || renderer === 'json' || renderer === 'text') && (
            <div className="p-5">
              {textError ? (
                <div className="text-control text-danger">{textError}</div>
              ) : textContent === null ? (
                <div className="text-supporting text-muted-foreground">正在加载文档内容…</div>
              ) : (
                <pre
                  data-testid="quicklook-text-preview"
                  className="surface-frame overflow-auto whitespace-pre-wrap break-words p-5 font-mono text-control leading-relaxed text-foreground"
                >
                  {renderer === 'json' ? formattedJson : textContent}
                </pre>
              )}
            </div>
          )}

          {renderer === 'video' && (
            <div className="flex min-h-full items-center justify-center p-6">
              <video
                src={target.contentUrl}
                controls
                className="max-h-[68vh] max-w-full rounded-2xl bg-black shadow-card"
              />
            </div>
          )}

          {renderer === 'audio' && (
            <div className="flex min-h-full items-center justify-center p-8">
              <audio src={target.contentUrl} controls className="w-full max-w-md" />
            </div>
          )}

          {renderer === 'unsupported' && (
            <div className="flex min-h-full flex-col items-center justify-center gap-3 p-8 text-center">
              <FileWarning className="size-10 text-muted-foreground" />
              <div className="text-section-title font-semibold text-foreground">{target.name}</div>
              <p className="max-w-md text-control text-muted-foreground">
                {resolved?.note ??
                  '当前文件格式暂不支持网页内直接预览，您可以下载到本地使用专业软件打开。'}
              </p>
              {target.downloadUrl && (
                <Button asChild size="sm">
                  <a href={target.downloadUrl} download={target.name}>
                    <Download className="size-4" />
                    下载到本地
                  </a>
                </Button>
              )}
            </div>
          )}
        </ScrollArea>

        {/* Footer Metadata & ResourceRef Bar */}
        <div className="no-print flex h-11 shrink-0 items-center justify-between border-t border-border/80 bg-sidebar px-4 text-supporting text-muted-foreground">
          <div className="tabular flex items-center gap-3 truncate">
            <span>大小：{formatBytes(target.sizeBytes)}</span>
            <span>MIME：{target.mimeType}</span>
            {target.sha256 && (
              <span className="hidden font-mono md:inline">
                SHA-256：{target.sha256.slice(0, 12)}…
              </span>
            )}
          </div>
          {target.resourceRefJson && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => void handleCopyRef()}
              className="text-primary hover:bg-accent hover:text-accent-foreground"
            >
              {copiedRef ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              {copiedRef ? '已复制 ResourceRef' : '复制 ResourceRef'}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
