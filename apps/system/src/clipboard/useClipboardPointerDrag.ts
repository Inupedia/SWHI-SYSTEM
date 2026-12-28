import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { SystemCore } from '@swhi/system-core';
import type { SystemRuntime } from '@swhi/system-runtime';
import type { ClipboardDisplayCard } from './clipboard-presentation';
import {
  broadcastClipboardDragState,
  deliverClipboardDropToHostElement,
  deliverClipboardDropToWindow,
  sendClipboardDragStateToWindow,
} from './clipboard-target-registry';

const DRAG_THRESHOLD_PX = 6;
const CLICK_SUPPRESS_TTL_MS = 360;

interface PointerDragSession {
  card: ClipboardDisplayCard;
  pointerId: number;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  active: boolean;
  hoveredWindowId: string | null;
  hoveredWindowTitle: string | null;
}

export interface ClipboardDragGhostState {
  card: ClipboardDisplayCard;
  initialX: number;
  initialY: number;
  targetWindowTitle: string | null;
}

function resolveTopNonShelfElement(clientX: number, clientY: number): Element | null {
  if (typeof document === 'undefined') return null;
  const isIgnoredDragLayer = (el: Element) =>
    Boolean(
      el.closest('#clipboard-shelf-overlay') ||
        el.closest('[data-testid="clipboard-drag-ghost"]')
    );

  if (typeof document.elementsFromPoint === 'function') {
    const stack = document.elementsFromPoint(clientX, clientY);
    for (const el of stack) {
      if (!isIgnoredDragLayer(el)) return el;
    }
    return null;
  }
  if (typeof document.elementFromPoint === 'function') {
    const el = document.elementFromPoint(clientX, clientY);
    if (el && !isIgnoredDragLayer(el)) return el;
  }
  return null;
}

