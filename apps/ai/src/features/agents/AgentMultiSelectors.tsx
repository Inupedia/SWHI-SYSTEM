import { useMemo } from 'react';
import type {
  AiCallerId,
  AiSkillSummary,
  AppAiToolDescriptor,
  AppAiToolId,
} from '@swhi/system-contracts';
import {
  MultiSelect,
  type MultiSelectOption,
} from '@swhi/system-ui';
import { X } from '@swhi/system-ui/icons';
import {
  AGENT_CALLER_OPTIONS,
  TOOL_KIND_META,
} from '../shared/ai-labels';

const CALLER_MULTI_OPTIONS: readonly MultiSelectOption[] = AGENT_CALLER_OPTIONS.map(
  (opt) => ({
    value: opt.id,
    label: opt.label,
    chipLabel: opt.shortLabel,
    description: opt.hint,
  })
);

export interface CallerAppsMultiSelectProps {
  value: readonly AiCallerId[];
  onChange: (next: AiCallerId[]) => void;
}

export function CallerAppsMultiSelect({
  value,
  onChange,
}: CallerAppsMultiSelectProps) {
  return (
    <MultiSelect
      testId="agent-caller-apps-selector"
      ariaLabel="选择允许调用的应用入口"
      placeholder="选择允许调用该智能体的应用入口…"
      searchPlaceholder="搜索应用入口…"
      emptyText="未找到匹配的应用入口"
      options={CALLER_MULTI_OPTIONS}
      value={value}
      onValueChange={(next) => onChange(next as AiCallerId[])}
    />
  );
}

export interface CatalogToolsMultiSelectProps {
  catalogTools: readonly AppAiToolDescriptor[];
  value: readonly AppAiToolId[];
  onChange: (next: AppAiToolId[]) => void;
  testId?: string;
}

