import { useEffect, useRef, useState } from 'react';
import type { FsPreviewSource } from '../useFsPreview';
import { loadPreviewBytes } from '../officeBytes';

export function DocxPreview({
  source,
  compact = false,
}: {
  source: FsPreviewSource;
  compact?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const node = host.current;
    if (!node) return;
    let cancelled = false;
    node.replaceChildren();
    setLoading(true);
    setError(null);

    void (async () => {
      try {
        const [{ renderAsync }, bytes] = await Promise.all([
          import('docx-preview'),
          loadPreviewBytes(source),
        ]);
        if (cancelled) return;
        await renderAsync(bytes, node, undefined, {
          className: 'fs-docx-preview',
          inWrapper: true,
          ignoreWidth: compact,
          ignoreHeight: true,
          breakPages: !compact,
          renderHeaders: !compact,
          renderFooters: !compact,
        });
        if (!cancelled) setLoading(false);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : '无法解析 Word 文档');
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      node.replaceChildren();
    };
  }, [source, compact]);

  return (
    <div
      className={
        compact
          ? 'relative max-h-48 min-h-[8rem] overflow-auto bg-background'
          : 'relative min-h-0 flex-1 overflow-auto bg-background'
      }
      data-testid="docx-preview"
    >
      {loading ? (
        <p className="p-3 text-center text-caption text-muted-foreground">正在解析 Word…</p>
      ) : null}
      {error ? (
        <p className="p-3 text-center text-caption text-muted-foreground">{error}</p>
      ) : null}
      <div
        ref={host}
        className={
          compact
            ? 'prose prose-sm max-w-none px-2 py-1 text-foreground [&_.fs-docx-preview]:text-caption'
            : 'prose max-w-none px-3 py-2 text-foreground'
        }
      />
    </div>
  );
}
