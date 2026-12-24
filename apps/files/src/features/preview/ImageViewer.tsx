import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@swhi/system-ui';
import { ChevronLeft, ChevronRight, FileWarning, RotateCw, ZoomIn, ZoomOut } from '@swhi/system-ui/icons';
import type { PreviewTarget } from './types';

export type ImageStep = (direction: -1 | 1, signal: AbortSignal) => Promise<boolean>;

export function ImageViewer({ target, onStep }: { target: PreviewTarget; onStep: ImageStep }) {
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const pending = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => pending.current?.abort(), []);

  const step = useCallback(async (direction: -1 | 1) => {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setLoading(true);
    setMessage('');
    try {
      const moved = await onStep(direction, controller.signal);
      if (!moved && !controller.signal.aborted) {
        setMessage(direction === -1 ? '已是第一张图片' : '已是最后一张图片');
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setMessage(error instanceof Error ? error.message : '无法切换图片，请重试');
      }
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [onStep]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      void step(event.key === 'ArrowLeft' ? -1 : 1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [step]);

  const rotatedQuarter = rotation % 180 !== 0;
  const scaledW = naturalSize && zoom !== 1 ? Math.round(naturalSize.width * zoom) : undefined;
  const scaledH = naturalSize && zoom !== 1 ? Math.round(naturalSize.height * zoom) : undefined;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-border p-2">
        <Button type="button" variant="ghost" aria-label="上一张图片" disabled={loading}
          onClick={() => void step(-1)}><ChevronLeft className="size-4" /></Button>
        <Button type="button" variant="ghost" aria-label="下一张图片" disabled={loading}
          onClick={() => void step(1)}><ChevronRight className="size-4" /></Button>
        <Button type="button" variant="ghost" aria-label="缩小图片" onClick={() => setZoom((z) => Math.max(0.25, Number((z / 1.25).toFixed(2))))}><ZoomOut className="size-4" /></Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label="重置缩放为 100%"
          tooltip="点击重置缩放与旋转"
          onClick={() => { setZoom(1); setRotation(0); }}
          className="tabular min-w-14 font-mono text-supporting"
        >
          {Math.round(zoom * 100)}%
        </Button>
        <Button type="button" variant="ghost" aria-label="放大图片" onClick={() => setZoom((z) => Math.min(5, Number((z * 1.25).toFixed(2))))}><ZoomIn className="size-4" /></Button>
        <Button type="button" variant="ghost" aria-label="顺时针旋转 90 度" onClick={() => setRotation((value) => (value + 90) % 360)}><RotateCw className="size-4" /></Button>
        <span role="status" className="px-2 text-control text-muted-foreground">{loading ? '正在查找相邻图片…' : message}</span>
      </div>
      <div className="grid min-h-0 flex-1 place-items-center overflow-auto bg-canvas p-5">
        {imageError ? (
          <div className="flex flex-col items-center gap-2 text-center text-control text-danger">
            <FileWarning className="size-8" />
            <span>{imageError}</span>
          </div>
        ) : (
          <div
            className="flex items-center justify-center"
            style={
              scaledW && scaledH
                ? {
                    width: `${rotatedQuarter ? scaledH : scaledW}px`,
                    height: `${rotatedQuarter ? scaledW : scaledH}px`,
                  }
                : undefined
            }
          >
            <img
              src={target.contentUrl}
              alt={target.name}
              onLoad={(e) => {
                setImageError(null);
                setNaturalSize({
                  width: e.currentTarget.naturalWidth,
                  height: e.currentTarget.naturalHeight,
                });
              }}
              onError={() => {
                if (target.localFile) {
                  setImageError('本地图片无法解码，请检查文件格式。');
                  return;
                }
                setImageError('图片加载失败，请重试或下载原文件。');
                void fetch(target.contentUrl, {
                  credentials: 'include',
                  headers: { Range: 'bytes=0-0' },
                })
                  .then(async (res) => {
                    if (res.status === 410) {
                      const body = (await res.json().catch(() => null)) as {
                        error?: { message?: string };
                      } | null;
                      setImageError(body?.error?.message || '该文件已按合规要求销毁，不再提供访问。');
                    } else if (res.status === 403) {
                      setImageError('您当前无权预览该图片。');
                    } else {
                      await res.body?.cancel();
                    }
                  })
                  .catch(() => {});
              }}
              className={zoom === 1 ? 'max-h-[72vh] max-w-full object-contain' : 'max-w-none object-contain'}
              style={{
                ...(scaledW ? { width: `${scaledW}px` } : {}),
                transform: rotation ? `rotate(${rotation}deg)` : undefined,
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
