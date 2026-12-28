import { useCallback, useEffect, useState } from 'react';
import type {
  AiAgentDefinition,
  AiAgentToolPolicy,
  AiCallerId,
  AiRole,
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
  upsertAdminAgentApi,
} from '../../api';

const KNOWN_TOOL_IDS: readonly AppAiToolId[] = [
  'files.workspace.search',
  'files.workspace.preview',
  'files.workspace.stats',
  'files.workspace.read_document',
  'files.workspace.inspect_collaboration',
  'files.workspace.organize',
  'files.workspace.convert',
  'production.management.overview',
  'production.management.my_work',
  'production.management.milestones_and_handoffs',
  'production.management.draft_task_followup',
  'system.todos.summary',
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

function createEmptyDraft(): AgentDraftForm {
  return {
    slug: '',
    name: '',
    description: '',
    category: 'engineering',
    role: 'chat',
    toolPolicy: 'allowlist',
    allowedToolIds: ['files.workspace.search', 'files.workspace.read_document'],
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
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<AgentDraftForm | null>(null);
  const [existingStarters, setExistingStarters] = useState<AiAgentDefinition['starters']>([]);

  const loadAgents = useCallback(async () => {
    setLoading(true);
    try {
      const items = await fetchAdminAgentsApi();
      setAgents(items);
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
    void loadAgents();
  }, [loadAgents]);

  const handleSelectAgent = (agent: AiAgentDefinition) => {
    setExistingStarters(agent.starters);
    setDraft(toDraftForm(agent));
  };

  const toggleAllowedTool = (toolId: AppAiToolId) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const exists = prev.allowedToolIds.includes(toolId);
      return {
        ...prev,
        allowedToolIds: exists
          ? prev.allowedToolIds.filter((id) => id !== toolId)
          : [...prev.allowedToolIds, toolId],
      };
    });
  };

  const handleSave = async () => {
    if (!draft) return;
    if (!draft.slug.trim() || !draft.name.trim() || !draft.systemPrompt.trim()) {
      notify.error('请完整填写智能体标识（slug）、名称与系统提示词');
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
      await loadAgents();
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
      await loadAgents();
      onSaved?.();
    } catch (err) {
      notify.error(describeAiError(err));
    }
  };

  return (
    <AppPage layout="scroll" width="contained">
      <PageHeader
        title="智能体编排管理"
        description="按专业职责隔离智能体的工具范围、模型角色、交付物标准与系统工作流提示词。"
        actions={
          <Button
            onClick={() => {
              setExistingStarters([]);
              setDraft(createEmptyDraft());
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
                  <FieldLabel>允许调用的专业工具集</FieldLabel>
                  <FieldDescription>
                    实际执行时仍受当前发起人的业务 RBAC 与群聊共享可见范围双重约束。
                  </FieldDescription>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {KNOWN_TOOL_IDS.map((toolId) => {
                      const active = draft.allowedToolIds.includes(toolId);
                      return (
                        <Button
                          key={toolId}
                          type="button"
                          size="xs"
                          variant={active ? 'default' : 'outline'}
                          onClick={() => toggleAllowedTool(toolId)}
                          className="font-mono"
                        >
                          {toolId}
                        </Button>
                      );
                    })}
                  </div>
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
                  rows={7}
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
                  {saving ? (
                    <Spinner className="size-4" aria-hidden="true" />
                  ) : (
                    <Save className="size-4" aria-hidden="true" />
                  )}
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
