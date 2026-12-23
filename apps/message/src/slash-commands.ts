import {
  MENTION_ALL_USER_ID,
  type BusinessResourceRef,
  type MessageSegment,
} from '@swhi/system-contracts';
import { formatResourceLabel, matchesPinyinQuery } from './chat-format';
import type { MentionMatch } from './rich-editor-dom';

export type SlashCommandId =
  | 'code'
  | 'file'
  | 'task'
  | 'app'
  | 'project'
  | 'todo'
  | 'todo-dialog';

export interface SlashCommandDefinition {
  id: SlashCommandId;
  command: string;
  label: string;
  usage: string;
  description: string;
  keywords: string;
}

export const SLASH_COMMANDS: readonly SlashCommandDefinition[] = [
  {
    id: 'code',
    command: '/code',
    label: '插入代码块',
    usage: '``` 代码块 ```',
    description: '在消息中插入 Markdown 代码块',
    keywords: 'code daima 代码块 代码 snippet markdown',
  },
  {
    id: 'file',
    command: '/file',
    label: '插入文件',
    usage: '从文件中心选择',
    description: '选择企业文件并作为附件发送到当前会话',
    keywords: 'file wenjian fujian 文件 附件 资料 图纸',
  },
  {
    id: 'task',
    command: '/task',
    label: '引用任务',
    usage: '搜索并引用任务',
    description: '搜索并插入协作任务或生产任务引用',
    keywords: 'task renwu 任务 引用 工作项',
  },
  {
    id: 'app',
    command: '/app',
    label: '引用应用',
    usage: '搜索并引用应用',
    description: '搜索并插入系统应用快捷引用',
    keywords: 'app yingyong 应用 模块 工具',
  },
  {
    id: 'project',
    command: '/project',
    label: '引用项目',
    usage: '搜索并引用项目',
    description: '搜索并插入工程项目引用',
    keywords: 'project xiangmu 项目 工程',
  },
  {
    id: 'todo',
    command: '/todo',
    label: '快速创建待办',
    usage: '/todo 标题 [@负责人]',
    description: '发送待办消息并自动关联协作任务，留空回车打开详细设置',
    keywords: 'todo task renwu daiban 任务 待办 新建',
  },
  {
    id: 'todo-dialog',
    command: '/todo 弹窗',
    label: '详细设置待办任务',
    usage: '优先级 · 负责人 · 截止日期',
    description: '打开表单配置完整任务信息，并在当前会话发送待办消息',
    keywords: 'todo task form dialog 表单 详细 优先级 截止 待办 任务',
  },
];

export function filterSlashCommands(query: string): SlashCommandDefinition[] {
  const q = query.trim();
  if (!q) return [...SLASH_COMMANDS];
  return SLASH_COMMANDS.filter((cmd) =>
    matchesPinyinQuery(`${cmd.command} ${cmd.label} ${cmd.keywords}`, q)
  );
}

