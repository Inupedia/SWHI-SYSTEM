import type {
  AiAgentDefinition,
  AiAgentToolPolicy,
  AiCallerId,
  AiRole,
  AppAiToolDescriptor,
  AppAiToolId,
} from '@swhi/system-contracts';
import {
  Button,
  Field,
  FieldDescription,
  FieldLabel,
  Input,
  ScrollArea,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Separator,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  Spinner,
  Switch,
  Textarea,
  ToneBadge,
} from '@swhi/system-ui';
import { Save, Trash2 } from '@swhi/system-ui/icons';
import type { EditableAgentStarter } from '../shared/ai-labels';
import { AgentDeliverablesAndStarters } from './AgentDeliverablesAndStarters';
import {
  CallerAppsMultiSelect,
  CatalogToolsMultiSelect,
} from './AgentMultiSelectors';

export interface AgentDraftForm {
  slug: string;
  name: string;
  description: string;
  category: AiAgentDefinition['category'];
  role: AiRole;
  toolPolicy: AiAgentToolPolicy;
  allowedToolIds: AppAiToolId[];
  allowedAppIds: AiCallerId[];
  deliverables: string[];
  starters: EditableAgentStarter[];
  systemPrompt: string;
  enabled: boolean;
  builtIn: boolean;
  isNew: boolean;
}

export function toAgentDraftForm(agent: AiAgentDefinition): AgentDraftForm {
  return {
    slug: agent.slug,
    name: agent.name,
    description: agent.description,
    category: agent.category,
    role: agent.role,
    toolPolicy: agent.toolPolicy,
    allowedToolIds: [...agent.allowedToolIds],
    allowedAppIds: [...agent.allowedAppIds],
    deliverables: [...agent.deliverables],
    starters: agent.starters.map((s) => ({ ...s })),
    systemPrompt: agent.systemPrompt,
    enabled: agent.enabled,
    builtIn: agent.builtIn,
    isNew: false,
  };
}

export function createEmptyAgentDraft(
  defaultToolIds: readonly AppAiToolId[]
): AgentDraftForm {
  return {
    slug: '',
    name: '',
    description: '',
    category: 'engineering',
    role: 'chat',
    toolPolicy: 'allowlist',
    allowedToolIds: [...defaultToolIds.slice(0, 2)],
    allowedAppIds: ['ai.workspace', 'system.message'],
    deliverables: [],
    starters: [],
    systemPrompt: '',
    enabled: true,
    builtIn: false,
    isNew: true,
  };
}

export interface AgentEditorSheetProps {
  open: boolean;
  draft: AgentDraftForm | null;
  catalogTools: readonly AppAiToolDescriptor[];
  saving: boolean;
  onOpenChange: (open: boolean) => void;
  onChange: (next: AgentDraftForm) => void;
  onSave: () => void;
  onDelete: () => void;
}

