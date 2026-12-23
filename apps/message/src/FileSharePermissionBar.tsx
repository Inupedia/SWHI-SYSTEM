import React from 'react';
import type {
  FileAccessTier,
  FileRef,
  MessageSegment,
} from '@swhi/system-contracts';
import { SelectControl } from '@swhi/system-ui';
import { Shield } from '@swhi/system-ui/icons';

export type ChatFileExpiryPreset = '24' | '168' | '720';

export const DEFAULT_CHAT_FILE_ACCESS_TIER: FileAccessTier = 'download_watermarked';
export const DEFAULT_CHAT_FILE_EXPIRY_HOURS: ChatFileExpiryPreset = '168';

const CHAT_ACCESS_TIER_OPTIONS: Array<{ value: FileAccessTier; label: string }> = [
  { value: 'download_watermarked', label: '只读可下载（带水印）' },
  { value: 'preview_only', label: '仅在线预览（带水印）' },
  { value: 'preview_only_timed', label: '限时仅预览（带水印）' },
  { value: 'full', label: '完全访问（可下载与转发）' },
];

const CHAT_EXPIRY_OPTIONS: Array<{ value: ChatFileExpiryPreset; label: string }> = [
  { value: '24', label: '24 小时有效' },
  { value: '168', label: '7 天有效' },
  { value: '720', label: '30 天有效' },
];

const TIER_HINT: Record<FileAccessTier, string> = {
  download_watermarked: '收件人可预览与下载（自动注入访问者水印），不可二次转发',
  preview_only: '仅允许在线水印预览，禁止下载原件、转存与转发',
  preview_only_timed: '仅允许在线水印预览，到期自动失效，禁止下载与转发',
  full: '收件人可下载原件并继续转发（若文件本身受控仍按最严策略收紧）',
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function draftHasFileRefs(
  attachments: readonly FileRef[],
  segments?: readonly MessageSegment[] | null
): boolean {
  if (attachments.length > 0) return true;
  if (!Array.isArray(segments)) return false;
  return segments.some(
    (s) =>
      s.kind === 'resource' &&
      UUID_RE.test(s.resource.id) &&
      (s.resource.type === 'file' ||
        s.resource.type === 'drawing' ||
        (s.resource.type === 'submission' && s.resource.provider !== 'production.management'))
  );
}

export function buildAttachmentGrantFields(
  tier?: FileAccessTier,
  expiryHours?: ChatFileExpiryPreset
): { attachmentAccessTier?: FileAccessTier; attachmentExpiresAt?: string } {
  const effectiveTier = tier ?? DEFAULT_CHAT_FILE_ACCESS_TIER;
  if (effectiveTier !== 'preview_only_timed') {
    return { attachmentAccessTier: effectiveTier };
  }
  const hours = Number(expiryHours ?? DEFAULT_CHAT_FILE_EXPIRY_HOURS);
  const expiresAt = new Date(Date.now() + hours * 3_600_000).toISOString();
  return { attachmentAccessTier: effectiveTier, attachmentExpiresAt: expiresAt };
}

export function formatChatAccessTierShortLabel(tier?: FileAccessTier): string | null {
  switch (tier) {
    case 'download_watermarked':
      return '带水印';
    case 'preview_only':
      return '仅预览·带水印';
    case 'preview_only_timed':
      return '限时预览·带水印';
    case 'full':
    default:
      return null;
  }
}

export interface FileSharePermissionBarProps {
  accessTier: FileAccessTier;
  expiryHours: ChatFileExpiryPreset;
  disabled?: boolean;
  compact?: boolean;
  onChangeAccessTier: (tier: FileAccessTier) => void;
  onChangeExpiryHours: (hours: ChatFileExpiryPreset) => void;
}

export function FileSharePermissionBar({
  accessTier,
  expiryHours,
  disabled = false,
  compact = false,
  onChangeAccessTier,
  onChangeExpiryHours,
}: FileSharePermissionBarProps) {
  return (
    <div
      data-testid="file-share-permission-bar"
      className={
        compact
          ? 'flex flex-wrap items-center gap-2 rounded-md border border-border/75 bg-muted/45 px-2.5 py-2'
          : 'mx-3 mt-2 flex flex-wrap items-center gap-2 rounded-md border border-border/75 bg-muted/45 px-2.5 py-1.5'
      }
    >
      <span className="inline-flex shrink-0 items-center gap-1.5 text-caption font-medium text-foreground">
        <Shield className="size-3.5 text-primary" aria-hidden="true" />
        <span>文件权限</span>
      </span>
      <SelectControl
        label="共享文件权限档位"
        controlSize="xs"
        value={accessTier}
        disabled={disabled}
        className="w-48"
        onChange={(val) => onChangeAccessTier(val as FileAccessTier)}
        options={CHAT_ACCESS_TIER_OPTIONS}
      />
      {accessTier === 'preview_only_timed' ? (
        <SelectControl
          label="限时预览有效期"
          controlSize="xs"
          value={expiryHours}
          disabled={disabled}
          className="w-32"
          onChange={(val) => onChangeExpiryHours(val as ChatFileExpiryPreset)}
          options={CHAT_EXPIRY_OPTIONS}
        />
      ) : null}
      <span className="min-w-0 flex-1 truncate text-caption text-muted-foreground">
        {TIER_HINT[accessTier]}
      </span>
    </div>
  );
}
