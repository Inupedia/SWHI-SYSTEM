import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  FeedbackModal,
  MiddleTruncate,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@swhi/system-ui';
import { formatBytes, resolveFileHandler } from '../../file-handlers';
import type { PreviewTarget } from './types';
import type { PreviewFrame } from './preview-frame';
import { EngineeringViewer } from './EngineeringViewer';
import { ImageViewer, type ImageStep } from './ImageViewer';
import { formatAccessTierLabel, parseCsvRows } from './permission-labels';
import { PreviewWatermarkOverlay } from './PreviewWatermarkOverlay';

const PdfViewer = lazy(() => import('./PdfDocumentViewer').then((module) => ({ default: module.PdfDocumentViewer })));
const WorksheetViewer = lazy(() => import('./WorksheetViewer').then((module) => ({ default: module.WorksheetViewer })));

function WorkbookViewer({ url, pdf }: { url: string; pdf: PreviewTarget }) {
  const [printLayout, setPrintLayout] = useState(false);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-border px-4 py-2">
        <Button type="button" size="sm" variant="outline" aria-pressed={!printLayout} onClick={() => setPrintLayout(false)}>工作表</Button>
        <Button type="button" size="sm" variant="outline" aria-pressed={printLayout} onClick={() => setPrintLayout(true)}>打印版</Button>
      </div>
      <Suspense fallback={<p role="status" className="flex flex-1 items-center justify-center p-5 text-control text-muted-foreground">正在加载工作簿查看器…</p>}>
        {printLayout ? <PdfViewer target={pdf} /> : <WorksheetViewer url={url} />}
      </Suspense>
    </div>
  );
}

function TextViewer({ target, renderer }: { target: PreviewTarget; renderer: 'csv' | 'json' | 'text' | 'markdown' }) {
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(target.sizeBytes > 0);
  const [error, setError] = useState('');
  const [bytes, setBytes] = useState(0);
  const [rawMode, setRawMode] = useState(false);
  const size = 512 * 1024;

  useEffect(() => {
    if (bytes >= target.sizeBytes) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    const read = async () => {
      const end = Math.min(bytes + size, target.sizeBytes);
      let chunk: string;
      if (target.localFile) {
        chunk = await target.localFile.slice(bytes, end).text();
      } else {
        const response = await fetch(target.contentUrl, {
          signal: controller.signal, credentials: 'include', headers: { Range: `bytes=${bytes}-${end - 1}` },
        });
        if (response.status === 200) {
          const fullText = await response.text();
          if (!controller.signal.aborted) {
            setText(fullText);
            setBytes(target.sizeBytes);
            setLoading(false);
          }
          return;
        }
        if (response.status !== 206) {
          const errBody = (await response.json().catch(() => null)) as {
            error?: { code?: string; message?: string };
          } | null;
          const fallbackMsg =
            response.status === 410
              ? '该文件已按合规要求销毁或版本已失效，不再提供访问'
              : response.status === 403
                ? '您当前无权预览该文件'
                : response.status === 404
                  ? '目标文件不存在或已被移除'
                  : '文件服务未返回预览范围';
          throw new Error(errBody?.error?.message || fallbackMsg);
        }
        chunk = await response.text();
      }
      if (!controller.signal.aborted) {
        setText((previous) => previous + chunk);
        setLoading(false);
      }
    };
    void read().catch((reason: unknown) => {
      if (!controller.signal.aborted) {
        setError(reason instanceof Error ? reason.message : '读取文件失败');
        setLoading(false);
      }
    });
    return () => controller.abort();
  }, [target, bytes]);

  const formattedJson = useMemo(() => {
    if (renderer !== 'json' || !text) return text;
    try {
      return JSON.stringify(JSON.parse(text), null, 2);
    } catch {
      return text;
    }
  }, [renderer, text]);

  const csvRows = useMemo(() => (renderer === 'csv' && text ? parseCsvRows(text, 500) : []), [renderer, text]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {(renderer === 'csv' || renderer === 'json') && (
        <div className="flex shrink-0 items-center gap-2 border-b border-border px-4 py-2">
          <Button type="button" size="sm" variant="outline" aria-pressed={!rawMode} onClick={() => setRawMode(false)}>
            {renderer === 'csv' ? '表格视图' : '格式化视图'}
          </Button>
          <Button type="button" size="sm" variant="outline" aria-pressed={rawMode} onClick={() => setRawMode(true)}>
            原始文本
          </Button>
        </div>
      )}
      {loading && !text ? (
        <div role="status" className="flex flex-1 items-center justify-center p-5 text-control text-muted-foreground">
          正在读取文档内容…
        </div>
      ) : target.sizeBytes === 0 ? (
        <div className="flex flex-1 items-center justify-center p-5 text-control text-muted-foreground">
          文件内容为空
        </div>
      ) : renderer === 'csv' && !rawMode && csvRows.length > 0 ? (
        <div className="min-h-0 flex-1 overflow-auto p-4">
          <div className="surface-frame overflow-hidden">
            <Table containerProps={null}>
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
                      <TableCell key={cIdx} className="tabular text-body">
                        {cell}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      ) : (
        <pre className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-words p-4 font-mono text-body">
          {renderer === 'json' && !rawMode ? formattedJson : text}
        </pre>
      )}
      <FeedbackModal
        open={Boolean(error)}
        tone="error"
        title="文档读取失败"
        message={error}
        onDismiss={() => setError('')}
      />
      {bytes + size < target.sizeBytes && !error && (
        <Button
          type="button"
          variant="outline"
          disabled={loading}
          className="m-2 shrink-0 self-center"
          onClick={() => setBytes((previous) => previous + size)}
        >
          {loading ? '正在继续读取…' : '继续读取'}
        </Button>
      )}
    </div>
  );
}

