import * as React from 'react';
import {
  BUILTIN_CONTEXT_MENU_IDS,
  SWHI_STANDALONE_CONTEXT_MENU_EVENT,
  buildUniversalContextMenuEntries,
  type ContextMenuBuiltinAction,
  type SdkContextMenuEntry,
  type SdkContextMenuTargetContext,
  type StandaloneContextMenuEventDetail,
} from '@swhi/system-contracts';
import { copyTextToClipboard } from '../lib/clipboard';
import {
  captureLocalContextDomSnapshot,
  executeLocalContextBuiltinAction,
} from '../lib/context-menu-dom-target';
import { notify } from '../lib/feedback';
import { SystemContextMenuSurface } from './SystemContextMenuSurface';

interface ActiveStandaloneMenu {
  anchor: { x: number; y: number };
  items: SdkContextMenuEntry[];
  targetContext?: SdkContextMenuTargetContext;
  onSelectCustom?: (itemId: string) => void;
  onBuiltin: (action: ContextMenuBuiltinAction, pasteText?: string) => void;
  onDismiss?: () => void;
}

export interface StandaloneContextMenuControllerProps {
  /** Enable local menu rendering in standalone / pre-handshake mode (disabled in `apps/system` where `<SystemContextMenuHost />` owns desktop rendering). */
  enabled: boolean;
}

export function StandaloneContextMenuController({
  enabled,
}: StandaloneContextMenuControllerProps) {
  const [menu, setMenu] = React.useState<ActiveStandaloneMenu | null>(null);
  const menuRef = React.useRef<ActiveStandaloneMenu | null>(null);
  menuRef.current = menu;

  React.useEffect(() => {
    if (typeof window === 'undefined') return;

    const onStandaloneEvent = (rawEvent: Event) => {
      if (!enabled) return;
      const detail = (rawEvent as CustomEvent<StandaloneContextMenuEventDetail>).detail;
      if (!detail) return;
      const built = buildUniversalContextMenuEntries(
        detail.items,
        detail.targetContext,
        detail.includeSystemItems
      );
      if (built.length === 0) return;
      const nextMenu: ActiveStandaloneMenu = {
        anchor: { x: detail.clientX, y: detail.clientY },
        items: built,
        targetContext: detail.targetContext,
        onSelectCustom: (id) => detail.onSelectItem(id),
        onBuiltin: (action, pasteText) => detail.onBuiltinAction(action, pasteText),
        onDismiss: () => detail.onDismiss(),
      };
      menuRef.current = nextMenu;
      setMenu(nextMenu);
    };

    const onWindowContextMenu = (event: MouseEvent) => {
      if (event.defaultPrevented) return;
      event.preventDefault();
      if (!enabled) return;

      if (event.target === document.documentElement) {
        if (menuRef.current) {
          const prev = menuRef.current;
          menuRef.current = null;
          prev.onDismiss?.();
        }
        setMenu(null);
        return;
      }

      const snapshot = captureLocalContextDomSnapshot(event.target);
      const entries = buildUniversalContextMenuEntries([], snapshot.targetContext, true);
      if (entries.length === 0) {
        if (menuRef.current) {
          const prev = menuRef.current;
          menuRef.current = null;
          prev.onDismiss?.();
          setMenu(null);
        }
        return;
      }

      const nextMenu: ActiveStandaloneMenu = {
        anchor: { x: event.clientX, y: event.clientY },
        items: entries,
        targetContext: snapshot.targetContext,
        onBuiltin: (action, pasteText) =>
          executeLocalContextBuiltinAction(snapshot, action, pasteText),
      };
      menuRef.current = nextMenu;
      setMenu(nextMenu);
    };

    window.addEventListener(SWHI_STANDALONE_CONTEXT_MENU_EVENT, onStandaloneEvent);
    window.addEventListener('contextmenu', onWindowContextMenu, false);
    return () => {
      window.removeEventListener(SWHI_STANDALONE_CONTEXT_MENU_EVENT, onStandaloneEvent);
      window.removeEventListener('contextmenu', onWindowContextMenu, false);
    };
  }, [enabled]);

  const handleSelectItem = React.useCallback((itemId: string) => {
    // Synchronously clear menuRef BEFORE Radix invokes onOpenChange(false) in the same click stack!
    const active = menuRef.current;
    menuRef.current = null;
    setMenu(null);
    if (!active) return;

    const selectedText = active.targetContext?.selectedText ?? '';
    const linkHref = active.targetContext?.linkHref;

    if (itemId === BUILTIN_CONTEXT_MENU_IDS.CUT) {
      if (selectedText) void copyTextToClipboard(selectedText);
      active.onBuiltin('cut');
      return;
    }
    if (itemId === BUILTIN_CONTEXT_MENU_IDS.COPY) {
      if (selectedText) void copyTextToClipboard(selectedText);
      active.onBuiltin('copy');
      return;
    }
    if (itemId === BUILTIN_CONTEXT_MENU_IDS.SELECT_ALL) {
      active.onBuiltin('select-all');
      return;
    }
    if (itemId === BUILTIN_CONTEXT_MENU_IDS.PASTE) {
      if (typeof navigator !== 'undefined' && typeof navigator.clipboard?.readText === 'function') {
        void navigator.clipboard
          .readText()
          .then((text) => {
            if (text) active.onBuiltin('paste', text);
            else active.onBuiltin('focus-target');
          })
          .catch(() => {
            active.onBuiltin('focus-target');
            notify.info('浏览器限制右键读取剪贴板，请按 Ctrl/Cmd+V 粘贴');
          });
      } else {
        active.onBuiltin('focus-target');
        notify.info('当前环境不支持右键读取剪贴板，请按 Ctrl/Cmd+V 粘贴');
      }
      return;
    }
    if (itemId === BUILTIN_CONTEXT_MENU_IDS.OPEN_LINK && linkHref) {
      window.open(linkHref, '_blank', 'noopener,noreferrer');
      active.onDismiss?.();
      return;
    }
    if (itemId === BUILTIN_CONTEXT_MENU_IDS.COPY_LINK && linkHref) {
      const clean = linkHref.toLowerCase().startsWith('mailto:')
        ? linkHref.slice('mailto:'.length)
        : linkHref;
      void copyTextToClipboard(clean);
      active.onDismiss?.();
      return;
    }

    active.onSelectCustom?.(itemId);
  }, []);

  if (!enabled) return null;

  return (
    <SystemContextMenuSurface
      open={menu !== null}
      anchor={menu?.anchor ?? null}
      items={menu?.items ?? []}
      onSelectItem={handleSelectItem}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && menuRef.current) {
          const prev = menuRef.current;
          menuRef.current = null;
          prev.onDismiss?.();
          setMenu(null);
        }
      }}
    />
  );
}
