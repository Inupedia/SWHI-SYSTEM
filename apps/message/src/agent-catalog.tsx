import React, { useCallback, useEffect, useState } from 'react';
import type { AiAgentSummary, BusinessResourceRef } from '@swhi/system-contracts';
import {
  Button,
  IconButton,
  Popover,
  PopoverContent,
  PopoverTrigger,
  ToneBadge,
} from '@swhi/system-ui';
import { ArrowUpRight, Bot, MessageSquarePlus, Sparkles } from '@swhi/system-ui/icons';
import { fetchMessageAgents } from './agent-actions-client';
import type { ConversationMemberItem } from './api';

export interface MessageAgentCatalogItem {
  slug: string;
  name: string;
  roleLabel: string;
  description: string;
  suggestions: readonly string[];
}

const DEFAULT_AGENT_SUGGESTIONS: readonly string[] = [
  '帮我提炼今日项目例会纪要与待办分工清单',
  '起草一份跨专业技术协调沟通提纲',
  '梳理水利工程初设阶段常见跨专业接口核查项',
];

export const FALLBACK_MESSAGE_AGENT_CATALOG: readonly MessageAgentCatalogItem[] = [
  {
    slug: 'swhi-assistant',
    name: 'SWHI 智能助手',
    roleLabel: '通用协同',
    description: '面向日常工程沟通、会议纪要提炼、跨应用草稿唤起与技术问答的企业智能助手。',
    suggestions: DEFAULT_AGENT_SUGGESTIONS,
  },
  {
    slug: 'hydro-review-specialist',
    name: '水利校审与提资助手',
    roleLabel: '深度推理',
    description: '辅助整理跨专业提资边界参数、三审校审说明与技术报告结构核对。',
    suggestions: [
      '整理溢洪道消能防冲跨专业提资所需边界参数清单',
      '按三审校审要求检查水工结构计算书必备章节',
      '列出大坝渗流稳定复核中需要地质专业确认的指标',
    ],
  },
  {
    slug: 'project-pmo-copilot',
    name: '项目进度协同助理',
    roleLabel: '项目协同',
    description: '协助汇总里程碑待办节点、识别逾期风险并起草跨专业任务催办说明。',
    suggestions: [
      '汇总本周关键里程碑风险并生成跨专业催办话术',
      '把多专业并行提资节点拆解为可跟踪的周计划表格',
      '起草设计变更后的上下游专业同步通知模板',
    ],
  },
];

const CATEGORY_ROLE_LABELS: Record<AiAgentSummary['category'], string> = {
  general: '通用协同',
  engineering: '水利专业',
  project: '项目协同',
  document: '文档规范',
};

export function mapAiAgentToMessageCatalogItem(
  agent: AiAgentSummary
): MessageAgentCatalogItem {
  const roleLabel =
    agent.role === 'reasoning'
      ? '深度推理'
      : agent.role === 'vision'
        ? '视觉多模态'
        : CATEGORY_ROLE_LABELS[agent.category] ?? '智能体';
  const suggestions =
    agent.starters.length > 0
      ? agent.starters.map((s) => s.prompt)
      : (FALLBACK_MESSAGE_AGENT_CATALOG.find((item) => item.slug === agent.slug)?.suggestions ??
        DEFAULT_AGENT_SUGGESTIONS);
  return {
    slug: agent.slug,
    name: agent.name,
    roleLabel,
    description: agent.description,
    suggestions,
  };
}

export function buildAgentMentionResource(
  agent: Pick<MessageAgentCatalogItem, 'slug' | 'name'>
): BusinessResourceRef {
  return {
    v: 1,
    type: 'agent',
    id: agent.slug,
    provider: 'ai.workspace',
    label: agent.name,
  };
}

