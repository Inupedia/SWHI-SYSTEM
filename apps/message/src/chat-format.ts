import {
  buildBusinessResourceKey,
  MENTION_ALL_USER_ID,
  type BusinessResourceRef,
  type ConversationKind,
  type ConversationSummary,
  type FileRef,
  type MessageItem,
  type MessageSegment,
  type SdkUserSummary,
  type UserAvatarSpec,
} from '@swhi/system-contracts';

export const CONVERSATION_KIND_LABEL: Record<ConversationKind, string> = {
  direct: '私聊',
  group: '群聊',
  project: '项目群',
  department: '部门群',
};

const AVATAR_TONES = [
  'bg-sky-500/15 text-sky-700 dark:bg-sky-400/20 dark:text-sky-200',
  'bg-indigo-500/15 text-indigo-700 dark:bg-indigo-400/20 dark:text-indigo-200',
  'bg-teal-500/15 text-teal-700 dark:bg-teal-400/20 dark:text-teal-200',
  'bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-200',
  'bg-amber-500/15 text-amber-800 dark:bg-amber-400/20 dark:text-amber-200',
  'bg-rose-500/15 text-rose-700 dark:bg-rose-400/20 dark:text-rose-200',
  'bg-violet-500/15 text-violet-700 dark:bg-violet-400/20 dark:text-violet-200',
  'bg-cyan-500/15 text-cyan-700 dark:bg-cyan-400/20 dark:text-cyan-200',
] as const;

export function getAvatarToneClass(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_TONES[hash % AVATAR_TONES.length]!;
}

export function buildAvatarByUserId(
  conversations: readonly ConversationSummary[],
  membersByConv: Record<string, ReadonlyArray<{ userId: string; avatar?: UserAvatarSpec | null }>>,
  hostUser: SdkUserSummary | null
): Record<string, UserAvatarSpec | null> {
  const map: Record<string, UserAvatarSpec | null> = {};
  for (const conv of conversations) {
    if (conv.kind === 'direct' && conv.peerUserId && conv.peerAvatar) {
      map[conv.peerUserId] = conv.peerAvatar;
    }
  }
  for (const list of Object.values(membersByConv)) {
    for (const m of list) {
      if (m.avatar !== undefined) {
        map[m.userId] = m.avatar;
      }
    }
  }
  if (hostUser) {
    map[hostUser.id] = hostUser.avatar ?? null;
  }
  return map;
}

export function resolveConversationPeerAvatar(
  conv: Pick<ConversationSummary, 'id' | 'kind' | 'peerUserId' | 'peerAvatar'>,
  avatarByUserId?: Readonly<Record<string, UserAvatarSpec | null>>,
  membersByConv?: Readonly<
    Record<string, ReadonlyArray<{ userId: string; avatar?: UserAvatarSpec | null }>>
  >,
  currentUserId?: string | null
): UserAvatarSpec | null | undefined {
  if (conv.kind !== 'direct') return undefined;
  if (conv.peerUserId) {
    const fromMap = avatarByUserId?.[conv.peerUserId];
    if (fromMap !== undefined) return fromMap;
  }
  if (conv.peerAvatar !== undefined) return conv.peerAvatar;
  const members = membersByConv?.[conv.id];
  const peer = members?.find((m) => m.userId !== currentUserId);
  if (!peer) return undefined;
  return avatarByUserId?.[peer.userId] ?? peer.avatar;
}

export function getMonogram(name: string): string {
  const clean = name.trim();
  if (!clean) return '?';
  if (/[\u4e00-\u9fff]/.test(clean)) {
    return clean.slice(0, 1);
  }
  const parts = clean.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
  }
  return clean.slice(0, 1).toUpperCase();
}

const PINYIN_BOUNDARIES: Array<[string, string]> = [
  ['a', '阿'],
  ['b', '芭'],
  ['c', '擦'],
  ['d', '搭'],
  ['e', '蛾'],
  ['f', '发'],
  ['g', '噶'],
  ['h', '哈'],
  ['j', '击'],
  ['k', '喀'],
  ['l', '垃'],
  ['m', '妈'],
  ['n', '拿'],
  ['o', '哦'],
  ['p', '啪'],
  ['q', '期'],
  ['r', '然'],
  ['s', '撒'],
  ['t', '塌'],
  ['w', '挖'],
  ['x', '昔'],
  ['y', '压'],
  ['z', '匝'],
];

const zhPinyinCollator =
  typeof Intl !== 'undefined'
    ? new Intl.Collator('zh-CN-u-co-pinyin', { sensitivity: 'base' })
    : null;

function getCharPinyinInitial(ch: string): string {
  if (/^[a-z0-9]$/i.test(ch)) return ch.toLowerCase();
  if (!/^[\u4e00-\u9fff]$/.test(ch) || !zhPinyinCollator) return '';
  if (zhPinyinCollator.compare(ch, PINYIN_BOUNDARIES[0]![1]) < 0) return '';
  let letter = 'a';
  for (const [py, boundary] of PINYIN_BOUNDARIES) {
    if (zhPinyinCollator.compare(ch, boundary) >= 0) {
      letter = py;
    } else {
      break;
    }
  }
  return letter;
}

export function getPinyinInitials(text: string): string {
  let out = '';
  for (const ch of text) {
    out += getCharPinyinInitial(ch);
  }
  return out;
}

