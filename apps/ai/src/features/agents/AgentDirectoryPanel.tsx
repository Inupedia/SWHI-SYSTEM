import type { AiAgentSummary } from '@swhi/system-contracts';
import {
  AppPage,
  Button,
  Card,
  CardContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyState,
  EmptyTitle,
  PageHeader,
  ToneBadge,
} from '@swhi/system-ui';
import {
  ArrowUpRight,
  Bot,
  CheckCircle2,
  MessageSquare,
  Settings,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
} from '@swhi/system-ui/icons';
import type { AiAvailabilityWithApps } from '../../api';

const CATEGORY_LABELS: Record<AiAgentSummary['category'], string> = {
  general: '通用协同',
  engineering: '水利专业',
  project: '项目管理',
  document: '文档规范',
};

export interface AgentDirectoryPanelProps {
  availability: AiAvailabilityWithApps | null;
  agents: readonly AiAgentSummary[];
  isAdmin: boolean;
  canOpenApps: boolean;
  onChatInMessage: (agentSlug: string) => void;
  onTryInPlayground: (agentSlug: string, starterPrompt?: string) => void;
  onOpenAdminAgents?: () => void;
  onOpenModelSettings: () => void;
  onOpenPolicies: () => void;
}

export function AgentDirectoryPanel({
  availability,
  agents,
  isAdmin,
  canOpenApps,
  onChatInMessage,
  onTryInPlayground,
  onOpenAdminAgents,
  onOpenModelSettings,
  onOpenPolicies,
}: AgentDirectoryPanelProps) {
  const messageEnabled = availability?.enabledAppIds.includes('system.message') ?? false;
  const spotlightEnabled = availability?.enabledAppIds.includes('system.spotlight') ?? false;

  return (
    <AppPage layout="scroll" width="contained">
      <PageHeader
        title="智能体目录"
        description="围绕实际工程与管理任务配置的专业智能体。可直接在个人工作台独立执行任务，或在即时通讯中与团队协同。"
        actions={
          isAdmin ? (
            <>
              {onOpenAdminAgents ? (
                <Button variant="outline" onClick={onOpenAdminAgents}>
                  <SlidersHorizontal className="size-4" aria-hidden="true" />
                  编排管理
                </Button>
              ) : null}
              <Button variant="outline" onClick={onOpenPolicies}>
                应用准入与配额
              </Button>
              <Button onClick={onOpenModelSettings}>
                <Settings className="size-4" aria-hidden="true" />
                配置模型连接
              </Button>
            </>
          ) : undefined
        }
      />

      {isAdmin ? (
        <Card className="border-border/85 bg-card shadow-soft">
          <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4">
            <div className="flex items-start gap-3">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                {availability?.configured ? (
                  <CheckCircle2 className="size-5" aria-hidden="true" />
                ) : (
                  <ShieldAlert className="size-5 text-warning" aria-hidden="true" />
                )}
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-control font-semibold text-foreground">
                    {availability?.configured
                      ? `模型服务已就绪 · ${availability.providerLabel ?? ''}`
                      : '尚未配置全局模型服务商密钥'}
                  </span>
                  {availability?.defaultModel ? (
                    <ToneBadge tone="brand">{availability.defaultModel}</ToneBadge>
                  ) : null}
                  {availability?.supportsVision ? (
                    <ToneBadge tone="success">支持视觉多模态</ToneBadge>
                  ) : null}
                </div>
                <p className="text-supporting text-muted-foreground">
                  当前已开启准入应用（
                  <span className="tabular">{availability?.enabledAppIds.length ?? 0}</span>）：
                  {availability && availability.enabledAppIds.length > 0
                    ? ` ${availability.enabledAppIds.join(' · ')}`
                    : ' 暂无'}
                  {!spotlightEnabled || !messageEnabled
                    ? '（Spotlight / 即时通讯可由管理员在「应用准入与配额」中按需开启）'
                    : ''}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : availability && !availability.configured ? (
        <Card className="border-border/85 bg-card shadow-soft">
          <CardContent className="flex items-center gap-3 p-4">
            <ShieldAlert className="size-5 shrink-0 text-warning" aria-hidden="true" />
            <p className="text-supporting text-muted-foreground">
              企业 AI 助手尚未启用模型服务连接，请联系系统管理员完成配置后使用。
            </p>
          </CardContent>
        </Card>
      ) : null}

      {agents.length === 0 ? (
        <EmptyState>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Bot className="size-6" aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>暂无已启用的智能体</EmptyTitle>
            <EmptyDescription>当前暂无可用专业智能体，请确认 AI 中心服务运行正常。</EmptyDescription>
          </EmptyHeader>
        </EmptyState>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {agents.map((agent) => {
            const deliverables = agent.deliverables ?? [];
            const starters = agent.starters ?? [];
            const workbenchAllowed =
              agent.allowedAppIds.length === 0 || agent.allowedAppIds.includes('ai.workspace');
            return (
              <Card
                key={agent.id}
                data-testid={`ai-agent-card-${agent.slug}`}
                className="flex flex-col justify-between border-border/85 bg-card shadow-soft"
              >
                <CardContent className="flex flex-1 flex-col justify-between gap-4 p-4">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                          <Bot className="size-4" aria-hidden="true" />
                        </div>
                        <div>
                          <h3 className="text-control font-semibold text-foreground">
                            {agent.name}
                          </h3>
                          <span className="text-caption text-muted-foreground">@{agent.slug}</span>
                        </div>
                      </div>
                      <ToneBadge tone="neutral">{CATEGORY_LABELS[agent.category]}</ToneBadge>
                    </div>

                    <p className="text-supporting leading-relaxed text-muted-foreground">
                      {agent.description}
                    </p>

                    {deliverables.length > 0 ? (
                      <div className="space-y-1.5 rounded-lg border border-border/70 bg-muted/30 p-2.5">
                        <div className="text-caption font-medium text-foreground">可交付成果</div>
                        <ul className="space-y-1">
                          {deliverables.slice(0, 4).map((item) => (
                            <li
                              key={item}
                              className="flex items-start gap-1.5 text-caption text-muted-foreground"
                            >
                              <CheckCircle2
                                className="mt-0.5 size-3.5 shrink-0 text-primary"
                                aria-hidden="true"
                              />
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {workbenchAllowed && starters.length > 0 ? (
                      <div className="space-y-1.5">
                        <div className="text-caption font-medium text-muted-foreground">
                          常见任务一键启动
                        </div>
                        <div className="flex flex-col gap-1.5">
                          {starters.slice(0, 2).map((s) => (
                            <button
                              key={s.title}
                              type="button"
                              data-ui-surface="custom-trigger"
                              onClick={() => onTryInPlayground(agent.slug, s.prompt)}
                              className="flex items-center justify-between gap-2 rounded-lg border border-border/75 bg-background px-2.5 py-1.5 text-left text-caption text-foreground transition-colors hover:bg-muted/70"
                            >
                              <span className="truncate font-medium">{s.title}</span>
                              <ArrowUpRight
                                className="size-3.5 shrink-0 text-muted-foreground"
                                aria-hidden="true"
                              />
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 border-t border-border/70 pt-3">
                    <Button
                      size="sm"
                      variant="default"
                      disabled={!workbenchAllowed}
                      tooltip={!workbenchAllowed ? '该智能体当前仅限在已授权业务入口或即时通讯调用' : undefined}
                      onClick={() => onTryInPlayground(agent.slug)}
                    >
                      <Sparkles className="size-3.5" aria-hidden="true" />
                      在工作台使用
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!canOpenApps}
                      tooltip={
                        !messageEnabled
                          ? '打开即时通讯（需管理员开启即时通讯 AI 准入后方可在线回复）'
                          : undefined
                      }
                      onClick={() => onChatInMessage(agent.slug)}
                    >
                      <MessageSquare className="size-3.5" aria-hidden="true" />
                      在即时通讯中对话
                      <ArrowUpRight className="size-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </AppPage>
  );
}
