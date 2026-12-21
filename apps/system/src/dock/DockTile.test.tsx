// @vitest-environment jsdom
import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { TooltipProvider } from '@swhi/system-ui';
import { motionValue } from '@swhi/system-ui/motion';
import { DockTile } from './DockTile';

it('keeps magnification and displacement on the current slot after a focus reorder', async () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  const slots = [0, 1, 2].map(() => ({
    targetScale: motionValue<number>(1),
    targetShift: motionValue<number>(0),
  }));
  const render = (order: string[]) =>
    flushSync(() => root.render(
      <TooltipProvider>
        {order.map((id, index) => (
          <DockTile
            key={id}
            anchorId={id}
            label={id}
            icon="icon:settings"
            size={56}
            dockPosition="bottom"
            reduceMotion={false}
            onClick={() => {}}
            {...slots[index]!}
          />
        ))}
      </TooltipProvider>
    ));

  try {
    render(['one', 'two', 'three']);
    render(['two', 'three', 'one']);
    slots[0]!.targetShift.set(-14);
    slots[1]!.targetScale.set(1.5);
    slots[2]!.targetShift.set(14);
    await vi.waitFor(() => {
      const buttons = host.querySelectorAll('button');
      expect(buttons[0]?.parentElement?.parentElement?.style.transform).toContain('translateX(-14px)');
      expect(buttons[1]?.parentElement?.style.transform).toContain('scale(1.5)');
      expect(buttons[2]?.parentElement?.parentElement?.style.transform).toContain('translateX(14px)');
    });
  } finally {
    root.unmount();
  }
});
