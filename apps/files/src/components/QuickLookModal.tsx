import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Button,
  ControlSizeProvider,
  IconButton,
  MiddleTruncate,
  PreviewModal,
  ScrollArea,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  ToneBadge,
  ToolbarGroup,
} from '@swhi/system-ui';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileWarning,
  X,
  ZoomIn,
  ZoomOut,
} from '@swhi/system-ui/icons';
import { formatBytes, resolveFileHandler } from '../file-handlers';

import { PdfCanvasPreview } from '../features/preview/PdfPreview';
import { formatAccessTierLabel, parseCsvRows } from '../features/preview/permission-labels';
import { PreviewWatermarkOverlay } from '../features/preview/PreviewWatermarkOverlay';
import type { PreviewTarget } from '../features/preview/types';
import type { PreviewFrame } from '../features/preview/preview-frame';
import { EngineeringViewer } from '../features/preview/EngineeringViewer';
export type { PreviewTarget } from '../features/preview/types';

export interface QuickLookModalProps {
  target: PreviewTarget | null;
  onClose: () => void;
  onDownload: () => void;
  onOpenViewer: () => void;
  onFrame?: PreviewFrame;
  onStepItem?: (direction: -1 | 1) => void;
  canStepPrev?: boolean;
  canStepNext?: boolean;
}

