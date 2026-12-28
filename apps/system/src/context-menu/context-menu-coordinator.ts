import {
  SWHI_DISMISS_LOCAL_CONTEXT_MENU_EVENT,
  buildUniversalContextMenuEntries,
  type ContextMenuActionEvent,
  type ContextMenuBuiltinAction,
  type ContextMenuOpenPayload,
  type ContextMenuOpenResult,
  type GrantedApp,
  type SdkContextMenuEntry,
  type SdkContextMenuTargetContext,
} from '@swhi/system-contracts';
import { selectIsSettingsFrontmost, type SystemCore } from '@swhi/system-core';
import { isOverlayOpen } from '@swhi/system-ui';
import { isAiWorkspaceGranted } from '../desktop/shell-surface-actions';
import type { WorkspaceController } from '../services/workspace-controller';

export interface ContextMenuWindowTarget {
  readonly token: string | symbol | number;
  readonly grantedApp: GrantedApp;
  getIframeElement(): HTMLIFrameElement | null;
  focusIframe(): void;
  sendAction(payload: ContextMenuActionEvent): boolean;
  sendDismissLocal(): boolean;
}

export interface HostLocalMenuSource {
  readonly kind: 'host';
  readonly onSelectCustom?: (itemId: string) => void;
  readonly onBuiltin?: (action: ContextMenuBuiltinAction, pasteText?: string) => void;
  readonly hostEditableElement?: HTMLElement | null;
  readonly hostSelectionStart?: number;
  readonly hostSelectionEnd?: number;
}

export interface WindowRpcMenuSource {
  readonly kind: 'window';
  readonly windowId: string;
  readonly menuId: string;
  readonly appId: string;
  readonly appName: string;
  readonly appIcon: string;
}

export interface ActiveHostContextMenu {
  readonly sessionId: string;
  readonly openedAt: number;
  readonly anchor: { x: number; y: number };
  readonly items: readonly SdkContextMenuEntry[];
  readonly targetContext?: SdkContextMenuTargetContext;
  readonly source: HostLocalMenuSource | WindowRpcMenuSource;
}

const MENUBAR_HEIGHT_PX = 28;
const windowTargets = new Map<string, ContextMenuWindowTarget>();
const listeners = new Set<() => void>();
let activeMenu: ActiveHostContextMenu | null = null;
let sessionSeq = 0;

function nextSessionId(): string {
  sessionSeq += 1;
  return `host-ctx-${Date.now().toString(36)}-${sessionSeq}`;
}

function notifyListeners(): void {
  for (const fn of listeners) {
    fn();
  }
}

export function subscribeActiveContextMenu(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getActiveContextMenu(): ActiveHostContextMenu | null {
  return activeMenu;
}

export function registerContextMenuWindowTarget(
  windowId: string,
  target: ContextMenuWindowTarget
): void {
  windowTargets.set(windowId, target);
}

export function unregisterContextMenuWindowTarget(
  windowId: string,
  token: string | symbol | number
): void {
  const current = windowTargets.get(windowId);
  if (current && current.token === token) {
    if (activeMenu?.source.kind === 'window' && activeMenu.source.windowId === windowId) {
      activeMenu = null;
      notifyListeners();
    }
    windowTargets.delete(windowId);
  }
}

export function getContextMenuWindowTarget(windowId: string): ContextMenuWindowTarget | undefined {
  return windowTargets.get(windowId);
}

export function resetContextMenuCoordinator(): void {
  windowTargets.clear();
  activeMenu = null;
  notifyListeners();
}

function dismissStaleMenusAcrossShell(exceptWindowId?: string): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SWHI_DISMISS_LOCAL_CONTEXT_MENU_EVENT));
  }
  for (const [winId, target] of windowTargets.entries()) {
    if (winId === exceptWindowId) continue;
    try {
      target.sendDismissLocal();
    } catch {
      // Isolate unresponsive bridge instances
    }
  }
}

function settlePreviousActiveMenuAsDismissed(): void {
  const prev = activeMenu;
  activeMenu = null;
  if (prev?.source.kind === 'window') {
    const target = windowTargets.get(prev.source.windowId);
    try {
      target?.sendAction({
        menuId: prev.source.menuId,
        outcome: 'dismissed',
      });
    } catch {
      // Ignore closed ports
    }
  }
}

export function closeActiveContextMenu(options?: {
  onlyWindowId?: string;
  onlyMenuId?: string;
  notifyWindowDismiss?: boolean;
}): void {
  if (!activeMenu) return;
  if (options?.onlyWindowId) {
    if (
      activeMenu.source.kind !== 'window' ||
      activeMenu.source.windowId !== options.onlyWindowId
    ) {
      return;
    }
    if (options.onlyMenuId && activeMenu.source.menuId !== options.onlyMenuId) {
      return;
    }
  }

  const prev = activeMenu;
  activeMenu = null;
  if (options?.notifyWindowDismiss !== false && prev.source.kind === 'window') {
    const target = windowTargets.get(prev.source.windowId);
    try {
      target?.sendAction({
        menuId: prev.source.menuId,
        outcome: 'dismissed',
      });
    } catch {
      // Ignore closed ports
    }
  }
  notifyListeners();
}

