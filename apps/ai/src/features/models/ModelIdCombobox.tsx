import { useEffect, useMemo, useState } from 'react';
import type { AiDiscoveredModel } from '@swhi/system-contracts';
import {
  Button,
  IconButton,
  Input,
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
  ScrollArea,
  SearchInput,
  Spinner,
  ToneBadge,
} from '@swhi/system-ui';
import { Check, ChevronDown, RefreshCw } from '@swhi/system-ui/icons';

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
  const [open, setOpen] = useState(false);
  const [filterQuery, setFilterQuery] = useState('');

  useEffect(() => {
    if (!open) setFilterQuery('');
  }, [open]);

  const filteredModels = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return models;
    return models.filter((m) => m.id.toLowerCase().includes(q));
  }, [filterQuery, models]);

  return (
    <Popover modal={true} open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <div className="relative flex w-full items-center">
          <Input
            id={id}
            aria-label={ariaLabel}
            value={value}
            placeholder={placeholder}
            className="pr-9"
            onChange={(e) => onChange(e.target.value)}
          />
          <PopoverTrigger asChild>
            <IconButton
              type="button"
              size="xs"
              variant="ghost"
              aria-label={`展开 ${ariaLabel} 候选列表`}
              tooltip="选择已拉取的候选模型"
              className="absolute right-1.5"
            >
              <ChevronDown className="size-4 opacity-60" aria-hidden="true" />
            </IconButton>
          </PopoverTrigger>
        </div>
      </PopoverAnchor>

      <PopoverContent
        align="start"
        sideOffset={6}
        onOpenAutoFocus={(e) => e.preventDefault()}
        onWheel={(e) => e.stopPropagation()}
        className="w-[var(--radix-popover-trigger-width)] min-w-[17rem] overflow-hidden p-0"
      >
        <div className="flex items-center justify-between gap-2 border-b border-border/75 bg-muted/25 px-3 py-1.5 text-caption text-muted-foreground">
          <span>
            {models.length > 0
              ? `候选模型（${models.length}）`
              : '支持直接手输或拉取候选'}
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

        {models.length > 6 ? (
          <div className="border-b border-border/75 p-2">
            <SearchInput
              size="xs"
              value={filterQuery}
              onValueChange={setFilterQuery}
              clearable
              placeholder="筛选候选模型 ID…"
            />
          </div>
        ) : null}

        {models.length === 0 ? (
          <div className="px-3 py-4 text-center text-caption text-muted-foreground">
            点击右上角「拉取列表」同步服务商可用模型，或直接在输入框填写私有模型 ID。
          </div>
        ) : filteredModels.length === 0 ? (
          <div className="px-3 py-4 text-center text-caption text-muted-foreground">
            未找到匹配「{filterQuery.trim()}」的候选模型
          </div>
        ) : (
          <ScrollArea
            showProgress={false}
            viewportProps={{
              className: 'max-h-60 overscroll-contain',
            }}
          >
            <div role="listbox" aria-label={ariaLabel} className="space-y-0.5 p-1">
              {filteredModels.map((item) => {
                const selected = item.id === value;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    data-ui-surface="custom-trigger"
                    onClick={() => {
                      onChange(item.id);
                      setOpen(false);
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-control transition-colors hover:bg-accent hover:text-accent-foreground"
                  >
                    <span className="min-w-0 flex-1 truncate font-mono text-control">
                      {item.id}
                    </span>
                    <span className="flex shrink-0 items-center gap-1">
                      {item.supportsReasoningHint ? (
                        <ToneBadge tone="info">推理</ToneBadge>
                      ) : null}
                      {item.supportsVisionHint ? (
                        <ToneBadge tone="success">视觉</ToneBadge>
                      ) : null}
                      {selected ? (
                        <Check className="size-4 text-primary" aria-hidden="true" />
                      ) : null}
                    </span>
                  </button>
                );
              })}
            </div>
          </ScrollArea>
        )}
      </PopoverContent>
    </Popover>
  );
}
