import {
  SWHI_STANDALONE_CONTEXT_MENU_EVENT,
  SdkContextMenuItemsSchema,
  type ContextMenuBuiltinAction,
  type SdkContextMenuEditableCapabilities,
  type SdkContextMenuEntry,
  type SdkContextMenuIcon,
  type SdkContextMenuTone,
  type StandaloneContextMenuEventDetail,
} from '@swhi/system-contracts';
import {
  applyBuiltinContextMenuAction,
  captureContextTargetSnapshot,
  dismissLocalContextMenusInDocument,
  type ContextTargetSnapshot,
} from './context-menu-dom.js';

export interface ResolverContextMenuActionItem {
  kind?: 'item';
  id?: string;
  label: string;
  icon?: SdkContextMenuIcon;
  shortcut?: string;
  disabled?: boolean;
  checked?: boolean;
  tone?: SdkContextMenuTone;
  onSelect?: () => void | Promise<void>;
}

export interface ResolverContextMenuSeparator {
  kind: 'separator';
  id?: string;
}

export interface ResolverContextMenuLabel {
  kind: 'label';
  id?: string;
  label: string;
}

export interface ResolverContextMenuSubmenu {
  kind: 'submenu';
  id?: string;
  label: string;
  icon?: SdkContextMenuIcon;
  disabled?: boolean;
  children: Array<
    ResolverContextMenuActionItem | ResolverContextMenuSeparator | ResolverContextMenuLabel
  >;
}

export type ResolverContextMenuEntry =
  | ResolverContextMenuActionItem
  | ResolverContextMenuSeparator
  | ResolverContextMenuLabel
  | ResolverContextMenuSubmenu;

export interface ContextMenuResolveContext {
  readonly event: MouseEvent;
  readonly target: EventTarget | null;
  readonly clientX: number;
  readonly clientY: number;
  readonly selectedText: string;
  readonly linkHref: string | null;
  readonly isEditable: boolean;
  readonly editableCapabilities: SdkContextMenuEditableCapabilities | null;
}

export type ContextMenuResolverResult =
  | ResolverContextMenuEntry[]
  | {
      items: ResolverContextMenuEntry[];
      includeSystemItems?: boolean;
    }
  | null
  | undefined;

export type ContextMenuResolver = (
  context: ContextMenuResolveContext
) => ContextMenuResolverResult;

export interface NormalizedResolverMenu {
  entries: SdkContextMenuEntry[];
  handlers: Map<string, () => void | Promise<void>>;
  includeSystemItems: boolean;
}

export interface ActiveBridgeDelegate {
  handleResolvedContextMenu(input: {
    clientX: number;
    clientY: number;
    snapshot: ContextTargetSnapshot;
    resolved: NormalizedResolverMenu | null;
  }): void;
  notifyLocalInteraction(kind: 'dismiss-trigger' | 'local-context-menu'): void;
}

export interface DocumentContextController {
  readonly resolvers: ContextMenuResolver[];
  activeTransportOwner: ActiveBridgeDelegate | null;
  ensureBound(): void;
  cleanupIfIdle(): void;
}

let menuSeq = 0;
export function nextContextMenuId(): string {
  menuSeq += 1;
  return `ctx-${Date.now().toString(36)}-${menuSeq}`;
}

function normalizeResolverOutput(
  result: ContextMenuResolverResult
): NormalizedResolverMenu | null {
  if (!result) return null;
  const rawList = Array.isArray(result) ? result : result.items;
  const includeSystemItems = Array.isArray(result)
    ? false
    : (result.includeSystemItems ?? false);
  if (!rawList || rawList.length === 0) return null;

  let autoIdx = 0;
  const handlers = new Map<string, () => void | Promise<void>>();

  const mapLeaf = (
    item: ResolverContextMenuActionItem | ResolverContextMenuSeparator | ResolverContextMenuLabel
  ) => {
    if (item.kind === 'separator') {
      return { kind: 'separator' as const, ...(item.id ? { id: item.id } : {}) };
    }
    if (item.kind === 'label') {
      return { kind: 'label' as const, label: item.label, ...(item.id ? { id: item.id } : {}) };
    }
    autoIdx += 1;
    const id = item.id?.trim() || `item-${autoIdx}`;
    if (item.onSelect) {
      handlers.set(id, item.onSelect);
    }
    return {
      kind: 'item' as const,
      id,
      label: item.label,
      ...(item.icon ? { icon: item.icon } : {}),
      ...(item.shortcut ? { shortcut: item.shortcut } : {}),
      ...(item.disabled !== undefined ? { disabled: item.disabled } : {}),
      ...(item.checked !== undefined ? { checked: item.checked } : {}),
      ...(item.tone ? { tone: item.tone } : {}),
    };
  };

  const candidateEntries: SdkContextMenuEntry[] = rawList.map((entry) => {
    if (entry.kind === 'submenu') {
      autoIdx += 1;
      const subId = entry.id?.trim() || `submenu-${autoIdx}`;
      return {
        kind: 'submenu' as const,
        id: subId,
        label: entry.label,
        ...(entry.icon ? { icon: entry.icon } : {}),
        ...(entry.disabled !== undefined ? { disabled: entry.disabled } : {}),
        children: entry.children.map(mapLeaf),
      };
    }
    return mapLeaf(entry);
  });

  const parsed = SdkContextMenuItemsSchema.safeParse(candidateEntries);
  if (!parsed.success) return null;

  return {
    entries: parsed.data,
    handlers,
    includeSystemItems,
  };
}

