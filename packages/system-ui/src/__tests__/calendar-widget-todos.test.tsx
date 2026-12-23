// @vitest-environment jsdom
import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CalendarWidgetRenderer, type CalendarWidgetTodoItem } from '../widgets/CalendarWidgetRenderer';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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

describe('CalendarWidgetRenderer todo linkage', () => {
  const tz = 'Asia/Shanghai';
  const nowIso = new Date().toISOString();
  const sampleTodos: CalendarWidgetTodoItem[] = [
    {
      id: 'collab-task:t-1',
      title: '校核3号隧洞变更图纸',
      dueAt: nowIso,
      priority: 'urgent',
      sourceLabel: '消息协作任务',
      deepLink: { appId: 'system.message', route: '/tasks/t-1' },
    },
  ];

  it('shows today todo chip in sm size and opens linked task on click', () => {
    const onAction = vi.fn();
    root = createRoot(container);
    act(() => {
      root!.render(
        <CalendarWidgetRenderer timezone={tz} size="sm" todos={sampleTodos} onAction={onAction} />
      );
    });

    const chip = container.querySelector<HTMLButtonElement>('[data-testid="calendar-sm-todo-chip"]');
    expect(chip).toBeTruthy();
    expect(chip?.textContent).toContain('今日 1 项待办');
    act(() => {
      chip!.click();
    });
    expect(onAction).toHaveBeenCalledWith('system.message', '/tasks/t-1');
  });

  it('marks days with due todos and opens agenda items in md and lg sizes', () => {
    const onAction = vi.fn();
    root = createRoot(container);
    act(() => {
      root!.render(
        <CalendarWidgetRenderer timezone={tz} size="md" todos={sampleTodos} onAction={onAction} />
      );
    });

    expect(container.querySelector('[data-has-todos="true"]')).toBeTruthy();
    const mdAgenda = container.querySelector<HTMLButtonElement>('[data-testid="calendar-md-agenda-item"]');
    expect(mdAgenda?.textContent).toContain('校核3号隧洞变更图纸');
    act(() => {
      mdAgenda!.click();
    });
    expect(onAction).toHaveBeenCalledWith('system.message', '/tasks/t-1');

    act(() => {
      root!.render(
        <CalendarWidgetRenderer timezone={tz} size="lg" todos={sampleTodos} onAction={onAction} />
      );
    });
    const lgAgenda = container.querySelector('[data-testid="calendar-lg-agenda"]');
    expect(lgAgenda?.textContent).toContain('校核3号隧洞变更图纸');
  });
});
