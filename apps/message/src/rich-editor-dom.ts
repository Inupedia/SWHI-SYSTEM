import {
  MENTION_ALL_USER_ID,
  type BusinessResourceRef,
  type MessageSegment,
} from '@swhi/system-contracts';
import { cn } from '@swhi/system-ui';
import {
  CORE_EMOJI_SPLIT_RE,
  getThemeEmojiSrc,
  normalizeCoreEmoji,
  resolveThemedEmojiSize,
} from '@swhi/system-ui/themed-emoji';
import { formatResourceLabel, getAvatarToneClass, getMonogram, matchesPinyinQuery } from './chat-format';
import type { MessageAgentCatalogItem } from './agent-catalog';
import type { ConversationMemberItem } from './api';
import { toAnchorBox, type AnchorBox } from './popover-types';
import {
  createResourceGlyphSvg,
  getResourceIconWellClass,
  getResourceTokenClassName,
  resolveResourceVisualKind,
} from './resource-token-styles';

export interface EditorEmojiTheme {
  themeId: string | null;
  enabled: boolean;
}

export function createThemedEmojiElement(
  emoji: string,
  src: string,
  themeId: string
): HTMLSpanElement {
  const el = document.createElement('span');
  el.contentEditable = 'false';
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', emoji);
  el.dataset.swhiEmoji = emoji;
  el.dataset.slot = 'themed-emoji';
  el.dataset.themeEmoji = themeId;
  el.dataset.emojiChar = emoji;
  const renderedSize = resolveThemedEmojiSize(20);
  el.className = 'mx-[1px] inline-flex shrink-0 select-none items-center justify-center align-[-0.28em]';
  el.style.width = `${renderedSize}px`;
  el.style.height = `${renderedSize}px`;
  const img = document.createElement('img');
  img.src = src;
  img.alt = '';
  img.setAttribute('aria-hidden', 'true');
  img.draggable = false;
  img.style.display = 'block';
  img.style.width = `${renderedSize}px`;
  img.style.height = `${renderedSize}px`;
  img.style.objectFit = 'contain';
  img.style.pointerEvents = 'none';
  img.style.userSelect = 'none';
  el.appendChild(img);
  return el;
}

export function buildNodesForPlainText(
  text: string,
  emojiTheme?: EditorEmojiTheme
): Node[] {
  if (!text) return [];
  if (!emojiTheme?.enabled) return [document.createTextNode(text)];
  const parts = text.split(CORE_EMOJI_SPLIT_RE);
  if (parts.length === 1) return [document.createTextNode(text)];
  const nodes: Node[] = [];
  for (const part of parts) {
    if (!part) continue;
    const canonical = normalizeCoreEmoji(part);
    const src = canonical ? getThemeEmojiSrc(emojiTheme.themeId, canonical) : null;
    if (canonical && src) {
      nodes.push(createThemedEmojiElement(canonical, src, emojiTheme.themeId || 'default'));
    } else {
      nodes.push(document.createTextNode(part));
    }
  }
  return nodes;
}

export function syncEditorThemedEmojisInPlace(
  root: HTMLElement,
  emojiTheme: EditorEmojiTheme
): void {
  // 1. Update or revert existing themed emoji spans
  const existingSpans = Array.from(root.querySelectorAll<HTMLElement>('[data-swhi-emoji]'));
  for (const span of existingSpans) {
    const rawEmoji = span.dataset.swhiEmoji ?? '';
    const canonical = normalizeCoreEmoji(rawEmoji);
    const src =
      emojiTheme.enabled && canonical ? getThemeEmojiSrc(emojiTheme.themeId, canonical) : null;
    if (!src || !canonical) {
      span.replaceWith(document.createTextNode(rawEmoji));
      continue;
    }
    const nextThemeId = emojiTheme.themeId || 'default';
    if (span.dataset.themeEmoji !== nextThemeId) {
      span.dataset.themeEmoji = nextThemeId;
      const img = span.querySelector('img');
      if (img) img.src = src;
    }
  }
  // 2. Upgrade plain Unicode core emojis in text nodes when themed emoji pack is active
  if (!emojiTheme.enabled) return;
  const textNodes: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let cur = walker.nextNode();
  while (cur) {
    const parentEl = cur.parentElement;
    if (parentEl && !parentEl.closest('[data-swhi-resource], [data-swhi-emoji]')) {
      textNodes.push(cur as Text);
    }
    cur = walker.nextNode();
  }
  for (const textNode of textNodes) {
    const raw = textNode.textContent ?? '';
    if (!raw) continue;
    const nodes = buildNodesForPlainText(raw, emojiTheme);
    if (nodes.length === 1 && nodes[0]?.nodeType === Node.TEXT_NODE) continue;
    textNode.replaceWith(...nodes);
  }
}

