import {
  ContextMenuActionEventSchema,
  ContextMenuOpenPayloadSchema,
  ContextMenuOpenResultSchema,
  SdkContextMenuItemsSchema,
  type SdkContextMenuEntry,
} from '@swhi/system-contracts';
import { WorkspaceSdkError } from '../errors.js';
import type { RpcTransport } from '../transport/port-transport.js';
import {
  applyBuiltinContextMenuAction,
  captureContextTargetSnapshot,
  dismissLocalContextMenusInDocument,
  type ContextTargetSnapshot,
} from './context-menu-dom.js';
import {
  getOrCreateDocumentController,
  nextContextMenuId,
  registerContextMenuResolver,
  type ActiveBridgeDelegate,
  type ContextMenuResolveContext,
  type ContextMenuResolver,
  type ContextMenuResolverResult,
  type ResolverContextMenuActionItem,
  type ResolverContextMenuEntry,
  type ResolverContextMenuLabel,
  type ResolverContextMenuSeparator,
  type ResolverContextMenuSubmenu,
} from './context-menu-resolver-registry.js';

export {
  registerContextMenuResolver,
  type ContextMenuResolveContext,
  type ContextMenuResolver,
  type ContextMenuResolverResult,
  type ResolverContextMenuActionItem,
  type ResolverContextMenuEntry,
  type ResolverContextMenuLabel,
  type ResolverContextMenuSeparator,
  type ResolverContextMenuSubmenu,
};

export interface OpenContextMenuInput {
  clientX: number;
  clientY: number;
  items: SdkContextMenuEntry[];
  includeSystemItems?: boolean;
}

export interface ContextMenuSdk {
  /** Imperatively opens a Host-rendered System context menu and resolves the clicked itemId or null. */
  open(input: OpenContextMenuInput): Promise<string | null>;
  /** Closes the currently open Host context menu initiated by this application window. */
  close(): Promise<void>;
  /** Registers a declarative right-click resolver evaluated in LIFO order when no local menu handled the event. */
  registerResolver(resolver: ContextMenuResolver): () => void;
}

export interface InternalContextMenuModule {
  readonly sdk: ContextMenuSdk;
  bindIframeDomBridge(): () => void;
  dispose(): void;
}

interface ActiveMenuSession {
  menuId: string;
  snapshot: ContextTargetSnapshot | null;
  handlers: Map<string, () => void | Promise<void>>;
  resolvePromise?: (selectedId: string | null) => void;
}

