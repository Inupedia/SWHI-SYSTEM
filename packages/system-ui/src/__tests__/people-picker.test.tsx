// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ResolvedBusinessResource } from '@swhi/system-contracts';
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  PeoplePicker,
  SystemUIProvider,
} from '../index';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}
if (typeof window.matchMedia !== 'function') {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
}

const ALICE: ResolvedBusinessResource = {
  ref: { v: 1, type: 'user', id: 'u-alice', provider: 'system.platform', label: '林知夏' },
  title: '林知夏',
  subtitle: '水工结构设计二室 · @linzhixia',
  status: 'available',
  actions: [],
};

const BOB: ResolvedBusinessResource = {
  ref: { v: 1, type: 'user', id: 'u-bob', provider: 'system.platform', label: '周远' },
  title: '周远',
  subtitle: '地质专业 · @zhouyuan',
  status: 'available',
  actions: [],
};

let container: HTMLDivElement;
let root: Root | null = null;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
});

afterEach(() => {
  if (root) {
    act(() => {
      root?.unmount();
    });
    root = null;
  }
  container.remove();
});

describe('PeoplePicker & Combobox primitives', () => {
  it('shows loading skeleton immediately, surfaces error with retry, and displays partial degradation notice', async () => {
    let resolveSecond: ((val: { items: ResolvedBusinessResource[]; partial: boolean }) => void) | null =
      null;
    const onSearch = vi
      .fn()
      .mockRejectedValueOnce(new Error('目录服务超时'))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecond = resolve;
          })
      );

    root = createRoot(container);
    await act(async () => {
      root!.render(
        <SystemUIProvider>
          <PeoplePicker active onSearch={onSearch} selected={[]} onSelectedChange={() => {}} />
        </SystemUIProvider>
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(container.querySelector('[data-slot="people-picker-error"]')).toBeTruthy();
    expect(container.textContent).toContain('目录服务超时');

    const retryBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('重试')
    )!;
    act(() => {
      retryBtn.click();
    });
    expect(container.querySelector('[data-slot="people-picker-loading"]')).toBeTruthy();

    await act(async () => {
      resolveSecond?.({ items: [ALICE, BOB], partial: true });
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(container.textContent).toContain('部分目录服务暂不可用');
    expect(container.textContent).toContain('林知夏');
    expect(container.textContent).toContain('周远');
  });

  it('supports multi-selection chips, Backspace removal, and excludeIds filtering', async () => {
    const onSearch = vi.fn(async () => ({ items: [ALICE, BOB], total: 2 }));

    function Harness() {
      const [selected, setSelected] = React.useState<ResolvedBusinessResource[]>([]);
      return (
        <SystemUIProvider>
          <PeoplePicker
            active
            onSearch={onSearch}
            selected={selected}
            onSelectedChange={setSelected}
            excludeIds={['u-bob']}
          />
        </SystemUIProvider>
      );
    }

    root = createRoot(container);
    await act(async () => {
      root!.render(<Harness />);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(container.textContent).toContain('林知夏');
    expect(container.textContent).not.toContain('周远');

    const option = container.querySelector<HTMLButtonElement>('[role="option"]')!;
    act(() => {
      option.click();
    });
    expect(container.querySelectorAll('[data-slot="people-picker-chip"]')).toHaveLength(1);

    const input = container.querySelector<HTMLInputElement>('input[type="search"]')!;
    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true }));
    });
    expect(container.querySelectorAll('[data-slot="people-picker-chip"]')).toHaveLength(0);
  });

  it('renders Base UI Combobox input and popup items cleanly', () => {
    root = createRoot(container);
    act(() => {
      root!.render(
        <SystemUIProvider>
          <Combobox items={['东江枢纽', '青溪水库']} defaultOpen>
            <ComboboxInput placeholder="选择项目" showClear />
            <ComboboxContent>
              <ComboboxEmpty>暂无项目</ComboboxEmpty>
              <ComboboxList>
                {(item: string) => (
                  <ComboboxItem key={item} value={item}>
                    {item}
                  </ComboboxItem>
                )}
              </ComboboxList>
            </ComboboxContent>
          </Combobox>
        </SystemUIProvider>
      );
    });

    expect(container.querySelector('[data-slot="combobox-input"]')).toBeTruthy();
    expect(document.body.textContent).toContain('东江枢纽');
    expect(document.body.textContent).toContain('青溪水库');
  });
});
