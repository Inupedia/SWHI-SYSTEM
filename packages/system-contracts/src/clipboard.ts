import { z } from 'zod';
import {
  SWHI_FILE_CLIPBOARD_MARKER,
  parseFilesFromClipboardText,
} from './file-clipboard.js';

export const SWHI_CLIPBOARD_WRITE_EVENT = 'swhi:clipboard-write' as const;
export const SWHI_CLIPBOARD_DRAG_MIME = 'application/x-swhi-clipboard' as const;

export const CLIPBOARD_TEXT_MAX_CHARS = 32_768;
export const CLIPBOARD_RPC_MAX_UTF8_BYTES = 48 * 1024;
export const CLIPBOARD_HISTORY_MAX_ITEMS = 200;
export const CLIPBOARD_DEFAULT_RETENTION_DAYS = 7;
export const CLIPBOARD_MAX_RETENTION_DAYS = 30;
export const CLIPBOARD_MAX_PINBOARDS = 12;
export const CLIPBOARD_MAX_PINS = 200;

export const ClipboardItemKindSchema = z.enum([
  'text',
  'code',
  'link',
  'color',
  'file-ref',
]);
export type ClipboardItemKind = z.infer<typeof ClipboardItemKindSchema>;

export const ClipboardPinboardColorSchema = z.enum([
  'blue',
  'indigo',
  'emerald',
  'amber',
  'rose',
  'slate',
]);
export type ClipboardPinboardColor = z.infer<typeof ClipboardPinboardColorSchema>;

export const ClipboardFileSummarySchema = z.object({
  resourceId: z.string().uuid(),
  name: z.string().min(1).max(255),
  mimeType: z.string().min(1).max(128).optional(),
  sizeBytes: z.number().int().nonnegative().optional(),
  versionId: z.string().uuid().nullable().optional(),
});
export type ClipboardFileSummary = z.infer<typeof ClipboardFileSummarySchema>;

