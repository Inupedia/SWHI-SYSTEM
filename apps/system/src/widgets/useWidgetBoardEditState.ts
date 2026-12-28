import { useCallback, useEffect, useSyncExternalStore } from 'react';
import type { OverlayKind } from '@swhi/system-core';

let widgetEditModeState = false;
const widgetEditListeners = new Set<() => void>();

function notifyWidgetEditListeners(): void {
  for (const fn of widgetEditListeners) {
    fn();
  }
}

export function getWidgetBoardEditMode(): boolean {
  return widgetEditModeState;
}

export function setWidgetBoardEditMode(next: boolean): void {
  if (widgetEditModeState === next) return;
  widgetEditModeState = next;
  notifyWidgetEditListeners();
}

export function toggleWidgetBoardEditMode(): boolean {
  const next = !widgetEditModeState;
  setWidgetBoardEditMode(next);
  return next;
}

function subscribeWidgetBoardEditMode(listener: () => void): () => void {
  widgetEditListeners.add(listener);
  return () => {
    widgetEditListeners.delete(listener);
  };
}

/**
 * Shared Desktop WidgetBoard edit-mode hook allowing both Widget card context menus
 * and the Desktop Wallpaper context menu to toggle edit mode cleanly while auto-exiting
 * on Escape or when a full-screen shell overlay opens.
 */
export function useWidgetBoardEditState(
  activeOverlay: OverlayKind,
  drawerOpen: boolean,
  setDrawerOpen: (open: boolean) => void
): [boolean, (next: boolean | ((prev: boolean) => boolean)) => void] {
  const editMode = useSyncExternalStore(
    subscribeWidgetBoardEditMode,
    getWidgetBoardEditMode,
    getWidgetBoardEditMode
  );

  const setEditMode = useCallback((next: boolean | ((prev: boolean) => boolean)) => {
    const resolved = typeof next === 'function' ? next(widgetEditModeState) : next;
    setWidgetBoardEditMode(resolved);
  }, []);

  useEffect(() => {
    if (activeOverlay !== 'none') {
      if (drawerOpen) setDrawerOpen(false);
      if (editMode) setWidgetBoardEditMode(false);
    }
  }, [activeOverlay, drawerOpen, editMode, setDrawerOpen]);

  useEffect(() => {
    if (!editMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setWidgetBoardEditMode(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editMode]);

  return [editMode, setEditMode];
}
