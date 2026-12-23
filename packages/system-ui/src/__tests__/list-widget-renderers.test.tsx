// @vitest-environment jsdom
import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  WidgetActivityData,
  WidgetFileListData,
  WidgetListData,
} from '@swhi/system-contracts';
import { StandardWidgetRenderer, SystemUIProvider } from '../index';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
if (typeof window.matchMedia !== 'function') {
  window.matchMedia = ((query: string) => ({
    matches: true,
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
  root = createRoot(container);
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

const nowIso = '2026-12-23T09:30:00.000Z';

const sampleList: WidgetListData = {
  kind: 'list',
  heading: '我的待办',
  totalCount: 8,
  summary: '1 项已逾期 · 共 8 项待办',
  emptyText: '暂无待办事项',
  primaryAction: { appId: 'system.message', route: '/tasks' },
  items: Array.from({ length: 7 }, (_, i) => ({
    id: `t-${i + 1}`,
    title: `待办事项 ${i + 1}`,
    subtitle: `项目群 ${i + 1}`,
    badge: i === 0 ? '已逾期' : i === 1 ? '今日' : undefined,
    tone: i === 0 ? 'danger' : i === 1 ? 'warning' : 'neutral',
    action: { appId: 'system.message', route: `/tasks/t-${i + 1}` },
  })),
  updatedAt: nowIso,
};

const sampleFiles: WidgetFileListData = {
  kind: 'file-list',
  heading: '最近文件',
  totalCount: 12,
  summary: '共 12 份可访问文件',
  emptyText: '暂无最近访问的文件',
  primaryAction: { appId: 'files.workspace', route: '/view/recent' },
  files: Array.from({ length: 6 }, (_, i) => ({
    id: `f-${i + 1}`,
    name: `东干渠除险加固工程施工图设计_v${i + 1}.dwg`,
    extension: i % 2 === 0 ? '.dwg' : '.pdf',
    locationLabel: '引大济岷',
    ownerLabel: '张建国',
    modifiedLabel: '12-23 14:20',
    action: { appId: 'files.workspace', route: `/location/p1?node=f-${i + 1}` },
  })),
  updatedAt: nowIso,
};

const sampleActivity: WidgetActivityData = {
  kind: 'activity',
  heading: '项目动态',
  totalCount: 10,
  emptyText: '暂无动态',
  primaryAction: { appId: 'production.management', route: '/activity' },
  items: Array.from({ length: 6 }, (_, i) => ({
    id: `a-${i + 1}`,
    actor: `工程师${i + 1}`,
    title: `更新了工程节点 ${i + 1}`,
    detail: `水工专业 · 第 ${i + 1} 标段`,
    timeLabel: `${i + 1}小时前`,
    tag: i === 0 ? '提资' : undefined,
    tone: i === 0 ? 'positive' : 'neutral',
    action: { appId: 'production.management', route: `/activity/a-${i + 1}` },
  })),
  updatedAt: nowIso,
};

describe('Redesigned desktop list widget renderers', () => {
  it('renders ListWidget across sm/md/lg with safe item caps, header action, and overflow footer', () => {
    const onAction = vi.fn();

    act(() => {
      root!.render(
        <SystemUIProvider toaster={false} reducedMotion>
          <StandardWidgetRenderer
            data={sampleList}
            size="sm"
            viewConfig={{ renderer: 'metric' }}
            onAction={onAction}
          />
        </SystemUIProvider>
      );
    });
    expect(container.querySelector('[data-testid="list-view-sm"]')).toBeTruthy();
    expect(container.textContent).toContain('已逾期');
    expect(container.textContent).toContain('待办事项 1');
    expect(container.textContent).toContain('待办事项 2');

    // md caps visible rows to 3 even if provider requests maxItems=4 to prevent vertical clipping
    act(() => {
      root!.render(
        <SystemUIProvider toaster={false} reducedMotion>
          <StandardWidgetRenderer
            data={sampleList}
            size="md"
            viewConfig={{ maxItems: 4 }}
            onAction={onAction}
          />
        </SystemUIProvider>
      );
    });
    expect(container.querySelectorAll('[data-slot="animated-list-item"]')).toHaveLength(3);
    const headerBtn = container.querySelector<HTMLButtonElement>('button[aria-label="打开 我的待办"]');
    expect(headerBtn).toBeTruthy();
    act(() => {
      headerBtn!.click();
    });
    expect(onAction).toHaveBeenCalledWith('system.message', '/tasks');

    // lg with showDetails caps to 5 rows and renders overflow footer action
    act(() => {
      root!.render(
        <SystemUIProvider toaster={false} reducedMotion>
          <StandardWidgetRenderer
            data={sampleList}
            size="lg"
            viewConfig={{ maxItems: 7, showDetails: true }}
            onAction={onAction}
          />
        </SystemUIProvider>
      );
    });
    expect(container.querySelectorAll('[data-slot="animated-list-item"]')).toHaveLength(5);
    expect(container.textContent).toContain('1 项已逾期 · 共 8 项待办');
    expect(container.textContent).toContain('还有 3 项未显示');

    const moreBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('查看全部')
    );
    expect(moreBtn).toBeTruthy();
    act(() => {
      moreBtn!.click();
    });
    expect(onAction).toHaveBeenCalledWith('system.message', '/tasks');
  });

  it('renders FileListWidget with MiddleTruncate extension preservation and safe row limits', () => {
    const onAction = vi.fn();

    act(() => {
      root!.render(
        <SystemUIProvider toaster={false} reducedMotion>
          <StandardWidgetRenderer data={sampleFiles} size="md" onAction={onAction} />
        </SystemUIProvider>
      );
    });
    expect(container.querySelector('[data-testid="file-list-view-md"]')).toBeTruthy();
    expect(container.querySelectorAll('[data-slot="middle-truncate"]')).toHaveLength(3);
    expect(container.textContent).toContain('.dwg');

    act(() => {
      root!.render(
        <SystemUIProvider toaster={false} reducedMotion>
          <StandardWidgetRenderer data={sampleFiles} size="lg" onAction={onAction} />
        </SystemUIProvider>
      );
    });
    expect(container.querySelectorAll('[data-slot="middle-truncate"]')).toHaveLength(5);
    expect(container.textContent).toContain('还有 7 份文件未显示');
  });

  it('renders ActivityWidget with subline tags, header action, and empty state', () => {
    const onAction = vi.fn();

    act(() => {
      root!.render(
        <SystemUIProvider toaster={false} reducedMotion>
          <StandardWidgetRenderer data={sampleActivity} size="lg" onAction={onAction} />
        </SystemUIProvider>
      );
    });
    expect(container.querySelector('[data-testid="activity-view-lg"]')).toBeTruthy();
    expect(container.textContent).toContain('提资');
    expect(container.textContent).toContain('还有 5 条动态未显示');

    act(() => {
      root!.render(
        <SystemUIProvider toaster={false} reducedMotion>
          <StandardWidgetRenderer
            data={{ ...sampleActivity, totalCount: 0, items: [] }}
            size="md"
            onAction={onAction}
          />
        </SystemUIProvider>
      );
    });
    expect(container.textContent).toContain('暂无动态');
  });
});
