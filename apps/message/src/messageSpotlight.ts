import type {
  ConversationAssetKind,
  ConversationSummary,
  SpotlightCancelCommandEvent,
  SpotlightCommandHandlerResult,
  SpotlightCommandItemInput,
  SpotlightExecuteCommandEvent,
} from '@swhi/system-contracts';
import type { MessageAgentCatalogItem } from './agent-catalog';
import type { ConversationMemberItem } from './api';
import { CONVERSATION_KIND_LABEL } from './chat-format';

export const SPOTLIGHT_CMD_SEARCH_MESSAGES = 'message.search-messages';
export const SPOTLIGHT_CMD_NEW_CHAT = 'message.new-conversation';
export const SPOTLIGHT_CMD_NEW_PROJECT_GROUP = 'message.new-project-group';
export const SPOTLIGHT_CMD_ASSETS_HUB = 'message.assets-hub';
export const SPOTLIGHT_CMD_ARCHIVED = 'message.archived';
export const SPOTLIGHT_CMD_CONVERSATION_SETTINGS = 'message.conversation-settings';
export const SPOTLIGHT_CMD_SHORTCUTS = 'message.shortcuts';
export const SPOTLIGHT_CMD_AI_ASSISTANT = 'message.ai-assistant';
export const SPOTLIGHT_AGENT_CMD_PREFIX = 'message.agent.';
export const SPOTLIGHT_CONV_CMD_PREFIX = 'message.conv.';

export type NewConversationDialogMode = 'default' | 'project';

const MAX_SPOTLIGHT_COMMANDS = 60;
const MAX_TRACKED_CANCELLED = 128;

function clampText(text: string, maxLen: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxLen) return trimmed;
  return `${trimmed.slice(0, Math.max(1, maxLen - 1))}…`;
}

export function buildConversationSpotlightCommandId(conversationId: string): string {
  return `${SPOTLIGHT_CONV_CMD_PREFIX}${conversationId.trim()}`.slice(0, 64);
}

