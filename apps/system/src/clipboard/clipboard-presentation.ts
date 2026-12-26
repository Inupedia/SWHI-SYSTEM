import {
  classifyClipboardContent,
  type ClassifiedClipboardContent,
  type ClipboardItemKind,
  type ClipboardPinItem,
  type ClipboardPinboardColor,
  type GrantedApp,
} from '@swhi/system-contracts';
import type { ClipboardHistoryEntry } from './clipboard-service';

export interface ClipboardDisplayCard {
  /** Stable render & selection key (`hist:<id>` or `pin:<id>`). */
  key: string;
  originKind: 'history' | 'pin';
  historyId: string | null;
  pinId: string | null;
  pinboardId: string | null;
  title: string | null;
  contentText: string;
  classified: ClassifiedClipboardContent;
  sourceAppId: string | null;
  sourceLabel: string;
  sourceIcon: string | null;
  timestampIso: string;
  isPinned: boolean;
}

export const CLIPBOARD_KIND_LABELS: Record<ClipboardItemKind, string> = {
  text: '文本',
  code: '代码',
  link: '链接',
  color: '颜色',
  'file-ref': '文件',
};

export const PINBOARD_COLOR_OPTIONS: ReadonlyArray<{
  value: ClipboardPinboardColor;
  label: string;
  swatchCss: string;
}> = [
  { value: 'blue', label: '海蓝', swatchCss: 'rgb(10, 132, 255)' },
  { value: 'indigo', label: '靛青', swatchCss: 'rgb(94, 92, 230)' },
  { value: 'emerald', label: '翠绿', swatchCss: 'rgb(48, 209, 88)' },
  { value: 'amber', label: '琥珀', swatchCss: 'rgb(255, 159, 10)' },
  { value: 'rose', label: '丹绯', swatchCss: 'rgb(255, 55, 95)' },
  { value: 'slate', label: '岩灰', swatchCss: 'rgb(142, 142, 147)' },
];

export function getPinboardSwatchCss(color: ClipboardPinboardColor): string {
  return (
    PINBOARD_COLOR_OPTIONS.find((opt) => opt.value === color)?.swatchCss ??
    'rgb(10, 132, 255)'
  );
}

export function buildHistoryDisplayCards(
  history: readonly ClipboardHistoryEntry[],
  pins: readonly ClipboardPinItem[],
  catalog: Record<string, GrantedApp>
): ClipboardDisplayCard[] {
  const pinnedByContent = new Map<string, ClipboardPinItem>();
  for (const pin of pins) {
    if (!pinnedByContent.has(pin.contentText)) {
      pinnedByContent.set(pin.contentText, pin);
    }
  }

  return history.map((entry) => {
    const matchedPin = pinnedByContent.get(entry.contentText);
    const catalogApp = entry.sourceAppId ? catalog[entry.sourceAppId] : undefined;
    return {
      key: `hist:${entry.id}`,
      originKind: 'history',
      historyId: entry.id,
      pinId: matchedPin?.id ?? null,
      pinboardId: matchedPin?.pinboardId ?? null,
      title: matchedPin?.title ?? null,
      contentText: entry.contentText,
      classified: entry.classified,
      sourceAppId: entry.sourceAppId,
      sourceLabel: catalogApp?.manifest.name ?? entry.sourceLabel,
      sourceIcon: entry.sourceIcon ?? catalogApp?.manifest.icon ?? null,
      timestampIso: entry.copiedAt,
      isPinned: Boolean(matchedPin),
    };
  });
}

export function buildPinboardDisplayCards(
  pins: readonly ClipboardPinItem[],
  pinboardId: string,
  catalog: Record<string, GrantedApp>
): ClipboardDisplayCard[] {
  return pins
    .filter((pin) => pin.pinboardId === pinboardId)
    .map((pin) => {
      const catalogApp = pin.sourceAppId ? catalog[pin.sourceAppId] : undefined;
      return {
        key: `pin:${pin.id}`,
        originKind: 'pin',
        historyId: null,
        pinId: pin.id,
        pinboardId: pin.pinboardId,
        title: pin.title,
        contentText: pin.contentText,
        classified: classifyClipboardContent(pin.contentText),
        sourceAppId: pin.sourceAppId,
        sourceLabel: catalogApp?.manifest.name ?? pin.sourceLabel,
        sourceIcon: catalogApp?.manifest.icon ?? null,
        timestampIso: pin.updatedAt,
        isPinned: true,
      };
    });
}

export function formatRelativeClipTime(
  iso: string,
  nowMs: number,
  timezone = 'Asia/Shanghai'
): string {
  const dt = new Date(iso);
  const ts = dt.getTime();
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 45) return '刚刚';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}分钟前`;
  if (diffSec < 86_400) {
    return dt.toLocaleTimeString('zh-CN', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  }
  return dt.toLocaleDateString('zh-CN', {
    timeZone: timezone,
    month: 'numeric',
    day: 'numeric',
  });
}

export function formatClipByteSize(bytes?: number): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatCardMetaSummary(classified: ClassifiedClipboardContent): string {
  switch (classified.kind) {
    case 'file-ref': {
      const files = classified.files ?? [];
      const totalBytes = files.reduce((acc, f) => acc + (f.sizeBytes ?? 0), 0);
      const sizePart = totalBytes > 0 ? ` · ${formatClipByteSize(totalBytes)}` : '';
      return `${files.length} 个文件${sizePart}`;
    }
    case 'color':
      return 'CSS 色值';
    case 'link':
      return classified.linkMeta?.hostname ?? '网页链接';
    case 'code':
      return `${classified.lineCount} 行 · ${classified.charCount} 字符`;
    case 'text':
    default:
      return classified.lineCount > 1
        ? `${classified.lineCount} 行 · ${classified.charCount} 字`
        : `${classified.charCount} 字`;
  }
}
