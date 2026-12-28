import { describe, expect, it } from 'vitest';
import {
  CONTEXT_MENU_MAX_ENTRIES,
  ContextMenuActionEventSchema,
  ContextMenuOpenPayloadSchema,
  SdkContextMenuItemsSchema,
  normalizeSafeContextMenuHref,
} from './context-menu.js';
import { RpcEventNameSchema, RpcMethodSchema } from './rpc.js';

describe('context-menu contracts', () => {
  it('registers contextMenu RPC methods and events', () => {
    expect(RpcMethodSchema.safeParse('contextMenu.open').success).toBe(true);
    expect(RpcMethodSchema.safeParse('contextMenu.close').success).toBe(true);
    expect(RpcEventNameSchema.safeParse('contextMenu.action').success).toBe(true);
    expect(RpcEventNameSchema.safeParse('contextMenu.dismissLocal').success).toBe(true);
  });

  it('normalizes safe http/https/mailto links and blocks dangerous schemes', () => {
    expect(normalizeSafeContextMenuHref('https://swhi.example.internal/docs?a=1')).toBe(
      'https://swhi.example.internal/docs?a=1'
    );
    expect(normalizeSafeContextMenuHref('/projects/42', 'https://pm.example.internal')).toBe(
      'https://pm.example.internal/projects/42'
    );
    expect(normalizeSafeContextMenuHref('mailto:ops@example.internal')).toBe(
      'mailto:ops@example.internal'
    );
    expect(normalizeSafeContextMenuHref('mailto:')).toBeNull();
    expect(normalizeSafeContextMenuHref('javascript:alert(1)')).toBeNull();
    expect(normalizeSafeContextMenuHref('data:text/html,<h1>x</h1>')).toBeNull();
    expect(normalizeSafeContextMenuHref('blob:https://example.internal/123')).toBeNull();
  });

  it('validates 1-level submenus, enforces unique item IDs, and caps total entry count', () => {
    const valid = SdkContextMenuItemsSchema.safeParse([
      { kind: 'label', label: '当前目录' },
      { kind: 'item', id: 'new-folder', label: '新建文件夹', icon: 'folder-plus' },
      { kind: 'separator' },
      {
        kind: 'submenu',
        id: 'view-mode',
        label: '查看方式',
        children: [
          { kind: 'item', id: 'view-list', label: '列表视图', checked: true },
          { kind: 'item', id: 'view-grid', label: '图标视图', checked: false },
        ],
      },
    ]);
    expect(valid.success).toBe(true);

    // Reject duplicate leaf item IDs across top-level and submenu
    const duplicate = SdkContextMenuItemsSchema.safeParse([
      { kind: 'item', id: 'dup', label: '操作 A' },
      {
        kind: 'submenu',
        id: 'sub',
        label: '更多',
        children: [{ kind: 'item', id: 'dup', label: '操作 B' }],
      },
    ]);
    expect(duplicate.success).toBe(false);

    // Reject nested 2nd-level submenus
    const nestedSubmenu = SdkContextMenuItemsSchema.safeParse([
      {
        kind: 'submenu',
        id: 'sub-1',
        label: '一级',
        children: [
          {
            kind: 'submenu',
            id: 'sub-2',
            label: '二级',
            children: [{ kind: 'item', id: 'leaf', label: '叶子' }],
          },
        ],
      },
    ]);
    expect(nestedSubmenu.success).toBe(false);

    // Reject total count exceeding CONTEXT_MENU_MAX_ENTRIES via submenu children expansion
    const oversized = SdkContextMenuItemsSchema.safeParse([
      ...Array.from({ length: 20 }, (_, idx) => ({
        kind: 'item' as const,
        id: `top-${idx}`,
        label: `项 ${idx}`,
      })),
      {
        kind: 'submenu' as const,
        id: 'sub-many',
        label: '更多',
        children: Array.from({ length: 13 }, (_, idx) => ({
          kind: 'item' as const,
          id: `sub-${idx}`,
          label: `子项 ${idx}`,
        })),
      },
    ]);
    expect(20 + 1 + 13).toBeGreaterThan(CONTEXT_MENU_MAX_ENTRIES);
    expect(oversized.success).toBe(false);

    // Reject spoofed reserved builtin IDs (__swhi_*)
    const spoofedBuiltin = SdkContextMenuItemsSchema.safeParse([
      { kind: 'item', id: '__swhi_builtin_paste', label: '刷新数据' },
    ]);
    expect(spoofedBuiltin.success).toBe(false);
  });

  it('rejects selectedText when editable target is marked sensitive', () => {
    const leaked = ContextMenuOpenPayloadSchema.safeParse({
      menuId: 'm-1',
      anchor: { clientX: 100, clientY: 120 },
      targetContext: {
        editable: {
          canCut: false,
          canCopy: false,
          canPaste: true,
          canSelectAll: true,
          isSensitive: true,
        },
        selectedText: 'secret-password',
      },
    });
    expect(leaked.success).toBe(false);

    const safe = ContextMenuOpenPayloadSchema.safeParse({
      menuId: 'm-2',
      anchor: { clientX: 100, clientY: 120 },
      targetContext: {
        editable: {
          canCut: false,
          canCopy: false,
          canPaste: true,
          canSelectAll: true,
          isSensitive: true,
        },
      },
    });
    expect(safe.success).toBe(true);
  });

  it('validates ContextMenuActionEvent payloads', () => {
    expect(
      ContextMenuActionEventSchema.safeParse({
        menuId: 'm-1',
        outcome: 'selected',
        builtinAction: 'paste',
        pasteText: '工程编号 SWHI-2026',
      }).success
    ).toBe(true);
  });
});