export function getEditorSelectionRange(ed: HTMLElement | null): Range | null {
  const sel = window.getSelection();
  if (!ed || !sel || sel.rangeCount === 0) return null;
  const r = sel.getRangeAt(0);
  return ed.contains(r.commonAncestorContainer) ? r : null;
}

export function createEditorEndRange(ed: HTMLElement | null): Range | null {
  if (!ed) return null;
  const r = document.createRange();
  r.selectNodeContents(ed);
  r.collapse(false);
  return r;
}

export function getCaretAnchorBox(ed: HTMLElement | null, r: Range | null): AnchorBox {
  if (r && typeof r.getBoundingClientRect === 'function') {
    const rect = r.getBoundingClientRect();
    if (rect.width > 0 || rect.height > 0 || rect.top > 0 || rect.left > 0) {
      return toAnchorBox(rect);
    }
  }
  if (ed) return toAnchorBox(ed.getBoundingClientRect());
  return { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 };
}

export interface MentionMatch {
  range: Range;
  query: string;
}

export const AT_PATTERN = /(?:^|[^A-Za-z0-9._%+@-])@([^\s@，。！？、：；]{0,32})$/u;

export type MentionCandidate =
  | { kind: 'member'; member: ConversationMemberItem }
  | { kind: 'agent'; agent: MessageAgentCatalogItem };

const MENTION_ALL_CANDIDATE: ConversationMemberItem = {
  userId: MENTION_ALL_USER_ID,
  displayName: '所有人',
  subtitle: '通知群内全体成员',
  role: 'owner',
  lastReadSeq: 0,
  joinedAt: '',
};

export function filterMentionCandidates(
  members: readonly ConversationMemberItem[],
  currentUserId: string | null,
  canMentionAll: boolean,
  query: string,
  agents: readonly MessageAgentCatalogItem[] = []
): MentionCandidate[] {
  const matchedMembers = members
    .filter((m) => m.userId !== currentUserId && m.memberKind !== 'agent')
    .filter((m) =>
      matchesPinyinQuery(
        `${m.displayName} ${m.subtitle ?? ''} ${m.departmentPath ?? ''} ${m.username ?? ''}`,
        query
      )
    )
    .map((member): MentionCandidate => ({ kind: 'member', member }));

  const memberCandidates: MentionCandidate[] =
    canMentionAll && matchesPinyinQuery('所有人 all 全体', query)
      ? [{ kind: 'member', member: MENTION_ALL_CANDIDATE }, ...matchedMembers]
      : matchedMembers;

  const matchedAgents = agents
    .filter((agent) =>
      matchesPinyinQuery(
        `${agent.name} ${agent.slug} ${agent.roleLabel} 智能体 智能助手 ai agent`,
        query
      )
    )
    .map((agent): MentionCandidate => ({ kind: 'agent', agent }));

  const q = query.trim().toLowerCase();
  if (!q) {
    return [...memberCandidates, ...matchedAgents];
  }

  const agentPrefixMatches = matchedAgents.filter(
    (c) =>
      c.kind === 'agent' &&
      (c.agent.name.toLowerCase().startsWith(q) || c.agent.slug.toLowerCase().startsWith(q))
  );
  const memberPrefixMatches = memberCandidates.filter(
    (c) =>
      c.kind === 'member' &&
      (c.member.displayName.toLowerCase().startsWith(q) ||
        (c.member.username ?? '').toLowerCase().startsWith(q))
  );

  if (agentPrefixMatches.length > 0 && memberPrefixMatches.length === 0) {
    const prefixSlugs = new Set(
      agentPrefixMatches.map((c) => (c.kind === 'agent' ? c.agent.slug : ''))
    );
    return [
      ...agentPrefixMatches,
      ...matchedAgents.filter((c) => c.kind === 'agent' && !prefixSlugs.has(c.agent.slug)),
      ...memberCandidates,
    ];
  }

  return [...memberCandidates, ...matchedAgents];
}

