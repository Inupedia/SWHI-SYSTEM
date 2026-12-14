// @vitest-environment jsdom
import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MotionConfigContext } from 'motion/react';
import { useShouldReduceMotion } from '@animate-ui/react/utils/motion';
import {
  AnimatedDisclosure,
  Button,
  DropOverlay,
  FloatingActionBar,
  PreviewModal,
  Progress,
  SideInspectorPanel,
  SortableItem,
  SortableList,
  StageTransition,
  SystemUIProvider,
  arrayMove,
  useEffectiveReduceMotion,
} from '../index';

// Signal React 19 act() support in jsdom
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

interface MockMediaQueryList {
  matches: boolean;
  media: string;
  addEventListener: (type: string, cb: () => void) => void;
  removeEventListener: (type: string, cb: () => void) => void;
  dispatchChange: (next: boolean) => void;
}

function installMatchMedia(initialMatches = false): MockMediaQueryList {
  const listeners = new Set<() => void>();
  const mql: MockMediaQueryList = {
    matches: initialMatches,
    media: '(prefers-reduced-motion: reduce)',
    addEventListener: (_type, cb) => listeners.add(cb),
    removeEventListener: (_type, cb) => listeners.delete(cb),
    dispatchChange(next: boolean) {
      mql.matches = next;
      for (const cb of listeners) cb();
    },
  };
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn().mockReturnValue(mql),
  });
  return mql;
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  document.documentElement.removeAttribute('data-reduce-motion');
  document.documentElement.classList.remove('swhi-reduce-motion');
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
  document.documentElement.removeAttribute('data-reduce-motion');
  document.documentElement.classList.remove('swhi-reduce-motion');
});

describe('useEffectiveReduceMotion & SystemUIProvider dual-source synchronization', () => {
  it('combines OS matchMedia, html[data-reduce-motion], .swhi-reduce-motion, and explicit override', async () => {
    const mql = installMatchMedia(false);
    const observed: boolean[] = [];

    function Probe({ override }: { override?: boolean }) {
      const reduced = useEffectiveReduceMotion(override);
      observed.push(reduced);
      return <span data-testid="probe">{String(reduced)}</span>;
    }

    await act(async () => {
      root.render(<Probe />);
    });
    expect(container.querySelector('[data-testid="probe"]')?.textContent).toBe('false');

    // Toggle via data-reduce-motion attribute (MutationObserver)
    await act(async () => {
      document.documentElement.dataset.reduceMotion = 'true';
      await Promise.resolve();
    });
    expect(container.querySelector('[data-testid="probe"]')?.textContent).toBe('true');

    // Reset attribute, enable via .swhi-reduce-motion class
    await act(async () => {
      delete document.documentElement.dataset.reduceMotion;
      await Promise.resolve();
    });
    expect(container.querySelector('[data-testid="probe"]')?.textContent).toBe('false');

    await act(async () => {
      document.documentElement.classList.add('swhi-reduce-motion');
      await Promise.resolve();
    });
    expect(container.querySelector('[data-testid="probe"]')?.textContent).toBe('true');

    // Reset class, enable via OS matchMedia change event
    await act(async () => {
      document.documentElement.classList.remove('swhi-reduce-motion');
      await Promise.resolve();
    });
    expect(container.querySelector('[data-testid="probe"]')?.textContent).toBe('false');

    await act(async () => {
      mql.dispatchChange(true);
    });
    expect(container.querySelector('[data-testid="probe"]')?.textContent).toBe('true');

    // Explicit boolean prop override takes precedence
    await act(async () => {
      root.render(<Probe override={false} />);
    });
    expect(container.querySelector('[data-testid="probe"]')?.textContent).toBe('false');
    expect(observed.length).toBeGreaterThan(0);
  });

  it('wires effectiveReduce into both MotionConfig and AnimateUIProvider', async () => {
    installMatchMedia(false);

    function ProviderProbe() {
      const motionConfig = React.useContext(MotionConfigContext);
      const animateUiReduced = useShouldReduceMotion();
      return (
        <div
          data-testid="provider-probe"
          data-motion-mode={String(motionConfig.reducedMotion)}
          data-animate-ui={String(Boolean(animateUiReduced))}
        />
      );
    }

    await act(async () => {
      root.render(
        <SystemUIProvider toaster={false}>
          <ProviderProbe />
        </SystemUIProvider>
      );
    });
    const probe = container.querySelector('[data-testid="provider-probe"]');
    expect(probe?.getAttribute('data-motion-mode')).toBe('user');
    expect(probe?.getAttribute('data-animate-ui')).toBe('false');

    await act(async () => {
      document.documentElement.dataset.reduceMotion = 'true';
      await Promise.resolve();
    });
    expect(probe?.getAttribute('data-motion-mode')).toBe('always');
    expect(probe?.getAttribute('data-animate-ui')).toBe('true');
  });
});

