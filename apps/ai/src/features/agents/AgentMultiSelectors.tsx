import { useMemo } from 'react';
import type {
  AiCallerId,
  AppAiToolDescriptor,
  AppAiToolId,
} from '@swhi/system-contracts';
import {
  Button,
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxGroupLabel,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
  ComboboxValue,
  ToneBadge,
  useComboboxAnchor,
} from '@swhi/system-ui';
import { ChevronDown, X } from '@swhi/system-ui/icons';
import {
  AGENT_CALLER_OPTIONS,
  TOOL_KIND_META,
} from '../shared/ai-labels';

type CallerOption = (typeof AGENT_CALLER_OPTIONS)[number];

export interface CallerAppsMultiSelectProps {
  value: readonly AiCallerId[];
  onChange: (next: AiCallerId[]) => void;
}

export function CallerAppsMultiSelect({
  value,
  onChange,
}: CallerAppsMultiSelectProps) {
  const anchorRef = useComboboxAnchor<HTMLDivElement>();

  const selectedItems = useMemo(() => {
    const selectedSet = new Set(value);
    return AGENT_CALLER_OPTIONS.filter((opt) => selectedSet.has(opt.id));
  }, [value]);

  return (
    <Combobox
      items={AGENT_CALLER_OPTIONS}
      multiple
      value={selectedItems}
      onValueChange={(nextItems: CallerOption[]) => {
        onChange(nextItems.map((item) => item.id));
      }}
      itemToStringLabel={(item: CallerOption) => `${item.label} ${item.hint}`}
      itemToStringValue={(item: CallerOption) => item.id}
      isItemEqualToValue={(a: CallerOption, b: CallerOption) => a.id === b.id}
    >
      <ComboboxChips
        ref={anchorRef}
        data-testid="agent-caller-apps-selector"
        className="pr-2"
      >
        <ComboboxValue>
          {(selected: CallerOption[]) => (
            <>
              {selected.map((opt) => (
                <ComboboxChip
                  key={opt.id}
                  removeLabel={`移除 ${opt.shortLabel}`}
                >
                  {opt.shortLabel}
                </ComboboxChip>
              ))}
              <ComboboxChipsInput
                aria-label="选择允许调用的应用入口"
                placeholder={
                  selected.length === 0
                    ? '选择允许调用该智能体的应用入口…'
                    : '继续添加入口…'
                }
              />
            </>
          )}
        </ComboboxValue>
        <ComboboxTrigger
          aria-label="展开应用入口列表"
          className="ml-auto inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronDown className="size-4 opacity-60" aria-hidden="true" />
        </ComboboxTrigger>
      </ComboboxChips>

      <ComboboxContent anchor={anchorRef}>
        <ComboboxEmpty>未找到匹配的应用入口</ComboboxEmpty>
        <ComboboxList>
          {(opt: CallerOption) => (
            <ComboboxItem key={opt.id} value={opt} className="items-start py-2">
              <div className="min-w-0 flex-1">
                <div className="truncate text-control font-medium text-foreground">
                  {opt.label}
                </div>
                <div className="truncate text-caption text-muted-foreground">
                  {opt.hint}
                </div>
              </div>
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

interface ToolGroupItem {
  value: string;
  items: AppAiToolDescriptor[];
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
  const anchorRef = useComboboxAnchor<HTMLDivElement>();

  const { groupedItems, selectedDescriptors, orphanToolIds } = useMemo(() => {
    const byId = new Map<string, AppAiToolDescriptor>();
    const groupMap = new Map<string, AppAiToolDescriptor[]>();

    for (const desc of catalogTools) {
      byId.set(desc.tool.id, desc);
      const groupLabel = desc.appName || desc.appId;
      const list = groupMap.get(groupLabel) ?? [];
      list.push(desc);
      groupMap.set(groupLabel, list);
    }

    const groups: ToolGroupItem[] = Array.from(groupMap.entries()).map(
      ([groupName, items]) => ({
        value: groupName,
        items,
      })
    );

    const resolved: AppAiToolDescriptor[] = [];
    const orphans: AppAiToolId[] = [];
    for (const id of value) {
      const found = byId.get(id);
      if (found) resolved.push(found);
      else orphans.push(id);
    }

    return {
      groupedItems: groups,
      selectedDescriptors: resolved,
      orphanToolIds: orphans,
    };
  }, [catalogTools, value]);

  const handleSelectDescriptors = (nextDescriptors: AppAiToolDescriptor[]) => {
    onChange([...nextDescriptors.map((d) => d.tool.id), ...orphanToolIds]);
  };

  const handleRemoveOrphan = (orphanId: AppAiToolId) => {
    onChange(value.filter((id) => id !== orphanId));
  };

  const handleSelectAllTools = () => {
    onChange(catalogTools.map((d) => d.tool.id));
  };

  const handleClearTools = () => {
    onChange([]);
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
      <Combobox
        items={groupedItems}
        multiple
        value={selectedDescriptors}
        onValueChange={handleSelectDescriptors}
        itemToStringLabel={(desc: AppAiToolDescriptor) =>
          `${desc.appName} ${desc.tool.title} ${desc.tool.description ?? ''} ${desc.tool.id}`
        }
        itemToStringValue={(desc: AppAiToolDescriptor) => desc.tool.id}
        isItemEqualToValue={(a: AppAiToolDescriptor, b: AppAiToolDescriptor) =>
          a.tool.id === b.tool.id
        }
      >
        <ComboboxChips
          ref={anchorRef}
          data-testid="agent-tools-selector"
          className="pr-2"
        >
          <ComboboxValue>
            {(selected: AppAiToolDescriptor[]) => (
              <>
                {selected.map((desc) => (
                  <ComboboxChip
                    key={desc.tool.id}
                    removeLabel={`移除工具 ${desc.tool.title}`}
                  >
                    {desc.appName} · {desc.tool.title}
                  </ComboboxChip>
                ))}
                <ComboboxChipsInput
                  aria-label="搜索并选择允许调用的专业工具"
                  placeholder={
                    selected.length === 0
                      ? `搜索并勾选平台专业工具（共 ${catalogTools.length} 项可选）…`
                      : '继续搜索添加工具…'
                  }
                />
              </>
            )}
          </ComboboxValue>
          <ComboboxTrigger
            aria-label="展开专业工具目录"
            className="ml-auto inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ChevronDown className="size-4 opacity-60" aria-hidden="true" />
          </ComboboxTrigger>
        </ComboboxChips>

        <ComboboxContent anchor={anchorRef}>
          <div className="flex items-center justify-between gap-2 border-b border-border/75 px-3 py-1.5 text-caption text-muted-foreground">
            <span className="tabular">
              已选 {selectedDescriptors.length} / {catalogTools.length} 项
            </span>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                size="xs"
                variant="ghost"
                onClick={handleSelectAllTools}
              >
                全选
              </Button>
              {value.length > 0 ? (
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  onClick={handleClearTools}
                >
                  清空
                </Button>
              ) : null}
            </div>
          </div>

          <ComboboxEmpty>未找到匹配的专业工具</ComboboxEmpty>
          <ComboboxList>
            {(group: ToolGroupItem) => (
              <ComboboxGroup key={group.value} items={group.items}>
                <ComboboxGroupLabel>{group.value}</ComboboxGroupLabel>
                <ComboboxCollection>
                  {(desc: AppAiToolDescriptor) => {
                    const kindMeta = TOOL_KIND_META[desc.tool.kind] ?? {
                      label: '工具',
                      tone: 'info' as const,
                    };
                    return (
                      <ComboboxItem
                        key={desc.tool.id}
                        value={desc}
                        className="items-start py-2"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-control font-medium text-foreground">
                              {desc.tool.title}
                            </span>
                            <ToneBadge tone={kindMeta.tone}>
                              {kindMeta.label}
                            </ToneBadge>
                          </div>
                          {desc.tool.description ? (
                            <p className="line-clamp-1 text-caption text-muted-foreground">
                              {desc.tool.description}
                            </p>
                          ) : null}
                        </div>
                      </ComboboxItem>
                    );
                  }}
                </ComboboxCollection>
              </ComboboxGroup>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>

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