export function openHostLocalContextMenu(input: {
  x: number;
  y: number;
  items: readonly SdkContextMenuEntry[];
  targetContext?: SdkContextMenuTargetContext;
  onSelectCustom?: (itemId: string) => void;
  onBuiltin?: (action: ContextMenuBuiltinAction, pasteText?: string) => void;
  hostEditableElement?: HTMLElement | null;
  hostSelectionStart?: number;
  hostSelectionEnd?: number;
}): boolean {
  if (input.items.length === 0) {
    closeActiveContextMenu();
    return false;
  }

  settlePreviousActiveMenuAsDismissed();
  dismissStaleMenusAcrossShell();

  const maxX = typeof window !== 'undefined' ? Math.max(8, window.innerWidth - 8) : input.x;
  const maxY = typeof window !== 'undefined' ? Math.max(8, window.innerHeight - 8) : input.y;

  activeMenu = {
    sessionId: nextSessionId(),
    openedAt: typeof performance !== 'undefined' ? performance.now() : Date.now(),
    anchor: {
      x: Math.max(4, Math.min(maxX, Math.round(input.x))),
      y: Math.max(4, Math.min(maxY, Math.round(input.y))),
    },
    items: input.items,
    targetContext: input.targetContext,
    source: {
      kind: 'host',
      onSelectCustom: input.onSelectCustom,
      onBuiltin: input.onBuiltin,
      hostEditableElement: input.hostEditableElement,
      hostSelectionStart: input.hostSelectionStart,
      hostSelectionEnd: input.hostSelectionEnd,
    },
  };
  notifyListeners();
  return true;
}

/**
 * Validates and opens a Host-rendered context menu requested by an embedded application window
 * over `MessagePort`, enforcing session lock, active frontmost focus, viewport clamping, and
 * physical pixel occlusion (`document.elementFromPoint`) anti-clickjacking invariants.
 */
export function openWindowRpcContextMenu(input: {
  windowId: string;
  payload: ContextMenuOpenPayload;
  core: SystemCore;
  workspace: WorkspaceController;
}): ContextMenuOpenResult {
  const { windowId, payload, core, workspace } = input;
  const snap = workspace.getSnapshot();
  if (snap.session?.status === 'locked') {
    closeActiveContextMenu();
    return { opened: false, reason: 'locked' };
  }
  if (snap.session?.status !== 'authenticated') {
    return { opened: false, reason: 'inactive' };
  }

  const state = core.getState();
  const winState = state.windows[windowId];
  const target = windowTargets.get(windowId);
  if (
    !winState ||
    !target ||
    winState.mode === 'minimized' ||
    winState.runtimeState !== 'active' ||
    state.activeOverlay !== 'none' ||
    state.focusedWindowId !== windowId ||
    selectIsSettingsFrontmost(state) ||
    isOverlayOpen({ includeMenus: false })
  ) {
    return { opened: false, reason: 'inactive' };
  }

  const iframeEl = target.getIframeElement();
  if (!iframeEl || !iframeEl.isConnected) {
    return { opened: false, reason: 'inactive' };
  }

  // Close any prior menu BEFORE hit-testing so our own menu backdrop does not false-occlude
  settlePreviousActiveMenuAsDismissed();
  dismissStaleMenusAcrossShell(windowId);

  const rect = iframeEl.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) {
    notifyListeners();
    return { opened: false, reason: 'inactive' };
  }

  const scaleX = iframeEl.clientWidth > 0 ? rect.width / iframeEl.clientWidth : 1;
  const scaleY = iframeEl.clientHeight > 0 ? rect.height / iframeEl.clientHeight : 1;
  const rawHostX = rect.left + payload.anchor.clientX * scaleX;
  const rawHostY = rect.top + payload.anchor.clientY * scaleY;

  const viewportW = typeof window !== 'undefined' ? window.innerWidth : rect.right;
  const viewportH = typeof window !== 'undefined' ? window.innerHeight : rect.bottom;
  const minX = Math.max(2, Math.ceil(rect.left) + 1);
  const maxX = Math.min(viewportW - 2, Math.floor(rect.right) - 1);
  const minY = Math.max(MENUBAR_HEIGHT_PX + 1, Math.ceil(rect.top) + 1);
  const maxY = Math.min(viewportH - 2, Math.floor(rect.bottom) - 1);

  if (maxX < minX || maxY < minY) {
    notifyListeners();
    return { opened: false, reason: 'occluded' };
  }

  const hostX = Math.max(minX, Math.min(maxX, Math.round(rawHostX)));
  const hostY = Math.max(minY, Math.min(maxY, Math.round(rawHostY)));

  if (typeof document !== 'undefined' && typeof document.elementFromPoint === 'function') {
    const hit = document.elementFromPoint(hostX, hostY);
    if (hit !== null && hit !== iframeEl && !iframeEl.contains(hit)) {
      notifyListeners();
      return { opened: false, reason: 'occluded' };
    }
  }

  const entries = buildUniversalContextMenuEntries(
    payload.items,
    payload.targetContext,
    payload.includeSystemItems,
    {
      canOpenClipboardShelf: true,
      canSearchSpotlight: true,
      canSendToAi: isAiWorkspaceGranted(core),
    }
  );

  if (entries.length === 0) {
    notifyListeners();
    return { opened: false, reason: 'empty' };
  }

  const manifest = target.grantedApp.manifest;
  activeMenu = {
    sessionId: nextSessionId(),
    openedAt: typeof performance !== 'undefined' ? performance.now() : Date.now(),
    anchor: { x: hostX, y: hostY },
    items: entries,
    targetContext: payload.targetContext,
    source: {
      kind: 'window',
      windowId,
      menuId: payload.menuId,
      appId: manifest.id,
      appName: manifest.name,
      appIcon: manifest.icon,
    },
  };
  notifyListeners();
  return { opened: true, reason: 'opened' };
}
