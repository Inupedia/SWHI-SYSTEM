import { useCallback, useEffect, useState } from 'react';
import type {
  AiAgentDefinition,
  AiAgentToolPolicy,
  AiCallerId,
  AiRole,
  AppAiToolDescriptor,
  AppAiToolId,
} from '@swhi/system-contracts';
import {
  AppPage,
  Button,
  ContentSurface,
  Field,
  FieldDescription,
  FieldLabel,
  Input,
  PageHeader,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Spinner,
  Switch,
  Textarea,
  ToneBadge,
  notify,
  useConfirm,
} from '@swhi/system-ui';
import { Plus, Save, Trash2 } from '@swhi/system-ui/icons';
import {
  deleteAdminAgentApi,
  describeAiError,
  fetchAdminAgentsApi,
  fetchAdminToolCatalogApi,
  upsertAdminAgentApi,
} from '../../api';

const CALLER_APP_OPTIONS: ReadonlyArray<{ id: AiCallerId; label: string }> = [
  { id: 'ai.workspace', label: 'AI 中心 · 个人工作台' },
  { id: 'system.message', label: '即时通讯（Message）' },
  { id: 'system.spotlight', label: '全局搜索（Spotlight ⌘K）' },
  { id: 'production.management', label: '生产项目管理' },
  { id: 'files.workspace', label: '文件资源中心' },
];

interface AgentDraftForm {
  slug: string;
  name: string;
  description: string;
  category: AiAgentDefinition['category'];
  role: AiRole;
  toolPolicy: AiAgentToolPolicy;
  allowedToolIds: AppAiToolId[];
  allowedAppIds: AiCallerId[];
  deliverablesText: string;
  systemPrompt: string;
  enabled: boolean;
  builtIn: boolean;
  isNew: boolean;
}

function toDraftForm(agent: AiAgentDefinition): AgentDraftForm {
  return {
    slug: agent.slug,
    name: agent.name,
    description: agent.description,
    category: agent.category,
    role: agent.role,
    toolPolicy: agent.toolPolicy,
    allowedToolIds: [...agent.allowedToolIds],
    allowedAppIds: [...agent.allowedAppIds],
    deliverablesText: agent.deliverables.join('\n'),
    systemPrompt: agent.systemPrompt,
    enabled: agent.enabled,
    builtIn: agent.builtIn,
    isNew: false,
  };
}

function createEmptyDraft(defaultToolIds: readonly AppAiToolId[]): AgentDraftForm {
  return {
    slug: '',
    name: '',
    description: '',
    category: 'engineering',
    role: 'chat',
    toolPolicy: 'allowlist',
    allowedToolIds: [...defaultToolIds.slice(0, 2)],
    allowedAppIds: ['ai.workspace', 'system.message'],
    deliverablesText: '',
    systemPrompt: '',
    enabled: true,
    builtIn: false,
    isNew: true,
  };
}