export function matchesPinyinQuery(text: string, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  if (text.toLowerCase().includes(q)) return true;
  if (/^[a-z0-9]+$/i.test(q)) {
    return getPinyinInitials(text).includes(q);
  }
  return false;
}

export function formatResourceLabel(ref: BusinessResourceRef): string {
  if (ref.type === 'user' && ref.id === MENTION_ALL_USER_ID) return '@所有人';
  const raw = (ref.label || ref.id).trim();
  if (ref.type === 'user' || ref.type === 'agent') return raw.startsWith('@') ? raw : `@${raw}`;
  return raw;
}

export function segmentsToPlainText(segments: readonly MessageSegment[]): string {
  return segments
    .map((seg) => {
      if (seg.kind === 'text') return seg.text;
      if (seg.kind === 'code') {
        return `\n\`\`\`${seg.language ?? ''}\n${seg.code}\n\`\`\`\n`;
      }
      return formatResourceLabel(seg.resource);
    })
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
  return Array.from(map.values());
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

export function formatFileSize(bytes?: number | null): string {
  if (bytes === undefined || bytes === null || !Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

export function formatMessageSummary(
  msg: Pick<MessageItem, 'body' | 'segments' | 'attachments'>
): string {
  const text = (
    msg.segments && msg.segments.length > 0 ? segmentsToPlainText(msg.segments) : msg.body
  ).trim();
  if (text) return text;
  if (msg.attachments.length > 0) {
    return `[文件 × ${msg.attachments.length}]`;
  }
  return '[消息]';
}

export function isMessageEditable(
  msg: Pick<
    MessageItem,
    'senderUserId' | 'senderKind' | 'recalledAt' | 'card' | 'createdAt'
  > & { sendState?: string },
  currentUserId: string | null,
  nowMs = Date.now()
): boolean {
  if (!currentUserId || msg.senderUserId !== currentUserId) return false;
  if (msg.sendState && msg.sendState !== 'sent') return false;
  if ((msg.senderKind ?? 'user') !== 'user') return false;
  if (msg.recalledAt || msg.card) return false;
  const age = nowMs - new Date(msg.createdAt).getTime();
  return Number.isFinite(age) && age <= 24 * 60 * 60 * 1000;
}

export function sortConversationsPinnedFirst(
  list: readonly ConversationSummary[]
): ConversationSummary[] {
  return [...list].sort((a, b) => {
    const aPin = a.pinnedAt ? new Date(a.pinnedAt).getTime() : 0;
    const bPin = b.pinnedAt ? new Date(b.pinnedAt).getTime() : 0;
    if (Boolean(aPin) !== Boolean(bPin)) return bPin ? 1 : -1;
    if (aPin && bPin && aPin !== bPin) return bPin - aPin;
    return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
  });
}

export function computeEffectiveUnreadTotal(
  conversations: readonly ConversationSummary[]
): number {
  let total = 0;
  for (const conv of conversations) {
    if (conv.archivedAt || conv.unreadCount <= 0) continue;
    const level = conv.notifyLevel ?? 'all';
    if (level === 'none') continue;
    if (level === 'mentions' && !conv.hasUnreadMentionMe) continue;
    total += conv.unreadCount;
  }
  return total;
}

export function getDocBadgeMeta(nameOrExt: string): { ext: string; toneClass: string } {
  const lower = nameOrExt.toLowerCase();
  const ext = lower.includes('.') ? (lower.split('.').pop() ?? '') : lower;
  if (ext === 'pdf') return { ext: 'PDF', toneClass: 'bg-rose-600' };
  if (ext === 'xls' || ext === 'xlsx' || ext === 'csv' || ext === 'ods') {
    return { ext: 'XLS', toneClass: 'bg-emerald-700' };
  }
  if (ext === 'doc' || ext === 'docx' || ext === 'odt') {
    return { ext: 'DOC', toneClass: 'bg-blue-600' };
  }
  if (ext === 'ppt' || ext === 'pptx' || ext === 'odp') {
    return { ext: 'PPT', toneClass: 'bg-orange-600' };
  }
  if (ext === 'dwg' || ext === 'dxf') {
    return { ext: 'DWG', toneClass: 'bg-indigo-600' };
  }
  if (ext === 'ifc' || ext === 'rvt') {
    return { ext: 'BIM', toneClass: 'bg-cyan-700' };
  }
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'bmp'].includes(ext)) {
    return { ext: 'IMG', toneClass: 'bg-violet-600' };
  }
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) {
    return { ext: 'ZIP', toneClass: 'bg-amber-700' };
  }
  if (['md', 'txt', 'json', 'yaml', 'yml', 'xml', 'log'].includes(ext)) {
    return { ext: 'TXT', toneClass: 'bg-slate-600' };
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

export function shouldGroupWithPrevious(
  prev: Pick<MessageItem, 'senderUserId' | 'createdAt'> & { sendState?: string },
  curr: Pick<MessageItem, 'senderUserId' | 'createdAt'> & { sendState?: string }
): boolean {
  if (prev.senderUserId !== curr.senderUserId) return false;
  if (prev.sendState === 'failed' || curr.sendState === 'failed') return false;
  if (!isSameCalendarDay(prev.createdAt, curr.createdAt)) return false;
  const dt = new Date(curr.createdAt).getTime() - new Date(prev.createdAt).getTime();
  return Number.isFinite(dt) && dt >= 0 && dt <= 5 * 60_000;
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
