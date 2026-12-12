import { describe, expect, it, vi } from 'vitest';
import { messageOf, notify } from '../lib/feedback';
import { containTabKey } from '../lib/focus-trap';

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
    dismiss: vi.fn(),
    promise: vi.fn((promiseOrFn: Promise<unknown> | (() => Promise<unknown>)) => {
      const p = typeof promiseOrFn === 'function' ? promiseOrFn() : promiseOrFn;
      return { unwrap: () => p };
    }),
  },
}));

describe('feedback helpers', () => {
  it('unwraps notify.promise resolution and preserves rejection errors', async () => {
    const resolved = await notify.promise(Promise.resolve({ ok: true }), {
      loading: '保存中',
      success: '已保存',
      error: '保存失败',
    });
    expect(resolved).toEqual({ ok: true });

    const boom = new Error('网络超时');
    await expect(
      notify.promise(Promise.reject(boom), {
        loading: '保存中',
        success: '已保存',
        error: '保存失败',
      })
    ).rejects.toThrow('网络超时');
  });

  it('extracts readable error messages and falls back on blank errors', () => {
    expect(messageOf(new Error('权限不足'))).toBe('权限不足');
    expect(messageOf('自定义提示')).toBe('自定义提示');
    expect(messageOf(new Error('   '), '默认提示')).toBe('默认提示');
    expect(messageOf(null, '默认提示')).toBe('默认提示');
  });
});

describe('containTabKey focus trap', () => {
  it('filters hidden/disabled/inert elements and wraps Shift+Tab from container to last focusable', () => {
    class FakeHTMLElement {
      focus = vi.fn();
      private options: {
        disabled?: boolean;
        hidden?: boolean;
        inert?: boolean;
        hiddenAncestor?: boolean;
        zeroSize?: boolean;
      };
      constructor(options: FakeHTMLElement['options'] = {}) {
        this.options = options;
      }
      hasAttribute(name: string) {
        return (
          (name === 'disabled' && Boolean(this.options.disabled)) ||
          (name === 'hidden' && Boolean(this.options.hidden))
        );
      }
      getAttribute() {
        return null;
      }
      closest(selector: string) {
        if (this.options.inert && selector.includes('inert')) return {};
        if (this.options.hiddenAncestor && selector.includes('[hidden]')) return {};
        return null;
      }
      getClientRects() {
        return this.options.zeroSize ? [] : [{}];
      }
    }

    const first = new FakeHTMLElement();
    const hidden = new FakeHTMLElement({ hidden: true });
    const disabled = new FakeHTMLElement({ disabled: true });
    const inert = new FakeHTMLElement({ inert: true });
    const last = new FakeHTMLElement();

    const container = Object.assign(new FakeHTMLElement(), {
      contains: () => true,
      querySelectorAll: () => [first, hidden, disabled, inert, last],
    }) as unknown as HTMLElement;

    const prevDoc = globalThis.document;
    const prevHtmlEl = globalThis.HTMLElement;
    Object.defineProperty(globalThis, 'HTMLElement', {
      configurable: true,
      value: FakeHTMLElement,
    });
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: { activeElement: container },
    });

    try {
      const preventDefault = vi.fn();
      containTabKey(
        { key: 'Tab', shiftKey: true, preventDefault } as unknown as KeyboardEvent,
        container
      );
      expect(preventDefault).toHaveBeenCalledOnce();
      expect(last.focus).toHaveBeenCalledOnce();
      expect(first.focus).not.toHaveBeenCalled();

      // Forward Tab from last wraps back to first
      Object.defineProperty(globalThis, 'document', {
        configurable: true,
        value: { activeElement: last },
      });
      const preventDefault2 = vi.fn();
      containTabKey(
        { key: 'Tab', shiftKey: false, preventDefault: preventDefault2 } as unknown as KeyboardEvent,
        container
      );
      expect(preventDefault2).toHaveBeenCalledOnce();
      expect(first.focus).toHaveBeenCalledOnce();
    } finally {
      Object.defineProperty(globalThis, 'document', {
        configurable: true,
        value: prevDoc,
      });
      Object.defineProperty(globalThis, 'HTMLElement', {
        configurable: true,
        value: prevHtmlEl,
      });
    }
  });
});
