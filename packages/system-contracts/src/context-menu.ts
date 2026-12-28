import { z } from 'zod';
import { CLIPBOARD_TEXT_MAX_CHARS } from './clipboard.js';

export const SWHI_DISMISS_LOCAL_CONTEXT_MENU_EVENT = 'swhi:dismiss-local-context-menu' as const;
export const SWHI_STANDALONE_CONTEXT_MENU_EVENT = 'swhi:standalone-context-menu' as const;

export const CONTEXT_MENU_MAX_ENTRIES = 32;
export const CONTEXT_MENU_MAX_SUBMENU_ENTRIES = 16;
export const CONTEXT_MENU_LABEL_MAX_CHARS = 80;
export const CONTEXT_MENU_SHORTCUT_MAX_CHARS = 24;
export const CONTEXT_MENU_ID_MAX_CHARS = 80;
export const CONTEXT_MENU_LINK_MAX_CHARS = 2048;
export const CONTEXT_MENU_SELECTED_TEXT_MAX_CHARS = CLIPBOARD_TEXT_MAX_CHARS;
export const RESERVED_CONTEXT_MENU_ID_PREFIX = '__swhi_' as const;

const CustomContextMenuIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(CONTEXT_MENU_ID_MAX_CHARS)
  .refine(
    (id) => !id.startsWith(RESERVED_CONTEXT_MENU_ID_PREFIX),
    `Context menu item id cannot start with reserved prefix "${RESERVED_CONTEXT_MENU_ID_PREFIX}"`
  );

const ALLOWED_LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

/**
 * Normalizes and validates a context-menu hyperlink URL.
 * Strictly allows `http:`, `https:`, and non-empty `mailto:` targets while
 * rejecting `javascript:`, `data:`, `blob:`, `file:`, and oversized URLs.
 */
export function normalizeSafeContextMenuHref(
  rawHref: string,
  baseOrigin?: string
): string | null {
  if (typeof rawHref !== 'string') return null;
  const trimmed = rawHref.trim();
  if (!trimmed || trimmed.length > CONTEXT_MENU_LINK_MAX_CHARS) return null;

  let parsed: URL;
  try {
    parsed = baseOrigin ? new URL(trimmed, baseOrigin) : new URL(trimmed);
  } catch {
    return null;
  }

  if (!ALLOWED_LINK_PROTOCOLS.has(parsed.protocol)) {
    return null;
  }
  if (parsed.protocol === 'mailto:' && !parsed.pathname.trim()) {
    return null;
  }
  const normalized = parsed.href;
  return normalized.length <= CONTEXT_MENU_LINK_MAX_CHARS ? normalized : null;
}

export const SafeContextMenuHrefSchema = z
  .string()
  .trim()
  .min(1)
  .max(CONTEXT_MENU_LINK_MAX_CHARS)
  .refine(
    (value) => normalizeSafeContextMenuHref(value) !== null,
    'Context menu link must use a valid http:, https:, or mailto: URL'
  );

export const SdkContextMenuToneSchema = z.enum(['default', 'warning', 'destructive']);
export type SdkContextMenuTone = z.infer<typeof SdkContextMenuToneSchema>;

export const SdkContextMenuIconSchema = z.enum([
  'cut',
  'copy',
  'paste',
  'clipboard-list',
  'select-all',
  'trash',
  'edit',
  'search',
  'sparkles',
  'external-link',
  'link',
  'mail',
  'layout-grid',
  'palette',
  'layers',
  'eye',
  'settings',
  'minimize',
  'maximize',
  'restore',
  'panel-left',
  'panel-right',
  'focus',
  'close',
  'folder-plus',
  'upload',
  'folder-up',
  'refresh',
  'list',
  'grid',
  'download',
  'share',
  'star',
  'info',
  'plus',
  'check',
]);
export type SdkContextMenuIcon = z.infer<typeof SdkContextMenuIconSchema>;

