import { useEffect, useMemo, useState } from 'react';
import type {
  AiAgentToolPolicy,
  AiCallerId,
  AiEffectivePermissionPreviewResponse,
  AiGovernanceScope,
  AiPublishStatus,
  AppAiToolDescriptor,
  AppAiToolId,
} from '@swhi/system-contracts';
import {
  SegmentedControl,
  Spinner,
  ToneBadge,
} from '@swhi/system-ui';
import { AlertTriangle, CheckCircle2, ShieldCheck } from '@swhi/system-ui/icons';
import { previewAgentEffectivePermissionsApi } from '../../api';
import { formatCallerShortLabel } from '../shared/ai-labels';

type AudiencePreviewMode = 'private' | 'shared';

const AUDIENCE_PREVIEW_OPTIONS: ReadonlyArray<{
  value: AudiencePreviewMode;
  label: string;
}> = [
  { value: 'private', label: '私密工作台 / 单聊' },
  { value: 'shared', label: '多人共享群聊' },
];

export interface AgentPermissionPreviewCardProps {
  scope: AiGovernanceScope;
  publishStatus: AiPublishStatus;
  allowedAppIds: readonly AiCallerId[];
  toolPolicy: AiAgentToolPolicy;
  allowedToolIds: readonly AppAiToolId[];
  skillSlugs: readonly string[];
  catalogTools: readonly AppAiToolDescriptor[];
}