export function createTokenElement(
  resource: BusinessResourceRef,
  currentUserId: string | null,
  animate = false
): HTMLSpanElement {
  const el = document.createElement('span');
  el.contentEditable = 'false';
  el.dataset.swhiResource = JSON.stringify(resource);
  const isUser = resource.type === 'user';
  const isAll = isUser && resource.id === MENTION_ALL_USER_ID;
  const kind = resolveResourceVisualKind(resource, currentUserId);
  el.dataset.resourceKind = kind;

  el.className = cn(
    'mx-0.5 inline-flex max-w-full cursor-pointer select-all items-center gap-1 align-baseline text-control font-medium leading-snug',
    getResourceTokenClassName(kind),
    animate && 'msg-anim-popin'
  );

  if (isUser) {
    const avatar = document.createElement('span');
    avatar.setAttribute('aria-hidden', 'true');
    avatar.className = cn(
      'inline-flex size-4 shrink-0 items-center justify-center rounded-full text-caption font-semibold leading-none whitespace-nowrap',
      kind === 'mention-self'
        ? 'bg-amber-500/25 text-amber-900 dark:text-amber-100'
        : getAvatarToneClass(resource.id || resource.label || '')
    );
    avatar.textContent = isAll ? '全' : getMonogram(resource.label || resource.id);
    el.appendChild(avatar);
  } else {
    const glyphKind = kind as Exclude<typeof kind, 'mention-self' | 'mention-user'>;
    const well = document.createElement('span');
    well.setAttribute('aria-hidden', 'true');
    well.className = cn('inline-flex shrink-0 items-center justify-center', getResourceIconWellClass(kind));
    well.appendChild(
      createResourceGlyphSvg(
        glyphKind,
        kind === 'project' || kind === 'app' || kind === 'mention-agent' ? 10 : 13
      )
    );
    el.appendChild(well);
  }

  const labelEl = document.createElement('span');
  labelEl.className = 'truncate';
  labelEl.textContent = formatResourceLabel(resource);
  el.appendChild(labelEl);

  return el;
}

export function readSegmentsFromDom(root: HTMLElement): MessageSegment[] {
  const out: MessageSegment[] = [];
  const pushText = (s: string) => {
    if (!s) return;
    const last = out[out.length - 1];
    if (last && last.kind === 'text') last.text += s;
    else out.push({ kind: 'text', text: s });
  };
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      pushText((node.textContent ?? '').replaceAll('\u200b', ''));
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    if (el.dataset.swhiEmoji) {
      pushText(el.dataset.swhiEmoji);
      return;
    }
    if (el.dataset.swhiResource) {
      try {
        const resource = JSON.parse(el.dataset.swhiResource) as BusinessResourceRef;
        out.push({ kind: 'resource', resource });
      } catch {
        // ignore corrupted token
      }
      return;
    }
    if (el.tagName === 'BR') {
      pushText('\n');
      return;
    }
    if (el !== root && (el.tagName === 'DIV' || el.tagName === 'P') && el.previousSibling) {
      pushText('\n');
    }
    for (const child of Array.from(el.childNodes)) walk(child);
  };
  walk(root);
  return out;
}