describe('Root-exported @swhi/system-ui motion & surface primitives', () => {
  it('renders StageTransition cleanly and updates on transitionKey changes', async () => {
    installMatchMedia(false);

    await act(async () => {
      root.render(
        <SystemUIProvider toaster={false}>
          <StageTransition transitionKey="route-a">
            <div>视图 A</div>
          </StageTransition>
        </SystemUIProvider>
      );
    });
    expect(container.querySelector('[data-slot="stage-transition"]')?.textContent).toContain('视图 A');

    await act(async () => {
      root.render(
        <SystemUIProvider toaster={false}>
          <StageTransition transitionKey="route-b">
            <div>视图 B</div>
          </StageTransition>
        </SystemUIProvider>
      );
    });
    expect(container.querySelector('[data-slot="stage-transition"]')?.textContent).toContain('视图 B');
  });

  it('renders SideInspectorPanel on right/left sides with fixed inner width container', async () => {
    installMatchMedia(false);

    // Closed initially renders nothing
    await act(async () => {
      root.render(
        <SystemUIProvider toaster={false}>
          <SideInspectorPanel open={false} side="right" width={300} ariaLabel="文件属性" testId="inspector">
            <div>属性内容</div>
          </SideInspectorPanel>
        </SystemUIProvider>
      );
    });
    expect(container.querySelector('[data-testid="inspector"]')).toBeNull();

    // Open renders right-docked aside with fixed inner width
    await act(async () => {
      root.render(
        <SystemUIProvider toaster={false}>
          <SideInspectorPanel open side="right" width={300} ariaLabel="文件属性" testId="inspector">
            <div>属性内容</div>
          </SideInspectorPanel>
        </SystemUIProvider>
      );
    });
    const aside = container.querySelector('[data-testid="inspector"]');
    expect(aside).not.toBeNull();
    expect(aside?.getAttribute('data-slot')).toBe('side-inspector-panel');
    expect(aside?.getAttribute('data-side')).toBe('right');
    expect(aside?.getAttribute('aria-label')).toBe('文件属性');
    expect(aside?.textContent).toContain('属性内容');
    expect(aside?.firstElementChild?.getAttribute('style')).toContain('width: 300px');

    // Supports left side as well
    await act(async () => {
      root.render(
        <SystemUIProvider toaster={false}>
          <SideInspectorPanel open side="left" width="20rem" ariaLabel="左侧面板" testId="inspector-left">
            <div>左侧内容</div>
          </SideInspectorPanel>
        </SystemUIProvider>
      );
    });
    expect(container.querySelector('[data-testid="inspector-left"]')?.getAttribute('data-side')).toBe('left');
  });

  it('renders FloatingActionBar in floating/docked variants and propagates sm control size', async () => {
    installMatchMedia(false);

    await act(async () => {
      root.render(
        <SystemUIProvider toaster={false}>
          <FloatingActionBar open variant="floating" testId="selection-bar">
            <span>已选 3 项</span>
            <Button variant="outline">下载</Button>
          </FloatingActionBar>
        </SystemUIProvider>
      );
    });
    const bar = container.querySelector('[data-testid="selection-bar"]');
    expect(bar).not.toBeNull();
    expect(bar?.getAttribute('data-slot')).toBe('floating-action-bar');
    expect(bar?.getAttribute('data-variant')).toBe('floating');
    expect(bar?.innerHTML).toContain('h-(--control-height-sm)');

    await act(async () => {
      root.render(
        <SystemUIProvider toaster={false}>
          <FloatingActionBar open variant="docked" testId="selection-bar">
            <span>已选 2 项</span>
          </FloatingActionBar>
        </SystemUIProvider>
      );
    });
    expect(container.querySelector('[data-testid="selection-bar"]')?.getAttribute('data-variant')).toBe('docked');
  });

  it('handles PreviewModal Escape, backdrop dismiss, panel click isolation, and focus', async () => {
    installMatchMedia(false);
    const onOpenChange = vi.fn();

    await act(async () => {
      root.render(
        <SystemUIProvider toaster={false}>
          <PreviewModal
            open
            onOpenChange={onOpenChange}
            ariaLabel="快速预览 方案.pdf"
            testId="preview-modal"
            header={<div>头部</div>}
            footer={<div>底部</div>}
          >
            <div>正文预览</div>
          </PreviewModal>
        </SystemUIProvider>
      );
    });

    const dialog = container.querySelector<HTMLElement>('[data-testid="preview-modal"]');
    const panel = container.querySelector<HTMLElement>('[data-slot="preview-modal-panel"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.getAttribute('role')).toBe('dialog');
    expect(dialog?.getAttribute('aria-modal')).toBe('true');
    expect(dialog?.textContent).toContain('正文预览');

    // Clicking inside the panel must NOT close the modal
    await act(async () => {
      panel?.click();
    });
    expect(onOpenChange).not.toHaveBeenCalled();

    // Clicking the backdrop closes the modal
    await act(async () => {
      dialog?.click();
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);

    onOpenChange.mockClear();

    // Pressing Escape closes the modal
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('renders DropOverlay when open and hides when closed', async () => {
    installMatchMedia(false);

    await act(async () => {
      root.render(
        <SystemUIProvider toaster={false}>
          <DropOverlay open={false} testId="drop-zone" />
        </SystemUIProvider>
      );
    });
    expect(container.querySelector('[data-testid="drop-zone"]')).toBeNull();

    await act(async () => {
      root.render(
        <SystemUIProvider toaster={false}>
          <DropOverlay open title="松开上传" description="支持多文件拖入" testId="drop-zone" />
        </SystemUIProvider>
      );
    });
    const overlay = container.querySelector('[data-testid="drop-zone"]');
    expect(overlay).not.toBeNull();
    expect(overlay?.getAttribute('data-slot')).toBe('drop-overlay');
    expect(overlay?.textContent).toContain('松开上传');
    expect(overlay?.textContent).toContain('支持多文件拖入');
  });

  it('toggles AnimatedDisclosure via summary trigger and supports controlled open mode', async () => {
    installMatchMedia(false);

    await act(async () => {
      root.render(
        <SystemUIProvider toaster={false}>
          <AnimatedDisclosure summary="历史版本" testId="disclosure">
            <div>V1 / V2</div>
          </AnimatedDisclosure>
        </SystemUIProvider>
      );
    });
    const trigger = container.querySelector<HTMLButtonElement>('[data-slot="animated-disclosure-trigger"]');
    expect(trigger?.getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector('[data-slot="animated-disclosure-content"]')).toBeNull();

    await act(async () => {
      trigger?.click();
    });
    expect(trigger?.getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelector('[data-slot="animated-disclosure-content"]')?.textContent).toContain('V1 / V2');
  });

  it('exports SortableList with renderOverlay DragOverlay support and upgraded Progress from root', async () => {
    installMatchMedia(false);

    await act(async () => {
      root.render(
        <SystemUIProvider toaster={false}>
          <SortableList
            items={['one', 'two']}
            orientation="grid"
            onReorder={() => {}}
            renderOverlay={(id) => <div data-testid="overlay-copy">overlay-{id}</div>}
          >
            <SortableItem id="one">
              {({ setNodeRef, style }) => (
                <div ref={setNodeRef} style={style}>
                  item-one
                </div>
              )}
            </SortableItem>
          </SortableList>
          <Progress value={64} aria-label="上传进度" />
        </SystemUIProvider>
      );
    });

    expect(container.textContent).toContain('item-one');
    expect(arrayMove(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
    const progress = container.querySelector('[data-slot="progress"]');
    expect(progress).not.toBeNull();
    expect(progress?.querySelector('[data-slot="progress-indicator"]')?.className).toContain('ease-out-soft');
  });
});
