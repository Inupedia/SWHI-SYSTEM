import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AiAgentDefinition,
  AiPublishStatus,
  AiSkillSummary,
  AiVersionSnapshotItem,
  AppAiToolDescriptor,
} from '@swhi/system-contracts';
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
  Spinner,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  ToneBadge,
  notify,
  useConfirm,
} from '@swhi/system-ui';
import { Pencil, Plus, Trash2 } from '@swhi/system-ui/icons';
import {
  decideAdminAgentPromotionApi,
  deleteAdminAgentApi,
  describeAiError,
  fetchAdminAgentsApi,
  fetchAdminToolCatalogApi,
  fetchAiAgentVersionsApi,
  fetchAiSkillsApi,
  rollbackAdminAgentApi,
  upsertAdminAgentApi,
} from '../../api';
import {
  AGENT_CATEGORY_LABELS,
  AI_ROLE_LABELS,
  PUBLISH_STATUS_META,
  TOOL_POLICY_LABELS,
  formatCallerShortLabel,
} from '../shared/ai-labels';
import {
  AgentEditorSheet,
  createEmptyAgentDraft,
  toAgentDraftForm,
  type AgentDraftForm,
} from './AgentEditorSheet';

type StatusFilter = 'all' | 'enabled' | 'disabled' | 'pending';

const STATUS_FILTER_OPTIONS: ReadonlyArray<{ value: StatusFilter; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'enabled', label: '已启用' },
  { value: 'disabled', label: '已停用' },
  { value: 'pending', label: '待审批升级' },
];

