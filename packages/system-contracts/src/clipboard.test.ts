import { describe, expect, it } from 'vitest';
import {
  CLIPBOARD_MAX_RETENTION_DAYS,
  CLIPBOARD_RPC_MAX_UTF8_BYTES,
  CLIPBOARD_TEXT_MAX_CHARS,
  UpdateClipboardSettingsRequestSchema,
  classifyClipboardContent,
  isClipboardToggleShortcut,
  isSafeCssColorLiteral,
  isWithinClipboardByteBudget,
  parseClipboardNodesFromText,
  parseFilesFromClipboardText,
  serializeFileRefsForClipboard,
  serializeFilesForClipboard,
  utf8ByteLength,
} from './index.js';

describe('@swhi/system-contracts clipboard contracts & classification', () => {
  it('classifies all 5 Paste-style clipboard item kinds accurately', () => {
    const plain = classifyClipboardContent('请于明日 14:00 前提交可研校审意见');
    expect(plain.kind).toBe('text');
    expect(plain.lineCount).toBe(1);

    const code = classifyClipboardContent(
      'import { createSystem } from "@swhi/system-core";\nexport const sys = createSystem({\n  initialWorkArea: { x: 0, y: 0, width: 1280, height: 720 }\n});'
    );
    expect(code.kind).toBe('code');
    expect(code.lineCount).toBe(4);

    const link = classifyClipboardContent('https://docs.example.internal/projects/2026?tab=wbs');
    expect(link.kind).toBe('link');
    expect(link.linkMeta).toEqual({
      href: 'https://docs.example.internal/projects/2026?tab=wbs',
      hostname: 'docs.example.internal',
      pathname: '/projects/2026?tab=wbs',
    });

    const color = classifyClipboardContent('#0A84FF');
    expect(color.kind).toBe('color');
    expect(color.colorValue).toBe('#0A84FF');

    const serializedFiles = serializeFilesForClipboard([
      {
        id: '11111111-1111-4111-8111-111111111111',
        kind: 'file',
        name: '大坝渗流计算书_v3.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 204_800,
      },
    ]);
    expect(serializedFiles).not.toBeNull();
    const fileCard = classifyClipboardContent(serializedFiles!);
    expect(fileCard.kind).toBe('file-ref');
    expect(fileCard.files).toEqual([
      {
        resourceId: '11111111-1111-4111-8111-111111111111',
        name: '大坝渗流计算书_v3.pdf',
        nodeKind: 'file',
        mimeType: 'application/pdf',
        sizeBytes: 204_800,
        versionId: null,
      },
    ]);
  });

  it('strictly blocks CSS injection attempts in color literal validation', () => {
    expect(isSafeCssColorLiteral('#09f')).toBe(true);
    expect(isSafeCssColorLiteral('rgb(10, 132, 255)')).toBe(true);
    expect(isSafeCssColorLiteral('oklch(0.65 0.18 250 / 0.9)')).toBe(true);

    expect(isSafeCssColorLiteral('#09f; background-image: url(https://evil.test)')).toBe(false);
    expect(isSafeCssColorLiteral('rgb(1,2,3); } body { display:none')).toBe(false);
    expect(isSafeCssColorLiteral('var(--swhi-secret)')).toBe(false);
  });

  it('enforces non-empty and 48KiB UTF-8 byte budget without truncating user data', () => {
    expect(isWithinClipboardByteBudget('')).toBe(false);
    expect(isWithinClipboardByteBudget('   \n\t  ')).toBe(false);
    expect(isWithinClipboardByteBudget('正常工程文本')).toBe(true);

    // 20,000 CJK chars = 60,000 UTF-8 bytes (> 48 KiB RPC budget even though < 32,768 chars)
    const heavyCjk = '水'.repeat(20_000);
    expect(heavyCjk.length).toBeLessThan(CLIPBOARD_TEXT_MAX_CHARS);
    expect(utf8ByteLength(heavyCjk)).toBe(60_000);
    expect(utf8ByteLength(heavyCjk)).toBeGreaterThan(CLIPBOARD_RPC_MAX_UTF8_BYTES);
    expect(isWithinClipboardByteBudget(heavyCjk)).toBe(false);
  });

  it('matches macOS Option+Shift+V (where event.key becomes ◊) via event.code === KeyV', () => {
    expect(
      isClipboardToggleShortcut({
        altKey: true,
        shiftKey: true,
        metaKey: false,
        ctrlKey: false,
        code: 'KeyV',
        key: '◊',
      })
    ).toBe(true);

    expect(
      isClipboardToggleShortcut({
        altKey: false,
        shiftKey: true,
        metaKey: true,
        ctrlKey: false,
        code: 'KeyV',
        key: 'v',
      })
    ).toBe(false);
  });

  it('validates configurable history retention between 0 (session-only) and 30 days (1 month max)', () => {
    expect(CLIPBOARD_MAX_RETENTION_DAYS).toBe(30);
    expect(UpdateClipboardSettingsRequestSchema.safeParse({ retentionDays: 0 }).success).toBe(true);
    expect(UpdateClipboardSettingsRequestSchema.safeParse({ retentionDays: 7 }).success).toBe(true);
    expect(UpdateClipboardSettingsRequestSchema.safeParse({ retentionDays: 30 }).success).toBe(true);
    expect(UpdateClipboardSettingsRequestSchema.safeParse({ retentionDays: 31 }).success).toBe(false);
    expect(UpdateClipboardSettingsRequestSchema.safeParse({ retentionDays: -1 }).success).toBe(false);
  });

  it('preserves both files and folders for Files directory drops while filtering folders out of chat FileRef attachments', () => {
    const mixed = serializeFilesForClipboard([
      {
        id: '11111111-1111-4111-8111-111111111111',
        kind: 'file',
        name: '初设说明.docx',
        sizeBytes: 12_800,
      },
      {
        id: '22222222-2222-4222-8222-222222222222',
        kind: 'folder',
        name: '附图目录',
      },
    ]);
    expect(mixed).not.toBeNull();
    const nodes = parseClipboardNodesFromText(mixed!);
    expect(nodes).toHaveLength(2);
    expect(nodes?.[1]?.nodeKind).toBe('folder');

    const chatFiles = parseFilesFromClipboardText(mixed!);
    expect(chatFiles).toHaveLength(1);
    expect(chatFiles?.[0]?.name).toBe('初设说明.docx');

    const fromChat = serializeFileRefsForClipboard([
      {
        fileRef: { v: 1, resourceId: '33333333-3333-4333-8333-333333333333', revision: { mode: 'latest' } },
        name: '聊天附件图纸.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 64_000,
      },
    ]);
    expect(parseClipboardNodesFromText(fromChat!)).toEqual([
      {
        resourceId: '33333333-3333-4333-8333-333333333333',
        name: '聊天附件图纸.pdf',
        nodeKind: 'file',
        mimeType: 'application/pdf',
        sizeBytes: 64_000,
      },
    ]);
  });
});
