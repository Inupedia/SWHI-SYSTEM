import { useMemo } from 'react';
import type {
  AiCallerId,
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
}

export function CatalogToolsMultiSelect({
  catalogTools,
  value,
  onChange,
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
        testId="agent-tools-selector"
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
