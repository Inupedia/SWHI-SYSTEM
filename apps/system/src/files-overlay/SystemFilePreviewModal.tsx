import React, { useEffect, useState } from 'react';
import type { FileAttachmentItem, FileRef } from '@swhi/system-contracts';
import { Button, cn, IconButton, PreviewModal, Spinner } from '@swhi/system-ui';
import {
  AlertCircle,
  Download,
  ExternalLink,
  FileText,
  ZoomIn,
  ZoomOut,
  X,
} from '@swhi/system-ui/icons';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';

interface ResolvedSystemFileItem extends FileAttachmentItem {
  previewRepresentation?: 'office' | 'drawing' | 'worksheet' | null;
}

interface WorksheetData {
  sheets: Array<{ name: string; rows: string[][] }>;
}

const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'bmp']);
const TEXT_EXTS = new Set(['txt', 'md', 'json', 'yaml', 'yml', 'xml', 'csv', 'log', 'ts', 'tsx', 'js', 'css', 'html']);
const AUDIO_EXTS = new Set(['mp3', 'wav', 'ogg', 'm4a', 'flac']);
const VIDEO_EXTS = new Set(['mp4', 'webm', 'mov']);

function formatBytes(bytes?: number): string {
  if (bytes === undefined || !Number.isFinite(bytes)) return '';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

function buildContentUrl(ref: FileRef, download = false): string {
  const qs = new URLSearchParams();
  if (ref.revision.mode === 'pinned') qs.set('versionId', ref.revision.versionId);
  if (download) qs.set('download', '1');
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return `/api/v1/system-files/${encodeURIComponent(ref.resourceId)}/content${suffix}`;
}

function buildPreviewUrl(ref: FileRef, rep: 'office' | 'drawing' | 'worksheet'): string {
  const qs = new URLSearchParams();
  if (ref.revision.mode === 'pinned') qs.set('versionId', ref.revision.versionId);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return `/api/v1/system-files/${encodeURIComponent(ref.resourceId)}/preview/${rep}${suffix}`;
}

export const SystemFilePreviewModal: React.FC = () => {
  const workspace = useWorkspace();
  const previewRef = useWorkspaceSnapshot((s) => s.activeFilePreviewRef);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [item, setItem] = useState<ResolvedSystemFileItem | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [worksheet, setWorksheet] = useState<WorksheetData | null>(null);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [sheetFallbackPdf, setSheetFallbackPdf] = useState(false);
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    if (!previewRef) {
      setItem(null);
      setError(null);
      setTextContent(null);
      setWorksheet(null);
      setSheetFallbackPdf(false);
      setZoom(1);
      return;
    }

    const ac = new AbortController();
    setLoading(true);
    setError(null);
    setItem(null);
    setTextContent(null);
    setWorksheet(null);
    setActiveSheetIdx(0);
    setSheetFallbackPdf(false);
    setZoom(1);

    const csrf = workspace.api.csrf.get();
    void fetch('/api/v1/system-files/resolve-batch', {
      method: 'POST',
      credentials: 'include',
      signal: ac.signal,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(csrf ? { 'x-csrf-token': csrf } : {}),
      },
      body: JSON.stringify({ refs: [previewRef] }),
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as {
          items?: ResolvedSystemFileItem[];
          error?: { message?: string };
        } | null;
        if (!res.ok) throw new Error(data?.error?.message || `解析文件失败 (${res.status})`);
        const resolved = data?.items?.[0];
        if (!resolved) throw new Error('未能解析该文件引用');
        if (ac.signal.aborted) return;
        setItem(resolved);

        if (resolved.status !== 'available') return;
        const ext = (resolved.extension || resolved.name.split('.').pop() || '').toLowerCase();
        if (TEXT_EXTS.has(ext) && (resolved.sizeBytes ?? 0) <= 2 * 1024 * 1024) {
          const textRes = await fetch(buildContentUrl(previewRef), {
            credentials: 'include',
            signal: ac.signal,
          });
          if (textRes.ok) setTextContent(await textRes.text());
        } else if (resolved.previewRepresentation === 'worksheet') {
          const wsRes = await fetch(buildPreviewUrl(previewRef, 'worksheet'), {
            credentials: 'include',
            signal: ac.signal,
          });
          if (wsRes.ok) {
            const parsed = (await wsRes.json().catch(() => null)) as WorksheetData | null;
            if (parsed && Array.isArray(parsed.sheets) && parsed.sheets.length > 0) {
              setWorksheet(parsed);
            } else {
              setSheetFallbackPdf(true);
            }
          } else {
            setSheetFallbackPdf(true);
          }
        }
      })
      .catch((err: unknown) => {
        if (!ac.signal.aborted) {
          setError(err instanceof Error ? err.message : '加载文件预览失败');
        }
      })
      .finally(() => {
        if (!ac.signal.aborted) setLoading(false);
      });

    return () => ac.abort();
  }, [previewRef, workspace.api.csrf]);

  if (!previewRef) return null;

  const ext = (item?.extension || item?.name?.split('.').pop() || '').toLowerCase();
  const isPdf = ext === 'pdf' || item?.mimeType === 'application/pdf';
  const isImage = IMAGE_EXTS.has(ext) || Boolean(item?.mimeType?.startsWith('image/'));
  const isAudio = AUDIO_EXTS.has(ext) || Boolean(item?.mimeType?.startsWith('audio/'));
  const isVideo = VIDEO_EXTS.has(ext) || Boolean(item?.mimeType?.startsWith('video/'));
  const isOfficePdf =
    item?.previewRepresentation === 'office' ||
    (item?.previewRepresentation === 'worksheet' && sheetFallbackPdf);

  const versionTag =
    previewRef.revision.mode === 'pinned'
      ? item?.version
        ? `固定版本 V${item.version}`
        : `固定版本 ${previewRef.revision.versionId.slice(0, 6)}`
      : item?.version
        ? `最新版 V${item.version}`
        : '跟随最新';

  const handleOpenInFiles = () => {
    const target = previewRef;
    workspace.closeQuickFilePreview();
    workspace.filesIntentRouter.openReference('open', target);
  };

  return (
    <PreviewModal
      open
      onOpenChange={(open) => {
        if (!open) workspace.closeQuickFilePreview();
      }}
      ariaLabel={item?.name ? `预览 ${item.name}` : '文件快速预览'}
      panelClassName="flex h-[min(86vh,820px)] w-[min(92vw,1080px)] flex-col overflow-hidden rounded-2xl border border-border bg-card p-0 shadow-float"
    >
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border bg-card px-4">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/12 text-primary">
          <FileText className="size-4" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-control font-semibold text-foreground">
            {item?.name || `文件 ${previewRef.resourceId.slice(0, 8)}`}
          </h2>
          <p className="truncate text-caption text-muted-foreground tabular">
            {[formatBytes(item?.sizeBytes), versionTag, ext ? ext.toUpperCase() : '']
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>

        {isImage ? (
          <div className="flex items-center gap-1 rounded-lg border border-border px-1 py-0.5">
            <IconButton
              size="xs"
              variant="ghost"
              aria-label="缩小"
              onClick={() => setZoom((z) => Math.max(0.25, Number((z - 0.25).toFixed(2))))}
            >
              <ZoomOut className="size-3.5" />
            </IconButton>
            <span className="min-w-10 text-center text-caption tabular">
              {Math.round(zoom * 100)}%
            </span>
            <IconButton
              size="xs"
              variant="ghost"
              aria-label="放大"
              onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
            >
              <ZoomIn className="size-3.5" />
            </IconButton>
          </div>
        ) : null}

        {item?.status === 'available' && item.actions?.includes('download') ? (
          <Button
            size="xs"
            variant="outline"
            onClick={() => {
              const a = document.createElement('a');
              a.href = buildContentUrl(previewRef, true);
              a.download = item.name;
              a.click();
            }}
          >
            <Download className="mr-1.5 size-3.5" />
            下载
          </Button>
        ) : null}

        <Button size="xs" variant="ghost" onClick={handleOpenInFiles}>
          <ExternalLink className="mr-1.5 size-3.5" />
          在「文件」中打开
        </Button>

        <IconButton
          size="xs"
          variant="ghost"
          aria-label="关闭预览"
          onClick={() => workspace.closeQuickFilePreview()}
        >
          <X className="size-4" />
        </IconButton>
      </header>

      <div className="relative flex min-h-0 flex-1 flex-col bg-canvas">
        {loading ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 text-muted-foreground">
            <Spinner />
            <p className="text-supporting">正在通过文件预览服务加载…</p>
          </div>
        ) : error ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
            <AlertCircle className="size-8 text-destructive" />
            <p className="text-control font-medium text-foreground">{error}</p>
            <Button size="sm" variant="outline" onClick={handleOpenInFiles}>
              在「文件」应用中查看
            </Button>
          </div>
        ) : item && item.status !== 'available' ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
            <AlertCircle className="size-8 text-destructive" />
            <p className="text-control font-medium text-foreground">
              {item.unavailableReason === 'FORBIDDEN'
                ? '您当前无权预览该文件'
                : item.unavailableReason === 'VERSION_GONE'
                  ? '该固定版本已失效或被清理'
                  : '目标文件不可用或已被删除'}
            </p>
            <p className="text-supporting text-muted-foreground">
              {item.name} · {versionTag}
            </p>
          </div>
        ) : isPdf ? (
          <iframe
            title={item?.name || 'PDF 预览'}
            src={buildContentUrl(previewRef)}
            className="h-full w-full border-0 bg-background"
          />
        ) : isOfficePdf ? (
          <iframe
            title={item?.name || '文档预览'}
            src={buildPreviewUrl(previewRef, 'office')}
            className="h-full w-full border-0 bg-background"
          />
        ) : worksheet ? (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-border bg-card px-3 py-1.5">
              {worksheet.sheets.map((sheet, idx) => (
                <button
                  key={sheet.name}
                  type="button"
                  onClick={() => setActiveSheetIdx(idx)}
                  className={cn(
                    'rounded-lg px-3 py-1 text-supporting font-medium transition-colors',
                    idx === activeSheetIdx
                      ? 'bg-primary/12 text-primary'
                      : 'text-muted-foreground hover:bg-muted'
                  )}
                >
                  {sheet.name}
                </button>
              ))}
            </div>
            <div className="flex-1 overflow-auto p-3">
              <table className="w-full border-collapse text-supporting">
                <tbody>
                  {(worksheet.sheets[activeSheetIdx]?.rows ?? []).slice(0, 300).map((row, rIdx) => (
                    <tr key={rIdx} className={rIdx === 0 ? 'bg-muted/70 font-semibold' : ''}>
                      {row.map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          className="max-w-72 truncate border border-border px-2.5 py-1.5 text-foreground"
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : isImage ? (
          <div className="flex flex-1 items-center justify-center overflow-auto p-6">
            <img
              src={buildContentUrl(previewRef)}
              alt={item?.name || '图片预览'}
              style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
              className="max-h-full max-w-full rounded-lg object-contain shadow-soft transition-transform"
            />
          </div>
        ) : textContent !== null ? (
          <pre className="flex-1 overflow-auto p-6 font-mono text-supporting leading-relaxed text-foreground">
            {textContent}
          </pre>
        ) : isAudio ? (
          <div className="flex flex-1 items-center justify-center p-8">
            <audio controls src={buildContentUrl(previewRef)} className="w-full max-w-md" />
          </div>
        ) : isVideo ? (
          <div className="flex flex-1 items-center justify-center bg-black p-4">
            <video controls src={buildContentUrl(previewRef)} className="max-h-full max-w-full" />
          </div>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
            <FileText className="size-10 text-muted-foreground" />
            <p className="text-control font-medium text-foreground">
              {ext === 'dwg' || ext === 'dxf' || ext === 'ifc'
                ? '工程图纸 / BIM 模型建议在专业查看器中打开'
                : '该格式暂不支持快速内联预览'}
            </p>
            <p className="text-supporting text-muted-foreground">
              {item?.name} {formatBytes(item?.sizeBytes)}
            </p>
            <div className="mt-2 flex items-center gap-2">
              <Button size="sm" onClick={handleOpenInFiles}>
                <ExternalLink className="mr-1.5 size-4" />
                在「文件」查看器中打开
              </Button>
              {item?.status === 'available' && item.actions?.includes('download') ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const a = document.createElement('a');
                    a.href = buildContentUrl(previewRef, true);
                    a.download = item.name;
                    a.click();
                  }}
                >
                  <Download className="mr-1.5 size-4" />
                  下载原文件
                </Button>
              ) : null}
            </div>
          </div>
        )}
      </div>
    </PreviewModal>
  );
};
