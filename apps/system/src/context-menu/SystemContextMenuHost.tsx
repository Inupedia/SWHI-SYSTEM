import React, { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import {
  BUILTIN_CONTEXT_MENU_IDS,
  buildUniversalContextMenuEntries,
  normalizeSafeContextMenuHref,
  type ContextMenuBuiltinAction,
} from '@swhi/system-contracts';
import {
  SystemContextMenuSurface,
  captureLocalContextDomSnapshot,
  copyTextToClipboard,
  executeLocalContextBuiltinAction,
  isOverlayOpen,
  notify,
} from '@swhi/system-ui';
import { useSystemCore } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import {
  captureClipboardPasteOrigin,
  captureHostElementPasteOrigin,
} from '../clipboard/clipboard-target-registry';
import {
  isAiWorkspaceGranted,
  openSpotlightWithQuery,
  sendTextToAiWorkbench,
} from '../desktop/shell-surface-actions';
import {
  closeActiveContextMenu,
  getActiveContextMenu,
  getContextMenuWindowTarget,
  openHostLocalContextMenu,
  subscribeActiveContextMenu,
} from './context-menu-coordinator';
import { buildDesktopWallpaperContextMenu } from './host-context-menu-builders';

const TRUSTED_CROSS_ORIGIN_PASTE_GUARD_MS = 120;

function isDesktopWallpaperSurfaceTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest('[role="menu"], [role="dialog"], [role="alertdialog"]')) return false;
  if (target.closest('[data-testid="wallpaper-layer"]')) return true;
  if (target.getAttribute('data-testid') === 'desktop-shell') return true;
  return false;
}

/**
 * Top-level unified OS context menu renderer mounted once in `apps/system` (`App.tsx`).
 * Suppresses native browser right-click across all Host routes (Login, LockScreen, Desktop)
 * and renders both Host menus (Wallpaper, Window Titlebar, Inputs/Selections/Links) and
 * cross-origin child application menus (`client.contextMenu` RPC).
 */