const controllersByWindow = new WeakMap<Window, DocumentContextController>();

export function getOrCreateDocumentController(win: Window): DocumentContextController {
  const existing = controllersByWindow.get(win);
  if (existing) return existing;

  const resolvers: ContextMenuResolver[] = [];
  let bound = false;
  let hadOpenLocalMenuBeforeGesture = false;
  let standaloneSession: {
    menuId: string;
    snapshot: ContextTargetSnapshot;
    handlers: Map<string, () => void | Promise<void>>;
  } | null = null;

  const isSecondaryButton = (event: Event): boolean =>
    event instanceof MouseEvent &&
    (event.button === 2 || (event.button === 0 && event.ctrlKey));

  const onPointerDownCapture = (event: Event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (isSecondaryButton(event)) {
      const openMenu = win.document.querySelector('[role="menu"][data-state="open"]');
      hadOpenLocalMenuBeforeGesture = Boolean(
        openMenu && (!target || !target.closest('[role="menu"]'))
      );
    } else {
      hadOpenLocalMenuBeforeGesture = false;
    }
    controller.activeTransportOwner?.notifyLocalInteraction('dismiss-trigger');
  };

  const onWheelOrScrollCapture = (event: Event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('[role="menu"]')) return;
    controller.activeTransportOwner?.notifyLocalInteraction('dismiss-trigger');
  };

  const onKeyDownCapture = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      controller.activeTransportOwner?.notifyLocalInteraction('dismiss-trigger');
    }
  };

  // NOTE: Never trigger notifyLocalInteraction('dismiss-trigger') on iframe `window.blur`!
  // When the Host mounts its Radix FocusScope menu, browser focus legitimately moves from the
  // child iframe to `window.top`, firing `blur` on the iframe immediately after `contextMenu.open`.
  const onWindowBlur = () => {
    hadOpenLocalMenuBeforeGesture = false;
  };

  const onDocumentContextMenu = (event: MouseEvent) => {
    if (event.defaultPrevented) {
      hadOpenLocalMenuBeforeGesture = false;
      controller.activeTransportOwner?.notifyLocalInteraction('local-context-menu');
      return;
    }

    const targetEl = event.target instanceof Element ? event.target : null;
    const isMenuTarget = Boolean(targetEl?.closest('[role="menu"]'));

    if (
      (hadOpenLocalMenuBeforeGesture && !isMenuTarget) ||
      event.target === win.document.documentElement
    ) {
      hadOpenLocalMenuBeforeGesture = false;
      event.preventDefault();
      dismissLocalContextMenusInDocument(win);
      controller.activeTransportOwner?.notifyLocalInteraction('dismiss-trigger');
      return;
    }
    hadOpenLocalMenuBeforeGesture = false;

    const snapshot = captureContextTargetSnapshot(event.target);
    event.preventDefault();

    const resolveCtx: ContextMenuResolveContext = {
      event,
      target: event.target,
      clientX: event.clientX,
      clientY: event.clientY,
      selectedText: snapshot.targetContext?.selectedText ?? '',
      linkHref: snapshot.targetContext?.linkHref ?? null,
      isEditable: Boolean(snapshot.targetContext?.editable),
      editableCapabilities: snapshot.targetContext?.editable ?? null,
    };

    let resolved: NormalizedResolverMenu | null = null;
    for (let idx = resolvers.length - 1; idx >= 0; idx -= 1) {
      const fn = resolvers[idx];
      if (!fn) continue;
      try {
        const out = normalizeResolverOutput(fn(resolveCtx));
        if (out) {
          resolved = out;
          break;
        }
      } catch {
        // Isolate resolver exceptions so native browser context menu still never leaks
      }
    }

    if (controller.activeTransportOwner) {
      controller.activeTransportOwner.handleResolvedContextMenu({
        clientX: event.clientX,
        clientY: event.clientY,
        snapshot,
        resolved,
      });
      return;
    }

    const includeSystemItems = resolved ? resolved.includeSystemItems : true;
    const entries = resolved?.entries ?? [];
    const hasSystemTarget =
      includeSystemItems &&
      Boolean(
        snapshot.targetContext?.editable ||
          snapshot.targetContext?.selectedText ||
          snapshot.targetContext?.linkHref
      );

    if (entries.length === 0 && !hasSystemTarget) {
      standaloneSession = null;
      return;
    }

    const menuId = nextContextMenuId();
    const session = {
      menuId,
      snapshot,
      handlers: resolved?.handlers ?? new Map(),
    };
    standaloneSession = session;

    const detail: StandaloneContextMenuEventDetail = {
      menuId,
      clientX: event.clientX,
      clientY: event.clientY,
      items: entries,
      includeSystemItems,
      targetContext: includeSystemItems ? snapshot.targetContext : undefined,
      onSelectItem(itemId: string) {
        if (standaloneSession?.menuId !== menuId) return;
        standaloneSession = null;
        const handler = session.handlers.get(itemId);
        if (handler) {
          void Promise.resolve(handler()).catch(() => {});
        }
      },
      onBuiltinAction(action: ContextMenuBuiltinAction, pasteText?: string) {
        if (standaloneSession?.menuId !== menuId) return;
        standaloneSession = null;
        applyBuiltinContextMenuAction(session.snapshot, action, pasteText);
      },
      onDismiss() {
        if (standaloneSession?.menuId === menuId) {
          standaloneSession = null;
        }
      },
    };

    win.dispatchEvent(new CustomEvent(SWHI_STANDALONE_CONTEXT_MENU_EVENT, { detail }));
  };

  const controller: DocumentContextController = {
    resolvers,
    activeTransportOwner: null,
    ensureBound() {
      if (bound) return;
      bound = true;
      win.addEventListener('pointerdown', onPointerDownCapture, { capture: true, passive: true });
      win.addEventListener('mousedown', onPointerDownCapture, { capture: true, passive: true });
      win.addEventListener('wheel', onWheelOrScrollCapture, { capture: true, passive: true });
      win.addEventListener('scroll', onWheelOrScrollCapture, { capture: true, passive: true });
      win.addEventListener('keydown', onKeyDownCapture, { capture: true });
      win.addEventListener('blur', onWindowBlur);
      win.document.addEventListener('contextmenu', onDocumentContextMenu, false);
    },
    cleanupIfIdle() {
      if (!bound) return;
      if (controller.activeTransportOwner || resolvers.length > 0) return;
      bound = false;
      standaloneSession = null;
      win.removeEventListener('pointerdown', onPointerDownCapture, { capture: true });
      win.removeEventListener('mousedown', onPointerDownCapture, { capture: true });
      win.removeEventListener('wheel', onWheelOrScrollCapture, { capture: true });
      win.removeEventListener('scroll', onWheelOrScrollCapture, { capture: true });
      win.removeEventListener('keydown', onKeyDownCapture, { capture: true });
      win.removeEventListener('blur', onWindowBlur);
      win.document.removeEventListener('contextmenu', onDocumentContextMenu, false);
      controllersByWindow.delete(win);
    },
  };

  controllersByWindow.set(win, controller);
  return controller;
}

/**
 * Registers a document-level declarative right-click resolver that works identically
 * whether the app is hosted inside `apps/system` (routed to Host RPC) or running
 * standalone / before SDK handshake completes (routed to `SystemUIProvider`).
 */
export function registerContextMenuResolver(
  resolver: ContextMenuResolver,
  targetWindow?: Window
): () => void {
  const win = targetWindow ?? (typeof window !== 'undefined' ? window : undefined);
  if (!win || typeof win.document === 'undefined') {
    return () => {};
  }
  const controller = getOrCreateDocumentController(win);
  controller.resolvers.push(resolver);
  controller.ensureBound();

  return () => {
    const idx = controller.resolvers.lastIndexOf(resolver);
    if (idx !== -1) {
      controller.resolvers.splice(idx, 1);
    }
    controller.cleanupIfIdle();
  };
}
