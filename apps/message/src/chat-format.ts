import {
  buildBusinessResourceKey,
  type BusinessResourceRef,
  type ConversationKind,
  type FileRef,
  type MessageItem,
  type MessageSegment,
} from '@swhi/system-contracts';

export const CONVERSATION_KIND_LABEL: Record<ConversationKind, string> = {
  direct: '私聊',
  group: '群聊',
  project: '项目群',
  department: '部门群',
};

export function getMonogram(name: string): string {
  const clean = name.trim();
  if (!clean) return '?';
  if (/^[\u4e00-\u9fff]+$/.test(clean)) {
    return clean.length >= 3 ? clean.slice(-2) : clean;
  }
  const parts = clean.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export function formatResourceLabel(ref: BusinessResourceRef): string {
  const raw = (ref.label || ref.id).trim();
  if (ref.type === 'user') return raw.startsWith('@') ? raw : `@${raw}`;
  return raw;
}

export function segmentsToPlainText(segments: readonly MessageSegment[]): string {
  return segments
    .map((seg) => (seg.kind === 'text' ? seg.text : formatResourceLabel(seg.resource)))
    .join('');
}

export function extractMentionsFromSegments(
  segments: readonly MessageSegment[]
): BusinessResourceRef[] {
  const map = new Map<string, BusinessResourceRef>();
  for (const seg of segments) {
    if (seg.kind === 'resource') {
      map.set(buildBusinessResourceKey(seg.resource), seg.resource);
    }
  }
  return Array.from(map.values()).slice(0, 30);
}

export function fileRefKey(ref: FileRef): string {
  return ref.revision.mode === 'pinned'
    ? `${ref.resourceId}:pinned:${ref.revision.versionId}`
    : `${ref.resourceId}:latest`;
}

export function dedupeFileRefs(refs: readonly FileRef[]): FileRef[] {
  const map = new Map<string, FileRef>();
  for (const ref of refs) map.set(fileRefKey(ref), ref);
  return Array.from(map.values());
}

export function formatMessageSummary(msg: Pick<MessageItem, 'body' | 'segments' | 'attachments'>): string {
  const text =
    (msg.segments && msg.segments.length > 0 ? segmentsToPlainText(msg.segments) : msg.body).trim();
  if (text) return text;
  if (msg.attachments.length > 0) {
    return `[文件 × ${msg.attachments.length}]`;
  }
  return '[消息]';
}

export function getDocBadgeMeta(nameOrId: string): { ext: string; toneClass: string } {
  const lower = nameOrId.toLowerCase();
  if (lower.endsWith('.pdf')) return { ext: 'PDF', toneClass: 'bg-rose-600' };
  if (lower.endsWith('.xls') || lower.endsWith('.xlsx') || lower.endsWith('.csv')) {
    return { ext: 'XLS', toneClass: 'bg-emerald-700' };
  }
  if (lower.endsWith('.doc') || lower.endsWith('.docx')) {
    return { ext: 'DOC', toneClass: 'bg-blue-600' };
  }
  if (lower.endsWith('.dwg') || lower.endsWith('.dxf')) {
    return { ext: 'DWG', toneClass: 'bg-indigo-600' };
  }
  return { ext: 'FILE', toneClass: 'bg-slate-600' };
}

export function formatMessageClock(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
}

export function isSameCalendarDay(aIso: string, bIso: string): boolean {
  const a = new Date(aIso);
  const b = new Date(bIso);
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function formatDateDivider(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startTarget = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startToday - startTarget) / 86_400_000);
  if (diffDays === 0) return '今天';
  if (diffDays === 1) return '昨天';
  if (d.getFullYear() === now.getFullYear()) {
    return `${d.getMonth() + 1}月${d.getDate()}日`;
  }
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

export function formatRelativeChatTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startTarget = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startToday - startTarget) / 86_400_000);
  if (diffDays === 0) return formatMessageClock(iso);
  if (diffDays === 1) return '昨天';
  if (d.getFullYear() === now.getFullYear()) {
    return `${d.getMonth() + 1}/${d.getDate()}`;
  }
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
}