export const SystemContextMenuHost: React.FC = () => {
  const core = useSystemCore();
  const workspace = useWorkspace();
  const sessionStatus = useWorkspaceSnapshot((s) => s.session?.status ?? 'unauthenticated');
  const lastNativeGestureTrustedRef = useRef(false);
  const activeMenu = useSyncExternalStore(
    subscribeActiveContextMenu,
    getActiveContextMenu,
    getActiveContextMenu
  );

  useEffect(() => {
    const recordGestureTrust = (event: Event) => {
      lastNativeGestureTrustedRef.current = event.isTrusted;
    };
    window.addEventListener('pointerup', recordGestureTrust, { capture: true, passive: true });
    window.addEventListener('click', recordGestureTrust, { capture: true, passive: true });
    window.addEventListener('keydown', recordGestureTrust, { capture: true, passive: true });
    return () => {
      window.removeEventListener('pointerup', recordGestureTrust, { capture: true });
      window.removeEventListener('click', recordGestureTrust, { capture: true });
      window.removeEventListener('keydown', recordGestureTrust, { capture: true });
    };
  }, []);

  useEffect(() => {
    if (sessionStatus !== 'authenticated') {
      closeActiveContextMenu();
    }
  }, [sessionStatus]);

  useEffect(() => {
    if (!activeMenu) return;
    const onWindowBlur = () => {
      if (document.activeElement instanceof HTMLIFrameElement) {
        closeActiveContextMenu();
      }
    };
    window.addEventListener('blur', onWindowBlur);
    return () => window.removeEventListener('blur', onWindowBlur);
  }, [activeMenu]);

  useEffect(() => {
    let hadOpenMenuAtPointerDown = false;
    const isSecondaryButton = (event: Event): boolean =>
      event instanceof MouseEvent &&
      (event.button === 2 || (event.button === 0 && event.ctrlKey));

    const onPointerDownCapture = (event: Event) => {
      if (!isSecondaryButton(event)) {
        hadOpenMenuAtPointerDown = false;
        return;
      }
      const target = event.target instanceof Element ? event.target : null;
      const openMenuEl = document.querySelector('[role="menu"][data-state="open"]');
      hadOpenMenuAtPointerDown = Boolean(openMenuEl && (!target || !target.closest('[role="menu"]')));
    };

    const onDocumentContextMenu = (event: MouseEvent) => {
      if (event.defaultPrevented) {
        hadOpenMenuAtPointerDown = false;
        return;
      }

      event.preventDefault();
      const snap = workspace.getSnapshot();
      const currentStatus = snap.session?.status ?? 'unauthenticated';

      if (currentStatus === 'locked') {
        hadOpenMenuAtPointerDown = false;
        closeActiveContextMenu();
        return;
      }

      if (hadOpenMenuAtPointerDown || event.target === document.documentElement) {
        hadOpenMenuAtPointerDown = false;
        closeActiveContextMenu();
        return;
      }
      hadOpenMenuAtPointerDown = false;

      const isAuthenticated = currentStatus === 'authenticated';
      const coreState = core.getState();

      if (
        isAuthenticated &&
        coreState.activeOverlay === 'none' &&
        !isOverlayOpen({ includeMenus: false }) &&
        isDesktopWallpaperSurfaceTarget(event.target)
      ) {
        const built = buildDesktopWallpaperContextMenu(core);
        openHostLocalContextMenu({
          x: event.clientX,
          y: event.clientY,
          items: built.items,
          onSelectCustom: (id) => built.handlers.get(id)?.(),
        });
        return;
      }

      const domSnap = captureLocalContextDomSnapshot(event.target);
      const entries = buildUniversalContextMenuEntries([], domSnap.targetContext, true, {
        canOpenClipboardShelf: isAuthenticated && coreState.activeOverlay !== 'clipboard',
        canSearchSpotlight: isAuthenticated,
        canSendToAi: isAuthenticated && isAiWorkspaceGranted(core),
      });

      if (entries.length === 0) {
        closeActiveContextMenu();
        return;
      }

      openHostLocalContextMenu({
        x: event.clientX,
        y: event.clientY,
        items: entries,
        targetContext: domSnap.targetContext,
        onBuiltin: (action, pasteText) =>
          executeLocalContextBuiltinAction(domSnap, action, pasteText),
        hostEditableElement: domSnap.element,
        hostSelectionStart: domSnap.selectionStart,
        hostSelectionEnd: domSnap.selectionEnd,
      });
    };

    window.addEventListener('pointerdown', onPointerDownCapture, { capture: true, passive: true });
    window.addEventListener('mousedown', onPointerDownCapture, { capture: true, passive: true });
    document.addEventListener('contextmenu', onDocumentContextMenu, false);
    return () => {
      window.removeEventListener('pointerdown', onPointerDownCapture, { capture: true });
      window.removeEventListener('mousedown', onPointerDownCapture, { capture: true });
      document.removeEventListener('contextmenu', onDocumentContextMenu, false);
    };
  }, [core, workspace]);

  const handleSelectItem = useCallback(
    (itemId: string) => {
      const current = getActiveContextMenu();
      const isTrustedGesture = lastNativeGestureTrustedRef.current;
      closeActiveContextMenu({ notifyWindowDismiss: false });
      if (!current) return;

      const snap = workspace.getSnapshot();
      const capturedEpoch = snap.sessionEpoch;
      if (snap.session?.status === 'locked') return;
      const isAuthenticated = snap.session?.status === 'authenticated';
      const selectedText = current.targetContext?.selectedText ?? '';
      const linkHref = current.targetContext?.linkHref;

      const copyWithAttribution = (text: string) => {
        if (!text) return;
        void copyTextToClipboard(text, { notifySystemClipboard: false });
        if (isAuthenticated && !current.targetContext?.editable?.isSensitive) {
          if (current.source.kind === 'window') {
            workspace.clipboard.recordCopy({
              text,
              sourceAppId: current.source.appId,
              sourceLabel: current.source.appName,
              sourceIcon: current.source.appIcon,
            });
          } else {
            workspace.clipboard.recordCopy({
              text,
              sourceAppId: null,
              sourceLabel: 'InupediaOS',
              sourceIcon: null,
            });
          }
        }
      };

      const dispatchTargetBuiltin = (action: ContextMenuBuiltinAction, pasteText?: string) => {
        if (current.source.kind === 'window') {
          const winTarget = getContextMenuWindowTarget(current.source.windowId);
          core.focusWindow(current.source.windowId);
          winTarget?.focusIframe();
          winTarget?.sendAction({
            menuId: current.source.menuId,
            outcome: 'selected',
            itemId,
            builtinAction: action,
            ...(pasteText !== undefined ? { pasteText } : {}),
          });
        } else {
          current.source.onBuiltin?.(action, pasteText);
        }
      };

      if (itemId === BUILTIN_CONTEXT_MENU_IDS.CUT) {
        copyWithAttribution(selectedText);
        dispatchTargetBuiltin('cut');
        return;
      }
      if (itemId === BUILTIN_CONTEXT_MENU_IDS.COPY) {
        copyWithAttribution(selectedText);
        dispatchTargetBuiltin('copy');
        return;
      }
      if (itemId === BUILTIN_CONTEXT_MENU_IDS.SELECT_ALL) {
        dispatchTargetBuiltin('select-all');
        return;
      }
      if (itemId === BUILTIN_CONTEXT_MENU_IDS.PASTE) {
        const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
        if (
          isTrustedGesture === true &&
          current.source.kind === 'window' &&
          now - current.openedAt < TRUSTED_CROSS_ORIGIN_PASTE_GUARD_MS
        ) {
          dispatchTargetBuiltin('focus-target');
          return;
        }
        if (
          typeof navigator !== 'undefined' &&
          typeof navigator.clipboard?.readText === 'function'
        ) {
          void navigator.clipboard
            .readText()
            .then((text) => {
              const latestSnap = workspace.getSnapshot();
              if (
                latestSnap.sessionEpoch !== capturedEpoch ||
                latestSnap.session?.status === 'locked'
              ) {
                return;
              }
              if (text) dispatchTargetBuiltin('paste', text);
              else dispatchTargetBuiltin('focus-target');
            })
            .catch(() => {
              dispatchTargetBuiltin('focus-target');
              notify.info('浏览器限制直接读取外部剪贴板，请按 Ctrl/Cmd+V 或使用「打开系统粘贴板（⌥⇧V）」');
            });
        } else {
          dispatchTargetBuiltin('focus-target');
          notify.info('当前网络环境限制直接读取外部剪贴板，请按 Ctrl/Cmd+V 或使用「打开系统粘贴板（⌥⇧V）」');
        }
        return;
      }
      if (itemId === BUILTIN_CONTEXT_MENU_IDS.CLIPBOARD_SHELF) {
        if (!isAuthenticated) return;
        if (current.source.kind === 'window') {
          dispatchTargetBuiltin('focus-target');
          captureClipboardPasteOrigin(current.source.windowId);
        } else {
          captureHostElementPasteOrigin(
            current.source.hostEditableElement ?? null,
            current.source.hostSelectionStart,
            current.source.hostSelectionEnd,
            core.getState().focusedWindowId
          );
        }
        core.setOverlay('clipboard');
        return;
      }
      if (itemId === BUILTIN_CONTEXT_MENU_IDS.SPOTLIGHT_SEARCH) {
        if (isAuthenticated && selectedText) {
          openSpotlightWithQuery(core, selectedText);
        }
        return;
      }
      if (itemId === BUILTIN_CONTEXT_MENU_IDS.ASK_AI) {
        if (isAuthenticated && selectedText) {
          void sendTextToAiWorkbench(core, workspace, selectedText);
        }
        return;
      }
      if (itemId === BUILTIN_CONTEXT_MENU_IDS.OPEN_LINK && linkHref) {
        const safe = normalizeSafeContextMenuHref(linkHref);
        if (safe) {
          window.open(safe, '_blank', 'noopener,noreferrer');
        }
        if (current.source.kind === 'window') {
          getContextMenuWindowTarget(current.source.windowId)?.sendAction({
            menuId: current.source.menuId,
            outcome: 'selected',
            itemId,
          });
        }
        return;
      }
      if (itemId === BUILTIN_CONTEXT_MENU_IDS.COPY_LINK && linkHref) {
        const safe = normalizeSafeContextMenuHref(linkHref);
        if (safe) {
          const clean = safe.toLowerCase().startsWith('mailto:')
            ? safe.slice('mailto:'.length)
            : safe;
          copyWithAttribution(clean);
        }
        if (current.source.kind === 'window') {
          getContextMenuWindowTarget(current.source.windowId)?.sendAction({
            menuId: current.source.menuId,
            outcome: 'selected',
            itemId,
          });
        }
        return;
      }

      if (current.source.kind === 'window') {
        const winTarget = getContextMenuWindowTarget(current.source.windowId);
        core.focusWindow(current.source.windowId);
        winTarget?.focusIframe();
        winTarget?.sendAction({
          menuId: current.source.menuId,
          outcome: 'selected',
          itemId,
        });
      } else {
        current.source.onSelectCustom?.(itemId);
      }
    },
    [core, workspace]
  );

  return (
    <SystemContextMenuSurface
      open={activeMenu !== null && sessionStatus !== 'locked'}
      anchor={activeMenu?.anchor ?? null}
      items={activeMenu?.items ?? []}
      onSelectItem={handleSelectItem}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          closeActiveContextMenu();
        }
      }}
    />
  );
};