export function AdminAgentsPanel({
  onSaved,
  onTryInWorkbench,
}: {
  onSaved?: () => void;
  onTryInWorkbench?: (slug: string) => void;
}) {
  const confirm = useConfirm();
  const [agents, setAgents] = useState<AiAgentDefinition[]>([]);
  const [catalogTools, setCatalogTools] = useState<AppAiToolDescriptor[]>([]);
  const [skills, setSkills] = useState<AiSkillSummary[]>([]);
  const [versions, setVersions] = useState<AiVersionSnapshotItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [togglingSlug, setTogglingSlug] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [query, setQuery] = useState('');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [draft, setDraft] = useState<AgentDraftForm | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [items, liveTools, skillItems] = await Promise.all([
        fetchAdminAgentsApi(),
        fetchAdminToolCatalogApi().catch(() => [] as AppAiToolDescriptor[]),
        fetchAiSkillsApi().catch(() => [] as AiSkillSummary[]),
      ]);
      setAgents(items);
      setCatalogTools(liveTools);
      setSkills(skillItems);
    } catch (err) {
      notify.error(describeAiError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filteredAgents = useMemo(() => {
    const q = query.trim().toLowerCase();
    return agents.filter((a) => {
      if (statusFilter === 'enabled' && !a.enabled) return false;
      if (statusFilter === 'disabled' && a.enabled) return false;
      if (statusFilter === 'pending' && a.publishStatus !== 'pending_review') return false;
      if (!q) return true;
      return [a.name, a.slug, a.description, AGENT_CATEGORY_LABELS[a.category]]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [agents, query, statusFilter]);

  const handleOpenCreate = () => {
    setVersions([]);
    setDraft(createEmptyAgentDraft(catalogTools.map((d) => d.tool.id), 'org'));
    setSheetOpen(true);
  };

  const handleOpenEdit = (agent: AiAgentDefinition) => {
    setVersions([]);
    setDraft(toAgentDraftForm(agent));
    setSheetOpen(true);
    void fetchAiAgentVersionsApi(agent.slug)
      .then((list) => setVersions(list))
      .catch(() => setVersions([]));
  };

  const handleQuickToggle = async (agent: AiAgentDefinition, enabled: boolean) => {
    setTogglingSlug(agent.slug);
    try {
      const saved = await upsertAdminAgentApi({
        slug: agent.slug,
        name: agent.name,
        description: agent.description,
        category: agent.category,
        role: agent.role,
        systemPrompt: agent.systemPrompt,
        allowedAppIds: agent.allowedAppIds,
        toolPolicy: agent.toolPolicy,
        allowedToolIds: agent.allowedToolIds,
        skillSlugs: agent.skillSlugs ?? [],
        allowedChildAgentSlugs: agent.allowedChildAgentSlugs ?? [],
        maxDelegationDepth: agent.maxDelegationDepth ?? 0,
        deliverables: agent.deliverables,
        starters: agent.starters,
        enabled,
      });
      setAgents((prev) => prev.map((item) => (item.slug === saved.slug ? saved : item)));
      notify.success(`已${enabled ? '启用' : '停用'}「${saved.name}」`);
      onSaved?.();
    } catch (err) {
      notify.error(describeAiError(err));
    } finally {
      setTogglingSlug(null);
    }
  };

  const handleSave = async (overrideStatus?: AiPublishStatus) => {
    if (!draft) return;
    if (!draft.slug.trim() || !draft.name.trim() || !draft.systemPrompt.trim()) {
      notify.error('请完整填写显示名称、唯一标识与系统提示词');
      return;
    }
    if (draft.allowedAppIds.length === 0) {
      notify.error('请至少选择一个允许调用的应用入口');
      return;
    }
    setSaving(true);
    try {
      const saved = await upsertAdminAgentApi({
        slug: draft.slug.trim(),
        name: draft.name.trim(),
        description: draft.description.trim() || `${draft.name.trim()}专业助手`,
        category: draft.category,
        role: draft.role,
        systemPrompt: draft.systemPrompt,
        allowedAppIds: draft.allowedAppIds,
        toolPolicy: draft.toolPolicy,
        allowedToolIds: draft.allowedToolIds,
        skillSlugs: draft.skillSlugs,
        allowedChildAgentSlugs: draft.allowedChildAgentSlugs,
        maxDelegationDepth: draft.maxDelegationDepth,
        deliverables: draft.deliverables.slice(0, 6),
        starters: draft.starters.slice(0, 4),
        ...(overrideStatus ? { publishStatus: overrideStatus } : {}),
        enabled: draft.enabled,
      });
      notify.success(`已保存智能体「${saved.name}」（v${saved.currentVersion ?? 1}）`);
      setSheetOpen(false);
      await loadAll();
      onSaved?.();
    } catch (err) {
      notify.error(describeAiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleRollback = async (targetVersion: number) => {
    if (!draft) return;
    setSaving(true);
    try {
      const saved = await rollbackAdminAgentApi(draft.slug, targetVersion);
      setVersions(await fetchAiAgentVersionsApi(saved.slug).catch(() => []));
      setDraft(toAgentDraftForm(saved));
      notify.success(`已回滚至 v${targetVersion}，生成新快照 v${saved.currentVersion ?? 1}`);
      await loadAll();
      onSaved?.();
    } catch (err) {
      notify.error(describeAiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDecidePromotion = async (decision: 'approve' | 'reject') => {
    if (!draft) return;
    setSaving(true);
    try {
      const saved = await decideAdminAgentPromotionApi(draft.slug, decision);
      notify.success(
        decision === 'approve' ? `已批准「${saved.name}」发布为组织级` : `已驳回「${saved.name}」升级申请`
      );
      setSheetOpen(false);
      await loadAll();
      onSaved?.();
    } catch (err) {
      notify.error(describeAiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAgent = async (target: { slug: string; name: string; builtIn: boolean }) => {
    if (target.builtIn) return;
    const ok = await confirm({
      title: `删除自定义智能体「${target.name}」？`,
      description: '删除后该智能体将从目录与即时通讯会话中移除。',
      confirmLabel: '确认删除',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await deleteAdminAgentApi(target.slug);
      notify.success(`已删除「${target.name}」`);
      setSheetOpen(false);
      setDraft(null);
      await loadAll();
      onSaved?.();
    } catch (err) {
      notify.error(describeAiError(err));
    }
  };

  return (
    <AppPage layout="scroll" width="contained">
      <PageHeader
        title="智能体编排管理"
        description="集中治理企业智能体的开放入口、授权上限、按需加载 Skills、版本快照与个人智能体升级审批。"
        actions={
          <Button data-testid="ai-create-agent-btn" onClick={handleOpenCreate}>
            <Plus className="size-4" aria-hidden="true" />
            新建智能体
          </Button>
        }
      />

      <ContentSurface variant="card">
        <PageToolbar
          variant="attached"
          collapseBelow={640}
          start={({ isCompact }) =>
            isCompact ? (
              <SelectControl
                label="按启用状态筛选"
                width="narrow"
                value={statusFilter}
                onChange={(v: string) => setStatusFilter(v as StatusFilter)}
                options={STATUS_FILTER_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
              />
            ) : (
              <SegmentedControl<StatusFilter>
                ariaLabel="按启用状态筛选"
                value={statusFilter}
                onValueChange={setStatusFilter}
                options={[...STATUS_FILTER_OPTIONS]}
              />
            )
          }
          search={
            <SearchInput
              value={query}
              onValueChange={setQuery}
              clearable
              placeholder="搜索智能体名称或职责…"
            />
          }
          end={
            <span className="tabular text-caption text-muted-foreground">
              已连接平台工具 {catalogTools.length} 项 · 标准技能 {skills.length} 项
            </span>
          }
        />

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-supporting text-muted-foreground">
            <Spinner className="size-4" aria-hidden="true" />
            <span>正在加载智能体目录…</span>
          </div>
        ) : filteredAgents.length === 0 ? (
          <Empty
            fill
            variant={agents.length === 0 ? 'empty' : 'search'}
            title={agents.length === 0 ? '暂无编排智能体' : '未找到匹配的智能体'}
            detail={
              agents.length === 0
                ? '点击右上角新建自定义智能体以开放给员工工作台与即时通讯。'
                : '尝试调整启用状态筛选或清空搜索词。'
            }
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>智能体</TableHead>
                <TableHead>分类 / 模型角色</TableHead>
                <TableHead>开放入口</TableHead>
                <TableHead>授权与 Skills</TableHead>
                <TableHead>启用</TableHead>
                <TableHead className="text-right">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredAgents.map((agent) => {
                const visibleApps = agent.allowedAppIds.slice(0, 2);
                const hiddenAppCount = Math.max(0, agent.allowedAppIds.length - visibleApps.length);
                const skillCount = (agent.skillSlugs ?? []).length;
                const statusMeta =
                  agent.publishStatus && agent.publishStatus !== 'published'
                    ? PUBLISH_STATUS_META[agent.publishStatus]
                    : null;

                return (
                  <TableRow key={agent.slug} data-testid={`admin-agent-row-${agent.slug}`}>
                    <TableCell className="min-w-52 max-w-80">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-medium text-foreground">{agent.name}</span>
                        {agent.builtIn ? <ToneBadge tone="info">内置</ToneBadge> : null}
                        {agent.scope === 'personal' ? (
                          <ToneBadge tone="warning">个人级</ToneBadge>
                        ) : null}
                        {statusMeta ? (
                          <ToneBadge tone={statusMeta.tone}>{statusMeta.label}</ToneBadge>
                        ) : null}
                      </div>
                      <div className="line-clamp-1 text-caption text-muted-foreground">
                        {agent.description}
                      </div>
                    </TableCell>

                    <TableCell className="whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <ToneBadge tone="neutral">{AGENT_CATEGORY_LABELS[agent.category]}</ToneBadge>
                        <span className="text-supporting text-muted-foreground">
                          {AI_ROLE_LABELS[agent.role]}
                        </span>
                      </div>
                    </TableCell>

                    <TableCell className="whitespace-nowrap">
                      <div className="flex items-center gap-1">
                        {visibleApps.map((appId) => (
                          <ToneBadge key={appId} tone="neutral">
                            {formatCallerShortLabel(appId)}
                          </ToneBadge>
                        ))}
                        {hiddenAppCount > 0 ? (
                          <ToneBadge tone="neutral">+{hiddenAppCount}</ToneBadge>
                        ) : null}
                      </div>
                    </TableCell>

                    <TableCell className="whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        {agent.toolPolicy === 'allowlist' ? (
                          <ToneBadge tone="brand">
                            {TOOL_POLICY_LABELS.allowlist} · {agent.allowedToolIds.length} 项
                          </ToneBadge>
                        ) : (
                          <ToneBadge tone="neutral">
                            {TOOL_POLICY_LABELS[agent.toolPolicy]}
                          </ToneBadge>
                        )}
                        {skillCount > 0 ? (
                          <ToneBadge tone="info">Skills · {skillCount}</ToneBadge>
                        ) : null}
                      </div>
                    </TableCell>

                    <TableCell className="whitespace-nowrap">
                      <Switch
                        checked={agent.enabled}
                        disabled={togglingSlug === agent.slug}
                        aria-label={`切换 ${agent.name} 启用状态`}
                        onCheckedChange={(checked) => void handleQuickToggle(agent, checked)}
                      />
                    </TableCell>

                    <TableCell className="whitespace-nowrap text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          onClick={() => handleOpenEdit(agent)}
                        >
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
                            onClick={() =>
                              void handleDeleteAgent({
                                slug: agent.slug,
                                name: agent.name,
                                builtIn: agent.builtIn,
                              })
                            }
                          >
                            <Trash2 className="size-3.5 text-destructive" aria-hidden="true" />
                          </IconButton>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </ContentSurface>

      <AgentEditorSheet
        open={sheetOpen}
        draft={draft}
        catalogTools={catalogTools}
        availableSkills={skills}
        availableChildAgents={agents}
        versions={versions}
        isAdminMode={true}
        saving={saving}
        onOpenChange={setSheetOpen}
        onChange={setDraft}
        onSave={(status) => void handleSave(status)}
        onCloneAsCustom={() => {
          if (!draft) return;
          setVersions([]);
          setDraft({
            ...draft,
            slug: `${draft.slug}-custom`.slice(0, 60),
            name: `${draft.name}（副本）`,
            scope: 'org',
            publishStatus: 'published',
            currentVersion: 1,
            builtIn: false,
            isNew: true,
          });
        }}
        onRollbackVersion={(ver) => void handleRollback(ver)}
        onDecidePromotion={(decision) => void handleDecidePromotion(decision)}
        onTryInWorkbench={onTryInWorkbench}
        onDelete={() => {
          if (draft && !draft.isNew && !draft.builtIn) {
            void handleDeleteAgent({
              slug: draft.slug,
              name: draft.name,
              builtIn: draft.builtIn,
            });
          }
        }}
      />
    </AppPage>
  );
}
