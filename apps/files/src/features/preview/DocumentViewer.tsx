import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@swhi/system-ui';
import { formatBytes, resolveFileHandler } from '../../file-handlers';
import type { PreviewTarget } from './types';
import type { PreviewFrame } from './preview-frame';
import { EngineeringViewer } from './EngineeringViewer';
import { ImageViewer, type ImageStep } from './ImageViewer';

const PdfViewer = lazy(() => import('./PdfDocumentViewer').then((module) => ({ default: module.PdfDocumentViewer })));
const WorksheetViewer = lazy(() => import('./WorksheetViewer').then((module) => ({ default: module.WorksheetViewer })));

function WorkbookViewer({ url, pdf }: { url: string; pdf: PreviewTarget }) {
  const [printLayout, setPrintLayout] = useState(false);
  return (
    <>
      <div className="flex items-center gap-2 border-b px-4 py-2">
        <Button type="button" size="sm" variant="outline" aria-pressed={!printLayout} onClick={() => setPrintLayout(false)}>工作表</Button>
        <Button type="button" size="sm" variant="outline" aria-pressed={printLayout} onClick={() => setPrintLayout(true)}>打印版</Button>
      </div>
      <Suspense fallback={<p role="status" className="p-5">正在加载工作簿查看器…</p>}>
        {printLayout ? <PdfViewer target={pdf} /> : <WorksheetViewer url={url} />}
      </Suspense>
    </>
  );
}

function TextViewer({ target }: { target: PreviewTarget }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [bytes, setBytes] = useState(0);
  const size = 512 * 1024;
  useEffect(() => {
    if (bytes >= target.sizeBytes) return;
    const controller = new AbortController();
    const read = async () => {
      const end = Math.min(bytes + size, target.sizeBytes);
      let chunk: string;
      if (target.localFile) {
        chunk = await target.localFile.slice(bytes, end).text();
      } else {
        const response = await fetch(target.contentUrl, {
          signal: controller.signal, credentials: 'include', headers: { Range: `bytes=${bytes}-${end - 1}` },
        });
        if (response.status !== 206) {
          await response.body?.cancel();
          throw new Error('文件服务未返回预览范围');
        }
        chunk = await response.text();
      }
      if (!controller.signal.aborted) setText((previous) => previous + chunk);
    };
    void read().catch((reason: unknown) => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : '读取文件失败');
    });
    return () => controller.abort();
  }, [target, bytes]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <pre className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-words p-4 text-body">{text}</pre>
      {error && <div role="alert" className="p-2 text-danger">{error}</div>}
      {bytes + size < target.sizeBytes && !error && <Button type="button" variant="outline" className="m-2 self-center"
        onClick={() => setBytes((previous) => previous + size)}>继续读取</Button>}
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
      <DialogContent data-testid="files-document-viewer"
        className="flex h-[92vh] w-[94vw] max-w-none flex-col gap-0 overflow-hidden p-0 sm:max-w-none">
        <DialogHeader className="border-b border-border px-4 pb-3 pt-4">
          <DialogTitle className="truncate pe-8">{target.name}</DialogTitle>
          <DialogDescription>{target.sourceLabel} · {formatBytes(target.sizeBytes)}</DialogDescription>
          {target.allowDownload && <Button type="button" variant="outline" size="sm" className="self-start" onClick={onDownload}>下载原文件</Button>}
        </DialogHeader>
        {renderer === 'cad' || renderer === 'bim' ? (
          <EngineeringViewer kind={renderer} target={target} onFrame={onFrame} />
        ) : renderer === 'worksheet' && target.worksheetPreviewUrl ? (
          <WorkbookViewer key={target.id} url={target.worksheetPreviewUrl} pdf={pdfTarget} />
        ) : renderer === 'pdf' || (renderer === 'office' && target.officePreviewUrl) ? (
          <Suspense fallback={<p role="status" className="p-5">正在加载 PDF 查看器…</p>}>
            <PdfViewer key={target.id} target={pdfTarget} />
          </Suspense>
        ) : renderer === 'image' ? <ImageViewer key={target.id} target={target} onStep={onImageStep} />
          : renderer === 'audio' ? <audio className="m-auto max-w-full" src={target.contentUrl} controls />
            : renderer === 'video' ? <video className="min-h-0 flex-1 bg-black" src={target.contentUrl} controls />
              : renderer && ['csv', 'json', 'text', 'markdown'].includes(renderer)
                ? <TextViewer key={target.id} target={target} />
                : <div className="m-auto space-y-3 p-4 text-center">
                  <p>{handler?.note ?? '当前格式没有可用的查看器。'}</p>
                </div>}
      </DialogContent>
    </Dialog>
  );
}
