// @vitest-environment jsdom
import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AnimatedList, AnimatedListItem, SystemUIProvider } from '../index';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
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

describe('AnimatedList & AnimatedListItem', () => {
  it('renders items inside LazyMotion/SystemUIProvider and supports live append + reorder', () => {
    root = createRoot(container);
    act(() => {
      root!.render(
        <SystemUIProvider>
          <AnimatedList data-testid="list">
            <AnimatedListItem key="a" layout="position" origin="top-center">
              <span>会话 A</span>
            </AnimatedListItem>
            <AnimatedListItem key="b" layout="position" origin="top-center">
              <span>会话 B</span>
            </AnimatedListItem>
          </AnimatedList>
        </SystemUIProvider>
      );
    });

    const items = container.querySelectorAll('[data-slot="animated-list-item"]');
    expect(items).toHaveLength(2);
    expect(container.textContent).toContain('会话 A');
    expect(container.textContent).toContain('会话 B');

    act(() => {
      root!.render(
        <SystemUIProvider>
          <AnimatedList data-testid="list">
            <AnimatedListItem key="c" origin="bottom-end">
              <span>新消息 C</span>
            </AnimatedListItem>
            <AnimatedListItem key="b" layout="position" origin="top-center">
              <span>会话 B</span>
            </AnimatedListItem>
            <AnimatedListItem key="a" layout="position" origin="top-center">
              <span>会话 A</span>
            </AnimatedListItem>
          </AnimatedList>
        </SystemUIProvider>
      );
    });

    expect(container.querySelectorAll('[data-slot="animated-list-item"]')).toHaveLength(3);
    expect(container.textContent).toContain('新消息 C');
  });
});