export function AgentPermissionPreviewCard({
  scope,
  publishStatus,
  allowedAppIds,
  toolPolicy,
  allowedToolIds,
  skillSlugs,
  catalogTools,
}: AgentPermissionPreviewCardProps) {
  const [audienceMode, setAudienceMode] = useState<AudiencePreviewMode>('private');
  const [preview, setPreview] = useState<AiEffectivePermissionPreviewResponse | null>(null);
  const [loading, setLoading] = useState(false);

  const toolLabelById = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of catalogTools) {
      map.set(item.tool.id, `${item.appName} · ${item.tool.title}`);
    }
    return map;
  }, [catalogTools]);

  const requestKey = JSON.stringify({
    scope,
    publishStatus,
    allowedAppIds: [...allowedAppIds],
    toolPolicy,
    allowedToolIds: [...allowedToolIds],
    skillSlugs: [...skillSlugs],
    audienceMode,
  });

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const parsedPayload = JSON.parse(requestKey) as Parameters<
      typeof previewAgentEffectivePermissionsApi
    >[0];
    const timer = globalThis.setTimeout(() => {
      void previewAgentEffectivePermissionsApi(parsedPayload)
        .then((res) => {
          if (!cancelled) setPreview(res);
        })
        .catch(() => {
          if (!cancelled) setPreview(null);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 120);

    return () => {
      cancelled = true;
      globalThis.clearTimeout(timer);
    };
  }, [requestKey]);

  const fallbackCeilingIds = useMemo(() => {
    if (toolPolicy === 'none') return [];
    if (toolPolicy === 'allowlist') return [...allowedToolIds];
    return catalogTools.map((d) => d.tool.id);
  }, [allowedToolIds, catalogTools, toolPolicy]);

  const ceilingIds = preview?.authorizationCeilingToolIds ?? fallbackCeilingIds;
  const effectiveApps = preview?.effectiveAppIds ?? [...allowedAppIds];
  const disabledApps = preview?.disabledRequestedAppIds ?? [];
  const blockedSkillTools = preview?.blockedSkillTools ?? [];
  const skillActivatedIds = preview?.skillActivatedToolIds ?? [];
  const groupEligible =
    preview?.groupChatEligible ??
    (scope === 'org' &&
      publishStatus === 'published' &&
      (allowedAppIds.length === 0 || allowedAppIds.includes('system.message')));
  const groupReason =
    preview?.groupChatIneligibleReason ??
    (scope !== 'org'
      ? '个人级智能体仅限本人工作台与单聊使用'
      : publishStatus !== 'published'
        ? '尚未正式发布为组织级'
        : null);

  return (
    <div
      data-testid="agent-permission-preview-card"
      className="space-y-3 rounded-lg border border-border/85 bg-muted/20 p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="size-4 text-primary" aria-hidden="true" />
          <span className="text-control font-medium text-foreground">最终生效权限预览</span>
          {loading ? <Spinner className="size-3.5" aria-hidden="true" /> : null}
        </div>
        <SegmentedControl<AudiencePreviewMode>
          size="sm"
          ariaLabel="预览会话受众场景"
          value={audienceMode}
          onValueChange={setAudienceMode}
          options={[...AUDIENCE_PREVIEW_OPTIONS]}
        />
      </div>

      <p className="text-caption text-muted-foreground">
        实际授权上限 = 调用人权限 ∩ 应用准入策略 ∩ 智能体范围 ∩ 会话受众。已挂载 Skill 仅能在该上限内按需激活工具，绝不提权。
      </p>

      <div className="flex flex-wrap items-center gap-2">
        {groupEligible ? (
          <ToneBadge tone="success">群聊协同准入：允许入群</ToneBadge>
        ) : (
          <ToneBadge tone="warning">群聊协同准入：仅限私密会话</ToneBadge>
        )}
        <ToneBadge tone="brand">授权上限工具 {ceilingIds.length} 项</ToneBadge>
        {skillActivatedIds.length > 0 ? (
          <ToneBadge tone="info">Skill 可按需激活 {skillActivatedIds.length} 项</ToneBadge>
        ) : null}
      </div>

      {!groupEligible && groupReason ? (
        <div className="text-caption text-muted-foreground">群聊限制原因：{groupReason}</div>
      ) : null}

      <div className="space-y-1">
        <div className="text-caption font-medium text-muted-foreground">生效应用入口</div>
        <div className="flex flex-wrap gap-1.5">
          {effectiveApps.length > 0 ? (
            effectiveApps.map((appId) => (
              <ToneBadge key={appId} tone="neutral">
                {formatCallerShortLabel(appId)}
              </ToneBadge>
            ))
          ) : (
            <span className="text-caption text-muted-foreground">当前无已启用准入策略的入口</span>
          )}
          {disabledApps.map((appId) => (
            <ToneBadge key={appId} tone="warning">
              {formatCallerShortLabel(appId)}（应用准入未开启）
            </ToneBadge>
          ))}
        </div>
      </div>

      {ceilingIds.length > 0 ? (
        <div className="space-y-1">
          <div className="text-caption font-medium text-muted-foreground">当前可调用工具集</div>
          <div className="flex flex-wrap gap-1.5">
            {ceilingIds.slice(0, 8).map((toolId) => (
              <span
                key={toolId}
                className="inline-flex items-center gap-1 rounded-md border border-border/75 bg-background px-2 py-0.5 text-caption text-foreground"
              >
                <CheckCircle2 className="size-3 shrink-0 text-primary" aria-hidden="true" />
                <span>{toolLabelById.get(toolId) ?? toolId}</span>
              </span>
            ))}
            {ceilingIds.length > 8 ? (
              <ToneBadge tone="neutral">+{ceilingIds.length - 8}</ToneBadge>
            ) : null}
          </div>
        </div>
      ) : null}

      {blockedSkillTools.length > 0 ? (
        <div
          data-testid="agent-blocked-skill-tools"
          className="space-y-1.5 rounded-md border border-warning/35 bg-warning/10 p-2.5"
        >
          <div className="flex items-center gap-1.5 text-caption font-medium text-foreground">
            <AlertTriangle className="size-3.5 shrink-0 text-warning" aria-hidden="true" />
            <span>以下 Skill 声明工具已被授权上限自动拦截（{blockedSkillTools.length} 项）</span>
          </div>
          <ul className="space-y-1 text-caption text-muted-foreground">
            {blockedSkillTools.map((item) => (
              <li key={item.toolId}>
                <span className="font-medium text-foreground">
                  {toolLabelById.get(item.toolId) ?? item.toolId}
                </span>
                <span>（由 {item.declaredBySkills.join('、')} 声明）：{item.reason}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