export const SdkContextMenuLeafItemSchema = z.object({
  kind: z.literal('item'),
  id: CustomContextMenuIdSchema,
  label: z.string().trim().min(1).max(CONTEXT_MENU_LABEL_MAX_CHARS),
  icon: SdkContextMenuIconSchema.optional(),
  shortcut: z.string().trim().min(1).max(CONTEXT_MENU_SHORTCUT_MAX_CHARS).optional(),
  disabled: z.boolean().optional(),
  checked: z.boolean().optional(),
  tone: SdkContextMenuToneSchema.optional(),
});
export type SdkContextMenuLeafItem = z.infer<typeof SdkContextMenuLeafItemSchema>;

export const SdkContextMenuSeparatorSchema = z.object({
  kind: z.literal('separator'),
  id: z.string().trim().min(1).max(CONTEXT_MENU_ID_MAX_CHARS).optional(),
});
export type SdkContextMenuSeparator = z.infer<typeof SdkContextMenuSeparatorSchema>;

export const SdkContextMenuLabelSchema = z.object({
  kind: z.literal('label'),
  id: z.string().trim().min(1).max(CONTEXT_MENU_ID_MAX_CHARS).optional(),
  label: z.string().trim().min(1).max(CONTEXT_MENU_LABEL_MAX_CHARS),
});
export type SdkContextMenuLabel = z.infer<typeof SdkContextMenuLabelSchema>;

export const SdkContextMenuSubmenuChildSchema = z.discriminatedUnion('kind', [
  SdkContextMenuLeafItemSchema,
  SdkContextMenuSeparatorSchema,
  SdkContextMenuLabelSchema,
]);
export type SdkContextMenuSubmenuChild = z.infer<typeof SdkContextMenuSubmenuChildSchema>;

export const SdkContextMenuSubmenuSchema = z.object({
  kind: z.literal('submenu'),
  id: CustomContextMenuIdSchema,
  label: z.string().trim().min(1).max(CONTEXT_MENU_LABEL_MAX_CHARS),
  icon: SdkContextMenuIconSchema.optional(),
  disabled: z.boolean().optional(),
  children: z
    .array(SdkContextMenuSubmenuChildSchema)
    .min(1)
    .max(CONTEXT_MENU_MAX_SUBMENU_ENTRIES),
});
export type SdkContextMenuSubmenu = z.infer<typeof SdkContextMenuSubmenuSchema>;

export const SdkContextMenuEntrySchema = z.discriminatedUnion('kind', [
  SdkContextMenuLeafItemSchema,
  SdkContextMenuSeparatorSchema,
  SdkContextMenuLabelSchema,
  SdkContextMenuSubmenuSchema,
]);
export type SdkContextMenuEntry = z.infer<typeof SdkContextMenuEntrySchema>;

