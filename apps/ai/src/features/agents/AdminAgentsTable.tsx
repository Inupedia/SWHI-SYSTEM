import type { AiAgentDefinition } from '@swhi/system-contracts';
import {
  Button,
  DropdownMenuItem,
  DropdownMenuSeparator,
  IconButton,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  ToneBadge,
} from '@swhi/system-ui';
import { Pencil, Trash2 } from '@swhi/system-ui/icons';
import {
  AGENT_CATEGORY_LABELS,
  AI_ROLE_LABELS,
  PUBLISH_STATUS_META,
  TOOL_POLICY_LABELS,
  formatCallerShortLabel,
} from '../shared/ai-labels';
import {
  DANGER_MENU_ITEM,
  STAGE_COLUMN,
  StageMetaItem,
  StageRowActions,
  StageRowMeta,
} from '../shared/stage-layout';

export interface AdminAgentsTableProps {
  agents: readonly AiAgentDefinition[];
  togglingSlug: string | null;
  onToggle: (agent: AiAgentDefinition, enabled: boolean) => void;
  onEdit: (agent: AiAgentDefinition) => void;
  onDelete: (agent: AiAgentDefinition) => void;
}

function policyLabel(agent: AiAgentDefinition): string {
  return agent.toolPolicy === 'allowlist'
    ? `${TOOL_POLICY_LABELS.allowlist} · ${agent.allowedToolIds.length} 项`
    : TOOL_POLICY_LABELS[agent.toolPolicy];
}

/**
 * Column priority (by stage width): 智能体 · 启用 · 操作 are always visible;
 * 授权与 Skills from lg, 分类 / 模型角色 from xl, 开放入口 from 3xl.
 * Hidden columns reappear as the primary cell's meta line, so no data is lost.
 */
export function AdminAgentsTable({
  agents,
  togglingSlug,
  onToggle,
  onEdit,
  onDelete,
}: AdminAgentsTableProps) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-full">智能体</TableHead>
          <TableHead className={STAGE_COLUMN.xl}>分类 / 模型角色</TableHead>
          <TableHead className={STAGE_COLUMN['3xl']}>开放入口</TableHead>
          <TableHead className={STAGE_COLUMN.lg}>授权与 Skills</TableHead>
          <TableHead>启用</TableHead>
          <TableHead className="text-right">操作</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {agents.map((agent) => {
          const visibleApps = agent.allowedAppIds.slice(0, 2);
          const hiddenAppCount = Math.max(0, agent.allowedAppIds.length - visibleApps.length);
          const appsText =
            agent.allowedAppIds.length === 0
              ? '未开放入口'
              : `${visibleApps.map(formatCallerShortLabel).join('、')}${
                  hiddenAppCount > 0 ? ` 等 ${agent.allowedAppIds.length} 个入口` : ''
                }`;
          const skillCount = (agent.skillSlugs ?? []).length;
          const statusMeta =
            agent.publishStatus && agent.publishStatus !== 'published'
              ? PUBLISH_STATUS_META[agent.publishStatus]
              : null;

          return (
            <TableRow key={agent.slug} data-testid={`admin-agent-row-${agent.slug}`}>
              <TableCell className="min-w-48 max-w-0">
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="min-w-0 truncate font-medium text-foreground">{agent.name}</span>
                  {agent.builtIn ? <ToneBadge tone="info">内置</ToneBadge> : null}
                  {agent.scope === 'personal' ? <ToneBadge tone="warning">个人级</ToneBadge> : null}
                  {statusMeta ? <ToneBadge tone={statusMeta.tone}>{statusMeta.label}</ToneBadge> : null}
                </div>
                <div className="line-clamp-1 text-caption text-muted-foreground">
                  {agent.description}
                </div>
                <StageRowMeta hideFrom="3xl">
                  <StageMetaItem tier="xl">
                    {AGENT_CATEGORY_LABELS[agent.category]} · {AI_ROLE_LABELS[agent.role]}
                  </StageMetaItem>
                  <StageMetaItem tier="lg" className="tabular">
                    {policyLabel(agent)}
                    {skillCount > 0 ? ` · Skills ${skillCount}` : ''}
                  </StageMetaItem>
                  <StageMetaItem tier="3xl">{appsText}</StageMetaItem>
                </StageRowMeta>
              </TableCell>

              <TableCell className={`whitespace-nowrap ${STAGE_COLUMN.xl}`}>
                <div className="flex items-center gap-1.5">
                  <ToneBadge tone="neutral">{AGENT_CATEGORY_LABELS[agent.category]}</ToneBadge>
                  <span className="text-supporting text-muted-foreground">
                    {AI_ROLE_LABELS[agent.role]}
                  </span>
                </div>
              </TableCell>

              <TableCell className={`whitespace-nowrap ${STAGE_COLUMN['3xl']}`}>
                <div className="flex items-center gap-1">
                  {visibleApps.map((appId) => (
                    <ToneBadge key={appId} tone="neutral">
                      {formatCallerShortLabel(appId)}
                    </ToneBadge>
                  ))}
                  {hiddenAppCount > 0 ? <ToneBadge tone="neutral">+{hiddenAppCount}</ToneBadge> : null}
                </div>
              </TableCell>

              <TableCell className={`whitespace-nowrap ${STAGE_COLUMN.lg}`}>
                <div className="flex items-center gap-1.5">
                  <ToneBadge tone={agent.toolPolicy === 'allowlist' ? 'brand' : 'neutral'}>
                    {policyLabel(agent)}
                  </ToneBadge>
                  {skillCount > 0 ? <ToneBadge tone="info">Skills · {skillCount}</ToneBadge> : null}
                </div>
              </TableCell>

              <TableCell className="whitespace-nowrap">
                <Switch
                  checked={agent.enabled}
                  disabled={togglingSlug === agent.slug}
                  aria-label={`切换 ${agent.name} 启用状态`}
                  onCheckedChange={(checked) => onToggle(agent, checked)}
                />
              </TableCell>

              <TableCell className="whitespace-nowrap text-right">
                <StageRowActions
                  label={`${agent.name} 操作`}
                  inline={
                    <>
                      <Button type="button" size="xs" variant="outline" onClick={() => onEdit(agent)}>
                        <Pencil className="size-3.5" aria-hidden="true" />
                        编排
                      </Button>
                      {!agent.builtIn ? (
                        <IconButton
                          type="button"
                          size="xs"
                          variant="ghost"
                          aria-label={`删除 ${agent.name}`}
                          tooltip="删除自定义智能体"
                          onClick={() => onDelete(agent)}
                        >
                          <Trash2 className="size-3.5 text-destructive" aria-hidden="true" />
                        </IconButton>
                      ) : null}
                    </>
                  }
                  menu={
                    <>
                      <DropdownMenuItem onSelect={() => onEdit(agent)}>
                        <Pencil className="size-3.5" aria-hidden="true" />
                        编排
                      </DropdownMenuItem>
                      {!agent.builtIn ? (
                        <>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            className={DANGER_MENU_ITEM}
                            onSelect={() => onDelete(agent)}
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                            删除
                          </DropdownMenuItem>
                        </>
                      ) : null}
                    </>
                  }
                />
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
