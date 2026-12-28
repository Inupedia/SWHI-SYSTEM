// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RpcEventName, RpcMethod } from '@swhi/system-contracts';
import {
  SWHI_CLIPBOARD_WRITE_EVENT,
  serializeFilesForClipboard,
} from '@swhi/system-contracts';
import { createClipboardModule } from './modules/clipboard-module.js';
import type { RpcTransport } from './transport/port-transport.js';

function createMockTransport() {
  const requests: Array<{ method: RpcMethod; payload: unknown }> = [];
  const listeners = new Map<RpcEventName, Set<(payload: unknown) => void>>();

  const transport: RpcTransport = {
    request: vi.fn(async (method: RpcMethod, payload?: unknown) => {
      requests.push({ method, payload });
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

describe('@swhi/system-sdk clipboard module & cross-origin DOM bridge', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('captures copy events, forwards Alt+Shift+V shortcut, and skips password / sensitive fields', async () => {
    const { transport, requests } = createMockTransport();
    const mod = createClipboardModule(transport);
    const unbind = mod.bindIframeDomBridge();

    const normalInput = document.createElement('input');
    normalInput.type = 'text';
    normalInput.value = 'SWHI-2026-089';
    document.body.appendChild(normalInput);
    normalInput.focus();
    normalInput.setSelectionRange(0, normalInput.value.length);

    const copyEvt = new Event('copy', { bubbles: true, cancelable: true });
    normalInput.dispatchEvent(copyEvt);
    await Promise.resolve();

    expect(requests).toContainEqual({
      method: 'clipboard.recordCopy',
      payload: { text: 'SWHI-2026-089' },
    });

    // Password input copies must NEVER be recorded
    const pwdInput = document.createElement('input');
    pwdInput.type = 'password';
    pwdInput.value = 'TopSecretPassword#1';
    document.body.appendChild(pwdInput);
    pwdInput.focus();
    pwdInput.setSelectionRange(0, pwdInput.value.length);
    pwdInput.dispatchEvent(new Event('copy', { bubbles: true }));
    await Promise.resolve();

    expect(
      requests.some(
        (r) =>
          r.method === 'clipboard.recordCopy' &&
          (r.payload as { text?: string })?.text?.includes('TopSecretPassword')
      )
    ).toBe(false);

    // Alt+Shift+V (macOS Option+Shift+V where key is '◊' and code is 'KeyV') opens Host shelf
    const keyEvt = new KeyboardEvent('keydown', {
      bubbles: true,
      cancelable: true,
      altKey: true,
      shiftKey: true,
      code: 'KeyV',
      key: '◊',
    });
    window.dispatchEvent(keyEvt);
    expect(keyEvt.defaultPrevented).toBe(true);
    expect(requests.some((r) => r.method === 'clipboard.open')).toBe(true);

    unbind();
    mod.dispose();
  });

  it('pastes text back into the last focused controlled input and blocks raw file-ref JSON on plain inputs', () => {
    const { transport, emitHostEvent } = createMockTransport();
    const mod = createClipboardModule(transport);
    const unbind = mod.bindIframeDomBridge();

    const textarea = document.createElement('textarea');
    textarea.value = '项目编号：';
    document.body.appendChild(textarea);
    textarea.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);

    let inputFired = 0;
    textarea.addEventListener('input', () => {
      inputFired += 1;
    });

    // Simulate iframe losing focus while Host clipboard shelf is open, then receiving pasteText
    textarea.blur();
    emitHostEvent('clipboard.pasteText', {
      text: 'SWHI-HYD-01',
      kind: 'text',
    });

    expect(textarea.value).toBe('项目编号：SWHI-HYD-01');
    expect(inputFired).toBe(1);

    // File-ref JSON must NOT be dumped into a plain textarea that didn't preventDefault on paste
    const filePayload = serializeFilesForClipboard([
      {
        id: '11111111-1111-4111-8111-111111111111',
        kind: 'file',
        name: '初设报告.docx',
      },
    ])!;
    emitHostEvent('clipboard.pasteText', {
      text: filePayload,
      kind: 'file-ref',
    });
    expect(textarea.value).toBe('项目编号：SWHI-HYD-01');

    unbind();
    mod.dispose();
  });

  it('degrades gracefully when navigator.clipboard.writeText is non-configurable in test environments', async () => {
    const originalClipboard = navigator.clipboard;
    const lockedWrite = vi.fn(async () => {});
    const mockClipboard = {} as Clipboard;
    Object.defineProperty(mockClipboard, 'writeText', {
      value: lockedWrite,
      writable: false,
      configurable: false,
    });
    Object.defineProperty(navigator, 'clipboard', {
      value: mockClipboard,
      configurable: true,
    });

    try {
      const { transport, requests } = createMockTransport();
      const mod = createClipboardModule(transport);
      expect(() => mod.bindIframeDomBridge()).not.toThrow();

      await mod.sdk.writeText('通过 SDK 显式写入');
      expect(lockedWrite).toHaveBeenCalledWith('通过 SDK 显式写入');
      expect(requests).toContainEqual({
        method: 'clipboard.recordCopy',
        payload: { text: '通过 SDK 显式写入' },
      });
      mod.dispose();
    } finally {
      Object.defineProperty(navigator, 'clipboard', {
        value: originalClipboard,
        configurable: true,
      });
    }
  });

  it('captures swhi:clipboard-write on plain HTTP LAN (navigator.clipboard undefined) and guards file-ref drop on plain inputs', async () => {
    const originalClipboard = navigator.clipboard;
    Object.defineProperty(navigator, 'clipboard', {
      value: undefined,
      configurable: true,
    });

    try {
      const { transport, requests } = createMockTransport();
      const mod = createClipboardModule(transport);
      const unbind = mod.bindIframeDomBridge();

      window.dispatchEvent(
        new CustomEvent(SWHI_CLIPBOARD_WRITE_EVENT, {
          detail: { text: '智能体流式回复内容（HTTP 局域网复制）' },
        })
      );
      await Promise.resolve();

      expect(requests).toContainEqual({
        method: 'clipboard.recordCopy',
        payload: { text: '智能体流式回复内容（HTTP 局域网复制）' },
      });

      const plainInput = document.createElement('input');
      plainInput.type = 'text';
      document.body.appendChild(plainInput);
      const filePayload = serializeFilesForClipboard([
        {
          id: '11111111-1111-4111-8111-111111111111',
          kind: 'file',
          name: '施工总平面图.dwg',
        },
      ])!;
      const dropEvt = new Event('drop', { bubbles: true, cancelable: true });
      Object.defineProperty(dropEvt, 'dataTransfer', {
        value: {
          getData: (type: string) => (type === 'text/plain' ? filePayload : ''),
        },
      });
      plainInput.dispatchEvent(dropEvt);
      expect(dropEvt.defaultPrevented).toBe(true);

      unbind();
      mod.dispose();
    } finally {
      Object.defineProperty(navigator, 'clipboard', {
        value: originalClipboard,
        configurable: true,
      });
    }
  });

  it('tracks Host clipboard.dragStateChanged broadcasts and notifies clipboard.completeDrop on consumed drops', async () => {
    const { transport, requests, emitHostEvent } = createMockTransport();
    const mod = createClipboardModule(transport);
    const states: boolean[] = [];
    const unsub = mod.sdk.onDragStateChange?.((st) => states.push(st.active));

    emitHostEvent('clipboard.dragStateChanged', {
      active: true,
      kind: 'file-ref',
      previewText: '水工计算书.pdf',
      text: '{"kind":"swhi-files-clipboard:v1","files":[{"resourceId":"11111111-1111-4111-8111-111111111111","name":"水工计算书.pdf"}]}',
    });
    expect(mod.sdk.getActiveDrag?.()?.kind).toBe('file-ref');
    expect(mod.sdk.getActiveDrag?.()?.previewText).toBe('水工计算书.pdf');

    await mod.sdk.completeDrop?.();
    expect(mod.sdk.getActiveDrag?.()).toBeNull();
    expect(requests).toContainEqual({
      method: 'clipboard.completeDrop',
      payload: undefined,
    });

    emitHostEvent('clipboard.dragStateChanged', { active: false });
    expect(states).toEqual([true, false]);

    unsub?.();
    mod.dispose();
  });
});