const SLASH_TOKEN_ANYWHERE_PATTERN =
  /(^|[\s，,。；;：！!？?（([【])\/([A-Za-z0-9_\u4e00-\u9fa5-]{0,20})$/u;

/**
 * Matches a composable `/command` trigger at the start of a line, after whitespace/punctuation,
 * or immediately after an inline resource/@mention token — while never triggering inside URLs
 * (`https://...`) or POSIX paths (`src/app`).
 */
export function matchSlashRangeInEditor(ed: HTMLElement, r: Range | null): MentionMatch | null {
  if (!r || !r.collapsed) return null;
  let node: Node | null = r.startContainer;
  let pos = r.startOffset;
  if (node === ed && pos > 0) {
    node = ed.childNodes[pos - 1] ?? null;
    pos = node?.textContent?.length ?? 0;
  }
  if (!node || node.nodeType !== Node.TEXT_NODE || pos <= 0) return null;

  const before = (node.textContent ?? '').slice(0, pos);
  const match = SLASH_TOKEN_ANYWHERE_PATTERN.exec(before);
  if (!match) return null;

  const slashIdx = match.index + match[1]!.length;
  // When `/` is at offset 0 of a text node, ensure the immediately preceding text (if any) isn't
  // an ASCII path/URL character (inline resource elements like `@user` are always valid boundaries).
  if (slashIdx === 0) {
    const prev = node.previousSibling;
    if (prev && prev.nodeType === Node.TEXT_NODE) {
      const prevTxt = prev.textContent ?? '';
      if (prevTxt.length > 0 && /[A-Za-z0-9_./:-]$/.test(prevTxt)) {
        return null;
      }
    }
  }

  const matchedRange = r.cloneRange();
  matchedRange.setStart(node, slashIdx);
  return { range: matchedRange, query: match[2]! };
}

export type TodoSlashParseResult =
  | {
      mode: 'empty';
      assigneeUserId?: string;
    }
  | {
      mode: 'inline';
      title: string;
      assigneeUserId?: string;
      displaySegments: MessageSegment[];
    };

const TODO_COMMAND_TOKEN_RE = /(^|[\s，,。；;：！!？?])\/todo(?=$|[\s，,。；;：:！!？?])/iu;

function isAssigneeUserResource(ref: BusinessResourceRef): boolean {
  return ref.type === 'user' && ref.id !== MENTION_ALL_USER_ID;
}

function hasOnlyWhitespacePunctuationOrUsers(
  segments: readonly MessageSegment[],
  extraText: string
): boolean {
  if (extraText.replace(/[\s，,。；;：:！!？?]+/g, '').length > 0) return false;
  for (const seg of segments) {
    if (seg.kind === 'text') {
      if (seg.text.replace(/[\s，,。；;：:！!？?]+/g, '').length > 0) return false;
    } else if (seg.kind === 'code') {
      return false;
    } else if (seg.resource.type !== 'user') {
      return false;
    }
  }
  return true;
}

function extractTitleAndAssignee(segments: readonly MessageSegment[]): {
  title: string;
  assigneeUserId?: string;
} {
  let assigneeUserId: string | undefined;
  const titleParts: string[] = [];

  for (const seg of segments) {
    if (seg.kind === 'text') {
      titleParts.push(seg.text);
    } else if (seg.kind === 'resource') {
      if (isAssigneeUserResource(seg.resource)) {
        if (!assigneeUserId) assigneeUserId = seg.resource.id;
      } else if (seg.resource.type !== 'user') {
        titleParts.push(formatResourceLabel(seg.resource));
      }
    }
  }

  const title = titleParts
    .join(' ')
    .replace(/\s+/g, ' ')
    .replace(/^[，,。；;：:\s]+/, '')
    .replace(/[，,。；;：:\s]+$/, '')
    .trim()
    .slice(0, 200);

  return assigneeUserId ? { title, assigneeUserId } : { title };
}

/**
 * Extracts initial title & assignee from the current composer draft (for `/todo 弹窗`
 * or toolbar button composition, e.g., `@林知夏 把某某文档看了` + click Todo).
 */
export function extractDraftTodoDefaults(segments: readonly MessageSegment[]): {
  initialTitle?: string;
  initialAssigneeUserId?: string;
} {
  const cleaned = segments.map((seg) =>
    seg.kind === 'text'
      ? { ...seg, text: seg.text.replace(TODO_COMMAND_TOKEN_RE, '$1') }
      : seg
  );
  const { title, assigneeUserId } = extractTitleAndAssignee(cleaned);
  return {
    ...(title ? { initialTitle: title } : {}),
    ...(assigneeUserId ? { initialAssigneeUserId: assigneeUserId } : {}),
  };
}

/**
 * Detects composable `/todo` commands in draft segments:
 * - Leading: `/todo 核对图纸 [@负责人]` or `@负责人 /todo 核对图纸`
 * - Trailing: `@负责人 把某某文档看了 /todo` or `把某某文档看了，/todo @负责人`
 * - Empty: `/todo` or `/todo @负责人` -> `{ mode: 'empty', assigneeUserId }`
 * Ignores mid-sentence mentions like `今天讨论一下 /todo 功能`.
 */
export function parseTodoSlashSegments(
  segments: readonly MessageSegment[]
): TodoSlashParseResult | null {
  let matchSegIdx = -1;
  let matchExec: RegExpExecArray | null = null;
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i]!;
    if (seg.kind !== 'text') continue;
    const m = TODO_COMMAND_TOKEN_RE.exec(seg.text);
    if (m) {
      matchSegIdx = i;
      matchExec = m;
      break;
    }
  }
  if (matchSegIdx === -1 || !matchExec) return null;

  const targetText = (segments[matchSegIdx] as Extract<MessageSegment, { kind: 'text' }>).text;
  const delimLen = matchExec[1]!.length;
  const cmdStart = matchExec.index + delimLen;
  const cmdEnd = cmdStart + 5; // "/todo".length
  const beforeCmd = targetText.slice(0, cmdStart);
  const afterCmd = targetText.slice(cmdEnd);

  const segsBefore = segments.slice(0, matchSegIdx);
  const segsAfter = segments.slice(matchSegIdx + 1);

  const isLeading = hasOnlyWhitespacePunctuationOrUsers(segsBefore, beforeCmd);
  const isTrailing = hasOnlyWhitespacePunctuationOrUsers(segsAfter, afterCmd);
  if (!isLeading && !isTrailing) return null;

  const cleanedBefore = isTrailing
    ? beforeCmd.replace(/[，,。；;：:\s]+$/, '')
    : beforeCmd;
  const cleanedAfter = isLeading
    ? afterCmd.replace(/^[:：\s]+/, '')
    : afterCmd.replace(/^[，,。；;：:\s]+/, '');

  const joinedReplacement =
    cleanedBefore && cleanedAfter && !/\s$/.test(cleanedBefore) && !/^\s/.test(cleanedAfter)
      ? `${cleanedBefore} ${cleanedAfter}`
      : `${cleanedBefore}${cleanedAfter}`;

  const cleanedSegments: MessageSegment[] = [];
  for (let i = 0; i < segments.length; i += 1) {
    if (i === matchSegIdx) {
      if (joinedReplacement.length > 0) {
        cleanedSegments.push({ kind: 'text', text: joinedReplacement });
      }
    } else {
      cleanedSegments.push(segments[i]!);
    }
  }

  // Trim dangling whitespace-only text segments at boundaries
  while (cleanedSegments[0]?.kind === 'text' && cleanedSegments[0].text.trim() === '') {
    cleanedSegments.shift();
  }
  while (
    cleanedSegments.length > 0 &&
    cleanedSegments[cleanedSegments.length - 1]?.kind === 'text' &&
    (cleanedSegments[cleanedSegments.length - 1] as Extract<MessageSegment, { kind: 'text' }>).text.trim() === ''
  ) {
    cleanedSegments.pop();
  }

  const { title: rawTitle, assigneeUserId } = extractTitleAndAssignee(cleanedSegments);
  if (!rawTitle) {
    return assigneeUserId ? { mode: 'empty', assigneeUserId } : { mode: 'empty' };
  }

  const displaySegments: MessageSegment[] = [];
  if (cleanedSegments[0]?.kind === 'text') {
    displaySegments.push({
      kind: 'text',
      text: `[待办] ${cleanedSegments[0].text.replace(/^\s+/, '')}`,
    });
    displaySegments.push(...cleanedSegments.slice(1));
  } else {
    displaySegments.push({ kind: 'text', text: '[待办] ' }, ...cleanedSegments);
  }

  return {
    mode: 'inline',
    title: rawTitle,
    ...(assigneeUserId ? { assigneeUserId } : {}),
    displaySegments,
  };
}

export function buildTodoMessageSegments(
  title: string,
  assigneeUserId?: string,
  assigneeLabel?: string
): MessageSegment[] {
  const segments: MessageSegment[] = [{ kind: 'text', text: `[待办] ${title}` }];
  if (assigneeUserId) {
    segments.push(
      { kind: 'text', text: ' ' },
      {
        kind: 'resource',
        resource: {
          v: 1,
          type: 'user',
          id: assigneeUserId,
          provider: 'system.platform',
          label: assigneeLabel || assigneeUserId,
        },
      }
    );
  }
  return segments;
}

export function createClientMessageId(): string {
  const c = globalThis.crypto;
  if (typeof c?.randomUUID === 'function') {
    return c.randomUUID();
  }
  if (typeof c?.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    c.getRandomValues(bytes);
    bytes[6] = (bytes[6]! & 0x0f) | 0x40;
    bytes[8] = (bytes[8]! & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return `msg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
