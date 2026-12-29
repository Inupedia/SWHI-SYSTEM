import { useMemo, useState } from 'react';
import type { AiAgentSummary } from '@swhi/system-contracts';
import {
  AppPage,
  Button,
  ContentSurface,
  Empty,
  IconButton,
  PageHeader,
  PageToolbar,
  SearchInput,
  SegmentedControl,
  SelectControl,
  ToneBadge,
} from '@swhi/system-ui';
import {
  ArrowUpRight,
  Bot,
  CheckCircle2,
  MessageSquare,
  Pencil,
  Plus,
  Settings,
  ShieldAlert,
  Sparkles,
} from '@swhi/system-ui/icons';
import type { AiAvailabilityWithApps } from '../../api';
import {
  AGENT_CATEGORY_LABELS,
  PUBLISH_STATUS_META,
} from '../shared/ai-labels';
import { AgentEditorSheet } from './AgentEditorSheet';
import { usePersonalAgentDrawer } from './usePersonalAgentDrawer';

type CategoryFilter = 'all' | AiAgentSummary['category'];

const CATEGORY_OPTIONS: ReadonlyArray<{ value: CategoryFilter; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'engineering', label: '水利专业' },
  { value: 'project', label: '项目管理' },
  { value: 'document', label: '文档规范' },
  { value: 'general', label: '通用协同' },
];

export interface AgentDirectoryPanelProps {
  availability: AiAvailabilityWithApps | null;
  agents: readonly AiAgentSummary[];
  currentUserId?: string;
  isAdmin: boolean;
  canOpenApps: boolean;
  onChatInMessage: (agentSlug: string) => void;
  onTryInPlayground: (agentSlug: string, starterPrompt?: string) => void;
  onOpenModelSettings: () => void;
  onOpenPolicies: () => void;
  onAgentsChanged?: () => void;
}

