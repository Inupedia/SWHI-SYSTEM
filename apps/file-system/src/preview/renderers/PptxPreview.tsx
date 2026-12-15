import { useEffect, useState } from 'react';
import type { FsPreviewSource } from '../useFsPreview';
import { loadPreviewBytes } from '../officeBytes';

type SlideView = {
  index: number;
  texts: string[];
  imageUrls: string[];
};

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function extractTexts(slideXml: string): string[] {
  const texts: string[] = [];
  const re = /<a:t[^>]*>([\s\S]*?)<\/a:t>/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(slideXml))) {
    const t = decodeXmlEntities(match[1] ?? '').trim();
    if (t) texts.push(t);
  }
  return texts;
}

function extractImageRels(relXml: string): string[] {
  const targets: string[] = [];
  const re =
    /Relationship[^>]*Type="[^"]*\/image"[^>]*Target="([^"]+)"|Relationship[^>]*Target="([^"]+)"[^>]*Type="[^"]*\/image"/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(relXml))) {
    const target = match[1] || match[2];
    if (target) targets.push(target.replace(/^\.\.\//, 'ppt/'));
  }
  return targets;
}

export function PptxPreview({
  source,
  compact = false,
}: {
  source: FsPreviewSource;
  compact?: boolean;
}) {
  const [slides, setSlides] = useState<SlideView[]>([]);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [objectUrls, setObjectUrls] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    const created: string[] = [];
    setLoading(true);
    setError(null);
    setSlides([]);
    setIndex(0);

    void (async () => {
      try {
        const JSZip = (await import('jszip')).default;
        const bytes = await loadPreviewBytes(source);
        if (cancelled) return;
        const zip = await JSZip.loadAsync(bytes);
        const slideFiles = Object.keys(zip.files)
          .filter((p) => /^ppt\/slides\/slide\d+\.xml$/i.test(p))
          .sort((a, b) => {
            const na = Number(/slide(\d+)/i.exec(a)?.[1] ?? 0);
            const nb = Number(/slide(\d+)/i.exec(b)?.[1] ?? 0);
            return na - nb;
          });

        const views: SlideView[] = [];
        for (let i = 0; i < slideFiles.length; i++) {
          const path = slideFiles[i]!;
          const xml = await zip.file(path)!.async('string');
          const texts = extractTexts(xml);
          const relPath = path.replace(
            /ppt\/slides\/(slide\d+)\.xml$/i,
            'ppt/slides/_rels/$1.xml.rels'
          );
          const imageUrls: string[] = [];
          const relFile = zip.file(relPath);
          if (relFile) {
            const relXml = await relFile.async('string');
            const targets = extractImageRels(relXml);
            for (const target of targets.slice(0, compact ? 1 : 3)) {
              const normalized = target.startsWith('ppt/')
                ? target
                : `ppt/slides/${target.replace(/^\//, '')}`;
              const media =
                zip.file(normalized) ||
                zip.file(target.replace(/^\/?/, '')) ||
                zip.file(`ppt/${target.replace(/^\/?(ppt\/)?/, '')}`);
              if (!media) continue;
              const blob = await media.async('blob');
              const url = URL.createObjectURL(blob);
              created.push(url);
              imageUrls.push(url);
            }
          }
          views.push({ index: i, texts, imageUrls });
        }

        if (!cancelled) {
          setObjectUrls(created);
          setSlides(views);
          setLoading(false);
        } else {
          for (const u of created) URL.revokeObjectURL(u);
        }
      } catch (err) {
        for (const u of created) URL.revokeObjectURL(u);
        if (!cancelled) {
          setError(err instanceof Error ? err.message : '无法解析演示文稿');
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      for (const u of created) URL.revokeObjectURL(u);
    };
  }, [source, compact]);

  useEffect(() => {
    return () => {
      for (const u of objectUrls) URL.revokeObjectURL(u);
    };
  }, [objectUrls]);

  if (loading) {
    return <p className="p-3 text-center text-caption text-muted-foreground">正在解析幻灯片…</p>;
  }
  if (error) {
    return <p className="p-3 text-center text-caption text-muted-foreground">{error}</p>;
  }
  if (slides.length === 0) {
    return <p className="p-3 text-center text-caption text-muted-foreground">未找到幻灯片</p>;
  }

  const slide = slides[Math.min(index, slides.length - 1)]!;

  return (
    <div
      className={
        compact
          ? 'flex max-h-48 min-h-[8rem] flex-col overflow-hidden'
          : 'flex min-h-0 flex-1 flex-col overflow-hidden'
      }
      data-testid="pptx-preview"
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/40 px-2 py-1">
        <button
          type="button"
          className="text-caption text-muted-foreground hover:text-foreground disabled:opacity-40"
          disabled={index <= 0}
          onClick={() => setIndex((i) => Math.max(0, i - 1))}
        >
          上一页
        </button>
        <span className="text-caption tabular text-muted-foreground">
          {index + 1} / {slides.length}
        </span>
        <button
          type="button"
          className="text-caption text-muted-foreground hover:text-foreground disabled:opacity-40"
          disabled={index >= slides.length - 1}
          onClick={() => setIndex((i) => Math.min(slides.length - 1, i + 1))}
        >
          下一页
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-2">
        {slide.imageUrls[0] ? (
          <img
            src={slide.imageUrls[0]}
            alt=""
            className={compact ? 'mb-2 max-h-20 object-contain' : 'mb-3 max-h-48 object-contain'}
          />
        ) : null}
        <ul className="space-y-1">
          {slide.texts.slice(0, compact ? 8 : 40).map((t, i) => (
            <li
              key={i}
              className={
                i === 0
                  ? 'text-control font-semibold text-foreground'
                  : 'text-caption text-foreground'
              }
            >
              {t}
            </li>
          ))}
          {slide.texts.length === 0 ? (
            <li className="text-caption text-muted-foreground">（本页无可提取文本）</li>
          ) : null}
        </ul>
      </div>
    </div>
  );
}
