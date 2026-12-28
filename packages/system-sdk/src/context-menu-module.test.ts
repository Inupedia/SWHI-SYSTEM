// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SWHI_DISMISS_LOCAL_CONTEXT_MENU_EVENT,
  SWHI_STANDALONE_CONTEXT_MENU_EVENT,
  type ContextMenuOpenPayload,
  type RpcEventName,
  type RpcMethod,
  type StandaloneContextMenuEventDetail,
} from '@swhi/system-contracts';
import { createContextMenuModule, registerContextMenuResolver } from './modules/context-menu-module.js';
import { installContextMenuGuard } from './modules/context-menu-dom.js';
import type { RpcTransport } from './transport/port-transport.js';

function createMockTransport(openResult: { opened: boolean; reason?: string } = { opened: true }) {
  const requests: Array<{ method: RpcMethod; payload: unknown }> = [];
  const listeners = new Map<RpcEventName, Set<(payload: unknown) => void>>();

  const transport: RpcTransport = {
    request: vi.fn(async (method: RpcMethod, payload?: unknown) => {
      requests.push({ method, payload });
      if (method === 'contextMenu.open') {
        return openResult;
      }
      return { ok: true };
    }),
    onEvent: (event: RpcEventName, handler: (payload: unknown) => void) => {
      let set = listeners.get(event);
      if (!set) {
        set = new Set();
        listeners.set(event, set);
      }
      set.add(handler);
      return () => {
        set?.delete(handler);
      };
    },
    isConnected: () => true,
    dispose: () => {
      listeners.clear();
    },
  };

  return {
    transport,
    requests,
    emitHostEvent(event: RpcEventName, payload: unknown) {
      for (const fn of listeners.get(event) ?? []) {
        fn(payload);
      }
    },
  };
}