export function matchAtRangeInEditor(ed: HTMLElement, r: Range | null): MentionMatch | null {
  if (!r || !r.collapsed) return null;
  let node: Node | null = r.startContainer;
  let pos = r.startOffset;
  if (node === ed && pos > 0) {
    node = ed.childNodes[pos - 1] ?? null;
    pos = node?.textContent?.length ?? 0;
  }
  if (!node || node.nodeType !== Node.TEXT_NODE || pos <= 0) return null;
  const before = (node.textContent ?? '').slice(0, pos);
  if (before.endsWith('@@')) return null;
  const match = AT_PATTERN.exec(before);
  if (!match) return null;
  const matchedRange = r.cloneRange();
  matchedRange.setStart(node, pos - match[1]!.length - 1);
  return { range: matchedRange, query: match[1]! };
}

export function findAdjacentTokenForDelete(
  ed: HTMLElement,
  r: Range,
  backward: boolean
): HTMLElement | null {
  if (!r.collapsed) return null;
  let target: Node | null = r.startContainer;
  const offset = r.startOffset;
  if (target === ed) {
    target = ed.childNodes[offset - (backward ? 1 : 0)] ?? null;
  } else if (target.nodeType === Node.TEXT_NODE) {
    const text = target.textContent ?? '';
    if (
      (backward && offset !== 0 && !(offset === 1 && text[0] === ' ')) ||
      (!backward && offset !== text.length)
    ) {
      return null;
    }
    target = backward ? target.previousSibling : target.nextSibling;
  }
  while (target?.nodeType === Node.TEXT_NODE && !(target.textContent ?? '').length) {
    target = backward ? target.previousSibling : target.nextSibling;
  }
  if (target?.nodeType !== Node.ELEMENT_NODE) return null;
  const el = target as HTMLElement;
  return el.dataset.swhiResource ? el : null;
}

export function buildDomNodesFromSegments(
  segments: readonly MessageSegment[],
  currentUserId: string | null,
  emojiTheme?: EditorEmojiTheme
): Node[] {
  const out: Node[] = [];
  for (const seg of segments) {
    if (seg.kind === 'text') {
      out.push(...buildNodesForPlainText(seg.text, emojiTheme));
    } else if (seg.kind === 'code') {
      out.push(document.createTextNode(`\n\`\`\`${seg.language ?? ''}\n${seg.code}\n\`\`\`\n`));
    } else {
      out.push(createTokenElement(seg.resource, currentUserId, false));
    }
  }
  return out;
}

export function removeTokenNodeInEditor(ed: HTMLElement, tokenEl: HTMLElement): Range | null {
  if (!ed.contains(tokenEl)) return null;
  const before = document.createRange();
  before.setStartBefore(tokenEl);
  before.collapse(true);
  const next = tokenEl.nextSibling;
  if (next?.nodeType === Node.TEXT_NODE && next.textContent?.startsWith(' ')) {
    (next as Text).deleteData(0, 1);
  }
  tokenEl.remove();
  ed.normalize();
  return before;
}

export function insertPayloadIntoRange(
  r: Range,
  payload: string | BusinessResourceRef,
  currentUserId: string | null,
  emojiTheme?: EditorEmojiTheme
): void {
  r.deleteContents();
  if (typeof payload === 'string') {
    const nodes = buildNodesForPlainText(payload, emojiTheme);
    if (nodes.length === 0) {
      r.collapse(true);
      return;
    }
    const frag = document.createDocumentFragment();
    for (const node of nodes) frag.appendChild(node);
    const last = nodes[nodes.length - 1]!;
    r.insertNode(frag);
    if (last.nodeType === Node.TEXT_NODE) {
      r.setStart(last, (last.textContent ?? '').length);
    } else {
      r.setStartAfter(last);
    }
  } else {
    const tokenEl = createTokenElement(payload, currentUserId, true);
    r.insertNode(tokenEl);
    const space = document.createTextNode(' ');
    tokenEl.after(space);
    r.setStart(space, 1);
  }
  r.collapse(true);
}

export function insertCodeBlockIntoRange(r: Range): void {
  r.deleteContents();
  const node = document.createTextNode('```\n\n```');
  r.insertNode(node);
  r.setStart(node, 4);
  r.collapse(true);
}
