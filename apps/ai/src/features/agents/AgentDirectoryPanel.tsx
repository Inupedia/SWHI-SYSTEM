import type { AiAgentSummary } from '@swhi/system-contracts';
import {
  AppPage,
  Button,
  Card,
  CardContent,
  EmptyHeader,
  EmptyMedia,
  EmptyState,
  EmptyTitle,
  EmptyDescription,
  PageHeader,
  ToneBadge,
} from '@swhi/system-ui';
import {
  ArrowUpRight,
  Bot,
  CheckCircle2,
  FlaskConical,
  MessageSquare,
  Settings,
  ShieldAlert,
} from '@swhi/system-ui/icons';
import type { AiAvailabilityWithApps } from '../../api';

const CATEGORY_LABELS: Record<AiAgentSummary['category'], string> = {
  general: '通用协同',
  engineering: '水利专业',
  project: '项目管理',
  document: '文档规范',
};

const ROLE_LABELS: Record<AiAgentSummary['role'], string> = {
  chat: '标准对话',
  reasoning: '深度推理',
  vision: '视觉多模态',
  structured: '结构化抽取',
};

export interface AgentDirectoryPanelProps {
  availability: AiAvailabilityWithApps | null;
  agents: readonly AiAgentSummary[];
  isAdmin: boolean;
  canOpenApps: boolean;
  onChatInMessage: (agentSlug: string) => void;
  onTryInPlayground: (agentSlug: string) => void;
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
  onOpenModelSettings,
  onOpenPolicies,
}: AgentDirectoryPanelProps) {
  const messageEnabled = availability?.enabledAppIds.includes('system.message') ?? false;
  const spotlightEnabled = availability?.enabledAppIds.includes('system.spotlight') ?? false;

  return (
    <AppPage layout="scroll" width="contained">
      <PageHeader
        title="智能体目录"
        description="企业统一托管的专业智能体。日常沟通可在即时通讯中直接发起或 @智能体，模型调试可使用沙盒。"
        actions={
          isAdmin ? (
            <>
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

      {/* Platform Readiness Summary Banner */}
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
                当前已开启准入应用（<span className="tabular">{availability?.enabledAppIds.length ?? 0}</span>）：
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
          {agents.map((agent) => (
            <Card
              key={agent.id}
              data-testid={`ai-agent-card-${agent.slug}`}
              className="flex flex-col justify-between border-border/85 bg-card shadow-soft"
            >
              <CardContent className="flex flex-1 flex-col justify-between gap-4 p-4">
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Bot className="size-4" aria-hidden="true" />
                      </div>
                      <div>
                        <h3 className="text-control font-semibold text-foreground">{agent.name}</h3>
                        <span className="text-caption text-muted-foreground">@{agent.slug}</span>
                      </div>
                    </div>
                    <ToneBadge tone="neutral">{CATEGORY_LABELS[agent.category]}</ToneBadge>
                  </div>

                  <p className="text-supporting leading-relaxed text-muted-foreground">
                    {agent.description}
                  </p>
                </div>

                <div className="space-y-3 border-t border-border/70 pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-caption text-muted-foreground">
                      模型角色：{ROLE_LABELS[agent.role]}
                    </span>
                    {agent.builtIn ? <ToneBadge tone="info">内置</ToneBadge> : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="default"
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
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => onTryInPlayground(agent.slug)}
                    >
                      <FlaskConical className="size-3.5" aria-hidden="true" />
                      沙盒试调
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </AppPage>
  );
}