export function buildMessageSpotlightCommands(
  conversations: readonly ConversationSummary[],
  membersByConv: Readonly<Record<string, readonly ConversationMemberItem[]>> = {},
  agents?: readonly MessageAgentCatalogItem[]
): SpotlightCommandItemInput[] {
  const agentCommands: SpotlightCommandItemInput[] =
    agents && agents.length > 0
      ? agents.slice(0, 12).map((agent) => ({
          id:
            agent.slug === 'swhi-assistant'
              ? SPOTLIGHT_CMD_AI_ASSISTANT
              : `${SPOTLIGHT_AGENT_CMD_PREFIX}${agent.slug}`.slice(0, 64),
          title: clampText(`对话 ${agent.name}`, 80),
          subtitle: clampText(agent.description || `${agent.roleLabel}智能体专窗对话`, 120),
          description: clampText(agent.description || '在即时通讯打开该智能体专窗对话', 200),
          group: '智能体',
          keywords: ['智能体', 'AI', 'agent', clampText(agent.name, 32), clampText(agent.slug, 32)],
          mode: 'navigate' as const,
          route: `/agent/${encodeURIComponent(agent.slug)}`,
        }))
      : [
          {
            id: SPOTLIGHT_CMD_AI_ASSISTANT,
            title: '对话 SWHI 智能助手',
            subtitle: '在即时通讯中打开智能体单聊会话（需 AI 中心启用授权）',
            description: '打开或创建即时通讯内置智能体对话窗口，进行流式问答与跨应用协同',
            group: '智能体',
            keywords: ['智能体', '智能助手', 'AI', 'agent', '问答', '助手'],
            mode: 'navigate',
            route: '/agent/swhi-assistant',
          },
        ];

  const coreCommands: SpotlightCommandItemInput[] = [
    {
      id: SPOTLIGHT_CMD_SEARCH_MESSAGES,
      title: '搜索聊天记录',
      subtitle: '跨会话检索消息内容、发言人与附件',
      group: '即时通讯',
      keywords: ['搜索', '消息', '聊天记录', '查找', 'search', 'message', 'IM'],
      mode: 'draft',
      route: '/search',
      input: {
        placeholder: '输入关键词跨会话搜索消息（留空打开搜索窗口）…',
        submitLabel: '搜索消息',
        maxLength: 120,
        required: false,
      },
    },
    {
      id: SPOTLIGHT_CMD_NEW_CHAT,
      title: '发起聊天',
      subtitle: '选人发起私聊或群聊',
      group: '即时通讯',
      keywords: ['发起聊天', '新建', '私聊', '群聊', '消息', 'message', 'IM'],
      mode: 'navigate',
      route: '/new',
    },
    ...agentCommands,
    {
      id: SPOTLIGHT_CMD_NEW_PROJECT_GROUP,
      title: '创建项目群',
      subtitle: '关联工程项目并发起项目协同群',
      group: '即时通讯',
      keywords: ['项目群', '项目', '新建群', 'project', '协同'],
      mode: 'navigate',
      route: '/new?mode=project',
    },
    {
      id: SPOTLIGHT_CMD_ASSETS_HUB,
      title: '文件、链接与任务汇总',
      subtitle: '跨会话查看共享文件、外部链接与协作任务',
      group: '即时通讯',
      keywords: ['文件', '链接', '任务', '汇总', '聚合', '附件', 'assets'],
      mode: 'navigate',
      route: '/assets',
    },
    {
      id: SPOTLIGHT_CMD_ARCHIVED,
      title: '查看已归档会话',
      subtitle: '展开侧栏中的已归档会话列表',
      group: '即时通讯',
      keywords: ['归档', '已归档', 'archived', '历史会话'],
      mode: 'navigate',
      route: '/archived',
    },
    {
      id: SPOTLIGHT_CMD_CONVERSATION_SETTINGS,
      title: '当前会话设置',
      subtitle: '置顶、归档、消息提醒与群聊公告设置',
      group: '即时通讯',
      keywords: ['会话设置', '设置', '置顶', '免打扰', '归档', '群公告', '群名称', 'settings'],
      mode: 'navigate',
      route: '/settings',
    },
    {
      id: SPOTLIGHT_CMD_SHORTCUTS,
      title: '即时通讯快捷键',
      subtitle: '查看会话切换与编辑快捷键说明',
      group: '即时通讯',
      keywords: ['快捷键', '键盘', 'shortcuts', '帮助'],
      mode: 'navigate',
      route: '/shortcuts',
    },
  ];

  const seenIds = new Set<string>(coreCommands.map((cmd) => cmd.id));
  const convBudget = Math.max(0, MAX_SPOTLIGHT_COMMANDS - coreCommands.length);
  const convCommands: SpotlightCommandItemInput[] = [];

  const activeFirst = [
    ...conversations.filter((c) => !c.archivedAt),
    ...conversations.filter((c) => Boolean(c.archivedAt)),
  ];

  for (const conv of activeFirst) {
    if (convCommands.length >= convBudget) break;
    const id = buildConversationSpotlightCommandId(conv.id);
    if (!id || seenIds.has(id)) continue;
    seenIds.add(id);

    const members = membersByConv[conv.id] ?? [];
    const memberNames = members.slice(0, 6).map((m) => clampText(m.displayName, 24));
    const keywords = [
      ...new Set([
        '会话',
        '聊天',
        clampText(conv.title, 40),
        CONVERSATION_KIND_LABEL[conv.kind],
        ...(conv.projectId ? [clampText(conv.projectId, 40)] : []),
        ...memberNames,
      ]),
    ].slice(0, 12);

    const statusBits = [
      conv.kind === 'direct'
        ? '单聊会话'
        : `${CONVERSATION_KIND_LABEL[conv.kind]} · ${conv.memberCount} 人`,
      ...(conv.unreadCount > 0 ? [`${conv.unreadCount > 99 ? '99+' : conv.unreadCount} 条未读`] : []),
      ...(conv.archivedAt ? ['已归档'] : []),
    ];

    convCommands.push({
      id,
      title: clampText(`前往 ${conv.title}`, 80),
      subtitle: clampText(statusBits.join(' · '), 120),
      group: '最近会话',
      keywords,
      mode: 'navigate',
      route: `/conversations/${encodeURIComponent(conv.id)}`,
    });
  }

  return [...coreCommands, ...convCommands];
}

export interface MessageRouteDispatchHandlers {
  onOpenNewDialog: (mode: NewConversationDialogMode) => void;
  onOpenGlobalSearch?: (initialQuery: string) => void;
  onOpenAssetsHub?: () => void;
  onOpenArchived?: () => void;
  onOpenSettings?: () => void;
  onOpenShortcuts?: () => void;
  onSelectUnread?: () => void;
  onOpenRouteTask?: (taskId: string) => void;
  onOpenAgentConversation?: (slug: string) => void;
  onOpenConversation: (conversationId: string, jumpMessageId?: string) => void;
}

