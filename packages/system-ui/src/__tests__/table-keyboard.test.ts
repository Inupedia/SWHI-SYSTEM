import { describe, expect, it } from 'vitest';
import type { KeyboardEvent } from 'react';
import { onTableViewportKeyDown } from '../patterns/workspace';

function viewport(metrics: { scrollWidth?: number; clientWidth?: number; scrollHeight?: number; clientHeight?: number }) {
  return {
    scrollWidth: metrics.scrollWidth ?? 800,
    clientWidth: metrics.clientWidth ?? 400,
    scrollHeight: metrics.scrollHeight ?? 900,
    clientHeight: metrics.clientHeight ?? 300,
    scrollTop: 120,
    scrollBy(offset: { left?: number }) {
      this.scrollLeft = offset.left ?? 0;
    },
    scrollLeft: 0,
  };
}

function press(
  key: string,
  target: ReturnType<typeof viewport>,
  modifiers: { altKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; target?: unknown } = {},
) {
  let prevented = false;
  const event = {
    key,
    altKey: modifiers.altKey ?? false,
    ctrlKey: modifiers.ctrlKey ?? false,
    metaKey: modifiers.metaKey ?? false,
    target: modifiers.target ?? target,
    currentTarget: target,
    preventDefault() {
      prevented = true;
    },
  };
  onTableViewportKeyDown(event as unknown as KeyboardEvent<HTMLElement>);
  return { prevented, target };
}

describe('onTableViewportKeyDown', () => {
  it('scrolls horizontally when the region itself is focused and the content overflows', () => {
    const right = press('ArrowRight', viewport({}));
    const left = press('ArrowLeft', viewport({}));
    expect(right.prevented).toBe(true);
    expect(right.target.scrollLeft).toBe(180);
    expect(left.prevented).toBe(true);
    expect(left.target.scrollLeft).toBe(-180);
  });

  it('moves to the ends and by one page vertically', () => {
    const home = press('Home', viewport({}));
    const end = press('End', viewport({}));
    const down = press('PageDown', viewport({ clientHeight: 300 }));
    const up = press('PageUp', viewport({ clientHeight: 300 }));
    expect(home.target.scrollTop).toBe(0);
    expect(end.target.scrollTop).toBe(900);
    expect(down.target.scrollTop).toBe(420);
    expect(up.target.scrollTop).toBe(-180);
    expect(home.prevented && end.prevented && down.prevented && up.prevented).toBe(true);
  });

  it('leaves the key alone when content fits, focus is inside a control, or a shortcut modifier is held', () => {
    const fitted = press('ArrowRight', viewport({ scrollWidth: 400, clientWidth: 400 }));
    const child = press('Home', viewport({}), { target: {} });
    const shortcut = press('PageDown', viewport({}), { metaKey: true });
    expect(fitted.prevented).toBe(false);
    expect(fitted.target.scrollLeft).toBe(0);
    expect(child.prevented).toBe(false);
    expect(child.target.scrollTop).toBe(120);
    expect(shortcut.prevented).toBe(false);
    expect(shortcut.target.scrollTop).toBe(120);
  });
});