export function AgentEditorSheet({
  open,
  draft,
  catalogTools,
  saving,
  onOpenChange,
  onChange,
  onSave,
  onDelete,
}: AgentEditorSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        data-testid="ai-agent-editor-sheet"
        className="w-full gap-0 p-0 sm:max-w-xl"
      >
        {draft ? (
          <>
            <SheetHeader className="border-b border-border/80 px-5 py-4">
              <div className="flex flex-wrap items-center gap-2">
                <SheetTitle>
                  {draft.isNew ? '新建专业智能体' : `编排智能体 · ${draft.name}`}
                </SheetTitle>
                {draft.builtIn ? <ToneBadge tone="info">系统内置</ToneBadge> : null}
              </div>
              <SheetDescription>
                配置该智能体的开放入口、平台工具隔离白名单、交付物标准与系统工作流提示词。
              </SheetDescription>
            </SheetHeader>

            <ScrollArea className="min-h-0 flex-1">
              <div className="space-y-5 px-5 py-4 pr-6">
                <div className="flex items-center justify-between gap-3 rounded-lg border border-border/80 bg-muted/25 px-3.5 py-2.5">
                  <div>
                    <div className="text-control font-medium text-foreground">启用智能体</div>
                    <div className="text-caption text-muted-foreground">
                      停用后将从员工目录、个人工作台与即时通讯候选中隐藏
                    </div>
                  </div>
                  <Switch
                    checked={draft.enabled}
                    aria-label="切换智能体启用状态"
                    onCheckedChange={(checked) => onChange({ ...draft, enabled: checked })}
                  />
                </div>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <Field>
                    <FieldLabel>显示名称</FieldLabel>
                    <Input
                      value={draft.name}
                      placeholder="如 水工安全复核专员"
                      onChange={(e) => onChange({ ...draft, name: e.target.value })}
                    />
                  </Field>
                  <Field>
                    <FieldLabel>唯一标识（Slug）</FieldLabel>
                    <Input
                      value={draft.slug}
                      disabled={!draft.isNew}
                      placeholder="如 hydro-safety-auditor"
                      onChange={(e) => onChange({ ...draft, slug: e.target.value })}
                    />
                  </Field>
                </div>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <Field>
                    <FieldLabel>业务分类</FieldLabel>
                    <Select
                      value={draft.category}
                      onValueChange={(v) =>
                        onChange({
                          ...draft,
                          category: v as AiAgentDefinition['category'],
                        })
                      }
                    >
                      <SelectTrigger aria-label="业务分类">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="engineering">水利专业</SelectItem>
                        <SelectItem value="project">项目管理</SelectItem>
                        <SelectItem value="document">文档规范</SelectItem>
                        <SelectItem value="general">通用协同</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>

                  <Field>
                    <FieldLabel>默认模型角色</FieldLabel>
                    <Select
                      value={draft.role}
                      onValueChange={(v) => onChange({ ...draft, role: v as AiRole })}
                    >
                      <SelectTrigger aria-label="默认模型角色">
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
                </div>

                <Field>
                  <FieldLabel>职责简介</FieldLabel>
                  <Input
                    value={draft.description}
                    placeholder="一句话说明该智能体解决的专业问题与适用场景"
                    onChange={(e) => onChange({ ...draft, description: e.target.value })}
                  />
                </Field>

                <Separator />

                <Field>
                  <FieldLabel>允许调用的应用入口</FieldLabel>
                  <FieldDescription>
                    仅已勾选入口可列出或调度该智能体。
                  </FieldDescription>
                  <CallerAppsMultiSelect
                    value={draft.allowedAppIds}
                    onChange={(allowedAppIds) =>
                      onChange({ ...draft, allowedAppIds })
                    }
                  />
                </Field>

                <Field>
                  <FieldLabel>工具隔离策略</FieldLabel>
                  <Select
                    value={draft.toolPolicy}
                    onValueChange={(v) =>
                      onChange({ ...draft, toolPolicy: v as AiAgentToolPolicy })
                    }
                  >
                    <SelectTrigger aria-label="工具隔离策略">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="allowlist">按白名单隔离（推荐）</SelectItem>
                      <SelectItem value="all_authorized">继承发起人全部已授权工具</SelectItem>
                      <SelectItem value="none">禁用工具调用（仅纯文本问答）</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>

                {draft.toolPolicy === 'allowlist' ? (
                  <Field>
                    <FieldLabel>允许调用的专业工具集</FieldLabel>
                    <FieldDescription>
                      按应用分组检索勾选；实际执行时仍受发起人业务权限与群聊共享范围双重校验。
                    </FieldDescription>
                    <CatalogToolsMultiSelect
                      catalogTools={catalogTools}
                      value={draft.allowedToolIds}
                      onChange={(allowedToolIds) =>
                        onChange({ ...draft, allowedToolIds })
                      }
                    />
                  </Field>
                ) : null}

                <Separator />

                <AgentDeliverablesAndStarters
                  deliverables={draft.deliverables}
                  starters={draft.starters}
                  onChangeDeliverables={(deliverables) =>
                    onChange({ ...draft, deliverables })
                  }
                  onChangeStarters={(starters) =>
                    onChange({ ...draft, starters })
                  }
                />

                <Separator />

                <Field>
                  <FieldLabel>专业工作流与验收标准（System Prompt）</FieldLabel>
                  <Textarea
                    rows={7}
                    value={draft.systemPrompt}
                    placeholder="定义该智能体的角色边界、工具调用顺序、引用依据核查规则与输出格式…"
                    onChange={(e) =>
                      onChange({ ...draft, systemPrompt: e.target.value })
                    }
                  />
                </Field>
              </div>
            </ScrollArea>

            <SheetFooter className="shrink-0 flex-row items-center justify-between border-t border-border/80 px-5 py-3.5 sm:justify-between">
              <div>
                {!draft.isNew && !draft.builtIn ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={saving}
                    onClick={onDelete}
                  >
                    <Trash2 className="size-4 text-destructive" aria-hidden="true" />
                    删除
                  </Button>
                ) : null}
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={saving}
                  onClick={() => onOpenChange(false)}
                >
                  取消
                </Button>
                <Button
                  type="button"
                  size="sm"
                  data-testid="ai-save-agent-btn"
                  disabled={saving}
                  onClick={onSave}
                >
                  {saving ? (
                    <Spinner className="size-4" aria-hidden="true" />
                  ) : (
                    <Save className="size-4" aria-hidden="true" />
                  )}
                  保存编排
                </Button>
              </div>
            </SheetFooter>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