export function DocumentViewer({ target, onClose, onImageStep, onDownload, onFrame }: {
  target: PreviewTarget;
  onClose: () => void;
  onImageStep: ImageStep;
  onDownload: () => void;
  onFrame?: PreviewFrame;
}) {
  const handler = resolveFileHandler(target.extension, target.mimeType);
  const pdfTarget = useMemo(() => target.officePreviewUrl
    ? { ...target, contentUrl: target.officePreviewUrl, extension: 'pdf', mimeType: 'application/pdf' }
    : target, [target]);
  const renderer = target.extension === 'svg' && !target.localFile ? 'unsupported' : handler?.renderer;
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        scrollable={false}
        data-testid="files-document-viewer"
        className="flex h-[92vh] max-h-[92vh] w-[94vw] max-w-none flex-col gap-0 overflow-hidden p-0 sm:max-w-none"
      >
        <DialogHeader className="shrink-0 border-b border-border px-4 pb-3 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pe-10">
            <div className="min-w-0">
              <DialogTitle>
                <MiddleTruncate text={target.name} />
              </DialogTitle>
              <DialogDescription>
                {target.sourceLabel} · {formatBytes(target.sizeBytes)}
                {target.watermark ? ` · ${formatAccessTierLabel(target.accessTier)}` : ''}
              </DialogDescription>
            </div>
            {target.allowDownload && (
              <Button type="button" variant="outline" size="sm" onClick={onDownload}>下载原文件</Button>
            )}
          </div>
        </DialogHeader>
        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          {target.watermark && renderer !== 'pdf' && renderer !== 'image' && (
            <PreviewWatermarkOverlay text={target.watermarkText} />
          )}
          {renderer === 'cad' || renderer === 'bim' ? (
            <EngineeringViewer kind={renderer} target={target} onFrame={onFrame} />
          ) : renderer === 'worksheet' && target.worksheetPreviewUrl ? (
            <WorkbookViewer key={target.id} url={target.worksheetPreviewUrl} pdf={pdfTarget} />
          ) : renderer === 'pdf' || (renderer === 'office' && target.officePreviewUrl) ? (
            <Suspense fallback={<p role="status" className="flex flex-1 items-center justify-center p-5 text-control text-muted-foreground">正在加载 PDF 查看器…</p>}>
              <PdfViewer key={target.id} target={pdfTarget} />
            </Suspense>
          ) : renderer === 'image' ? (
            <ImageViewer key={target.id} target={target} onStep={onImageStep} />
          ) : renderer === 'audio' ? (
            <audio
              className="m-auto max-w-full"
              src={target.contentUrl}
              controls
              controlsList={target.allowDownload === false ? 'nodownload' : undefined}
            />
          ) : renderer === 'video' ? (
            <video
              className="min-h-0 flex-1 bg-black"
              src={target.contentUrl}
              controls
              controlsList={target.allowDownload === false ? 'nodownload' : undefined}
            />
          ) : renderer === 'csv' || renderer === 'json' || renderer === 'text' || renderer === 'markdown' ? (
            <TextViewer key={target.id} target={target} renderer={renderer} />
          ) : (
            <div className="m-auto space-y-3 p-4 text-center text-body">
              <p>{handler?.note ?? '当前格式没有可用的查看器。'}</p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
