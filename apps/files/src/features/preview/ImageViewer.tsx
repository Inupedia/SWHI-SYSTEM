import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@swhi/system-ui';
import { ChevronLeft, ChevronRight, RotateCcw, ZoomIn, ZoomOut } from '@swhi/system-ui/icons';
import type { PreviewTarget } from './types';

export type ImageStep = (direction: -1 | 1, signal: AbortSignal) => Promise<boolean>;

export function ImageViewer({ target, onStep }: { target: PreviewTarget; onStep: ImageStep }) {
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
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

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-1 border-b border-border p-2">
        <Button type="button" variant="ghost" aria-label="上一张图片" disabled={loading}
          onClick={() => void step(-1)}><ChevronLeft className="size-4" /></Button>
        <Button type="button" variant="ghost" aria-label="下一张图片" disabled={loading}
          onClick={() => void step(1)}><ChevronRight className="size-4" /></Button>
        <Button type="button" variant="ghost" aria-label="缩小图片" onClick={() => setZoom((z) => Math.max(0.25, z / 1.25))}><ZoomOut className="size-4" /></Button>
        <Button type="button" variant="ghost" aria-label="放大图片" onClick={() => setZoom((z) => Math.min(5, z * 1.25))}><ZoomIn className="size-4" /></Button>
        <Button type="button" variant="ghost" aria-label="旋转图片" onClick={() => setRotation((value) => (value + 90) % 360)}><RotateCcw className="size-4" /></Button>
        <span role="status" className="px-2 text-control text-muted-foreground">{loading ? '正在查找相邻图片…' : message}</span>
      </div>
      <div className="grid min-h-0 flex-1 place-items-center overflow-auto p-5">
        <img src={target.contentUrl} alt={target.name} className="max-h-[62vh] max-w-full object-contain"
          style={{ transform: `rotate(${rotation}deg) scale(${zoom})` }} />
      </div>
    </div>
  );
}
