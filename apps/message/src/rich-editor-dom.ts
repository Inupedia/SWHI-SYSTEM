import {
  MENTION_ALL_USER_ID,
  type BusinessResourceRef,
  type MessageSegment,
} from '@swhi/system-contracts';
import { cn } from '@swhi/system-ui';
import { formatResourceLabel, getAvatarToneClass, getMonogram, matchesPinyinQuery } from './chat-format';
import type { ConversationMemberItem } from './api';
import { toAnchorBox, type AnchorBox } from './popover-types';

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

export const AT_PATTERN = /(?:^|[^A-Za-z0-9._%+@-])@([^\s@，。！？、：；]{0,20})$/u;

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
  query: string
): ConversationMemberItem[] {
  const matchedMembers = members
    .filter((m) => m.userId !== currentUserId)
    .filter((m) =>
      matchesPinyinQuery(
        `${m.displayName} ${m.subtitle ?? ''} ${m.departmentPath ?? ''} ${m.username ?? ''}`,
        query
      )
    );
  if (canMentionAll && matchesPinyinQuery('所有人 all 全体', query)) {
    return [MENTION_ALL_CANDIDATE, ...matchedMembers];
  }
  return matchedMembers;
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
  const isMe = isUser && (isAll || Boolean(currentUserId && resource.id === currentUserId));
  const isTask = resource.type === 'task';

  el.className = cn(
    'mx-0.5 inline-flex max-w-full cursor-pointer select-all items-center gap-1 rounded-md px-1.5 py-0.5 align-baseline text-control font-medium leading-snug',
    isMe
      ? 'bg-amber-500/18 text-amber-800 dark:bg-amber-500/25 dark:text-amber-200'
      : isTask
        ? 'bg-violet-500/14 text-violet-700 dark:bg-violet-500/25 dark:text-violet-200'
        : 'bg-primary/12 text-primary dark:text-blue-200 dark:bg-primary/25',
    animate && 'msg-anim-popin'
  );

  if (isUser) {
    const avatar = document.createElement('span');
    avatar.setAttribute('aria-hidden', 'true');
    avatar.className = cn(
      'inline-flex size-4 shrink-0 items-center justify-center rounded-full text-caption font-semibold leading-none whitespace-nowrap',
      isMe
        ? 'bg-amber-500/25 text-amber-900 dark:text-amber-100'
        : getAvatarToneClass(resource.id || resource.label || '')
    );
    avatar.textContent = isAll ? '全' : getMonogram(resource.label || resource.id);
    el.appendChild(avatar);
  } else {
    const badge = document.createElement('span');
    badge.setAttribute('aria-hidden', 'true');
    badge.className =
      'inline-flex size-4 shrink-0 items-center justify-center rounded bg-current/12 text-caption font-semibold leading-none';
    badge.textContent =
      isTask ? '✓' : resource.type === 'file' || resource.type === 'drawing' ? '📄' : '#';
    el.appendChild(badge);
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
  currentUserId: string | null
): Node[] {
  return segments.map((seg) => {
    if (seg.kind === 'text') return document.createTextNode(seg.text);
    if (seg.kind === 'code') {
      return document.createTextNode(`\n\`\`\`${seg.language ?? ''}\n${seg.code}\n\`\`\`\n`);
    }
    return createTokenElement(seg.resource, currentUserId, false);
  });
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
  currentUserId: string | null
): void {
  r.deleteContents();
  if (typeof payload === 'string') {
    const textNode = document.createTextNode(payload);
    r.insertNode(textNode);
    r.setStart(textNode, textNode.length);
  } else {
    const tokenEl = createTokenElement(payload, currentUserId, true);
    r.insertNode(tokenEl);
    const space = document.createTextNode(' ');
    tokenEl.after(space);
    r.setStart(space, 1);
  }
  r.collapse(true);
}