export const QuickLookModal: React.FC<QuickLookModalProps> = ({
  target,
  onClose,
  onDownload,
  onOpenViewer,
  onFrame,
  onStepItem,
  canStepPrev = false,
  canStepNext = false,
}) => {
  const [textContent, setTextContent] = useState<string | null>(null);
  const [textError, setTextError] = useState<string | null>(null);
  const [imageError, setImageError] = useState(false);
  const [imageNaturalSize, setImageNaturalSize] = useState<{ width: number; height: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pdfPage, setPdfPage] = useState(1);
  const [pdfNumPages, setPdfNumPages] = useState(1);
  const [copiedRef, setCopiedRef] = useState(false);
  const [cachedTarget, setCachedTarget] = useState<PreviewTarget | null>(target);

  if (target && target !== cachedTarget) setCachedTarget(target);
  const activeTarget = target ?? cachedTarget;

  const resolved = useMemo(
    () => {
      if (!activeTarget || (!activeTarget.localFile && activeTarget.extension === 'svg')) return null;
      return resolveFileHandler(activeTarget.extension, activeTarget.mimeType);
    },
    [activeTarget]
  );

  const kind = resolved?.renderer;
  const renderer = activeTarget
    ? activeTarget.officePreviewUrl && (kind === 'office' || kind === 'worksheet')
      ? 'pdf'
      : kind === 'worksheet'
        ? 'office'
        : kind ?? 'unsupported'
    : 'unsupported';

  useEffect(() => {
    setZoom(1);
    setPdfPage(1);
    setPdfNumPages(1);
    setTextContent(null);
    setTextError(null);
    setImageError(false);
    setImageNaturalSize(null);
    setCopiedRef(false);
  }, [target]);

  const handleModalKeyDown = useCallback(
    (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.key === ' ') {
        if (el?.closest('input, textarea, select, button, a, video, audio, [contenteditable="true"], [role="button"]')) return;
        e.preventDefault();
        onClose();
        return;
      }
      if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        if (el?.closest('input, textarea, select, video, audio, [contenteditable="true"]')) return;
        if (renderer === 'pdf') {
          e.preventDefault();
          setPdfPage((p) => (e.key === 'ArrowLeft' ? Math.max(1, p - 1) : Math.min(pdfNumPages, p + 1)));
          return;
        }
        if (onStepItem) {
          if (e.key === 'ArrowLeft' && canStepPrev) {
            e.preventDefault();
            onStepItem(-1);
          } else if (e.key === 'ArrowRight' && canStepNext) {
            e.preventDefault();
            onStepItem(1);
          }
        }
      }
    },
    [onClose, onStepItem, canStepPrev, canStepNext, renderer, pdfNumPages]
  );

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
          if (res.status === 200) {
            raw = (await res.text()).slice(0, maxBytes);
          } else if (res.status === 206) {
            raw = await res.text();
          } else {
            await res.body?.cancel();
            throw new Error('文件服务未返回预览范围');
          }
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
    () => (resolved?.renderer === 'csv' && textContent ? parseCsvRows(textContent, 200) : []),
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

  if (!activeTarget) return null;

  const officePdf = activeTarget.officePreviewUrl ? {
    ...activeTarget, contentUrl: activeTarget.officePreviewUrl, extension: 'pdf', mimeType: 'application/pdf',
  } : activeTarget;

  const handleCopyRef = async () => {
    if (!activeTarget.resourceRefJson) return;
    try {
      await navigator.clipboard.writeText(activeTarget.resourceRefJson);
      setCopiedRef(true);
      window.setTimeout(() => setCopiedRef(false), 1800);
    } catch {
      // Clipboard may be unavailable in restricted iframe contexts
    }
  };

  const header = (
    <div className="no-print flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-4 py-2">
      <div className="flex min-w-0 items-center gap-2.5">
        {onStepItem && (canStepPrev || canStepNext) && (
          <ToolbarGroup
            aria-label="切换预览文件"
            className="shrink-0 gap-0.5 rounded-md border border-border bg-card p-0.5"
          >
            <IconButton
              type="button"
              variant="ghost"
              size="xs"
              aria-label="上一个文件"
              disabled={!canStepPrev}
              onClick={() => onStepItem(-1)}
            >
              <ChevronLeft className="size-4" />
            </IconButton>
            <IconButton
              type="button"
              variant="ghost"
              size="xs"
              aria-label="下一个文件"
              disabled={!canStepNext}
              onClick={() => onStepItem(1)}
            >
              <ChevronRight className="size-4" />
            </IconButton>
          </ToolbarGroup>
        )}
        <MiddleTruncate text={activeTarget.name} className="text-section-title font-semibold" />
        <ToneBadge tone="brand">{activeTarget.sourceLabel}</ToneBadge>
        {resolved && (
          <span className="hidden shrink-0 text-supporting text-muted-foreground sm:inline">
            {resolved.handler.label}
          </span>
        )}
      </div>

      <ControlSizeProvider value="sm">
        <ToolbarGroup aria-label="预览操作" className="justify-end gap-1.5">
          {renderer === 'pdf' && (
            <ToolbarGroup
              aria-label="PDF 翻页"
              className="mr-1 h-(--control-height-sm) gap-0.5 rounded-md border border-border bg-card px-0.5 text-supporting shadow-soft"
            >
              <IconButton
                type="button"
                variant="ghost"
                size="xs"
                aria-label="上一页"
                disabled={pdfPage <= 1}
                onClick={() => setPdfPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="size-4" />
              </IconButton>
              <span className="tabular px-1.5 font-mono text-supporting" data-testid="quicklook-pdf-page">
                第 {pdfPage} / {pdfNumPages} 页
              </span>
              <IconButton
                type="button"
                variant="ghost"
                size="xs"
                aria-label="下一页"
                disabled={pdfPage >= pdfNumPages}
                onClick={() => setPdfPage((p) => Math.min(pdfNumPages, p + 1))}
              >
                <ChevronRight className="size-4" />
              </IconButton>
            </ToolbarGroup>
          )}

          {(renderer === 'pdf' || renderer === 'image') && (
            <ToolbarGroup
              aria-label="缩放控制"
              className="mr-1 h-(--control-height-sm) gap-0.5 rounded-md border border-border bg-card px-0.5 text-supporting shadow-soft"
            >
              <IconButton
                type="button"
                variant="ghost"
                size="xs"
                aria-label="缩小"
                onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
              >
                <ZoomOut className="size-4" />
              </IconButton>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                aria-label="重置缩放为 100%"
                tooltip="点击重置为 100%"
                onClick={() => setZoom(1)}
                className="tabular w-12 justify-center px-1 font-mono text-supporting"
              >
                {Math.round(zoom * 100)}%
              </Button>
              <IconButton
                type="button"
                variant="ghost"
                size="xs"
                aria-label="放大"
                onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
              >
                <ZoomIn className="size-4" />
              </IconButton>
            </ToolbarGroup>
          )}

          {renderer !== 'unsupported' && renderer !== 'office' && (
            <Button type="button" variant="outline" onClick={onOpenViewer}>打开查看器</Button>
          )}
          {activeTarget.allowDownload && (
            <Button type="button" variant="outline" onClick={onDownload} aria-label="下载原文件">
              <Download className="size-4" />
              <span className="hidden sm:inline">下载</span>
            </Button>
          )}

          <IconButton
            type="button"
            variant="ghost"
            aria-label="关闭快速预览"
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground"
          >
            <X className="size-4" />
          </IconButton>
        </ToolbarGroup>
      </ControlSizeProvider>
    </div>
  );

  const footer = (
    <div className="no-print flex h-11 shrink-0 items-center justify-between border-t border-border/80 bg-sidebar px-4 text-supporting text-muted-foreground">
      <div className="tabular flex items-center gap-3 truncate">
        <span>大小：{formatBytes(activeTarget.sizeBytes)}</span>
        <span>MIME：{activeTarget.mimeType}</span>
        {activeTarget.watermark && (
          <ToneBadge tone="warning">{formatAccessTierLabel(activeTarget.accessTier)}</ToneBadge>
        )}
        {activeTarget.sha256 && (
          <span className="hidden font-mono md:inline">
            SHA-256：{activeTarget.sha256.slice(0, 12)}…
          </span>
        )}
      </div>
      {activeTarget.resourceRefJson && (
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={() => void handleCopyRef()}
          className="text-primary hover:bg-accent hover:text-accent-foreground"
        >
          {copiedRef ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
          {copiedRef ? '已复制资源引用' : '复制资源引用'}
        </Button>
      )}
    </div>
  );

  return (
    <PreviewModal
      open={Boolean(target)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      ariaLabel={`快速预览 ${activeTarget.name}`}
      testId="quicklook-modal"
      onKeyDown={handleModalKeyDown}
      header={header}
      footer={footer}
    >
      {/* Main Preview Viewport */}
      {activeTarget.watermark && renderer !== 'pdf' && renderer !== 'image' && (
        <PreviewWatermarkOverlay text={activeTarget.watermarkText} />
      )}
      {renderer === 'cad' || renderer === 'bim' ? (
        <EngineeringViewer kind={renderer} target={activeTarget} compact onFrame={onFrame} />
      ) : (
        <ScrollArea axis="both" className="min-h-0 flex-1 bg-canvas">
          {renderer === 'pdf' && (
            <PdfCanvasPreview
              target={officePdf}
              zoom={zoom}
              pageNum={pdfPage}
              onNumPages={setPdfNumPages}
            />
          )}

          {renderer === 'image' && (
            <div className="flex min-h-full min-w-full items-center justify-center p-6">
              {imageError ? (
                <div className="flex flex-col items-center gap-2 text-center text-control text-danger">
                  <FileWarning className="size-8" />
                  <span>图片加载失败，请重试或下载原文件查看。</span>
                </div>
              ) : (
                <img
                  src={activeTarget.contentUrl}
                  alt={activeTarget.name}
                  data-testid="quicklook-image"
                  onLoad={(e) => {
                    setImageError(false);
                    setImageNaturalSize({
                      width: e.currentTarget.naturalWidth,
                      height: e.currentTarget.naturalHeight,
                    });
                  }}
                  onError={() => setImageError(true)}
                  style={
                    zoom !== 1 && imageNaturalSize
                      ? {
                          width: `${Math.round(imageNaturalSize.width * zoom)}px`,
                          maxWidth: 'none',
                          maxHeight: 'none',
                        }
                      : undefined
                  }
                  className={
                    zoom === 1
                      ? 'max-h-[68vh] max-w-full rounded-2xl border border-border bg-card object-contain shadow-card'
                      : 'rounded-2xl border border-border bg-card object-contain shadow-card'
                  }
                />
              )}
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
                src={activeTarget.contentUrl}
                controls
                controlsList={activeTarget.allowDownload === false ? 'nodownload' : undefined}
                className="max-h-[68vh] max-w-full rounded-2xl bg-black shadow-card"
              />
            </div>
          )}

          {renderer === 'audio' && (
            <div className="flex min-h-full items-center justify-center p-8">
              <audio
                src={activeTarget.contentUrl}
                controls
                controlsList={activeTarget.allowDownload === false ? 'nodownload' : undefined}
                className="w-full max-w-md"
              />
            </div>
          )}

          {(renderer === 'unsupported' || renderer === 'office') && (
            <div className="flex min-h-full flex-col items-center justify-center gap-3 p-8 text-center">
              <FileWarning className="size-10 text-muted-foreground" />
              <div className="text-section-title font-semibold text-foreground">{activeTarget.name}</div>
              <p className="max-w-md text-control text-muted-foreground">
                {resolved?.note ??
                  '当前文件格式暂不支持网页内直接预览，您可以下载到本地使用专业软件打开。'}
              </p>
              {activeTarget.allowDownload && (
                <Button type="button" size="sm" onClick={onDownload}>
                  <Download className="size-4" />
                  下载到本地
                </Button>
              )}
            </div>
          )}
        </ScrollArea>
      )}
    </PreviewModal>
  );
};