export function useClipboardPointerDrag(params: {
  open: boolean;
  panelRef: React.RefObject<HTMLElement | null>;
  core: SystemCore;
  runtime: SystemRuntime;
}) {
  const { open, panelRef, core, runtime } = params;
  const [draggingCard, setDraggingCard] = useState(false);
  const [ghostState, setGhostState] = useState<ClipboardDragGhostState | null>(null);

  const ghostRef = useRef<HTMLDivElement | null>(null);
  const sessionRef = useRef<PointerDragSession | null>(null);
  const suppressClickUntilRef = useRef(0);
  const clickSuppressCleanupRef = useRef<(() => void) | null>(null);

  const disarmClickSuppression = useCallback(() => {
    suppressClickUntilRef.current = 0;
    clickSuppressCleanupRef.current?.();
    clickSuppressCleanupRef.current = null;
  }, []);

  const armClickSuppression = useCallback(() => {
    disarmClickSuppression();
    if (typeof window === 'undefined') return;
    const expiresAt = Date.now() + CLICK_SUPPRESS_TTL_MS;
    suppressClickUntilRef.current = expiresAt;

    const onCaptureClick = (clickEvt: MouseEvent) => {
      if (Date.now() < expiresAt) {
        clickEvt.preventDefault();
        clickEvt.stopPropagation();
      }
      disarmClickSuppression();
    };
    const timer = window.setTimeout(disarmClickSuppression, CLICK_SUPPRESS_TTL_MS);
    window.addEventListener('click', onCaptureClick, { capture: true });
    clickSuppressCleanupRef.current = () => {
      window.clearTimeout(timer);
      window.removeEventListener('click', onCaptureClick, { capture: true });
    };
  }, [disarmClickSuppression]);

  const clearDragDomFlag = useCallback(() => {
    if (typeof document !== 'undefined') {
      delete document.documentElement.dataset.swhiClipboardDragging;
    }
    if (panelRef.current) {
      panelRef.current.style.pointerEvents = '';
    }
  }, [panelRef]);

  const cancelActiveDrag = useCallback(() => {
    const session = sessionRef.current;
    sessionRef.current = null;
    clearDragDomFlag();
    if (session?.active) {
      if (session.hoveredWindowId) {
        sendClipboardDragStateToWindow(session.hoveredWindowId, { active: false });
      } else {
        broadcastClipboardDragState({ active: false });
      }
    }
    setDraggingCard(false);
    setGhostState(null);
  }, [clearDragDomFlag]);

  const cancelActiveDragRef = useRef(cancelActiveDrag);
  cancelActiveDragRef.current = cancelActiveDrag;

  // Guaranteed cleanup on component unmount (e.g. session logout / 401 / user switch mid-drag)
  useEffect(
    () => () => {
      cancelActiveDragRef.current();
      disarmClickSuppression();
    },
    [disarmClickSuppression]
  );

  useEffect(() => {
    if (!open) {
      cancelActiveDrag();
      return;
    }

    const updateGhostPosition = (clientX: number, clientY: number) => {
      if (ghostRef.current) {
        ghostRef.current.style.transform = `translate3d(${Math.round(clientX + 14)}px, ${Math.round(clientY + 14)}px, 0)`;
      }
    };

    const syncHoveredTarget = (
      session: PointerDragSession,
      clientX: number,
      clientY: number
    ) => {
      const topEl = resolveTopNonShelfElement(clientX, clientY);
      const bodyEl = topEl?.closest<HTMLElement>('[data-window-body-id]') ?? null;
      const nextWindowId = bodyEl?.dataset.windowBodyId ?? null;
      const nextWindowTitle =
        (nextWindowId &&
          (bodyEl?.dataset.windowAppTitle ||
            core.getState().windows[nextWindowId]?.title)) ||
        null;

      if (nextWindowId !== session.hoveredWindowId) {
        if (session.hoveredWindowId) {
          sendClipboardDragStateToWindow(session.hoveredWindowId, { active: false });
        }
        if (nextWindowId) {
          sendClipboardDragStateToWindow(nextWindowId, {
            active: true,
            kind: session.card.classified.kind,
            previewText:
              session.card.classified.previewText.slice(0, 200) || '剪贴板内容',
            text: session.card.contentText,
          });
        }
        session.hoveredWindowId = nextWindowId;
        session.hoveredWindowTitle = nextWindowTitle;
        setGhostState((prev) =>
          prev
            ? { ...prev, targetWindowTitle: nextWindowTitle }
            : {
                card: session.card,
                initialX: clientX,
                initialY: clientY,
                targetWindowTitle: nextWindowTitle,
              }
        );
      }
      return topEl;
    };

    const onPointerMove = (e: PointerEvent) => {
      const session = sessionRef.current;
      if (!session || e.pointerId !== session.pointerId) return;

      // Recover cleanly if user released mouse button outside browser viewport
      if (
        session.active &&
        (e.pointerType === 'mouse' || !e.pointerType) &&
        typeof e.buttons === 'number' &&
        (e.buttons & 1) === 0
      ) {
        cancelActiveDrag();
        return;
      }

      session.lastX = e.clientX;
      session.lastY = e.clientY;

      if (!session.active) {
        const dist = Math.hypot(e.clientX - session.startX, e.clientY - session.startY);
        if (dist < DRAG_THRESHOLD_PX) return;

        session.active = true;
        if (typeof document !== 'undefined') {
          document.documentElement.dataset.swhiClipboardDragging = 'true';
        }
        if (panelRef.current) {
          panelRef.current.style.pointerEvents = 'none';
        }
        setDraggingCard(true);
        setGhostState({
          card: session.card,
          initialX: e.clientX,
          initialY: e.clientY,
          targetWindowTitle: null,
        });
      }

      e.preventDefault();
      updateGhostPosition(e.clientX, e.clientY);
      syncHoveredTarget(session, e.clientX, e.clientY);
    };

    const onPointerUp = (e: PointerEvent) => {
      const session = sessionRef.current;
      if (!session || e.pointerId !== session.pointerId) return;
      sessionRef.current = null;
      clearDragDomFlag();

      if (!session.active) {
        return;
      }

      armClickSuppression();

      const finalX = Number.isFinite(e.clientX) ? e.clientX : session.lastX;
      const finalY = Number.isFinite(e.clientY) ? e.clientY : session.lastY;
      const topEl = resolveTopNonShelfElement(finalX, finalY);
      const bodyEl = topEl?.closest<HTMLElement>('[data-window-body-id]') ?? null;
      const dropWindowId = bodyEl?.dataset.windowBodyId ?? null;

      if (session.hoveredWindowId && session.hoveredWindowId !== dropWindowId) {
        sendClipboardDragStateToWindow(session.hoveredWindowId, { active: false });
      }

      setDraggingCard(false);
      setGhostState(null);

      if (dropWindowId) {
        deliverClipboardDropToWindow({
          windowId: dropWindowId,
          text: session.card.contentText,
          contentKind: session.card.classified.kind,
          core,
          runtime,
        });
        return;
      }

      if (topEl) {
        deliverClipboardDropToHostElement({
          element: topEl,
          text: session.card.contentText,
          contentKind: session.card.classified.kind,
          core,
          runtime,
        });
      }
    };

    const onPointerCancel = (e: PointerEvent) => {
      const session = sessionRef.current;
      if (session && e.pointerId === session.pointerId) {
        cancelActiveDrag();
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && sessionRef.current?.active) {
        e.preventDefault();
        e.stopPropagation();
        cancelActiveDrag();
      }
    };

    const onWindowBlur = () => {
      if (
        sessionRef.current &&
        !(typeof document !== 'undefined' && document.activeElement instanceof HTMLIFrameElement)
      ) {
        cancelActiveDrag();
      }
    };

    const onVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.hidden && sessionRef.current) {
        cancelActiveDrag();
      }
    };

    window.addEventListener('pointermove', onPointerMove, { capture: true });
    window.addEventListener('pointerup', onPointerUp, { capture: true });
    window.addEventListener('pointercancel', onPointerCancel, { capture: true });
    window.addEventListener('keydown', onKeyDown, { capture: true });
    window.addEventListener('blur', onWindowBlur);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('pointermove', onPointerMove, { capture: true });
      window.removeEventListener('pointerup', onPointerUp, { capture: true });
      window.removeEventListener('pointercancel', onPointerCancel, { capture: true });
      window.removeEventListener('keydown', onKeyDown, { capture: true });
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [open, core, runtime, panelRef, armClickSuppression, cancelActiveDrag, clearDragDomFlag]);

  const startCardPointerDrag = useCallback(
    (e: React.PointerEvent<HTMLElement>, card: ClipboardDisplayCard) => {
      if (e.button !== 0 || e.ctrlKey || e.metaKey) return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest('button, [data-no-card-drag]')) return;

      sessionRef.current = {
        card,
        pointerId: e.pointerId ?? 1,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        active: false,
        hoveredWindowId: null,
        hoveredWindowTitle: null,
      };
    },
    []
  );

  const shouldSuppressCardClick = useCallback(
    () => Date.now() < suppressClickUntilRef.current,
    []
  );

  return {
    draggingCard,
    ghostState,
    ghostRef,
    startCardPointerDrag,
    shouldSuppressCardClick,
    cancelActiveDrag,
  };
}