export function createContextMenuModule(
  transport: RpcTransport,
  onFocusEditableTarget?: (el: HTMLElement | null) => void
): InternalContextMenuModule {
  let activeSession: ActiveMenuSession | null = null;
  let openHostMenuId: string | null = null;
  const ownedUnsubscribers = new Set<() => void>();

  const settleActiveSession = (selectedId: string | null) => {
    const prev = activeSession;
    activeSession = null;
    if (prev?.resolvePromise) {
      prev.resolvePromise(selectedId);
    }
  };

  const requestHostCloseSingleShot = async (): Promise<void> => {
    const menuIdToClose = openHostMenuId;
    openHostMenuId = null;
    settleActiveSession(null);
    if (!menuIdToClose || !transport.isConnected()) return;
    await transport.request('contextMenu.close', { menuId: menuIdToClose }).catch(() => {});
  };

  const unsubAction = transport.onEvent('contextMenu.action', (rawPayload) => {
    const parsed = ContextMenuActionEventSchema.safeParse(rawPayload);
    if (!parsed.success) return;
    const evt = parsed.data;

    if (openHostMenuId === evt.menuId) {
      openHostMenuId = null;
    }
    if (!activeSession || activeSession.menuId !== evt.menuId) {
      return;
    }

    const session = activeSession;
    activeSession = null;

    if (evt.outcome === 'dismissed') {
      session.resolvePromise?.(null);
      return;
    }

    if (evt.builtinAction) {
      applyBuiltinContextMenuAction(session.snapshot, evt.builtinAction, evt.pasteText);
      session.resolvePromise?.(evt.itemId ?? null);
      return;
    }

    if (evt.itemId) {
      const handler = session.handlers.get(evt.itemId);
      if (handler) {
        void Promise.resolve(handler()).catch(() => {});
      }
      session.resolvePromise?.(evt.itemId);
      return;
    }

    session.resolvePromise?.(null);
  });

  const unsubDismissLocal = transport.onEvent('contextMenu.dismissLocal', () => {
    dismissLocalContextMenusInDocument();
  });

  const sendOpenToHost = async (input: {
    menuId: string;
    clientX: number;
    clientY: number;
    items: SdkContextMenuEntry[];
    includeSystemItems: boolean;
    snapshot: ContextTargetSnapshot | null;
    handlers: Map<string, () => void | Promise<void>>;
    resolvePromise?: (selectedId: string | null) => void;
  }): Promise<void> => {
    settleActiveSession(null);

    if (!transport.isConnected()) {
      input.resolvePromise?.(null);
      return;
    }

    const payloadCandidate = {
      menuId: input.menuId,
      anchor: {
        clientX: input.clientX,
        clientY: input.clientY,
      },
      items: input.items,
      includeSystemItems: input.includeSystemItems,
      ...(input.includeSystemItems && input.snapshot?.targetContext
        ? { targetContext: input.snapshot.targetContext }
        : {}),
    };

    const parsed = ContextMenuOpenPayloadSchema.safeParse(payloadCandidate);
    if (!parsed.success) {
      throw new WorkspaceSdkError(
        'INVALID_ARGUMENT',
        parsed.error.issues[0]?.message ?? 'Invalid contextMenu.open payload'
      );
    }

    activeSession = {
      menuId: input.menuId,
      snapshot: input.snapshot,
      handlers: input.handlers,
      resolvePromise: input.resolvePromise,
    };
    openHostMenuId = input.menuId;

    if (input.snapshot?.isMutableEditable && !input.snapshot.isSensitive) {
      onFocusEditableTarget?.(input.snapshot.element);
    }

    try {
      const rawRes = await transport.request('contextMenu.open', parsed.data);
      const resParsed = ContextMenuOpenResultSchema.safeParse(rawRes);
      const opened = resParsed.success ? resParsed.data.opened : true;
      if (!opened && activeSession?.menuId === input.menuId) {
        if (openHostMenuId === input.menuId) openHostMenuId = null;
        settleActiveSession(null);
      }
    } catch (err) {
      if (openHostMenuId === input.menuId) openHostMenuId = null;
      if (activeSession?.menuId === input.menuId) {
        activeSession = null;
      }
      if (input.resolvePromise) {
        throw err;
      }
    }
  };

  const sdk: ContextMenuSdk = {
    async open(input: OpenContextMenuInput): Promise<string | null> {
      const parsedItems = SdkContextMenuItemsSchema.safeParse(input.items);
      if (!parsedItems.success) {
        throw new WorkspaceSdkError(
          'INVALID_ARGUMENT',
          parsedItems.error.issues[0]?.message ?? 'Invalid context menu items'
        );
      }
      if (!Number.isFinite(input.clientX) || !Number.isFinite(input.clientY)) {
        throw new WorkspaceSdkError('INVALID_ARGUMENT', 'Context menu coordinates must be finite');
      }
      const includeSystemItems = input.includeSystemItems ?? false;
      const snapshot =
        includeSystemItems && typeof document !== 'undefined'
          ? captureContextTargetSnapshot(document.activeElement)
          : null;

      if (parsedItems.data.length === 0 && !snapshot?.targetContext) {
        return null;
      }

      const menuId = nextContextMenuId();
      return new Promise<string | null>((resolve, reject) => {
        sendOpenToHost({
          menuId,
          clientX: input.clientX,
          clientY: input.clientY,
          items: parsedItems.data,
          includeSystemItems,
          snapshot,
          handlers: new Map(),
          resolvePromise: resolve,
        }).catch(reject);
      });
    },

    async close(): Promise<void> {
      await requestHostCloseSingleShot();
    },

    registerResolver(resolver: ContextMenuResolver): () => void {
      const unsub = registerContextMenuResolver(resolver);
      ownedUnsubscribers.add(unsub);
      return () => {
        ownedUnsubscribers.delete(unsub);
        unsub();
      };
    },
  };

  const bindIframeDomBridge = (): (() => void) => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return () => {};
    }
    const win = window;
    const controller = getOrCreateDocumentController(win);

    const delegate: ActiveBridgeDelegate = {
      notifyLocalInteraction() {
        if (openHostMenuId !== null) {
          void requestHostCloseSingleShot();
        }
      },
      handleResolvedContextMenu({ clientX, clientY, snapshot, resolved }) {
        const includeSystemItems = resolved ? resolved.includeSystemItems : true;
        const items = resolved?.entries ?? [];
        const hasSystemTarget =
          includeSystemItems &&
          Boolean(
            snapshot.targetContext?.editable ||
              snapshot.targetContext?.selectedText ||
              snapshot.targetContext?.linkHref
          );

        if (items.length === 0 && !hasSystemTarget) {
          if (openHostMenuId !== null) {
            void requestHostCloseSingleShot();
          }
          return;
        }

        void sendOpenToHost({
          menuId: nextContextMenuId(),
          clientX,
          clientY,
          items,
          includeSystemItems,
          snapshot,
          handlers: resolved?.handlers ?? new Map(),
        }).catch(() => {});
      },
    };

    controller.activeTransportOwner = delegate;
    controller.ensureBound();

    return () => {
      if (controller.activeTransportOwner === delegate) {
        controller.activeTransportOwner = null;
      }
      controller.cleanupIfIdle();
    };
  };

  return {
    sdk,
    bindIframeDomBridge,
    dispose() {
      openHostMenuId = null;
      settleActiveSession(null);
      unsubAction();
      unsubDismissLocal();
      for (const unsub of Array.from(ownedUnsubscribers)) {
        unsub();
      }
      ownedUnsubscribers.clear();
    },
  };
}