export function CatalogToolsMultiSelect({
  catalogTools,
  value,
  onChange,
  testId = 'agent-tools-selector',
}: CatalogToolsMultiSelectProps) {
  const { toolOptions, registeredSelectedIds, orphanToolIds } = useMemo(() => {
    const knownIds = new Set<string>();
    const opts: MultiSelectOption[] = catalogTools.map((desc) => {
      knownIds.add(desc.tool.id);
      const kindMeta = TOOL_KIND_META[desc.tool.kind] ?? {
        label: '工具',
        tone: 'info' as const,
      };
      const appGroup = desc.appName || desc.appId;
      return {
        value: desc.tool.id,
        label: desc.tool.title,
        chipLabel: `${appGroup} · ${desc.tool.title}`,
        description: desc.tool.description,
        group: appGroup,
        keywords: [desc.tool.id, desc.appId],
        badge: {
          label: kindMeta.label,
          tone: kindMeta.tone,
        },
      };
    });

    const registered: AppAiToolId[] = [];
    const orphans: AppAiToolId[] = [];
    for (const id of value) {
      if (knownIds.has(id)) registered.push(id);
      else orphans.push(id);
    }

    return {
      toolOptions: opts,
      registeredSelectedIds: registered,
      orphanToolIds: orphans,
    };
  }, [catalogTools, value]);

  const handleToolsChange = (nextRegistered: string[]) => {
    onChange([...(nextRegistered as AppAiToolId[]), ...orphanToolIds]);
  };

  const handleRemoveOrphan = (orphanId: AppAiToolId) => {
    onChange(value.filter((id) => id !== orphanId));
  };

  if (catalogTools.length === 0 && orphanToolIds.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-border/85 bg-muted/25 px-3 py-2.5 text-supporting text-muted-foreground">
        暂未连接平台工具目录或当前无已注册应用工具
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <MultiSelect
        testId={testId}
        ariaLabel="选择允许调用的专业工具"
        placeholder={`选择允许调用的专业工具（共 ${catalogTools.length} 项可选）…`}
        searchPlaceholder="搜索工具名称、所属应用或用途…"
        emptyText="未找到匹配的专业工具"
        options={toolOptions}
        value={registeredSelectedIds}
        onValueChange={handleToolsChange}
      />

      {orphanToolIds.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-warning/30 bg-warning/10 px-2.5 py-1.5 text-caption">
          <span className="text-muted-foreground">未注册历史工具：</span>
          {orphanToolIds.map((orphanId) => (
            <button
              key={orphanId}
              type="button"
              data-ui-surface="custom-trigger"
              onClick={() => handleRemoveOrphan(orphanId)}
              className="inline-flex items-center gap-1 rounded-full border border-destructive/30 bg-background px-2 py-0.5 font-mono text-caption text-destructive transition-colors hover:bg-destructive/10"
            >
              <span>{orphanId}</span>
              <X className="size-3" aria-hidden="true" />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export interface SkillsMultiSelectProps {
  skills: readonly AiSkillSummary[];
  value: readonly string[];
  onChange: (next: string[]) => void;
  disallowPersonal?: boolean;
}

export function SkillsMultiSelect({
  skills,
  value,
  onChange,
  disallowPersonal = false,
}: SkillsMultiSelectProps) {
  const options = useMemo<MultiSelectOption[]>(() => {
    return skills
      .filter((s) =>
        disallowPersonal ? s.scope === 'org' && s.publishStatus === 'published' : true
      )
      .map((skill) => ({
        value: skill.slug,
        label: skill.name,
        chipLabel: `${skill.name} (v${skill.currentVersion})`,
        description: skill.description,
        group: skill.scope === 'personal' ? '我的个人 Skills' : '组织级标准 Skills',
        keywords: [skill.slug, ...skill.declaredTools],
        badge:
          skill.scope === 'personal'
            ? { label: '个人级', tone: 'warning' as const }
            : skill.builtIn
              ? { label: '内置', tone: 'info' as const }
              : { label: '组织级', tone: 'brand' as const },
      }));
  }, [disallowPersonal, skills]);

  if (options.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-border/85 bg-muted/25 px-3 py-2.5 text-supporting text-muted-foreground">
        当前暂无可挂载的已启用 Skill
      </div>
    );
  }

  return (
    <MultiSelect
      testId="agent-skills-selector"
      ariaLabel="选择挂载的专业技能"
      placeholder={`选择按需加载的 SKILL.md 技能（共 ${options.length} 项可选）…`}
      searchPlaceholder="搜索技能名称、标识或关联工具…"
      emptyText="未找到匹配的专业技能"
      options={options}
      value={value}
      onValueChange={onChange}
    />
  );
}

export interface ChildAgentsMultiSelectProps {
  agents: ReadonlyArray<{
    slug: string;
    name: string;
    description: string;
    scope?: 'org' | 'personal';
    publishStatus?: 'draft' | 'pending_review' | 'published';
  }>;
  excludeSlug?: string;
  disallowPersonal?: boolean;
  value: readonly string[];
  onChange: (next: string[]) => void;
}

export function ChildAgentsMultiSelect({
  agents,
  excludeSlug,
  disallowPersonal = false,
  value,
  onChange,
}: ChildAgentsMultiSelectProps) {
  const options = useMemo<MultiSelectOption[]>(() => {
    return agents
      .filter((a) => {
        if (excludeSlug && a.slug === excludeSlug) return false;
        if (disallowPersonal) {
          return (a.scope ?? 'org') === 'org' && (a.publishStatus ?? 'published') === 'published';
        }
        return true;
      })
      .map((a) => ({
        value: a.slug,
        label: a.name,
        chipLabel: a.name,
        description: a.description,
        keywords: [a.slug],
      }));
  }, [agents, disallowPersonal, excludeSlug]);

  if (options.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-border/85 bg-muted/25 px-3 py-2 text-caption text-muted-foreground">
        暂无其他可委派的同级专业智能体
      </div>
    );
  }

  return (
    <MultiSelect
      testId="agent-children-selector"
      ariaLabel="选择允许委派的子智能体"
      placeholder="选择协作时允许派发的子智能体（留空则不可派生子任务）…"
      searchPlaceholder="搜索子智能体…"
      emptyText="未找到匹配的子智能体"
      options={options}
      value={value}
      onValueChange={onChange}
    />
  );
}
