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

const SLASH_TOKEN_PATTERN = /^(\s*)\/([A-Za-z0-9_\u4e00-\u9fa5-]{0,20})$/u;

/**
 * Matches a `/command` trigger at the start of the editor or at the start of a new line,
 * so URLs or file paths mid-sentence never falsely open the slash command menu.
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
  const lastNewline = before.lastIndexOf('\n');
  if (lastNewline >= 0) {
    const linePrefix = before.slice(lastNewline + 1);
    const match = SLASH_TOKEN_PATTERN.exec(linePrefix);
    if (!match) return null;
    const matchedRange = r.cloneRange();
    matchedRange.setStart(node, lastNewline + 1 + match[1]!.length);
    return { range: matchedRange, query: match[2]! };
  }

  // No newline in current text node: ensure nothing non-whitespace precedes it on the current line.
  const prefixRange = document.createRange();
  prefixRange.setStart(ed, 0);
  prefixRange.setEnd(node, 0);
  const fragment = prefixRange.cloneContents();
  const prevNodes = Array.from(fragment.childNodes);
  for (let i = prevNodes.length - 1; i >= 0; i -= 1) {
    const prev = prevNodes[i]!;
    if (prev.nodeType === Node.ELEMENT_NODE) {
      const el = prev as HTMLElement;
      if (el.tagName === 'BR' || el.tagName === 'DIV' || el.tagName === 'P') break;
      return null;
    }
    if (prev.nodeType === Node.TEXT_NODE) {
      const txt = prev.textContent ?? '';
      const nl = txt.lastIndexOf('\n');
      if (nl >= 0) {
        if (txt.slice(nl + 1).trim().length > 0) return null;
        break;
      }
      if (txt.trim().length > 0) return null;
    }
  }

  const match = SLASH_TOKEN_PATTERN.exec(before);
  if (!match) return null;

  const leadingWsLen = match[1]!.length;
  const matchedRange = r.cloneRange();
  matchedRange.setStart(node, leadingWsLen);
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

const TODO_COMMAND_PREFIX = /^\s*\/todo(?=$|[\s:：])[:：\s]*/i;

function isAssigneeUserResource(ref: BusinessResourceRef): boolean {
  return ref.type === 'user' && ref.id !== MENTION_ALL_USER_ID;
}

/**
 * Detects whether draft segments start with `/todo`.
 * - `/todo` (or `/todo @user` without title) -> `{ mode: 'empty', assigneeUserId }` (opens modal)
 * - `/todo <title> [@assignee]` -> `{ mode: 'inline', title, assigneeUserId, displaySegments }`
 */
export function parseTodoSlashSegments(
  segments: readonly MessageSegment[]
): TodoSlashParseResult | null {
  let firstNonEmptyIdx = -1;
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i]!;
    if (seg.kind === 'text' && seg.text.trim() === '') continue;
    firstNonEmptyIdx = i;
    break;
  }
  if (firstNonEmptyIdx === -1) return null;

  const firstSeg = segments[firstNonEmptyIdx]!;
  if (firstSeg.kind !== 'text') return null;

  const match = TODO_COMMAND_PREFIX.exec(firstSeg.text);
  if (!match) return null;

  const remainderText = firstSeg.text.slice(match[0].length);
  const tailSegments: MessageSegment[] = [];
  if (remainderText.length > 0) {
    tailSegments.push({ kind: 'text', text: remainderText });
  }
  for (let i = firstNonEmptyIdx + 1; i < segments.length; i += 1) {
    tailSegments.push(segments[i]!);
  }

  let assigneeUserId: string | undefined;
  const titleParts: string[] = [];

  for (const seg of tailSegments) {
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

  const rawTitle = titleParts.join(' ').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!rawTitle) {
    return assigneeUserId ? { mode: 'empty', assigneeUserId } : { mode: 'empty' };
  }

  const displaySegments: MessageSegment[] = [];
  if (tailSegments[0]?.kind === 'text') {
    displaySegments.push({
      kind: 'text',
      text: `[待办] ${tailSegments[0].text.replace(/^\s+/, '')}`,
    });
    displaySegments.push(...tailSegments.slice(1));
  } else {
    displaySegments.push({ kind: 'text', text: '[待办] ' }, ...tailSegments);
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
