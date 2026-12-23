// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BusinessResourceRef, MessageSegment } from '@swhi/system-contracts';
import { ResourcePickerDialog, SystemUIProvider } from '@swhi/system-ui';
import { InlineResourceToken } from '../InlineResourceToken';
import { RichMessageEditor } from '../RichMessageEditor';
import {
  getResourceTokenClassName,
  resolveResourceVisualKind,
} from '../resource-token-styles';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
if (typeof Element.prototype.animate !== 'function') {
  Element.prototype.animate = (() => ({
    cancel() {},
    finish() {},
    pause() {},
    play() {},
    addEventListener() {},
    removeEventListener() {},
    finished: Promise.resolve(),
  })) as unknown as typeof Element.prototype.animate;
}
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
  vi.restoreAllMocks();
});

describe('Distinct collaboration resource tokens', () => {
  const samples: BusinessResourceRef[] = [
    { v: 1, type: 'user', id: 'u1', provider: 'system.platform', label: '林知夏' },
    { v: 1, type: 'task', id: 't1', provider: 'production', label: '校核主厂房配筋图' },
    { v: 1, type: 'project', id: 'p1', provider: 'production', label: '白鹤滩二期引水工程' },
    { v: 1, type: 'app', id: 'app.files', provider: 'system.platform', label: '文件' },
    { v: 1, type: 'file', id: 'f1', provider: 'files', label: '施工总平面.pdf' },
  ];

  it('assigns distinct visual kinds and styles per resource type', () => {
    const kinds = samples.map((res) => resolveResourceVisualKind(res, null));
    expect(kinds).toEqual(['mention-user', 'task', 'project', 'app', 'file']);

    const classes = kinds.map((kind) => getResourceTokenClassName(kind));
    expect(new Set(classes).size).toBe(samples.length);
    // Mentions keep pill shape while task/project/app/file use distinct bordered card/tag shapes
    expect(classes[0]).toContain('rounded-full');
    expect(classes[1]).toContain('emerald');
    expect(classes[2]).toContain('indigo');
    expect(classes[3]).toContain('bg-card');
    expect(classes[4]).toContain('amber');
  });

  it('renders InlineResourceToken with matching data-resource-kind attributes', () => {
    root = createRoot(container);
    act(() => {
      root!.render(
        <SystemUIProvider>
          <div>
            {samples.map((resource) => (
              <InlineResourceToken
                key={resource.id}
                resource={resource}
                currentUserId={null}
              />
            ))}
          </div>
        </SystemUIProvider>
      );
    });

    const renderedKinds = Array.from(
      container.querySelectorAll<HTMLElement>('[data-resource-kind]')
    ).map((el) => el.dataset.resourceKind);
    expect(renderedKinds).toEqual(['mention-user', 'task', 'project', 'app', 'file']);
  });
});

describe('Independent single-type ResourcePickerDialog', () => {
  it('hides multi-type segmented switcher and shows domain-specific chrome for task/project/app', () => {
    const cases: Array<{
      type: 'task' | 'project' | 'app';
      expectedTitle: string;
    }> = [
      { type: 'task', expectedTitle: '引用任务' },
      { type: 'project', expectedTitle: '引用项目' },
      { type: 'app', expectedTitle: '引用应用' },
    ];

    root = createRoot(container);
    for (const c of cases) {
      act(() => {
        root!.render(
          <SystemUIProvider>
            <ResourcePickerDialog
              open
              onOpenChange={() => {}}
              allowedTypes={[c.type]}
              onSearch={async () => []}
              onSelect={() => {}}
            />
          </SystemUIProvider>
        );
      });
      expect(document.body.textContent).toContain(c.expectedTitle);
      expect(document.body.textContent).not.toContain('全部');
    }
  });
});

describe('RichMessageEditor right-click context menu', () => {
  it('opens context menu on right-click and pastes text via clipboard API', async () => {
    let latestSegments: MessageSegment[] = [];
    const readText = vi.fn().mockResolvedValue('鼠标右键粘贴的内容');
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { readText },
    });

    root = createRoot(container);
    act(() => {
      root!.render(
        <SystemUIProvider>
          <RichMessageEditor
            disabled={false}
            placeholder="输入消息"
            members={[]}
            currentUserId={null}
            activePopover={null}
            onSetPopover={() => {}}
            onSegmentsChange={(segs) => {
              latestSegments = segs;
            }}
            onSubmit={() => {}}
          />
        </SystemUIProvider>
      );
    });

    const editor = container.querySelector<HTMLElement>('[role="textbox"]')!;
    expect(editor).toBeTruthy();

    act(() => {
      editor.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 })
      );
    });

    const menu = document.querySelector<HTMLElement>('[data-testid="composer-context-menu"]');
    expect(menu).toBeTruthy();
    const items = Array.from(menu!.querySelectorAll<HTMLElement>('[role="menuitem"]'));
    const pasteItem = items.find((el) => el.textContent?.includes('粘贴'));
    const codeItem = items.find((el) => el.textContent?.includes('插入代码块'));
    expect(pasteItem).toBeTruthy();
    expect(codeItem).toBeTruthy();

    await act(async () => {
      pasteItem!.click();
      await Promise.resolve();
    });

    expect(readText).toHaveBeenCalledTimes(1);
    expect(latestSegments).toEqual([{ kind: 'text', text: '鼠标右键粘贴的内容' }]);
  });
});
