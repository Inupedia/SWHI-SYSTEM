import React, { useEffect, useState } from 'react';
import type { FileAttachmentItem, FileRef } from '@swhi/system-contracts';
import { Button, cn, IconButton, MiddleTruncate, PreviewModal, Spinner, ToneBadge } from '@swhi/system-ui';
import {
  AlertCircle,
  Download,
  ExternalLink,
  FileText,
  ZoomIn,
  ZoomOut,
  X,
} from '@swhi/system-ui/icons';
import { FILES_WORKSPACE_APP_ID } from '../application-host/files-intent-router';
import { useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';

import { PdfQuickView } from './PdfQuickView';
import { ForbiddenFileAccessPanel, SaveToPersonalButton } from './SystemFileAccessControls';
import { parseWorkbook, previewRows, type Workbook } from './worksheet';

interface ResolvedSystemFileItem extends FileAttachmentItem {
  previewRepresentation?: 'office' | 'drawing' | 'worksheet' | null;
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
  const previewRef = useWorkspaceSnapshot((s) => s.activeFilePreviewRef);
  return previewRef ? <Preview key={buildContentUrl(previewRef)} previewRef={previewRef} /> : null;
};

function Preview({ previewRef }: { previewRef: FileRef }) {
  const workspace = useWorkspace();
  const canOpenFilesApp = useSystemSelector((s) => Boolean(s.catalog[FILES_WORKSPACE_APP_ID]?.enabled));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [item, setItem] = useState<ResolvedSystemFileItem | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [worksheet, setWorksheet] = useState<Workbook | null>(null);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [sheetFallbackPdf, setSheetFallbackPdf] = useState(false);
  const [retry, setRetry] = useState(0);
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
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

        if (resolved.status !== 'available' || !resolved.actions?.includes('preview')) return;
        const ext = (resolved.extension || resolved.name.split('.').pop() || '').toLowerCase();
        if (TEXT_EXTS.has(ext) && (resolved.sizeBytes ?? 0) <= 2 * 1024 * 1024) {
          const textRes = await fetch(buildContentUrl(previewRef), {
            credentials: 'include',
            signal: ac.signal,
          });
          if (!textRes.ok) {
            const errJson = (await textRes.json().catch(() => null)) as { error?: { message?: string } } | null;
            if (textRes.status === 403) throw new Error('您当前无权预览该文件');
            if (textRes.status === 410) throw new Error(errJson?.error?.message || '该文件已销毁或固定版本已失效');
            throw new Error(errJson?.error?.message || '无法读取文件内容，请检查文件权限或重试');
          }
          const text = await textRes.text();
          if (!ac.signal.aborted) setTextContent(text);
        } else if (resolved.previewRepresentation === 'worksheet') {
          const wsRes = await fetch(buildPreviewUrl(previewRef, 'worksheet'), {
            credentials: 'include',
            signal: ac.signal,
          });
          if (wsRes.ok) {
            const parsed = parseWorkbook(await wsRes.json().catch(() => null));
            if (ac.signal.aborted) return;
            if (parsed) {
              setWorksheet(parsed);
            } else {
              setSheetFallbackPdf(true);
            }
          } else if (wsRes.status === 403) {
            throw new Error('您当前无权预览该文件');
          } else if (wsRes.status === 410) {
            const errJson = (await wsRes.json().catch(() => null)) as { error?: { message?: string } } | null;
            throw new Error(errJson?.error?.message || '该文件已销毁或固定版本已失效');
          } else if (wsRes.status === 413) {
            throw new Error('文件超过在线预览大小限制（32 MB），请下载原文件查看');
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
  }, [previewRef, workspace.api.csrf, retry]);

  const ext = (item?.extension || item?.name?.split('.').pop() || '').toLowerCase();
  const isPdf = ext === 'pdf' || item?.mimeType === 'application/pdf';
  const isImage = IMAGE_EXTS.has(ext) || Boolean(item?.mimeType?.startsWith('image/'));
  const isAudio = AUDIO_EXTS.has(ext) || Boolean(item?.mimeType?.startsWith('audio/'));
  const isVideo = VIDEO_EXTS.has(ext) || Boolean(item?.mimeType?.startsWith('video/'));
  const isOfficePdf =
    item?.previewRepresentation === 'office' ||
    (item?.previewRepresentation === 'worksheet' && sheetFallbackPdf);

  const sheet = worksheet?.sheets[activeSheetIdx];
  const versionTag =
    previewRef.revision.mode === 'pinned'
      ? item?.version
        ? `固定版本 V${item.version}`
        : `固定版本 ${previewRef.revision.versionId.slice(0, 6)}`
      : item?.version
        ? `最新版 V${item.version}`
        : '跟随最新';

  const handleOpenInFiles = () => {
    try {
      workspace.filesIntentRouter.openReference('open', previewRef);
      workspace.closeQuickFilePreview();
    } catch {
      setError('无法打开文件应用，请检查应用是否可用');
    }
  };

  return (
    <PreviewModal
      open
      onOpenChange={(open) => {
        if (!open) workspace.closeQuickFilePreview();
      }}
      ariaLabel={item?.name ? `预览 ${item.name}` : '文件快速预览'}
      panelClassName="flex h-[min(86vh,820px)] w-[min(92vw,1080px)] flex-col overflow-hidden rounded-xl border border-border bg-card p-0 shadow-float"
    >
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border bg-card px-4">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/12 text-primary">
          <FileText className="size-4" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-control font-semibold text-foreground">
            <MiddleTruncate text={item?.name || `文件 ${previewRef.resourceId.slice(0, 8)}`} />
          </h2>
          <p className="truncate text-caption text-muted-foreground tabular">
            {[formatBytes(item?.sizeBytes), versionTag, ext ? ext.toUpperCase() : '']
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>

        {item?.watermark && (
          <ToneBadge tone="warning">
            {item.accessTier === 'preview_only' || item.accessTier === 'preview_only_timed'
              ? '仅预览 · 带水印'
              : '受控留痕'}
          </ToneBadge>
        )}

        {!error && item?.actions?.includes('preview') && (isImage || isPdf || isOfficePdf) ? (
          <div className="flex items-center gap-1 rounded-lg border border-border px-1 py-0.5">
            <IconButton
              size="xs"
              variant="ghost"
              aria-label="缩小"
              tooltip="缩小"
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
              tooltip="放大"
              onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
            >
              <ZoomIn className="size-3.5" />
            </IconButton>
          </div>
        ) : null}

        {item?.status === 'available' &&
        item.actions?.includes('download') &&
        !item.actions?.includes('reveal') ? (
          <SaveToPersonalButton
            previewRef={previewRef}
            getCsrfToken={() => workspace.api.csrf.get()}
          />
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

        {canOpenFilesApp ? (
          <Button size="xs" variant="ghost" onClick={handleOpenInFiles}>
            <ExternalLink className="mr-1.5 size-3.5" />
            在「文件」中打开
          </Button>
        ) : null}

        <IconButton
          size="xs"
          variant="ghost"
          aria-label="关闭预览"
          tooltip="关闭预览"
          onClick={() => workspace.closeQuickFilePreview()}
        >
          <X className="size-4" />
        </IconButton>
      </header>

      <div className="relative flex min-h-0 flex-1 flex-col bg-canvas">
        {item?.watermark && item.watermarkText && !isPdf && !isOfficePdf && !isImage && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-20 grid select-none grid-cols-2 place-items-center gap-12 overflow-hidden p-8 sm:grid-cols-3"
          >
            {Array.from({ length: 9 }, (_, idx) => (
              <span
                key={idx}
                className="-rotate-24 whitespace-nowrap font-mono text-caption font-medium text-foreground/15"
              >
                {item.watermarkText}
              </span>
            ))}
          </div>
        )}
        {loading ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 text-muted-foreground">
            <Spinner />
            <p className="text-supporting">正在打开文件…</p>
          </div>
        ) : error ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
            <AlertCircle className="size-8 text-destructive" />
            <p className="text-control font-medium text-foreground">{error}</p>
            <Button size="sm" variant="outline" onClick={() => setRetry(n => n + 1)}>
              重试
            </Button>
          </div>
        ) : item && (item.status !== 'available' || !item.actions?.includes('preview')) ? (
          item.status === 'available' || item.unavailableReason === 'FORBIDDEN' ? (
            <ForbiddenFileAccessPanel
              previewRef={previewRef}
              fileName={item.name}
              versionTag={versionTag}
              initialDeniedBy={item.deniedBy}
              getCsrfToken={() => workspace.api.csrf.get()}
            />
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
              <AlertCircle className="size-8 text-destructive" />
              <p className="text-control font-medium text-foreground">
                {item.unavailableReason === 'BLOB_DESTROYED'
                  ? '该文件已按合规要求永久销毁，不再提供访问'
                  : item.unavailableReason === 'VERSION_GONE'
                    ? '该固定版本已失效或被清理'
                    : '目标文件不可用或已被删除'}
              </p>
              <p className="text-supporting text-muted-foreground">
                {item.name} · {versionTag}
              </p>
            </div>
          )
        ) : isPdf || isOfficePdf ? (
          <PdfQuickView
            key={buildContentUrl(previewRef)}
            url={isPdf ? buildContentUrl(previewRef) : buildPreviewUrl(previewRef, 'office')}
            zoom={zoom}
            onError={setError}
          />
        ) : worksheet && sheet ? (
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
            {(worksheet.truncated || sheet.rowCount > 300 || sheet.columnCount > 40) && (
              <p className="px-4 py-2 text-caption text-muted-foreground">仅显示部分数据，完整内容请在「文件」中查看</p>
            )}
            <div className="flex-1 overflow-auto p-3">
              <table className="w-full border-collapse text-supporting">
                <tbody>
                  {previewRows(sheet).map((row, rIdx) => (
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
          <div className="min-h-0 flex-1 overflow-auto p-6">
            <img
              src={buildContentUrl(previewRef)}
              onError={() => setError('图片无法加载，请重试或下载原文件')}
              alt={item?.name || '图片预览'}
              style={{ maxWidth: zoom * 100 + '%', maxHeight: zoom * 100 + '%', width: zoom > 1 ? zoom * 100 + '%' : undefined }}
              className="mx-auto block rounded-lg object-contain"
            />
          </div>
        ) : textContent !== null ? (
          <pre className="flex-1 overflow-auto p-6 font-mono text-supporting leading-relaxed text-foreground">
            {textContent}
          </pre>
        ) : isAudio ? (
          <div className="flex flex-1 items-center justify-center p-8">
            <audio
              controls
              controlsList={!item?.actions?.includes('download') ? 'nodownload' : undefined}
              onError={() => setError('无法播放此格式，请下载原文件')}
              src={buildContentUrl(previewRef)}
              className="w-full max-w-md"
            />
          </div>
        ) : isVideo ? (
          <div className="flex flex-1 items-center justify-center bg-black p-4">
            <video
              controls
              controlsList={!item?.actions?.includes('download') ? 'nodownload' : undefined}
              onError={() => setError('无法播放此格式，请下载原文件')}
              src={buildContentUrl(previewRef)}
              className="max-h-full max-w-full"
            />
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
              {canOpenFilesApp ? (
                <Button size="sm" onClick={handleOpenInFiles}>
                  <ExternalLink className="mr-1.5 size-4" />
                  在「文件」查看器中打开
                </Button>
              ) : null}
              {item?.status === 'available' &&
        item.actions?.includes('download') &&
        !item.actions?.includes('reveal') ? (
          <SaveToPersonalButton
            previewRef={previewRef}
            getCsrfToken={() => workspace.api.csrf.get()}
          />
        ) : null}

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
}
