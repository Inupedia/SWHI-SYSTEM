import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { FileGlyph } from '@swhi/system-ui';
import type { FsPreviewSource } from './useFsPreview';

const PdfPreview = lazy(() =>
  import('./renderers/PdfPreview').then((m) => ({ default: m.PdfPreview }))
);
const CadPreview = lazy(() =>
  import('./renderers/CadPreview').then((m) => ({ default: m.CadPreview }))
);
const DocxPreview = lazy(() =>
  import('./renderers/DocxPreview').then((m) => ({ default: m.DocxPreview }))
);
const PptxPreview = lazy(() =>
  import('./renderers/PptxPreview').then((m) => ({ default: m.PptxPreview }))
);
const SheetPreview = lazy(() =>
  import('./renderers/SheetPreview').then((m) => ({ default: m.SheetPreview }))
);
const OfficeLegacyStub = lazy(() =>
  import('./renderers/OfficeLegacyStub').then((m) => ({ default: m.OfficeLegacyStub }))
);

function simpleMarkdown(text: string): ReactNode {
  const lines = text.split(/\r?\n/).slice(0, 200);
  return (
    <div className="space-y-1.5 p-2 text-left text-caption leading-relaxed text-foreground">
      {lines.map((line, i) => {
        if (line.startsWith('# ')) {
          return (
            <h3 key={i} className="text-control font-semibold">
              {line.slice(2)}
            </h3>
          );
        }
        if (line.startsWith('## ')) {
          return (
            <h4 key={i} className="font-medium">
              {line.slice(3)}
            </h4>
          );
        }
        if (!line.trim()) return <div key={i} className="h-1.5" />;
        return <p key={i}>{line}</p>;
      })}
    </div>
  );
}

function TextFromUrl({ url, asMarkdown }: { url: string; asMarkdown: boolean }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let canceled = false;
    setText(null);
    void fetch(url, { credentials: 'include' })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.text();
      })
      .then((t) => {
        if (!canceled) setText(t);
      })
      .catch((err: unknown) => {
        if (!canceled) {
          setText(`__error__:${err instanceof Error ? err.message : '读取失败'}`);
        }
      });
    return () => {
      canceled = true;
    };
  }, [url]);

  if (text === null) {
    return <p className="p-3 text-center text-caption text-muted-foreground">加载文本…</p>;
  }
  if (text.startsWith('__error__:')) {
    return <p className="p-3 text-center text-caption text-muted-foreground">{text.slice(10)}</p>;
  }
  const clipped = text.length > 80_000 ? `${text.slice(0, 80_000)}\n…` : text;
  if (asMarkdown) return simpleMarkdown(clipped);
  return (
    <pre className="max-h-full overflow-auto whitespace-pre-wrap break-words p-2 text-caption text-foreground">
      {clipped}
    </pre>
  );
}

export interface PreviewViewportProps {
  source: FsPreviewSource | null;
  compact?: boolean;
  pdfScale?: number;
  pdfMaxPages?: number;
}

export function PreviewViewport({
  source,
  compact = false,
  pdfScale = compact ? 0.55 : 1.1,
  pdfMaxPages = compact ? 2 : 8,
}: PreviewViewportProps) {
  if (!source) {
    return (
      <p className="px-2 py-6 text-center text-caption text-muted-foreground">选择文件以预览</p>
    );
  }

  if (source.loading) {
    return <p className="px-2 py-6 text-center text-caption text-muted-foreground">加载预览…</p>;
  }

  if (source.error) {
    return <p className="px-2 py-4 text-center text-caption text-muted-foreground">{source.error}</p>;
  }

  if (source.kind === 'folder') {
    return (
      <div className="flex flex-col items-center gap-2 py-6">
        <FileGlyph kind="folder" name={source.entry.name} size="lg" />
        <p className="text-caption text-muted-foreground">文件夹</p>
      </div>
    );
  }

  if (source.kind === 'none') {
    return (
      <div className="flex flex-col items-center gap-2 px-2 py-6">
        <FileGlyph
          kind={source.entry.kind}
          name={source.entry.name}
          mimeType={source.entry.mimeType}
          size="lg"
        />
        <p className="text-center text-caption text-muted-foreground">此类型暂无内联预览</p>
      </div>
    );
  }

  if (source.kind === 'image' && source.url) {
    return (
      <div
        className={
          compact
            ? 'overflow-hidden bg-muted/30'
            : 'flex min-h-0 flex-1 items-center justify-center overflow-auto bg-muted/20 p-2'
        }
      >
        <img
          src={source.url}
          alt=""
          className={
            compact ? 'max-h-48 w-full object-contain' : 'max-h-[70vh] max-w-full object-contain'
          }
        />
      </div>
    );
  }

  if (source.kind === 'pdf') {
    return (
      <Suspense
        fallback={<p className="p-3 text-center text-caption text-muted-foreground">加载 PDF…</p>}
      >
        <PdfPreview
          url={source.url}
          localFile={source.localFile}
          scale={pdfScale}
          maxPages={pdfMaxPages}
        />
      </Suspense>
    );
  }

  if (source.kind === 'cad') {
    return (
      <Suspense
        fallback={<p className="p-3 text-center text-caption text-muted-foreground">加载图纸…</p>}
      >
        <CadPreview source={source} compact={compact} />
      </Suspense>
    );
  }

  if (source.kind === 'docx') {
    return (
      <Suspense
        fallback={<p className="p-3 text-center text-caption text-muted-foreground">加载 Word…</p>}
      >
        <DocxPreview source={source} compact={compact} />
      </Suspense>
    );
  }

  if (source.kind === 'pptx') {
    return (
      <Suspense
        fallback={
          <p className="p-3 text-center text-caption text-muted-foreground">加载演示文稿…</p>
        }
      >
        <PptxPreview source={source} compact={compact} />
      </Suspense>
    );
  }

  if (source.kind === 'sheet') {
    return (
      <Suspense
        fallback={<p className="p-3 text-center text-caption text-muted-foreground">加载表格…</p>}
      >
        <SheetPreview source={source} compact={compact} />
      </Suspense>
    );
  }

  if (source.kind === 'office-legacy') {
    return (
      <Suspense fallback={null}>
        <OfficeLegacyStub entry={source.entry} />
      </Suspense>
    );
  }

  if ((source.kind === 'markdown' || source.kind === 'text') && source.url) {
    return <TextFromUrl url={source.url} asMarkdown={source.kind === 'markdown'} />;
  }

  if (source.kind === 'audio' && source.url) {
    return (
      <div className="flex items-center justify-center p-4">
        <audio controls src={source.url} className="w-full max-w-md" />
      </div>
    );
  }

  if (source.kind === 'video' && source.url) {
    return (
      <div className="flex items-center justify-center bg-black/90 p-1">
        <video
          controls
          src={source.url}
          className={compact ? 'max-h-48 w-full' : 'max-h-[70vh] w-full'}
        />
      </div>
    );
  }

  return <p className="px-2 py-6 text-center text-caption text-muted-foreground">无法预览</p>;
}
