import type {
  FileAccessTier,
  FileGrantSourceType,
  FileSensitivityLevel,
} from '@swhi/system-contracts';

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
      return '来自通讯';
    case 'submission':
      return '来自提资';
    case 'review':
      return '来自校审';
    case 'delivery':
      return '来自交付';
    case 'share':
      return '来自分享';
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