export const ClipboardPinboardSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(32),
  color: ClipboardPinboardColorSchema,
  sortOrder: z.number().int(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type ClipboardPinboard = z.infer<typeof ClipboardPinboardSchema>;

export const ClipboardPinItemSchema = z.object({
  id: z.string().uuid(),
  pinboardId: z.string().uuid(),
  title: z.string().min(1).max(80).nullable(),
  contentText: z.string().min(1).max(CLIPBOARD_TEXT_MAX_CHARS),
  contentKind: ClipboardItemKindSchema,
  sourceAppId: z.string().min(1).max(64).nullable(),
  sourceLabel: z.string().min(1).max(64),
  sortOrder: z.number().int(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type ClipboardPinItem = z.infer<typeof ClipboardPinItemSchema>;

export const ClipboardSettingsSchema = z.object({
  retentionDays: z.number().int().min(0).max(CLIPBOARD_MAX_RETENTION_DAYS),
});
export type ClipboardSettings = z.infer<typeof ClipboardSettingsSchema>;

export const UpdateClipboardSettingsRequestSchema = z.object({
  retentionDays: z
    .number()
    .int('保存时间必须为整数天')
    .min(0, '保存天数不能小于 0')
    .max(CLIPBOARD_MAX_RETENTION_DAYS, '保存时间最长不超过 30 天（一个月）'),
});
export type UpdateClipboardSettingsRequest = z.infer<
  typeof UpdateClipboardSettingsRequestSchema
>;

export const ClipboardHistoryItemSchema = z.object({
  id: z.string().uuid(),
  contentText: z.string().min(1).max(CLIPBOARD_TEXT_MAX_CHARS),
  contentKind: ClipboardItemKindSchema,
  sourceAppId: z.string().min(1).max(64).nullable(),
  sourceLabel: z.string().min(1).max(64),
  sourceIcon: z.string().min(1).max(128).nullable(),
  copiedAt: z.string().datetime(),
  expiresAt: z.string().datetime(),
});
export type ClipboardHistoryItem = z.infer<typeof ClipboardHistoryItemSchema>;

export const RecordClipboardHistoryRequestSchema = z.object({
  contentText: z.string().min(1).max(CLIPBOARD_TEXT_MAX_CHARS),
  sourceAppId: z.string().trim().min(1).max(64).nullable().optional(),
  sourceLabel: z.string().trim().min(1).max(64).optional(),
  sourceIcon: z.string().trim().min(1).max(128).nullable().optional(),
});
export type RecordClipboardHistoryRequest = z.infer<
  typeof RecordClipboardHistoryRequestSchema
>;

export const RecordClipboardHistoryResponseSchema = z.object({
  persisted: z.boolean(),
  item: ClipboardHistoryItemSchema.nullable(),
});
export type RecordClipboardHistoryResponse = z.infer<
  typeof RecordClipboardHistoryResponseSchema
>;

export const ClearClipboardHistoryResponseSchema = z.object({
  deletedCount: z.number().int().nonnegative(),
});
export type ClearClipboardHistoryResponse = z.infer<
  typeof ClearClipboardHistoryResponseSchema
>;

export const ClipboardStateResponseSchema = z.object({
  settings: ClipboardSettingsSchema,
  history: z.array(ClipboardHistoryItemSchema),
  pinboards: z.array(ClipboardPinboardSchema),
  pins: z.array(ClipboardPinItemSchema),
});
export type ClipboardStateResponse = z.infer<typeof ClipboardStateResponseSchema>;

export const CreateClipboardPinboardRequestSchema = z.object({
  name: z.string().trim().min(1, '请输入固定板名称').max(32, '名称不超过 32 个字符'),
  color: ClipboardPinboardColorSchema.optional(),
});
export type CreateClipboardPinboardRequest = z.infer<typeof CreateClipboardPinboardRequestSchema>;

export const UpdateClipboardPinboardRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(32).optional(),
    color: ClipboardPinboardColorSchema.optional(),
    sortOrder: z.number().int().min(0).max(10_000).optional(),
  })
  .refine(
    (v) => v.name !== undefined || v.color !== undefined || v.sortOrder !== undefined,
    { message: '至少提供一个要更新的字段' }
  );
export type UpdateClipboardPinboardRequest = z.infer<typeof UpdateClipboardPinboardRequestSchema>;

export const CreateClipboardPinRequestSchema = z.object({
  pinboardId: z.string().uuid().optional(),
  title: z.string().trim().min(1).max(80).nullable().optional(),
  contentText: z.string().min(1).max(CLIPBOARD_TEXT_MAX_CHARS),
  sourceAppId: z.string().trim().min(1).max(64).nullable().optional(),
  sourceLabel: z.string().trim().min(1).max(64).optional(),
});
export type CreateClipboardPinRequest = z.infer<typeof CreateClipboardPinRequestSchema>;

export const CreateClipboardPinResponseSchema = z.object({
  pin: ClipboardPinItemSchema,
  pinboard: ClipboardPinboardSchema,
});
export type CreateClipboardPinResponse = z.infer<typeof CreateClipboardPinResponseSchema>;

export const UpdateClipboardPinRequestSchema = z
  .object({
    pinboardId: z.string().uuid().optional(),
    title: z.string().trim().min(1).max(80).nullable().optional(),
    sortOrder: z.number().int().min(0).max(100_000).optional(),
  })
  .refine(
    (v) => v.pinboardId !== undefined || v.title !== undefined || v.sortOrder !== undefined,
    { message: '至少提供一个要更新的字段' }
  );
export type UpdateClipboardPinRequest = z.infer<typeof UpdateClipboardPinRequestSchema>;

export const DeleteClipboardEntityResponseSchema = z.object({
  id: z.string().uuid(),
  deleted: z.literal(true),
});
export type DeleteClipboardEntityResponse = z.infer<typeof DeleteClipboardEntityResponseSchema>;

export const ClipboardRecordCopyPayloadSchema = z.object({
  text: z.string().min(1).max(CLIPBOARD_TEXT_MAX_CHARS),
});
export type ClipboardRecordCopyPayload = z.infer<typeof ClipboardRecordCopyPayloadSchema>;

export const ClipboardPasteTextEventSchema = z.object({
  text: z.string().min(1).max(CLIPBOARD_TEXT_MAX_CHARS),
  kind: ClipboardItemKindSchema,
});
export type ClipboardPasteTextEvent = z.infer<typeof ClipboardPasteTextEventSchema>;

export interface ClassifiedClipboardContent {
  kind: ClipboardItemKind;
  previewText: string;
  charCount: number;
  lineCount: number;
  colorValue?: string;
  linkMeta?: {
    href: string;
    hostname: string;
    pathname: string;
  };
  files?: ClipboardFileSummary[];
}

/** Pure UTF-8 byte length calculation (zero Node/DOM global dependency). */
export function utf8ByteLength(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code <= 0x7f) {
      bytes += 1;
    } else if (code <= 0x7ff) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i += 1;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

/** Verifies text is non-empty and safely within RPC & DB storage limits without truncating user data. */
export function isWithinClipboardByteBudget(text: string): boolean {
  if (typeof text !== 'string' || text.length === 0 || text.length > CLIPBOARD_TEXT_MAX_CHARS) {
    return false;
  }
  if (!/\S/.test(text)) {
    return false;
  }
  return utf8ByteLength(text) <= CLIPBOARD_RPC_MAX_UTF8_BYTES;
}

const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const FUNC_COLOR_RE =
  /^(?:rgba?|hsla?|oklch)\(\s*[0-9.%\s,/+-]{3,48}\)$/i;

/** Strict allowlist validation for CSS color literals so inline style swatches can never inject CSS. */
export function isSafeCssColorLiteral(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed.length < 4 || trimmed.length > 56) return false;
  if (HEX_COLOR_RE.test(trimmed)) return true;
  if (!FUNC_COLOR_RE.test(trimmed)) return false;
  return !/[;{}'"\\]/.test(trimmed);
}

function extractRichFileSummaries(rawText: string): ClipboardFileSummary[] | null {
  const parsedRefs = parseFilesFromClipboardText(rawText);
  if (!parsedRefs || parsedRefs.length === 0) return null;

  let rawEntriesByUuid = new Map<
    string,
    { mimeType?: string; sizeBytes?: number }
  >();
  try {
    const obj = JSON.parse(rawText.trim()) as Record<string, unknown>;
    if (obj?.kind === SWHI_FILE_CLIPBOARD_MARKER && Array.isArray(obj.files)) {
      for (const entry of obj.files) {
        if (!entry || typeof entry !== 'object') continue;
        const rec = entry as Record<string, unknown>;
        if (typeof rec.resourceId === 'string') {
          rawEntriesByUuid.set(rec.resourceId.toLowerCase(), {
            ...(typeof rec.mimeType === 'string' && rec.mimeType.length <= 128
              ? { mimeType: rec.mimeType }
              : {}),
            ...(typeof rec.sizeBytes === 'number' &&
            Number.isFinite(rec.sizeBytes) &&
            rec.sizeBytes >= 0
              ? { sizeBytes: Math.floor(rec.sizeBytes) }
              : {}),
          });
        }
      }
    }
  } catch {
    rawEntriesByUuid = new Map();
  }

  return parsedRefs.map(({ fileRef, name }) => {
    const extra = rawEntriesByUuid.get(fileRef.resourceId.toLowerCase());
    return {
      resourceId: fileRef.resourceId,
      name: name ?? `文件 ${fileRef.resourceId.slice(0, 8)}`,
      ...(extra?.mimeType ? { mimeType: extra.mimeType } : {}),
      ...(extra?.sizeBytes !== undefined ? { sizeBytes: extra.sizeBytes } : {}),
      versionId: fileRef.revision.mode === 'pinned' ? fileRef.revision.versionId : null,
    };
  });
}

function looksLikeCodeSnippet(trimmed: string, lineCount: number): boolean {
  if (trimmed.startsWith('```') && trimmed.endsWith('```')) return true;
  if (lineCount < 2) {
    return /^(?:import\s+.+\s+from\s+|export\s+(?:const|function|class|type|interface)\s+|SELECT\s+.+\s+FROM\s+|docker\s+run\s+|pnpm\s+|git\s+)/i.test(
      trimmed
    );
  }
  let score = 0;
  if (/^(?:import|export|const|let|var|function|class|interface|type|def|fn|pub|SELECT|CREATE|ALTER)\b/m.test(trimmed)) {
    score += 2;
  }
  if (/[{};()=>]/.test(trimmed)) score += 1;
  if (/^\s{2,}\S/m.test(trimmed)) score += 1;
  if (/\/\/|\/\*|#include|::|===|!==/.test(trimmed)) score += 1;
  return score >= 3;
}

/** Classifies clipboard plain text into 5 Paste-style visual card types without network I/O. */
export function classifyClipboardContent(rawText: string): ClassifiedClipboardContent {
  const normalized = rawText.replace(/\r\n/g, '\n');
  const trimmed = normalized.trim();
  const charCount = normalized.length;
  const lineCount = normalized.length === 0 ? 0 : normalized.split('\n').length;

  const files = extractRichFileSummaries(trimmed);
  if (files && files.length > 0) {
    const first = files[0]!;
    const previewText =
      files.length === 1 ? first.name : `${first.name} 等 ${files.length} 个文件`;
    return {
      kind: 'file-ref',
      previewText,
      charCount,
      lineCount,
      files,
    };
  }

  if (!trimmed.includes('\n') && isSafeCssColorLiteral(trimmed)) {
    return {
      kind: 'color',
      previewText: trimmed,
      charCount,
      lineCount: 1,
      colorValue: trimmed,
    };
  }

  if (
    !trimmed.includes('\n') &&
    !/\s/.test(trimmed) &&
    trimmed.length <= 2048 &&
    /^https?:\/\//i.test(trimmed)
  ) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return {
          kind: 'link',
          previewText: trimmed,
          charCount,
          lineCount: 1,
          linkMeta: {
            href: parsed.toString(),
            hostname: parsed.hostname,
            pathname: parsed.pathname + parsed.search,
          },
        };
      }
    } catch {
      // Fall through to text/code classification
    }
  }

  if (looksLikeCodeSnippet(trimmed, lineCount)) {
    return {
      kind: 'code',
      previewText: trimmed.slice(0, 600),
      charCount,
      lineCount,
    };
  }

  return {
    kind: 'text',
    previewText: trimmed.slice(0, 600),
    charCount,
    lineCount,
  };
}

/**
 * Shared global shortcut predicate (`⌥⇧V` on macOS / `Alt+Shift+V` on Windows & Linux).
 * Uses `code === 'KeyV'` first because macOS Option+Shift+V produces `event.key === '◊'`.
 */
export function isClipboardToggleShortcut(event: {
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
  code?: string;
  key: string;
}): boolean {
  if (!event.altKey || !event.shiftKey || event.metaKey || event.ctrlKey) {
    return false;
  }
  if (event.code) {
    return event.code === 'KeyV';
  }
  return event.key.toLowerCase() === 'v';
}