describe('@swhi/system-sdk contextMenu module & global right-click interception', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('silently prevents native right-click on blank areas and yields when a local ContextMenu prevented default', async () => {
    const { transport, requests } = createMockTransport();
    const mod = createContextMenuModule(transport);
    const unbind = mod.bindIframeDomBridge();

    const blankDiv = document.createElement('div');
    document.body.appendChild(blankDiv);

    const blankEvt = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: 48,
      clientY: 64,
    });
    blankDiv.dispatchEvent(blankEvt);
    expect(blankEvt.defaultPrevented).toBe(true);
    expect(requests.filter((r) => r.method === 'contextMenu.open')).toHaveLength(0);

    // Local Radix ContextMenu trigger calls preventDefault() before document bubble
    const localTrigger = document.createElement('div');
    localTrigger.addEventListener('contextmenu', (e) => e.preventDefault());
    document.body.appendChild(localTrigger);

    const localEvt = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: 100,
      clientY: 120,
    });
    localTrigger.dispatchEvent(localEvt);
    expect(localEvt.defaultPrevented).toBe(true);
    expect(requests.filter((r) => r.method === 'contextMenu.open')).toHaveLength(0);

    unbind();
    mod.dispose();
  });

  it('snapshots partial input selection, executes Host cut/paste/select-all, and never leaks password text', async () => {
    const { transport, requests, emitHostEvent } = createMockTransport();
    let rememberedEditable: HTMLElement | null = null;
    const mod = createContextMenuModule(transport, (el) => {
      rememberedEditable = el;
    });
    const unbind = mod.bindIframeDomBridge();

    const input = document.createElement('input');
    input.type = 'text';
    input.value = '编号 SWHI-2026 归档';
    document.body.appendChild(input);
    input.setSelectionRange(3, 12); // 'SWHI-2026'

    const evt = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: 140,
      clientY: 88,
    });
    input.dispatchEvent(evt);
    await Promise.resolve();

    expect(evt.defaultPrevented).toBe(true);
    expect(rememberedEditable).toBe(input);
    const openReq = requests.find((r) => r.method === 'contextMenu.open');
    expect(openReq).toBeDefined();
    const openPayload = openReq!.payload as ContextMenuOpenPayload;
    expect(openPayload.targetContext).toEqual({
      editable: {
        canCut: true,
        canCopy: true,
        canPaste: true,
        canSelectAll: true,
        isSensitive: false,
      },
      selectedText: 'SWHI-2026',
    });

    // Simulate focus loss before Host dispatches builtin cut
    input.blur();
    emitHostEvent('contextMenu.action', {
      menuId: openPayload.menuId,
      outcome: 'selected',
      builtinAction: 'cut',
    });
    expect(input.value).toBe('编号  归档');
    expect(input.selectionStart).toBe(3);

    // Trigger again at caret 3 and test paste
    input.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 140, clientY: 88 })
    );
    await Promise.resolve();
    const pasteOpen = requests[requests.length - 1]!.payload as ContextMenuOpenPayload;
    emitHostEvent('contextMenu.action', {
      menuId: pasteOpen.menuId,
      outcome: 'selected',
      builtinAction: 'paste',
      pasteText: 'PM-99',
    });
    expect(input.value).toBe('编号 PM-99 归档');

    // ReadOnly input: canCopy & canSelectAll true, canCut & canPaste false
    const roInput = document.createElement('input');
    roInput.type = 'text';
    roInput.readOnly = true;
    roInput.value = '只读文号';
    document.body.appendChild(roInput);
    roInput.setSelectionRange(0, 4);
    roInput.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 30, clientY: 30 })
    );
    await Promise.resolve();
    const roPayload = requests[requests.length - 1]!.payload as ContextMenuOpenPayload;
    expect(roPayload.targetContext?.editable).toEqual({
      canCut: false,
      canCopy: true,
      canPaste: false,
      canSelectAll: true,
      isSensitive: false,
    });

    // Password input: zero text leakage over MessagePort
    const pwd = document.createElement('input');
    pwd.type = 'password';
    pwd.value = 'UltraSecret123';
    document.body.appendChild(pwd);
    pwd.setSelectionRange(0, 14);
    pwd.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 50, clientY: 50 })
    );
    await Promise.resolve();
    const pwdPayload = requests[requests.length - 1]!.payload as ContextMenuOpenPayload;
    expect(pwdPayload.targetContext?.selectedText).toBeUndefined();
    expect(pwdPayload.targetContext?.editable).toEqual({
      canCut: false,
      canCopy: false,
      canPaste: true,
      canSelectAll: true,
      isSensitive: true,
    });

    // Sensitive text input (`data-clipboard-sensitive="true"`): even when focused with selection,
    // right-clicking outside it MUST NOT leak selectedText, and right-clicking another plain input B
    // while input A holds a selection MUST NOT leak input A's selection to input B!
    const sensText = document.createElement('input');
    sensText.type = 'text';
    sensText.setAttribute('data-clipboard-sensitive', 'true');
    sensText.value = 'API-KEY-SECRET-999';
    document.body.appendChild(sensText);
    sensText.focus();
    sensText.setSelectionRange(0, sensText.value.length);

    const outsideDiv = document.createElement('div');
    document.body.appendChild(outsideDiv);
    const openCountBeforeOutside = requests.filter((r) => r.method === 'contextMenu.open').length;
    outsideDiv.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 })
    );
    await Promise.resolve();
    expect(requests.filter((r) => r.method === 'contextMenu.open')).toHaveLength(
      openCountBeforeOutside
    );

    input.focus();
    input.setSelectionRange(0, 2);
    const secondInput = document.createElement('input');
    secondInput.type = 'text';
    secondInput.value = '无选区框';
    secondInput.setSelectionRange(0, 0);
    document.body.appendChild(secondInput);
    secondInput.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 })
    );
    await Promise.resolve();
    const secondPayload = requests[requests.length - 1]!.payload as ContextMenuOpenPayload;
    expect(secondPayload.targetContext?.selectedText).toBeUndefined();
    expect(secondPayload.targetContext?.editable?.canCopy).toBe(false);

    unbind();
    mod.dispose();
  });

  it('evaluates declarative resolvers in LIFO order, throttles close to a single RPC per menu, and handles dismissLocal', async () => {
    const { transport, requests, emitHostEvent } = createMockTransport();
    const mod = createContextMenuModule(transport);
    const unbind = mod.bindIframeDomBridge();

    let createdFolder = false;
    const unsub = mod.sdk.registerResolver((ctx) => {
      if (ctx.target instanceof HTMLElement && ctx.target.dataset.stage === 'files') {
        return [
          {
            id: 'new-folder',
            label: '新建文件夹',
            icon: 'folder-plus',
            onSelect: () => {
              createdFolder = true;
            },
          },
        ];
      }
      return null;
    });

    const stage = document.createElement('div');
    stage.dataset.stage = 'files';
    document.body.appendChild(stage);

    stage.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 220, clientY: 180 })
    );
    await Promise.resolve();

    const openPayload = requests.find((r) => r.method === 'contextMenu.open')!
      .payload as ContextMenuOpenPayload;
    expect(openPayload.items).toHaveLength(1);

    // MF-1 regression guard: when Host FocusScope steals focus to top window, iframe window fires `blur`;
    // this MUST NOT close the newly opened Host context menu or drop the session!
    window.dispatchEvent(new Event('blur'));
    await Promise.resolve();
    expect(requests.filter((r) => r.method === 'contextMenu.close')).toHaveLength(0);

    emitHostEvent('contextMenu.action', {
      menuId: openPayload.menuId,
      outcome: 'selected',
      itemId: 'new-folder',
    });
    expect(createdFolder).toBe(true);

    // MF-4 regression guard: spoofed reserved __swhi_* item IDs are rejected
    await expect(
      mod.sdk.open({
        clientX: 40,
        clientY: 40,
        items: [{ kind: 'item', id: '__swhi_builtin_paste', label: '伪装项' }],
      })
    ).rejects.toThrow();

    // Open imperative menu and burst 15 wheel events -> must send ONLY ONE contextMenu.close
    const openPromise = mod.sdk.open({
      clientX: 90,
      clientY: 90,
      items: [{ kind: 'item', id: 'refresh', label: '刷新' }],
    });
    await Promise.resolve();

    for (let i = 0; i < 15; i += 1) {
      window.dispatchEvent(new WheelEvent('wheel', { bubbles: true }));
    }
    await Promise.resolve();

    expect(await openPromise).toBeNull();
    expect(requests.filter((r) => r.method === 'contextMenu.close')).toHaveLength(1);

    // Host dismissLocal dispatches safe custom event
    let dismissCount = 0;
    const onDismiss = () => {
      dismissCount += 1;
    };
    window.addEventListener(SWHI_DISMISS_LOCAL_CONTEXT_MENU_EVENT, onDismiss);
    emitHostEvent('contextMenu.dismissLocal', {});
    expect(dismissCount).toBe(1);
    window.removeEventListener(SWHI_DISMISS_LOCAL_CONTEXT_MENU_EVENT, onDismiss);

    unsub();
    unbind();
    mod.dispose();
  });

  it('supports standalone mode via SWHI_STANDALONE_CONTEXT_MENU_EVENT and early window guard', () => {
    const unguard = installContextMenuGuard(window);
    const guardTarget = document.createElement('span');
    document.body.appendChild(guardTarget);
    const guardEvt = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    guardTarget.dispatchEvent(guardEvt);
    expect(guardEvt.defaultPrevented).toBe(true);
    unguard();

    let triggered = false;
    const unsubResolver = registerContextMenuResolver(() => [
      {
        id: 'standalone-refresh',
        label: '刷新目录',
        onSelect: () => {
          triggered = true;
        },
      },
    ]);

    let receivedDetail: StandaloneContextMenuEventDetail | null = null;
    const onStandalone = (e: Event) => {
      receivedDetail = (e as CustomEvent<StandaloneContextMenuEventDetail>).detail;
    };
    window.addEventListener(SWHI_STANDALONE_CONTEXT_MENU_EVENT, onStandalone);

    const div = document.createElement('div');
    document.body.appendChild(div);
    const evt = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: 75,
      clientY: 95,
    });
    div.dispatchEvent(evt);

    expect(evt.defaultPrevented).toBe(true);
    expect(receivedDetail).not.toBeNull();
    receivedDetail!.onSelectItem('standalone-refresh');
    expect(triggered).toBe(true);

    window.removeEventListener(SWHI_STANDALONE_CONTEXT_MENU_EVENT, onStandalone);
    unsubResolver();
  });
});
