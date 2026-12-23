import type {
  FileAccessTier,
  FileGrantSourceType,
  FileSensitivityLevel,
  FileShareDirection,
} from '@swhi/system-contracts';

const OPAQUE_ENTERPRISE_LOGIN_RE = /^enterprise\.[0-9a-f]{16,}$/i;

export function isOpaqueEnterpriseLogin(value?: string | null): boolean {
  return typeof value === 'string' && OPAQUE_ENTERPRISE_LOGIN_RE.test(value.trim());
}

export function formatUserDisplayName(
  displayName?: string | null,
  login?: string | null,
  fallback = '企业成员'
): string {
  const cleanDisplay = displayName?.trim();
  if (cleanDisplay && !isOpaqueEnterpriseLogin(cleanDisplay)) {
    return cleanDisplay;
  }
  const cleanLogin = login?.trim();
  if (cleanLogin && !isOpaqueEnterpriseLogin(cleanLogin)) {
    return cleanLogin;
  }
  return fallback;
}

export function formatShareDirectionLabel(direction?: FileShareDirection | null): string | null {
  switch (direction) {
    case 'sent':
      return '我共享的';
    case 'received':
      return '他人共享';
    case 'both':
      return '互享';
    default:
      return null;
  }
}

export function parseCsvRows(text: string, maxLines = 300): string[][] {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);
  return lines.slice(0, maxLines).map((line) => {
    const cols: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i]!;
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        cols.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    cols.push(cur);
    return cols;
  });
}

export function formatGrantSourceLabel(sourceType?: FileGrantSourceType | null): string | null {
  switch (sourceType) {
    case 'message':
      return '即时通讯';
    case 'submission':
      return '专业提资';
    case 'review':
      return '校审流程';
    case 'delivery':
      return '正式交付';
    case 'share':
      return '直接共享';
    default:
      return null;
  }
}

export function formatAccessTierLabel(tier?: FileAccessTier | null): string {
  switch (tier) {
    case 'download_watermarked':
      return '下载带水印';
    case 'preview_only':
      return '仅预览·带水印';
    case 'preview_only_timed':
      return '限时仅预览·带水印';
    case 'full':
    default:
      return '完全访问';
  }
}

export function formatSensitivityLabel(level?: FileSensitivityLevel | null): string {
  switch (level) {
    case 'public':
      return '公开';
    case 'controlled':
      return '受控';
    case 'internal':
    default:
      return '内部';
  }
}
