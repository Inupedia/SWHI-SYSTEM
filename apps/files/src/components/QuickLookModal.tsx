import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Check,
  Download,
  FileWarning,
  Printer,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { formatBytes, resolveFileHandler } from '../file-handlers';

// Locally bundled PDF.js worker via Vite ?url — zero external CDN dependency
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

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
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim().length > 0);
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
  const docRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    const load = async () => {
      try {
        let task: pdfjsLib.PDFDocumentLoadingTask;
        if (target.localFile) {
          const data = new Uint8Array(await target.localFile.arrayBuffer());
          task = pdfjsLib.getDocument({ data });
        } else {
          // True RFC 9110 HTTP Range lazy-loading for large enterprise PDFs!
          task = pdfjsLib.getDocument({
            url: target.contentUrl,
            withCredentials: true,
            disableAutoFetch: true,
            disableStream: true,
          });
        }
        const pdf = await task.promise;
        if (cancelled) {
          await pdf.destroy();
          return;
        }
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
      const existing = docRef.current;
      docRef.current = null;
      if (existing) {
        void existing.destroy();
      }
    };
  }, [target, onNumPages]);

  useEffect(() => {
    const pdf = docRef.current;
    const canvas = canvasRef.current;
    if (!pdf || !canvas || loading) return;

    let cancelled = false;
    let renderTask: pdfjsLib.RenderTask | null = null;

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
      <div className="flex flex-col items-center gap-2 p-8 text-center text-sm text-danger">
        <FileWarning className="h-8 w-8" />
        <span>PDF 预览失败：{error}</span>
      </div>
    );
  }

  return (
    <div className="flex min-h-full items-start justify-center p-6">
      {loading ? (
        <div className="rounded-xl border border-border bg-surface px-4 py-3 text-xs text-muted-foreground">
          正在通过 HTTP Range 流式加载 PDF…
        </div>
      ) : (
        <canvas
          ref={canvasRef}
          data-testid="quicklook-pdf-canvas"
          className="rounded-lg bg-white shadow-lg ring-1 ring-black/10"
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
    () => (target ? resolveFileHandler(target.extension, target.mimeType) : null),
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

    let cancelled = false;
    const loadText = async () => {
      try {
        let raw: string;
        if (target.localFile) {
          raw = await target.localFile.slice(0, 512 * 1024).text();
        } else {
          const res = await fetch(target.contentUrl, { credentials: 'include' });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          raw = (await res.text()).slice(0, 512 * 1024);
        }
        if (!cancelled) setTextContent(raw);
      } catch (err) {
        if (!cancelled) setTextError(err instanceof Error ? err.message : '读取文本失败');
      }
    };
    void loadText();
    return () => {
      cancelled = true;
    };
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-6 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-[min(86vh,780px)] w-[min(92vw,1060px)] flex-col overflow-hidden rounded-2xl border border-border bg-surface text-foreground shadow-2xl"
      >
        {/* Quick Look Top Bar */}
        <div className="no-print flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border bg-sidebar px-4">
          <div className="min-w-0 flex items-center gap-2.5">
            <span className="truncate text-sm font-semibold">{target.name}</span>
            <span className="shrink-0 rounded-md bg-accent px-2 py-0.5 text-[11px] font-medium text-accent-foreground">
              {target.sourceLabel}
            </span>
            {resolved && (
              <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">
                {resolved.handler.label}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {renderer === 'pdf' && (
              <div className="mr-2 flex items-center gap-1 rounded-lg border border-border bg-surface px-1.5 py-0.5 text-xs">
                <button
                  type="button"
                  aria-label="上一页"
                  disabled={pdfPage <= 1}
                  onClick={() => setPdfPage((p) => Math.max(1, p - 1))}
                  className="rounded p-1 hover:bg-surface-secondary disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <span className="px-1 font-mono text-[11px]" data-testid="quicklook-pdf-page">
                  第 {pdfPage} / {pdfNumPages} 页
                </span>
                <button
                  type="button"
                  aria-label="下一页"
                  disabled={pdfPage >= pdfNumPages}
                  onClick={() => setPdfPage((p) => Math.min(pdfNumPages, p + 1))}
                  className="rounded p-1 hover:bg-surface-secondary disabled:opacity-40"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {(renderer === 'pdf' || renderer === 'image') && (
              <div className="mr-1 flex items-center gap-0.5 rounded-lg border border-border bg-surface px-1 py-0.5 text-xs">
                <button
                  type="button"
                  aria-label="缩小"
                  onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                  className="rounded p-1 hover:bg-surface-secondary"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <span className="w-10 text-center font-mono text-[11px]">{Math.round(zoom * 100)}%</span>
                <button
                  type="button"
                  aria-label="放大"
                  onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                  className="rounded p-1 hover:bg-surface-secondary"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => window.print()}
              title="使用浏览器打印对话框打印"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-xs font-medium hover:bg-surface-secondary"
            >
              <Printer className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">打印</span>
            </button>

            {target.downloadUrl && (
              <a
                href={target.downloadUrl}
                download={target.name}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-xs font-medium hover:bg-surface-secondary"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">下载</span>
              </a>
            )}

            <button
              type="button"
              aria-label="关闭快速预览"
              onClick={onClose}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-surface-secondary hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Main Preview Viewport */}
        <div className="min-h-0 flex-1 overflow-auto bg-canvas">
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
                className="max-h-[68vh] max-w-full rounded-xl border border-border bg-white object-contain shadow-md transition-transform"
              />
            </div>
          )}

          {renderer === 'csv' && (
            <div className="p-5">
              {textError ? (
                <div className="text-sm text-danger">{textError}</div>
              ) : textContent === null ? (
                <div className="text-xs text-muted-foreground">正在解析表格…</div>
              ) : (
                <div
                  data-testid="quicklook-csv-table"
                  className="overflow-auto rounded-xl border border-border bg-surface shadow-sm"
                >
                  <table className="w-full border-collapse text-left text-xs">
                    {csvRows[0] && (
                      <thead className="bg-surface-secondary text-muted-foreground">
                        <tr>
                          {csvRows[0].map((cell, idx) => (
                            <th key={idx} className="border-b border-border px-3 py-2 font-semibold">
                              {cell}
                            </th>
                          ))}
                        </tr>
                      </thead>
                    )}
                    <tbody className="divide-y divide-border">
                      {csvRows.slice(1).map((row, rIdx) => (
                        <tr key={rIdx} className="hover:bg-surface-secondary/70">
                          {row.map((cell, cIdx) => (
                            <td key={cIdx} className="px-3 py-2 text-foreground">
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {(renderer === 'markdown' || renderer === 'json' || renderer === 'text') && (
            <div className="p-5">
              {textError ? (
                <div className="text-sm text-danger">{textError}</div>
              ) : textContent === null ? (
                <div className="text-xs text-muted-foreground">正在加载文档内容…</div>
              ) : (
                <pre
                  data-testid="quicklook-text-preview"
                  className="overflow-auto whitespace-pre-wrap break-words rounded-xl border border-border bg-surface p-5 font-mono text-xs leading-relaxed text-foreground shadow-sm"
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
                className="max-h-[68vh] max-w-full rounded-xl bg-black shadow-lg"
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
              <FileWarning className="h-10 w-10 text-muted-foreground" />
              <div className="text-sm font-semibold text-foreground">{target.name}</div>
              <p className="max-w-md text-xs text-muted-foreground">
                {resolved?.note ?? '当前文件格式暂不支持网页内直接预览，您可以下载到本地使用专业软件打开。'}
              </p>
              {target.downloadUrl && (
                <a
                  href={target.downloadUrl}
                  download={target.name}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-medium text-white hover:opacity-90"
                >
                  <Download className="h-3.5 w-3.5" />
                  下载到本地
                </a>
              )}
            </div>
          )}
        </div>

        {/* Footer Metadata & ResourceRef Bar */}
        <div className="no-print flex h-10 shrink-0 items-center justify-between border-t border-border bg-sidebar px-4 text-[11px] text-muted-foreground">
          <div className="flex items-center gap-3 truncate">
            <span>大小：{formatBytes(target.sizeBytes)}</span>
            <span>MIME：{target.mimeType}</span>
            {target.sha256 && <span className="hidden font-mono md:inline">SHA-256：{target.sha256.slice(0, 12)}…</span>}
          </div>
          {target.resourceRefJson && (
            <button
              type="button"
              onClick={() => void handleCopyRef()}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-primary hover:bg-accent"
            >
              {copiedRef ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              {copiedRef ? '已复制 ResourceRef' : '复制 ResourceRef'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