export const SdkContextMenuItemsSchema = z
  .array(SdkContextMenuEntrySchema)
  .max(CONTEXT_MENU_MAX_ENTRIES)
  .superRefine((entries, ctx) => {
    let totalCount = 0;
    const seenActionIds = new Set<string>();

    const checkActionId = (id: string, path: (string | number)[]) => {
      if (seenActionIds.has(id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path,
          message: `Duplicate context menu item id "${id}"`,
        });
      }
      seenActionIds.add(id);
    };

    entries.forEach((entry, idx) => {
      totalCount += 1;
      if (entry.kind === 'item') {
        checkActionId(entry.id, [idx, 'id']);
      } else if (entry.kind === 'submenu') {
        entry.children.forEach((child, childIdx) => {
          totalCount += 1;
          if (child.kind === 'item') {
            checkActionId(child.id, [idx, 'children', childIdx, 'id']);
          }
        });
      }
    });

    if (totalCount > CONTEXT_MENU_MAX_ENTRIES) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Context menu total entries (${totalCount}) exceed maximum (${CONTEXT_MENU_MAX_ENTRIES})`,
      });
    }
  });

export const SdkContextMenuEditableCapabilitiesSchema = z.object({
  canCut: z.boolean(),
  canCopy: z.boolean(),
  canPaste: z.boolean(),
  canSelectAll: z.boolean(),
  isSensitive: z.boolean().default(false),
});
export type SdkContextMenuEditableCapabilities = z.infer<
  typeof SdkContextMenuEditableCapabilitiesSchema
>;

export const SdkContextMenuTargetContextSchema = z
  .object({
    editable: SdkContextMenuEditableCapabilitiesSchema.optional(),
    selectedText: z
      .string()
      .min(1)
      .max(CONTEXT_MENU_SELECTED_TEXT_MAX_CHARS)
      .optional(),
    linkHref: SafeContextMenuHrefSchema.optional(),
  })
  .superRefine((value, ctx) => {
    if (value.editable?.isSensitive && value.selectedText !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['selectedText'],
        message: 'Sensitive editable fields must never transmit selectedText',
      });
    }
  });
export type SdkContextMenuTargetContext = z.infer<typeof SdkContextMenuTargetContextSchema>;

export const ContextMenuOpenPayloadSchema = z.object({
  menuId: z.string().trim().min(1).max(CONTEXT_MENU_ID_MAX_CHARS),
  anchor: z.object({
    clientX: z.number().finite(),
    clientY: z.number().finite(),
  }),
  items: SdkContextMenuItemsSchema.default([]),
  includeSystemItems: z.boolean().default(true),
  targetContext: SdkContextMenuTargetContextSchema.optional(),
});
export type ContextMenuOpenPayload = z.infer<typeof ContextMenuOpenPayloadSchema>;

export const ContextMenuOpenResultSchema = z.object({
  opened: z.boolean(),
  reason: z.enum(['opened', 'empty', 'occluded', 'inactive', 'locked']).optional(),
});
export type ContextMenuOpenResult = z.infer<typeof ContextMenuOpenResultSchema>;

export const ContextMenuClosePayloadSchema = z.object({
  menuId: z.string().trim().min(1).max(CONTEXT_MENU_ID_MAX_CHARS).optional(),
});
export type ContextMenuClosePayload = z.infer<typeof ContextMenuClosePayloadSchema>;

export const ContextMenuBuiltinActionSchema = z.enum([
  'cut',
  'copy',
  'paste',
  'select-all',
  'focus-target',
]);
export type ContextMenuBuiltinAction = z.infer<typeof ContextMenuBuiltinActionSchema>;

export const ContextMenuActionEventSchema = z.object({
  menuId: z.string().trim().min(1).max(CONTEXT_MENU_ID_MAX_CHARS),
  outcome: z.enum(['selected', 'dismissed']),
  itemId: z.string().trim().min(1).max(CONTEXT_MENU_ID_MAX_CHARS).optional(),
  builtinAction: ContextMenuBuiltinActionSchema.optional(),
  pasteText: z.string().max(CONTEXT_MENU_SELECTED_TEXT_MAX_CHARS).optional(),
});
export type ContextMenuActionEvent = z.infer<typeof ContextMenuActionEventSchema>;

export interface StandaloneContextMenuEventDetail {
  readonly menuId: string;
  readonly clientX: number;
  readonly clientY: number;
  readonly items: SdkContextMenuEntry[];
  readonly includeSystemItems: boolean;
  readonly targetContext?: SdkContextMenuTargetContext;
  onSelectItem(itemId: string): void;
  onBuiltinAction(action: ContextMenuBuiltinAction, pasteText?: string): void;
  onDismiss(): void;
}

export const BUILTIN_CONTEXT_MENU_IDS = {
  CUT: '__swhi_builtin_cut',
  COPY: '__swhi_builtin_copy',
  PASTE: '__swhi_builtin_paste',
  CLIPBOARD_SHELF: '__swhi_builtin_clipboard_shelf',
  SELECT_ALL: '__swhi_builtin_select_all',
  SPOTLIGHT_SEARCH: '__swhi_builtin_spotlight_search',
  ASK_AI: '__swhi_builtin_ask_ai',
  OPEN_LINK: '__swhi_builtin_open_link',
  COPY_LINK: '__swhi_builtin_copy_link',
} as const;

export interface BuildUniversalContextMenuOptions {
  readonly canOpenClipboardShelf?: boolean;
  readonly canSearchSpotlight?: boolean;
  readonly canSendToAi?: boolean;
}

function summarizeSelectionPreview(text: string, maxChars = 18): string {
  const compact = text.replace(/\s+/g, ' ').trim();
  if (compact.length <= maxChars) return compact;
  return `${compact.slice(0, maxChars)}…`;
}

/**
 * Pure single-source builder for universal system context-menu entries
 * (editable controls, non-input text selection, and safe hyperlinks),
 * optionally appended after custom business menu entries with a separator.
 */
export function buildUniversalContextMenuEntries(
  customItems: readonly SdkContextMenuEntry[],
  targetContext: SdkContextMenuTargetContext | undefined,
  includeSystemItems: boolean,
  options: BuildUniversalContextMenuOptions = {}
): SdkContextMenuEntry[] {
  const base: SdkContextMenuEntry[] = [...customItems];
  if (!includeSystemItems || !targetContext) {
    return base;
  }

  const systemEntries: SdkContextMenuEntry[] = [];
  const { editable, selectedText, linkHref } = targetContext;

  if (editable) {
    systemEntries.push(
      {
        kind: 'item',
        id: BUILTIN_CONTEXT_MENU_IDS.CUT,
        label: '剪切',
        icon: 'cut',
        shortcut: '⌘X',
        disabled: !editable.canCut,
      },
      {
        kind: 'item',
        id: BUILTIN_CONTEXT_MENU_IDS.COPY,
        label: '复制',
        icon: 'copy',
        shortcut: '⌘C',
        disabled: !editable.canCopy,
      },
      {
        kind: 'item',
        id: BUILTIN_CONTEXT_MENU_IDS.PASTE,
        label: '粘贴',
        icon: 'paste',
        shortcut: '⌘V',
        disabled: !editable.canPaste,
      }
    );
    if (options.canOpenClipboardShelf && editable.canPaste) {
      systemEntries.push({
        kind: 'item',
        id: BUILTIN_CONTEXT_MENU_IDS.CLIPBOARD_SHELF,
        label: '打开系统粘贴板…',
        icon: 'clipboard-list',
        shortcut: '⌥⇧V',
      });
    }
    systemEntries.push(
      { kind: 'separator', id: '__swhi_sep_select_all' },
      {
        kind: 'item',
        id: BUILTIN_CONTEXT_MENU_IDS.SELECT_ALL,
        label: '全选',
        icon: 'select-all',
        shortcut: '⌘A',
        disabled: !editable.canSelectAll,
      }
    );
  } else if (selectedText && selectedText.trim().length > 0) {
    const preview = summarizeSelectionPreview(selectedText);
    systemEntries.push({
      kind: 'item',
      id: BUILTIN_CONTEXT_MENU_IDS.COPY,
      label: '复制',
      icon: 'copy',
      shortcut: '⌘C',
    });
    if (options.canSearchSpotlight && preview) {
      systemEntries.push({
        kind: 'item',
        id: BUILTIN_CONTEXT_MENU_IDS.SPOTLIGHT_SEARCH,
        label: `用 Spotlight 搜索「${preview}」`,
        icon: 'search',
        shortcut: '⌘K',
      });
    }
    if (options.canSendToAi && preview) {
      systemEntries.push({
        kind: 'item',
        id: BUILTIN_CONTEXT_MENU_IDS.ASK_AI,
        label: '发送给 AI 助手',
        icon: 'sparkles',
      });
    }
  }

  if (linkHref) {
    if (systemEntries.length > 0) {
      systemEntries.push({ kind: 'separator', id: '__swhi_sep_link' });
    }
    const isMailto = linkHref.toLowerCase().startsWith('mailto:');
    systemEntries.push(
      {
        kind: 'item',
        id: BUILTIN_CONTEXT_MENU_IDS.OPEN_LINK,
        label: isMailto ? '发送邮件' : '新标签页打开链接',
        icon: isMailto ? 'mail' : 'external-link',
      },
      {
        kind: 'item',
        id: BUILTIN_CONTEXT_MENU_IDS.COPY_LINK,
        label: isMailto ? '复制邮箱地址' : '复制链接地址',
        icon: 'link',
      }
    );
  }

  if (systemEntries.length === 0) {
    return base;
  }

  if (base.length === 0) {
    return systemEntries;
  }

  // Respect CONTEXT_MENU_MAX_ENTRIES cap when merging custom + universal entries
  const combined: SdkContextMenuEntry[] = [
    ...base,
    { kind: 'separator', id: '__swhi_sep_system' },
    ...systemEntries,
  ];
  return combined.length <= CONTEXT_MENU_MAX_ENTRIES ? combined : base;
}
