// @vitest-environment jsdom
import React, { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SearchInput } from '../ui/search-input';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Harness({ onCommit }: { onCommit: (value: string) => void }) {
  const [value, setValue] = useState('');
  return (
    <SearchInput
      aria-label="搜索申请"
      value={value}
      onChange={(next) => {
        setValue(next);
        onCommit(next);
      }}
    />
  );
}

describe('SearchInput IME composition', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('does not commit intermediate pinyin letters while composing', async () => {
    const commits: string[] = [];
    await act(async () => {
      root.render(<Harness onCommit={(value) => commits.push(value)} />);
    });
    const input = container.querySelector('input');
    expect(input).toBeTruthy();

    await act(async () => {
      input!.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(input, 'kexing');
      input!.dispatchEvent(new InputEvent('input', { bubbles: true, data: 'kexing', isComposing: true }));
    });
    expect(commits).toEqual([]);
    expect(input!.value).toBe('kexing');

    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(input, '可行性');
      input!.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '可行性' }));
    });
    expect(commits).toEqual(['可行性']);
    expect(input!.value).toBe('可行性');
  });
});
