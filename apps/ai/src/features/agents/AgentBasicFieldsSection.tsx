import type {
  AiAgentDefinition,
  AiRole,
} from '@swhi/system-contracts';
import {
  Field,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from '@swhi/system-ui';
import type { AgentDraftForm } from './AgentEditorSheet';

export interface AgentBasicFieldsSectionProps {
  draft: AgentDraftForm;
  readOnlyContent: boolean;
  onChange: (next: AgentDraftForm) => void;
}

export function AgentBasicFieldsSection({
  draft,
  readOnlyContent,
  onChange,
}: AgentBasicFieldsSectionProps) {
  return (
    <>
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

      <div className="grid grid-cols-1 gap-3.5 @lg/sheet:grid-cols-2">
        <Field>
          <FieldLabel>显示名称</FieldLabel>
          <Input
            value={draft.name}
            disabled={readOnlyContent}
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

      <div className="grid grid-cols-1 gap-3.5 @lg/sheet:grid-cols-2">
        <Field>
          <FieldLabel>业务分类</FieldLabel>
          <Select
            value={draft.category}
            disabled={readOnlyContent}
            onValueChange={(v) =>
              onChange({ ...draft, category: v as AiAgentDefinition['category'] })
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
            disabled={readOnlyContent}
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
          disabled={readOnlyContent}
          placeholder="一句话说明该智能体解决的专业问题与适用场景"
          onChange={(e) => onChange({ ...draft, description: e.target.value })}
        />
      </Field>
    </>
  );
}
