// @vitest-environment jsdom
import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SWHI_DISMISS_LOCAL_CONTEXT_MENU_EVENT } from '@swhi/system-contracts';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  SystemContextMenuSurface,
  SystemUIProvider,
  isOverlayOpen,
} from '../index';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe('SystemContextMenuSurface & SystemUIProvider contextmenu stack safety', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: vi.fn().mockReturnValue({
        matches: false,
        media: '(prefers-reduced-motion: reduce)',
        addEventListener: () => {},
        removeEventListener: () => {},
      }),
    });
    if (typeof globalThis.ResizeObserver === 'undefined') {
      class MockResizeObserver {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
      globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;
    }
    if (typeof Element.prototype.getAnimations !== 'function') {
      Element.prototype.getAnimations = () => [];
    }
    if (typeof Element.prototype.animate !== 'function') {
      Element.prototype.animate = () =>
        ({
          cancel: () => {},
          finish: () => {},
          finished: Promise.resolve(),
        }) as unknown as Animation;
    }
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    document.body.innerHTML = '';
  });

  it('renders virtual-coordinate menu items, registers with isOverlayOpen(), and fires onSelectItem', async () => {
    const onSelect = vi.fn();
    const onOpenChange = vi.fn();

    await act(async () => {
      root.render(
        <SystemUIProvider toaster={false} reducedMotion standaloneContextMenu={false}>
          <SystemContextMenuSurface
            open
            anchor={{ x: 180, y: 240 }}
            items={[
              { kind: 'label', label: '桌面操作' },
              { kind: 'item', id: 'edit-widgets', label: '编辑桌面小组件', icon: 'layout-grid' },
              { kind: 'separator' },
              {
                kind: 'item',
                id: 'close-win',
                label: '关闭窗口',
                icon: 'close',
                shortcut: '⌘W',
                tone: 'destructive',
              },
            ]}
            onSelectItem={onSelect}
            onOpenChange={onOpenChange}
          />
        </SystemUIProvider>
      );
    });

    const menuEl = document.querySelector<HTMLElement>('[data-testid="system-context-menu"]');
    expect(menuEl).not.toBeNull();
    expect(isOverlayOpen()).toBe(true);

    const editItem = document.querySelector<HTMLElement>('[data-menu-item-id="edit-widgets"]');
    expect(editItem?.textContent).toContain('编辑桌面小组件');

    await act(async () => {
      editItem!.click();
    });
    expect(onSelect).toHaveBeenCalledWith('edit-widgets');
  });

  it('preserves partial input selection inside an open Radix Dialog and closes only the menu on Escape', async () => {
    let dialogOpen = true;
    const onDialogOpenChange = vi.fn((next: boolean) => {
      dialogOpen = next;
    });

    await act(async () => {
      root.render(
        <SystemUIProvider toaster={false} reducedMotion>
          <Dialog open={dialogOpen} onOpenChange={onDialogOpenChange}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>重命名工程</DialogTitle>
                <DialogDescription>修改项目显示名称</DialogDescription>
              </DialogHeader>
              <input data-testid="dialog-input" defaultValue="引江济淮二期工程" />
            </DialogContent>
          </Dialog>
        </SystemUIProvider>
      );
    });

    const input = document.querySelector<HTMLInputElement>('[data-testid="dialog-input"]')!;
    expect(input).not.toBeNull();
    input.focus();
    input.setSelectionRange(0, 4); // "引江济淮"

    let contextEvt!: MouseEvent;
    await act(async () => {
      contextEvt = new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: 120,
        clientY: 160,
      });
      input.dispatchEvent(contextEvt);
    });

    expect(contextEvt.defaultPrevented).toBe(true);
    const menuEl = document.querySelector<HTMLElement>('[data-testid="system-context-menu"]');
    expect(menuEl).not.toBeNull();

    // Pressing Escape closes the context menu while keeping the underlying Dialog open
    await act(async () => {
      menuEl!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true })
      );
    });

    expect(
      document.querySelector('[data-testid="system-context-menu"][data-state="open"]')
    ).toBeNull();
    expect(onDialogOpenChange).not.toHaveBeenCalledWith(false);

    // Trigger again and execute Cut -> only the selected slice [0, 4) must be removed (not full input.select()!)
    input.focus();
    input.setSelectionRange(0, 4);
    await act(async () => {
      input.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 120, clientY: 160 })
      );
    });
    const cutItem = document.querySelector<HTMLElement>('[data-menu-item-id="__swhi_builtin_cut"]');
    expect(cutItem).not.toBeNull();
    await act(async () => {
      cutItem!.click();
    });
    expect(input.value).toBe('二期工程');
    expect(onDialogOpenChange).not.toHaveBeenCalledWith(false);
  });

  it('dismisses open local ContextMenu on SWHI_DISMISS_LOCAL_CONTEXT_MENU_EVENT without closing an open Dialog', async () => {
    const onDialogOpenChange = vi.fn();

    await act(async () => {
      root.render(
        <SystemUIProvider toaster={false} reducedMotion>
          <Dialog open onOpenChange={onDialogOpenChange}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>文件属性</DialogTitle>
                <DialogDescription>属性详情</DialogDescription>
              </DialogHeader>
              <ContextMenu>
                <ContextMenuTrigger asChild>
                  <div data-testid="local-trigger">文件项</div>
                </ContextMenuTrigger>
                <ContextMenuContent data-testid="local-menu">
                  <ContextMenuItem>打开</ContextMenuItem>
                </ContextMenuContent>
              </ContextMenu>
            </DialogContent>
          </Dialog>
        </SystemUIProvider>
      );
    });

    const trigger = document.querySelector<HTMLElement>('[data-testid="local-trigger"]')!;
    await act(async () => {
      trigger.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 40 })
      );
    });
    expect(
      document.querySelector('[data-testid="local-menu"][data-state="open"]')
    ).not.toBeNull();

    await act(async () => {
      window.dispatchEvent(new CustomEvent(SWHI_DISMISS_LOCAL_CONTEXT_MENU_EVENT));
    });

    expect(document.querySelector('[data-testid="local-menu"][data-state="open"]')).toBeNull();
    expect(onDialogOpenChange).not.toHaveBeenCalledWith(false);
  });
});