export function dispatchMessageRoute(
  route: string,
  handlers: MessageRouteDispatchHandlers
): void {
  const [pathname, rawQuery] = route.split('?');
  const params = rawQuery ? new URLSearchParams(rawQuery) : null;
  if (pathname === '/new') {
    handlers.onOpenNewDialog(params?.get('mode') === 'project' ? 'project' : 'default');
    return;
  }
  if (pathname === '/search') {
    handlers.onOpenGlobalSearch?.(params?.get('q') ?? '');
    return;
  }
  if (pathname === '/assets') {
    handlers.onOpenAssetsHub?.();
    return;
  }
  if (pathname === '/archived') {
    handlers.onOpenArchived?.();
    return;
  }
  if (pathname === '/settings') {
    handlers.onOpenSettings?.();
    return;
  }
  if (pathname === '/shortcuts') {
    handlers.onOpenShortcuts?.();
    return;
  }
  if (pathname === '/unread' || pathname === '/mentions') {
    handlers.onSelectUnread?.();
    return;
  }
  const agentMatch = /^\/agent\/([a-z][a-z0-9-]{1,63})(?:\/)?$/i.exec(pathname ?? '');
  if (agentMatch) {
    handlers.onOpenAgentConversation?.(agentMatch[1]!.toLowerCase());
    return;
  }
  const taskMatch = /^\/tasks\/([^/?#]+)/.exec(route);
  if (taskMatch) {
    handlers.onOpenRouteTask?.(decodeURIComponent(taskMatch[1]!));
    return;
  }
  const convMatch = /^\/conversations\/([^/?#]+)(?:\?(.*))?$/.exec(route);
  if (convMatch) {
    const cid = decodeURIComponent(convMatch[1]!);
    const msgId = convMatch[2] ? new URLSearchParams(convMatch[2]).get('msg') ?? undefined : undefined;
    handlers.onOpenConversation(cid, msgId);
  }
}

export interface MessageSpotlightControllerDeps {
  isAuthenticated: () => boolean;
  getConversations: () => readonly ConversationSummary[];
  onSelectConversation: (conversationId: string) => void;
  onOpenGlobalSearch: (initialQuery?: string) => void;
  onCloseGlobalSearch?: () => void;
  onOpenNewConversation: (mode: NewConversationDialogMode) => void;
  onCloseNewConversation?: () => void;
  onOpenAssetsHub: (tab: ConversationAssetKind) => void;
  onCloseAssetsHub?: () => void;
  onOpenArchived: () => void;
  onOpenCurrentSettings?: () => boolean;
  onCloseCurrentSettings?: () => void;
  onOpenShortcuts: () => void;
  onCloseShortcuts?: () => void;
  onOpenAgentConversation?: (slug: string) => void;
}

export interface MessageSpotlightController {
  executeCommand(invocation: SpotlightExecuteCommandEvent): SpotlightCommandHandlerResult;
  cancelCommand(event: SpotlightCancelCommandEvent): void;
  reset(): void;
}

export function createMessageSpotlightController(
  deps: MessageSpotlightControllerDeps
): MessageSpotlightController {
  const cancelledIds = new Set<string>();
  let lastStaged: { invocationId: string; undo?: () => void } | null = null;

  const rememberCancelled = (invocationId: string) => {
    cancelledIds.add(invocationId);
    if (cancelledIds.size > MAX_TRACKED_CANCELLED) {
      const oldest = cancelledIds.values().next().value;
      if (oldest !== undefined) cancelledIds.delete(oldest);
    }
  };

  return {
    cancelCommand(event: SpotlightCancelCommandEvent) {
      rememberCancelled(event.invocationId);
      if (lastStaged && lastStaged.invocationId === event.invocationId) {
        const undo = lastStaged.undo;
        lastStaged = null;
        undo?.();
      }
    },

    executeCommand(invocation: SpotlightExecuteCommandEvent): SpotlightCommandHandlerResult {
      if (cancelledIds.has(invocation.invocationId)) {
        return {
          status: 'rejected',
          code: 'REJECTED',
          message: '该 Spotlight 命令已取消，未执行',
        };
      }

      if (!deps.isAuthenticated()) {
        return {
          status: 'rejected',
          code: 'UNAUTHORIZED',
          message: '即时通讯会话未就绪，无法执行命令',
        };
      }

      const okStatus: 'draft_ready' | 'accepted' =
        invocation.mode === 'draft' ? 'draft_ready' : 'accepted';

      if (invocation.commandId === SPOTLIGHT_CMD_SEARCH_MESSAGES) {
        const query = invocation.input?.text?.trim() ?? '';
        deps.onOpenGlobalSearch(query);
        lastStaged = {
          invocationId: invocation.invocationId,
          undo: deps.onCloseGlobalSearch,
        };
        return {
          status: okStatus,
          route: query ? `/search?q=${encodeURIComponent(query)}` : '/search',
          message: query ? `正在搜索「${query}」` : '已打开聊天记录搜索',
        };
      }

      if (invocation.commandId === SPOTLIGHT_CMD_NEW_CHAT) {
        deps.onOpenNewConversation('default');
        lastStaged = {
          invocationId: invocation.invocationId,
          undo: deps.onCloseNewConversation,
        };
        return {
          status: okStatus,
          route: '/new',
          message: '已打开发起聊天窗口',
        };
      }

      if (invocation.commandId === SPOTLIGHT_CMD_NEW_PROJECT_GROUP) {
        deps.onOpenNewConversation('project');
        lastStaged = {
          invocationId: invocation.invocationId,
          undo: deps.onCloseNewConversation,
        };
        return {
          status: okStatus,
          route: '/new?mode=project',
          message: '已打开创建项目群窗口',
        };
      }

      if (invocation.commandId === SPOTLIGHT_CMD_ASSETS_HUB) {
        deps.onOpenAssetsHub('files');
        lastStaged = {
          invocationId: invocation.invocationId,
          undo: deps.onCloseAssetsHub,
        };
        return {
          status: okStatus,
          route: '/assets',
          message: '已打开文件、链接与任务汇总',
        };
      }

      if (invocation.commandId === SPOTLIGHT_CMD_ARCHIVED) {
        deps.onOpenArchived();
        lastStaged = { invocationId: invocation.invocationId };
        return {
          status: okStatus,
          route: '/archived',
          message: '已展开已归档会话',
        };
      }

      if (invocation.commandId === SPOTLIGHT_CMD_CONVERSATION_SETTINGS) {
        const opened = deps.onOpenCurrentSettings?.() ?? false;
        if (!opened) {
          return {
            status: 'rejected',
            code: 'TARGET_INVALID',
            message: '当前未选中会话，请先选择一个会话',
          };
        }
        lastStaged = {
          invocationId: invocation.invocationId,
          undo: deps.onCloseCurrentSettings,
        };
        return {
          status: okStatus,
          route: '/settings',
          message: '已打开当前会话设置',
        };
      }

      if (invocation.commandId === SPOTLIGHT_CMD_AI_ASSISTANT) {
        deps.onOpenAgentConversation?.('default');
        lastStaged = { invocationId: invocation.invocationId };
        return {
          status: okStatus,
          route: '/agent/default',
          message: '已打开 SWHI 智能助手会话',
        };
      }

      if (invocation.commandId.startsWith(SPOTLIGHT_AGENT_CMD_PREFIX)) {
        const slug = invocation.commandId.slice(SPOTLIGHT_AGENT_CMD_PREFIX.length).trim();
        if (!slug) {
          return {
            status: 'rejected',
            code: 'TARGET_INVALID',
            message: '目标智能体标识无效',
          };
        }
        deps.onOpenAgentConversation?.(slug);
        lastStaged = { invocationId: invocation.invocationId };
        return {
          status: okStatus,
          route: `/agent/${encodeURIComponent(slug)}`,
          message: '已打开智能体会话',
        };
      }

      if (invocation.commandId === SPOTLIGHT_CMD_SHORTCUTS) {
        deps.onOpenShortcuts();
        lastStaged = {
          invocationId: invocation.invocationId,
          undo: deps.onCloseShortcuts,
        };
        return {
          status: okStatus,
          route: '/shortcuts',
          message: '已打开快捷键速查',
        };
      }

      if (invocation.commandId.startsWith(SPOTLIGHT_CONV_CMD_PREFIX)) {
        const matched = deps
          .getConversations()
          .find((conv) => buildConversationSpotlightCommandId(conv.id) === invocation.commandId);
        if (!matched) {
          return {
            status: 'rejected',
            code: 'TARGET_INVALID',
            message: '目标会话不存在或已离开',
          };
        }
        deps.onSelectConversation(matched.id);
        lastStaged = { invocationId: invocation.invocationId };
        return {
          status: okStatus,
          route: `/conversations/${encodeURIComponent(matched.id)}`,
          message: `已切换到「${matched.title}」`,
        };
      }

      return {
        status: 'rejected',
        code: 'COMMAND_REVOKED',
        message: '未识别或已失效的即时通讯命令',
      };
    },

    reset() {
      cancelledIds.clear();
      lastStaged = null;
    },
  };
}
