import { useMemo } from 'react';
import type { AiDiscoveredModel } from '@swhi/system-contracts';
import {
  Button,
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  Spinner,
  ToneBadge,
} from '@swhi/system-ui';
import { RefreshCw } from '@swhi/system-ui/icons';

export interface ModelIdComboboxProps {
  id: string;
  ariaLabel: string;
  value: string;
  placeholder: string;
  models: readonly AiDiscoveredModel[];
  discovering: boolean;
  onDiscover: () => void;
  onChange: (next: string) => void;
}

export function ModelIdCombobox({
  id,
  ariaLabel,
  value,
  placeholder,
  models,
  discovering,
  onDiscover,
  onChange,
}: ModelIdComboboxProps) {
  const filteredModels = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!q) return models;
    const exactMatch = models.some((m) => m.id.toLowerCase() === q);
    if (exactMatch) return models;
    return models.filter((m) => m.id.toLowerCase().includes(q));
  }, [models, value]);

  const selectedModel = useMemo(
    () => models.find((m) => m.id === value) ?? null,
    [models, value]
  );

  return (
    <Combobox
      items={filteredModels}
      value={selectedModel}
      inputValue={value}
      onInputValueChange={(nextInput) => {
        onChange(nextInput);
      }}
      onValueChange={(picked: AiDiscoveredModel | null) => {
        if (picked) onChange(picked.id);
      }}
      itemToStringLabel={(item: AiDiscoveredModel) => item?.id ?? ''}
      itemToStringValue={(item: AiDiscoveredModel) => item?.id ?? ''}
      isItemEqualToValue={(a: AiDiscoveredModel, b: AiDiscoveredModel) => a?.id === b?.id}
      filter={null}
    >
      <ComboboxInput
        id={id}
        aria-label={ariaLabel}
        placeholder={placeholder}
        showClear={Boolean(value)}
      />
      <ComboboxContent>
        <div className="flex items-center justify-between gap-2 border-b border-border/75 px-3 py-1.5 text-caption text-muted-foreground">
          <span>
            {models.length > 0
              ? `已加载 ${models.length} 个候选模型（支持直接手输）`
              : '可直接输入模型 ID 或拉取上游列表'}
          </span>
          <Button
            type="button"
            size="xs"
            variant="ghost"
            disabled={discovering}
            onClick={onDiscover}
          >
            {discovering ? (
              <Spinner className="size-3" aria-hidden="true" />
            ) : (
              <RefreshCw className="size-3" aria-hidden="true" />
            )}
            拉取列表
          </Button>
        </div>

        {models.length === 0 ? (
          <div className="px-3 py-4 text-center text-caption text-muted-foreground">
            点击右上角「拉取列表」获取服务端实时可用模型，或直接在输入框内填写私有模型 ID。
          </div>
        ) : (
          <>
            <ComboboxEmpty>
              未匹配到同名候选，将直接使用当前输入的模型 ID
            </ComboboxEmpty>
            <ComboboxList>
              {(item: AiDiscoveredModel) => (
                <ComboboxItem key={item.id} value={item}>
                  <span className="min-w-0 flex-1 truncate font-mono text-control">
                    {item.id}
                  </span>
                  <div className="flex shrink-0 items-center gap-1">
                    {item.supportsReasoningHint ? (
                      <ToneBadge tone="info">推理</ToneBadge>
                    ) : null}
                    {item.supportsVisionHint ? (
                      <ToneBadge tone="success">视觉</ToneBadge>
                    ) : null}
                  </div>
                </ComboboxItem>
              )}
            </ComboboxList>
          </>
        )}
      </ComboboxContent>
    </Combobox>
  );
}