export function AdminAgentsPanel({ onSaved }: { onSaved?: () => void }) {
  const confirm = useConfirm();
  const [agents, setAgents] = useState<AiAgentDefinition[]>([]);
  const [catalogTools, setCatalogTools] = useState<AppAiToolDescriptor[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<AgentDraftForm | null>(null);
  const [existingStarters, setExistingStarters] = useState<AiAgentDefinition['starters']>([]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [items, liveTools] = await Promise.all([
        fetchAdminAgentsApi(),
        fetchAdminToolCatalogApi().catch(() => [] as AppAiToolDescriptor[]),
      ]);
      setAgents(items);
      setCatalogTools(liveTools);
      if (items.length > 0) {
        setDraft((cur) => {
          if (!cur) {
            setExistingStarters(items[0]!.starters);
            return toDraftForm(items[0]!);
          }
          const refreshed = items.find((i) => i.slug === cur.slug);
          if (refreshed) {
            setExistingStarters(refreshed.starters);
            return toDraftForm(refreshed);
          }
          return cur;
        });
      }
    } catch (err) {
      notify.error(describeAiError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSelectAgent = (agent: AiAgentDefinition) => {
    setExistingStarters(agent.starters);
    setDraft(toDraftForm(agent));
  };

  const toggleAllowedTool = (toolId: AppAiToolId) => {
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            allowedToolIds: prev.allowedToolIds.includes(toolId)
              ? prev.allowedToolIds.filter((id) => id !== toolId)
              : [...prev.allowedToolIds, toolId],
          }
        : prev
    );
  };

  const toggleAllowedCaller = (callerId: AiCallerId) => {
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            allowedAppIds: prev.allowedAppIds.includes(callerId)
              ? prev.allowedAppIds.filter((id) => id !== callerId)
              : [...prev.allowedAppIds, callerId],
          }
        : prev
    );
  };

  const handleSave = async () => {
    if (!draft) return;
    if (!draft.slug.trim() || !draft.name.trim() || !draft.systemPrompt.trim()) {
      notify.error('请完整填写智能体标识（slug）、名称与系统提示词');
      return;
    }
    if (draft.allowedAppIds.length === 0) {
      notify.error('请至少勾选一个允许调用该智能体的应用入口');
      return;
    }
    setSaving(true);
    try {
      const deliverables = draft.deliverablesText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .slice(0, 6);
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
        deliverables,
        starters: draft.isNew ? [] : existingStarters,
        enabled: draft.enabled,
      });
      notify.success(`已保存智能体「${saved.name}」`);
      await loadAll();
      setExistingStarters(saved.starters);
      setDraft(toDraftForm(saved));
      onSaved?.();
    } catch (err) {
      notify.error(describeAiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!draft || draft.isNew || draft.builtIn) return;
    const ok = await confirm({
      title: `删除自定义智能体「${draft.name}」？`,
      description: '删除后该智能体将从目录与即时通讯会话中移除。',
      confirmLabel: '确认删除',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await deleteAdminAgentApi(draft.slug);
      notify.success('已删除自定义智能体');
      setDraft(null);
      await loadAll();
      onSaved?.();
    } catch (err) {
      notify.error(describeAiError(err));
    }
  };

  const catalogToolIdSet = new Set(catalogTools.map((d) => d.tool.id));
  const orphanSelectedToolIds = draft
    ? draft.allowedToolIds.filter((id) => !catalogToolIdSet.has(id))
    : [];

  return (
    <AppPage layout="scroll" width="contained">
      <PageHeader
        title="智能体编排管理"
        description="按专业职责隔离智能体的允许入口、实时平台工具白名单、模型角色、交付物标准与系统工作流提示词。"
        actions={
          <Button
            onClick={() => {
              setExistingStarters([]);
              setDraft(createEmptyDraft(catalogTools.map((d) => d.tool.id)));
            }}
          >
            <Plus className="size-4" aria-hidden="true" />
            新建自定义智能体
          </Button>
        }
      />

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Spinner className="size-5" />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[260px_1fr]">
          <ContentSurface variant="card" className="space-y-1 p-2.5">
            {agents.map((a) => (
              <button
                key={a.slug}
                type="button"
                data-ui-surface="custom-trigger"
                onClick={() => handleSelectAgent(a)}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left transition-colors ${
                  draft && !draft.isNew && draft.slug === a.slug
                    ? 'bg-accent text-accent-foreground'
                    : 'hover:bg-muted/60'
                }`}
              >
                <div className="min-w-0">
                  <div className="truncate text-control font-medium">{a.name}</div>
                  <div className="truncate text-caption text-muted-foreground">@{a.slug}</div>
                </div>
                <ToneBadge tone={a.enabled ? 'success' : 'neutral'}>
                  {a.enabled ? '启用' : '停用'}
                </ToneBadge>
              </button>
            ))}
          </ContentSurface>

          {draft ? (
            <ContentSurface variant="card" className="space-y-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/75 pb-3">
                <div className="flex items-center gap-2">
                  <h2 className="text-section-title font-semibold">
                    {draft.isNew ? '新建自定义智能体' : draft.name}
                  </h2>
                  {draft.builtIn ? <ToneBadge tone="info">系统内置</ToneBadge> : null}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-caption text-muted-foreground">启用状态</span>
                  <Switch
                    checked={draft.enabled}
                    onCheckedChange={(checked) => setDraft({ ...draft, enabled: checked })}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel>唯一标识（Slug）</FieldLabel>
                  <Input
                    value={draft.slug}
                    disabled={!draft.isNew}
                    placeholder="如 hydro-safety-auditor"
                    onChange={(e) => setDraft({ ...draft, slug: e.target.value })}
                  />
                </Field>
                <Field>
                  <FieldLabel>显示名称</FieldLabel>
                  <Input
                    value={draft.name}
                    placeholder="如 水工安全复核专员"
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  />
                </Field>
              </div>

              <Field>
                <FieldLabel>职责简介</FieldLabel>
                <Input
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                />
              </Field>

              <Field>
                <FieldLabel>允许调用的应用入口（allowedAppIds）</FieldLabel>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {CALLER_APP_OPTIONS.map((opt) => (
                    <Button
                      key={opt.id}
                      type="button"
                      size="xs"
                      variant={draft.allowedAppIds.includes(opt.id) ? 'default' : 'outline'}
                      onClick={() => toggleAllowedCaller(opt.id)}
                    >
                      {opt.label}
                    </Button>
                  ))}
                </div>
              </Field>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Field>
                  <FieldLabel>业务分类</FieldLabel>
                  <Select
                    value={draft.category}
                    onValueChange={(v) =>
                      setDraft({ ...draft, category: v as AiAgentDefinition['category'] })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="general">通用协同</SelectItem>
                      <SelectItem value="engineering">水利专业</SelectItem>
                      <SelectItem value="project">项目管理</SelectItem>
                      <SelectItem value="document">文档规范</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>

                <Field>
                  <FieldLabel>默认模型角色</FieldLabel>
                  <Select
                    value={draft.role}
                    onValueChange={(v) => setDraft({ ...draft, role: v as AiRole })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="chat">标准对话</SelectItem>
                      <SelectItem value="reasoning">深度推理</SelectItem>
                      <SelectItem value="vision">视觉多模态</SelectItem>
                      <SelectItem value="structured">结构化抽取</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>

                <Field>
                  <FieldLabel>工具隔离策略</FieldLabel>
                  <Select
                    value={draft.toolPolicy}
                    onValueChange={(v) =>
                      setDraft({ ...draft, toolPolicy: v as AiAgentToolPolicy })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="allowlist">按白名单隔离（推荐）</SelectItem>
                      <SelectItem value="all_authorized">继承当前用户全部权限工具</SelectItem>
                      <SelectItem value="none">禁用工具调用（纯文本）</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              </div>

              {draft.toolPolicy === 'allowlist' ? (
                <Field>
                  <FieldLabel>
                    允许调用的专业工具集（实时读取平台工具目录 · 共 {catalogTools.length} 项）
                  </FieldLabel>
                  <FieldDescription>
                    实际执行时仍受当前发起人的业务 RBAC 与群聊共享可见范围双重约束。
                  </FieldDescription>
                  {catalogTools.length === 0 ? (
                    <p className="pt-1 text-caption text-muted-foreground">
                      暂未连接平台工具目录或无已注册工具
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {catalogTools.map((desc) => (
                        <Button
                          key={desc.tool.id}
                          type="button"
                          size="xs"
                          variant={draft.allowedToolIds.includes(desc.tool.id) ? 'default' : 'outline'}
                          tooltip={desc.tool.description}
                          onClick={() => toggleAllowedTool(desc.tool.id)}
                        >
                          <span>{desc.appName} · {desc.tool.title}</span>
                          <span className="ml-1 font-mono opacity-75">({desc.tool.id})</span>
                        </Button>
                      ))}
                      {orphanSelectedToolIds.map((orphanId) => (
                        <Button key={orphanId} type="button" size="xs" variant="outline" onClick={() => toggleAllowedTool(orphanId)}>
                          <span className="font-mono text-destructive">{orphanId}（未注册 · 点击移除）</span>
                        </Button>
                      ))}
                    </div>
                  )}
                </Field>
              ) : null}

              <Field>
                <FieldLabel>可交付成果清单（每行一项，最多 6 项）</FieldLabel>
                <Textarea
                  rows={3}
                  value={draft.deliverablesText}
                  onChange={(e) => setDraft({ ...draft, deliverablesText: e.target.value })}
                />
              </Field>

              <Field>
                <FieldLabel>专业工作流与验收标准（System Prompt）</FieldLabel>
                <Textarea
                  rows={6}
                  value={draft.systemPrompt}
                  onChange={(e) => setDraft({ ...draft, systemPrompt: e.target.value })}
                />
              </Field>

              <div className="flex items-center justify-between gap-3 border-t border-border/75 pt-3">
                <div>
                  {!draft.isNew && !draft.builtIn ? (
                    <Button variant="outline" onClick={() => void handleDelete()}>
                      <Trash2 className="size-4 text-destructive" aria-hidden="true" />
                      删除智能体
                    </Button>
                  ) : null}
                </div>
                <Button disabled={saving} onClick={() => void handleSave()}>
                  {saving ? <Spinner className="size-4" aria-hidden="true" /> : <Save className="size-4" aria-hidden="true" />}
                  保存编排配置
                </Button>
              </div>
            </ContentSurface>
          ) : null}
        </div>
      )}
    </AppPage>
  );
}