export function useAvailableMessageAgents(enabled: boolean): {
  agents: readonly MessageAgentCatalogItem[];
  refreshAgents: () => Promise<void>;
} {
  const [agents, setAgents] = useState<readonly MessageAgentCatalogItem[]>(
    FALLBACK_MESSAGE_AGENT_CATALOG
  );

  const refreshAgents = useCallback(async () => {
    try {
      const items = await fetchMessageAgents();
      setAgents(items.map(mapAiAgentToMessageCatalogItem));
    } catch {
      // Keep last known or built-in fallback catalog when offline
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void refreshAgents();
  }, [enabled, refreshAgents]);

  return { agents, refreshAgents };
}

export function resolveConversationAgentProfile(
  conversationName: string,
  members: readonly ConversationMemberItem[],
  agents: readonly MessageAgentCatalogItem[] = FALLBACK_MESSAGE_AGENT_CATALOG
): MessageAgentCatalogItem | null {
  const catalog = agents.length > 0 ? agents : FALLBACK_MESSAGE_AGENT_CATALOG;
  const byTitle = catalog.find((item) => conversationName.trim() === item.name);
  if (byTitle) return byTitle;

  const agentMember = members.find((m) => m.memberKind === 'agent');
  if (!agentMember) return null;
  const matched = catalog.find((item) => agentMember.displayName.includes(item.name));
  if (matched) return matched;
  return {
    slug: 'custom',
    name: agentMember.displayName,
    roleLabel: '智能体',
    description: agentMember.subtitle || '当前会话关联的企业智能体助手，支持实时流式思考与结构化响应。',
    suggestions: DEFAULT_AGENT_SUGGESTIONS,
  };
}

export function AgentMentionToolbarMenu({
  agents = FALLBACK_MESSAGE_AGENT_CATALOG,
  disabled,
  onBeforeOpen,
  onInsertAgent,
  onOpenAgentConversation,
}: {
  agents?: readonly MessageAgentCatalogItem[];
  disabled: boolean;
  onBeforeOpen?: () => void;
  onInsertAgent: (agent: MessageAgentCatalogItem) => void;
  onOpenAgentConversation?: (slug: string) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) onBeforeOpen?.();
        setOpen(next);
      }}
    >
      <PopoverTrigger asChild>
        <IconButton
          type="button"
          size="sm"
          variant={open ? 'secondary' : 'ghost'}
          aria-label="提及智能体"
          tooltip="提及智能体 (@)"
          disabled={disabled}
        >
          <Bot className="size-[19px]" />
        </IconButton>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        sideOffset={8}
        data-message-popover="agent-picker"
        aria-label="选择智能体"
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="w-80 space-y-1 p-2"
      >
        <div className="flex items-center justify-between px-2 py-1 text-caption text-muted-foreground">
          <span className="font-semibold text-foreground">在会话中调用智能体</span>
          <span>流式响应</span>
        </div>
        {agents.length === 0 ? (
          <p className="px-2 py-4 text-center text-caption text-muted-foreground">
            当前暂无已授权即时通讯的启用智能体
          </p>
        ) : (
          agents.map((agent) => (
            <div
              key={agent.slug}
              className="rounded-lg border border-transparent p-2 transition-colors hover:border-border/75 hover:bg-muted/55"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-control font-medium text-foreground">
                  <Sparkles className="size-3.5 text-primary" aria-hidden="true" />
                  <span>{agent.name}</span>
                </span>
                <ToneBadge tone="brand">{agent.roleLabel}</ToneBadge>
              </div>
              <p className="mt-0.5 line-clamp-2 text-caption text-muted-foreground">
                {agent.description}
              </p>
              <div className="mt-2 flex items-center gap-1.5">
                <Button
                  type="button"
                  size="xs"
                  variant="secondary"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onInsertAgent(agent);
                    setOpen(false);
                  }}
                >
                  <MessageSquarePlus className="mr-1 size-3.5" aria-hidden="true" />
                  在当前会话 @提问
                </Button>
                {onOpenAgentConversation ? (
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      onOpenAgentConversation(agent.slug);
                      setOpen(false);
                    }}
                  >
                    专窗对话
                    <ArrowUpRight className="ml-0.5 size-3.5" aria-hidden="true" />
                  </Button>
                ) : null}
              </div>
            </div>
          ))
        )}
      </PopoverContent>
    </Popover>
  );
}
