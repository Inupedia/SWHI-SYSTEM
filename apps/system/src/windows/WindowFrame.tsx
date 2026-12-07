import React, { useEffect, useRef, useState } from 'react';
import type { WindowBounds, WindowInstance } from '@swhi/system-contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@swhi/system-ui';
import { Maximize2, Minus, X } from 'lucide-react';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { ShellErrorBoundary } from '../shell/ShellErrorBoundary';

type ResizeDir = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

export interface WindowFrameProps {
  win: WindowInstance;
  children: React.ReactNode;
}

export const WindowFrame: React.FC<WindowFrameProps> = ({ win, children }) => {
  const core = useSystemCore();
  const isFocused = useSystemSelector((s) => s.focusedWindowId === win.id);
  const reduceMotion = useWorkspaceSnapshot((s) => s.preferences.accessibility.reduceMotion);

  const [interaction, setInteraction] = useState<'idle' | 'drag' | 'resize'>('idle');
  const [draftBounds, setDraftBounds] = useState<WindowBounds | null>(null);
  const [dirtyDialogOpen, setDirtyDialogOpen] = useState(false);

  const dragMetaRef = useRef<{
    kind: 'drag' | 'resize';
    dir?: ResizeDir;
    startX: number;
    startY: number;
    orig: WindowBounds;
  } | null>(null);
  const latestBoundsRef = useRef<WindowBounds>(win.bounds);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (interaction === 'idle') return;

    const handlePointerMove = (e: PointerEvent) => {
      const meta = dragMetaRef.current;
      if (!meta) return;
      const dx = e.clientX - meta.startX;
      const dy = e.clientY - meta.startY;

      let next: WindowBounds;
      if (meta.kind === 'drag') {
        next = {
          ...meta.orig,
          x: meta.orig.x + dx,
          y: Math.max(28, meta.orig.y + dy),
        };
      } else {
        const dir = meta.dir!;
        let { x, y, width, height } = meta.orig;
        if (dir.includes('e')) width = Math.max(win.minWidth, meta.orig.width + dx);
        if (dir.includes('s')) height = Math.max(win.minHeight, meta.orig.height + dy);
        if (dir.includes('w')) {
          const proposedW = Math.max(win.minWidth, meta.orig.width - dx);
          x = meta.orig.x + (meta.orig.width - proposedW);
          width = proposedW;
        }
        if (dir.includes('n')) {
          const proposedH = Math.max(win.minHeight, meta.orig.height - dy);
          y = Math.max(28, meta.orig.y + (meta.orig.height - proposedH));
          height = meta.orig.y + meta.orig.height - y;
        }
        next = { x, y, width, height };
      }

      latestBoundsRef.current = next;
      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(() => {
          rafRef.current = null;
          setDraftBounds({ ...latestBoundsRef.current });
        });
      }
    };

    const handlePointerUp = () => {
      const meta = dragMetaRef.current;
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (meta) {
        const finalBounds = latestBoundsRef.current;
        if (meta.kind === 'drag') {
          core.moveWindow(win.id, { x: finalBounds.x, y: finalBounds.y });
        } else {
          core.resizeWindow(win.id, finalBounds);
        }
      }
      dragMetaRef.current = null;
      setDraftBounds(null);
      setInteraction('idle');
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [interaction, core, win.id, win.minWidth, win.minHeight]);

  if (win.mode === 'minimized') {
    // V1 invariant (plan.md §6.2): keep iframe mounted when minimized so drafts/navigation survive!
    return (
      <div
        data-testid={`window-${win.appId}`}
        data-window-id={win.id}
        data-window-mode="minimized"
        className="pointer-events-none fixed -left-[9999px] -top-[9999px] h-[600px] w-[800px] opacity-0"
        aria-hidden="true"
      >
        {children}
      </div>
    );
  }

  const bounds = draftBounds ?? win.bounds;

  const startDrag = (e: React.PointerEvent) => {
    if (e.button !== 0 || win.mode !== 'normal') return;
    e.preventDefault();
    core.focusWindow(win.id);
    latestBoundsRef.current = win.bounds;
    dragMetaRef.current = {
      kind: 'drag',
      startX: e.clientX,
      startY: e.clientY,
      orig: { ...win.bounds },
    };
    setInteraction('drag');
  };

  const startResize = (dir: ResizeDir) => (e: React.PointerEvent) => {
    if (e.button !== 0 || win.mode !== 'normal' || !win.resizable) return;
    e.stopPropagation();
    e.preventDefault();
    core.focusWindow(win.id);
    latestBoundsRef.current = win.bounds;
    dragMetaRef.current = {
      kind: 'resize',
      dir,
      startX: e.clientX,
      startY: e.clientY,
      orig: { ...win.bounds },
    };
    setInteraction('resize');
  };

  const handleCloseClick = () => {
    const res = core.closeWindow(win.id);
    if (!res.ok && res.code === 'WINDOW_DIRTY') {
      setDirtyDialogOpen(true);
    }
  };

  return (
    <>
      <section
        role="region"
        aria-label={win.title}
        data-testid={`window-${win.appId}`}
        data-window-id={win.id}
        data-window-mode={win.mode}
        data-focused={String(isFocused)}
        onMouseDown={() => core.focusWindow(win.id)}
        className={`fixed flex flex-col overflow-hidden ${
          win.mode === 'maximized' ? 'rounded-none' : 'rounded-2xl'
        } ${reduceMotion ? '' : 'transition-shadow duration-150'}`}
        style={{
          left: bounds.x,
          top: bounds.y,
          width: bounds.width,
          height: bounds.height,
          zIndex: win.zIndex,
          boxShadow: 'var(--swhi-window-shadow)',
          border: '1px solid var(--swhi-glass-outline)',
          background: 'var(--swhi-window-surface)',
        }}
      >
        {/* macOS-style Glass Window Chrome */}
        <div
          data-testid={`window-titlebar-${win.appId}`}
          onPointerDown={startDrag}
          onDoubleClick={() => {
            if (win.maximizable) core.maximizeWindow(win.id);
          }}
          className="relative flex h-10 shrink-0 cursor-move items-center justify-between border-b border-border px-3.5 select-none"
          style={{
            background: 'var(--swhi-window-chrome)',
            backdropFilter: 'blur(24px) saturate(160%)',
            WebkitBackdropFilter: 'blur(24px) saturate(160%)',
          }}
        >
          {/* Traffic Lights */}
          <div
            className="z-10 flex items-center gap-2"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              aria-label={`关闭 ${win.title}`}
              data-testid={`window-close-${win.appId}`}
              onClick={handleCloseClick}
              className="group flex h-3 w-3 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              style={{
                background: isFocused ? 'var(--swhi-traffic-red)' : 'var(--swhi-traffic-inactive)',
              }}
            >
              <X className="h-2 w-2 text-[#6b0000] opacity-0 group-hover:opacity-100" strokeWidth={2.5} />
            </button>

            <button
              type="button"
              aria-label={`最小化 ${win.title}`}
              data-testid={`window-minimize-${win.appId}`}
              onClick={() => core.minimizeWindow(win.id)}
              className="group flex h-3 w-3 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              style={{
                background: isFocused ? 'var(--swhi-traffic-yellow)' : 'var(--swhi-traffic-inactive)',
              }}
            >
              <Minus className="h-2 w-2 text-[#704000] opacity-0 group-hover:opacity-100" strokeWidth={2.5} />
            </button>

            <button
              type="button"
              disabled={!win.maximizable}
              aria-label={win.mode === 'maximized' ? `还原 ${win.title}` : `最大化 ${win.title}`}
              data-testid={`window-maximize-${win.appId}`}
              onClick={() => core.maximizeWindow(win.id)}
              className="group flex h-3 w-3 items-center justify-center rounded-full disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              style={{
                background: isFocused ? 'var(--swhi-traffic-green)' : 'var(--swhi-traffic-inactive)',
              }}
            >
              <Maximize2 className="h-2 w-2 text-[#004d00] opacity-0 group-hover:opacity-100" strokeWidth={2.5} />
            </button>
          </div>

          {/* Centered Title (plain text only, XSS safe) */}
          <div
            data-testid={`window-title-${win.appId}`}
            className="pointer-events-none absolute left-1/2 max-w-[60%] -translate-x-1/2 truncate text-xs font-semibold text-foreground"
          >
            {win.dirty ? '● ' : ''}
            {win.title}
          </div>

          <div className="w-14" aria-hidden="true" />
        </div>

        {/* Content Slot with Pointer Shield during drag/resize so iframes never steal pointer events */}
        <div className="relative flex-1 overflow-hidden bg-background">
          <ShellErrorBoundary areaLabel={`窗口「${win.title}」`}>{children}</ShellErrorBoundary>
          {interaction !== 'idle' && (
            <div
              aria-hidden="true"
              data-testid="window-pointer-shield"
              className="absolute inset-0 z-50 cursor-grabbing bg-transparent"
            />
          )}
        </div>

        {/* 8-Edge & Corner Resize Handles */}
        {win.mode === 'normal' && win.resizable && (
          <>
            <div onPointerDown={startResize('n')} className="absolute left-2 right-2 top-0 h-1.5 cursor-ns-resize" />
            <div onPointerDown={startResize('s')} className="absolute bottom-0 left-2 right-2 h-1.5 cursor-ns-resize" />
            <div onPointerDown={startResize('w')} className="absolute bottom-2 left-0 top-2 w-1.5 cursor-ew-resize" />
            <div onPointerDown={startResize('e')} className="absolute bottom-2 right-0 top-2 w-1.5 cursor-ew-resize" />
            <div onPointerDown={startResize('nw')} className="absolute left-0 top-0 h-3 w-3 cursor-nwse-resize" />
            <div onPointerDown={startResize('ne')} className="absolute right-0 top-0 h-3 w-3 cursor-nesw-resize" />
            <div onPointerDown={startResize('sw')} className="absolute bottom-0 left-0 h-3 w-3 cursor-nesw-resize" />
            <div onPointerDown={startResize('se')} className="absolute bottom-0 right-0 h-3 w-3 cursor-nwse-resize" />
          </>
        )}
      </section>

      {/* Unsaved Changes Confirmation Dialog (plan.md §7.5) */}
      <Dialog open={dirtyDialogOpen} onOpenChange={setDirtyDialogOpen}>
        <DialogContent>
          <DialogTitle>确认关闭「{win.title}」？</DialogTitle>
          <DialogDescription>
            该应用当前存在未保存的编辑内容。继续关闭将丢弃未保存修改；宿主不会静默自动提交业务数据。
          </DialogDescription>
          <div className="mt-5 flex justify-end gap-2">
            <Button
              variant="outline"
              data-testid="dirty-close-cancel"
              onClick={() => setDirtyDialogOpen(false)}
            >
              取消
            </Button>
            <Button
              variant="destructive"
              data-testid="dirty-close-confirm"
              onClick={() => {
                setDirtyDialogOpen(false);
                core.closeWindow(win.id, { force: true });
              }}
            >
              放弃修改并关闭
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};