export function AgentDirectoryPanel({
  availability,
  agents,
  currentUserId,
  isAdmin,
  canOpenApps,
  onChatInMessage,
  onTryInPlayground,
  onOpenModelSettings,
  onOpenPolicies,
  onAgentsChanged,
}: AgentDirectoryPanelProps) {
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [query, setQuery] = useState('');
  const personalDrawer = usePersonalAgentDrawer(onAgentsChanged);

  const messagePolicyEnabled = availability?.enabledAppIds.includes('system.message') ?? false;
  const normalizedQuery = query.trim().toLowerCase();

  const filteredAgents = useMemo(() => {
    return agents.filter((agent) => {
      if (category !== 'all' && agent.category !== category) return false;
      if (!normalizedQuery) return true;
      const haystack = [
        agent.name,
        agent.description,
        AGENT_CATEGORY_LABELS[agent.category],
        ...(agent.deliverables ?? []),
        ...(agent.starters ?? []).map((s) => s.title),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [agents, category, normalizedQuery]);

  return (
    <AppPage layout="scroll" width="contained">
      <PageHeader
        title="智能体目录"
        description="按专业职责与标准交付成果选配智能体，或自建挂载个人 Skills 的专属智能体。"
        actions={
          currentUserId ? (
            <Button
              size="sm"
              variant="outline"
              data-testid="ai-create-personal-agent-btn"
              onClick={() => void personalDrawer.openCreatePersonal()}
            >
              <Plus className="size-4" aria-hidden="true" />
              新建个人智能体
            </Button>
          ) : undefined
        }
      />

      {availability && !availability.configured ? (
        <ContentSurface
          variant="card"
          className="flex-none flex-row flex-wrap items-center justify-between gap-3 px-4 py-3"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <ShieldAlert className="size-4 shrink-0 text-warning" aria-hidden="true" />
            <span className="text-control text-foreground">
              {isAdmin
                ? '尚未配置全局模型服务密钥，完成连接后智能体即可在线响应。'
                : '企业 AI 模型连接尚未启用，请联系系统管理员完成配置后使用。'}
            </span>
          </div>
          {isAdmin ? (
            <Button size="sm" onClick={onOpenModelSettings}>
              <Settings className="size-4" aria-hidden="true" />
              配置模型连接
            </Button>
          ) : null}
        </ContentSurface>
      ) : null}

      {agents.length > 0 ? (
        <PageToolbar
          variant="standalone"
          collapseBelow={720}
          start={({ isCompact }) =>
            isCompact ? (
              <SelectControl
                label="按专业分类筛选"
                width="compact"
                value={category}
                onChange={(v: string) => setCategory(v as CategoryFilter)}
                options={CATEGORY_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
              />
            ) : (
              <SegmentedControl<CategoryFilter>
                ariaLabel="按专业分类筛选"
                value={category}
                onValueChange={setCategory}
                options={[...CATEGORY_OPTIONS]}
              />
            )
          }
          search={
            <SearchInput
              value={query}
              onValueChange={setQuery}
              clearable
              placeholder="搜索智能体、专业职责或交付成果…"
            />
          }
        />
      ) : null}

      {agents.length === 0 ? (
        <ContentSurface variant="card">
          <Empty
            fill
            title="暂无已启用的智能体"
            detail="当前暂无可用专业智能体，请确认 AI 中心服务运行正常。"
          />
        </ContentSurface>
      ) : filteredAgents.length === 0 ? (
        <ContentSurface variant="card">
          <Empty
            fill
            variant="search"
            title="未找到匹配的智能体"
            detail="尝试切换专业分类或清空搜索关键词。"
            action={
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setCategory('all');
                  setQuery('');
                }}
              >
                重置筛选
              </Button>
            }
          />
        </ContentSurface>
      ) : (
        <div className="grid grid-cols-1 gap-4 @2xl/ai-stage:grid-cols-2 @5xl/ai-stage:grid-cols-3">
          {filteredAgents.map((agent) => {
            const deliverables = agent.deliverables ?? [];
            const starters = agent.starters ?? [];
            const isPersonal = agent.scope === 'personal';
            const isMyPersonal = Boolean(
              isPersonal && currentUserId && agent.ownerUserId === currentUserId
            );
            const statusMeta =
              isPersonal && agent.publishStatus ? PUBLISH_STATUS_META[agent.publishStatus] : null;
            const workbenchAllowed =
              agent.allowedAppIds.length === 0 || agent.allowedAppIds.includes('ai.workspace');
            const imAllowedByAgent =
              agent.allowedAppIds.length === 0 || agent.allowedAppIds.includes('system.message');
            const canLaunchIm = canOpenApps && imAllowedByAgent && messagePolicyEnabled;

            return (
              <article
                key={agent.id}
                data-testid={`ai-agent-card-${agent.slug}`}
                className="flex flex-col justify-between gap-4 rounded-lg border border-border/85 bg-card p-4 shadow-soft"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Bot className="size-4" aria-hidden="true" />
                      </div>
                      <h3 className="truncate text-section-title font-semibold text-foreground">
                        {agent.name}
                      </h3>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {isPersonal ? <ToneBadge tone="warning">个人</ToneBadge> : null}
                      {statusMeta && agent.publishStatus === 'pending_review' ? (
                        <ToneBadge tone="warning">{statusMeta.label}</ToneBadge>
                      ) : null}
                      <ToneBadge tone="neutral">{AGENT_CATEGORY_LABELS[agent.category]}</ToneBadge>
                      {isMyPersonal ? (
                        <IconButton
                          type="button"
                          size="xs"
                          variant="ghost"
                          aria-label={`编辑个人智能体 ${agent.name}`}
                          tooltip="编排个人智能体与挂载 Skills"
                          onClick={() => void personalDrawer.openEditPersonal(agent.slug)}
                        >
                          <Pencil className="size-3.5" aria-hidden="true" />
                        </IconButton>
                      ) : null}
                    </div>
                  </div>

                  <p className="line-clamp-2 text-supporting leading-relaxed text-muted-foreground">
                    {agent.description}
                  </p>

                  {deliverables.length > 0 ? (
                    <div className="space-y-1.5 pt-0.5">
                      <div className="text-caption font-medium text-muted-foreground">
                        可交付成果
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {deliverables.slice(0, 4).map((item) => (
                          <span
                            key={item}
                            className="inline-flex max-w-full items-center gap-1 rounded-md bg-muted/60 px-2 py-0.5 text-caption text-foreground"
                          >
                            <CheckCircle2
                              className="size-3 shrink-0 text-primary"
                              aria-hidden="true"
                            />
                            <span className="truncate">{item}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {workbenchAllowed && starters.length > 0 ? (
                    <div className="space-y-1 pt-0.5">
                      <div className="text-caption font-medium text-muted-foreground">
                        一键启动任务
                      </div>
                      <div className="space-y-1">
                        {starters.slice(0, 2).map((s) => (
                          <button
                            key={s.title}
                            type="button"
                            data-ui-surface="custom-trigger"
                            onClick={() => onTryInPlayground(agent.slug, s.prompt)}
                            className="group flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-caption text-foreground transition-colors hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <span className="truncate font-medium">{s.title}</span>
                            <ArrowUpRight
                              className="size-3.5 shrink-0 text-muted-foreground transition-colors group-hover:text-primary"
                              aria-hidden="true"
                            />
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>

                <div className="flex items-center gap-2 border-t border-border/70 pt-3">
                  <Button
                    size="sm"
                    variant="default"
                    className="min-w-0 flex-1"
                    disabled={!workbenchAllowed}
                    tooltip={
                      !workbenchAllowed
                        ? '该智能体当前仅限在已授权业务入口或即时通讯调用'
                        : undefined
                    }
                    onClick={() => onTryInPlayground(agent.slug)}
                  >
                    <Sparkles className="size-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">在工作台使用</span>
                  </Button>

                  {!imAllowedByAgent ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="shrink-0"
                      disabled
                      tooltip="该智能体未开启即时通讯调用权限"
                    >
                      <MessageSquare className="size-3.5" aria-hidden="true" />
                      <span>即时通讯</span>
                    </Button>
                  ) : !messagePolicyEnabled ? (
                    isAdmin ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="shrink-0"
                        tooltip="即时通讯尚未开启 AI 准入，点击前往应用准入与配额开启"
                        onClick={onOpenPolicies}
                      >
                        <MessageSquare className="size-3.5" aria-hidden="true" />
                        <span>开启准入</span>
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        className="shrink-0"
                        disabled
                        tooltip="即时通讯 AI 协同尚未由管理员开启准入"
                      >
                        <MessageSquare className="size-3.5" aria-hidden="true" />
                        <span>即时通讯</span>
                      </Button>
                    )
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      className="shrink-0"
                      disabled={!canLaunchIm}
                      tooltip="在即时通讯打开该智能体专窗会话"
                      onClick={() => onChatInMessage(agent.slug)}
                    >
                      <MessageSquare className="size-3.5" aria-hidden="true" />
                      <span>即时通讯</span>
                    </Button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <AgentEditorSheet
        open={personalDrawer.sheetOpen}
        draft={personalDrawer.draft}
        catalogTools={personalDrawer.tools}
        availableSkills={personalDrawer.skills}
        availableChildAgents={agents}
        versions={personalDrawer.versions}
        isAdminMode={false}
        saving={personalDrawer.saving}
        onOpenChange={personalDrawer.setSheetOpen}
        onChange={personalDrawer.setDraft}
        onSave={(status) => void personalDrawer.handleSavePersonal(status)}
        onRollbackVersion={(ver) => void personalDrawer.handleRollbackPersonal(ver)}
        onTryInWorkbench={(slug) => onTryInPlayground(slug)}
        onDelete={() => void personalDrawer.handleDeletePersonal()}
      />
    </AppPage>
  );
}
