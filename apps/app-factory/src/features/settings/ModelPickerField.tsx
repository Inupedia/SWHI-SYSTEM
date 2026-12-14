import { useMemo, useState } from 'react';
import type { DiscoveredModel } from '@swhi/app-factory-contracts';
import {
  Badge,
  Button,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@swhi/system-ui';
import { NONE_REASONING_VALUE, sortDiscoveredModels } from './model-settings-utils';

export interface ModelPickerFieldProps {
  id: string;
  label: string;
  description?: string;
  value: string;
  onChange: (value: string) => void;
  models: DiscoveredModel[];
  prefer: 'dev' | 'vision' | 'reasoning';
  optional?: boolean;
  disabled?: boolean;
  error?: string;
}

export function ModelPickerField({
  id,
  label,
  description,
  value,
  onChange,
  models,
  prefer,
  optional = false,
  disabled = false,
  error,
}: ModelPickerFieldProps) {
  const [manual, setManual] = useState(false);
  const [query, setQuery] = useState('');

  const sortedModels = useMemo(
    () => sortDiscoveredModels(models, prefer, query),
    [models, prefer, query]
  );

  const hasRemoteChoices = models.length > 0;
  const valueInChoices = !value || models.some((item) => item.id === value);
  const useManualInput = manual || !hasRemoteChoices;

  return (
    <Field>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        {hasRemoteChoices && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            disabled={disabled}
            className="h-6 px-2 text-caption text-muted-foreground"
            onClick={() => setManual((prev) => !prev)}
          >
            {useManualInput ? '从已拉取列表选择' : '手动输入模型 ID'}
          </Button>
        )}
      </div>

      {useManualInput ? (
        <Input
          id={id}
          value={value}
          disabled={disabled}
          maxLength={120}
          spellCheck={false}
          aria-invalid={Boolean(error) || undefined}
          placeholder={optional ? '留空则默认与开发模型一致' : '输入模型 ID，或先点击上方拉取模型列表'}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <div className="space-y-1.5">
          {models.length > 14 && (
            <Input
              value={query}
              disabled={disabled}
              placeholder={`筛选 ${models.length} 个已拉取模型…`}
              aria-label={`筛选${label}`}
              className="h-8 text-supporting"
              onChange={(event) => setQuery(event.target.value)}
            />
          )}
          <Select
            disabled={disabled}
            value={optional && !value ? NONE_REASONING_VALUE : value}
            onValueChange={(next) => onChange(next === NONE_REASONING_VALUE ? '' : next)}
          >
            <SelectTrigger id={id} className="w-full" aria-invalid={Boolean(error) || undefined}>
              <SelectValue placeholder={optional ? '与开发模型保持一致' : '请选择模型'} />
            </SelectTrigger>
            <SelectContent className="max-h-72">
              {optional && (
                <SelectItem value={NONE_REASONING_VALUE}>与开发模型保持一致（推荐默认）</SelectItem>
              )}
              {!valueInChoices && value && (
                <SelectItem value={value}>{value}（当前配置）</SelectItem>
              )}
              {sortedModels.map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  <span className="flex items-center gap-2">
                    <span className="font-mono">{item.id}</span>
                    {item.supportsVisionHint && (
                      <Badge variant="secondary" className="text-caption">
                        视觉
                      </Badge>
                    )}
                    {item.supportsReasoningHint && (
                      <Badge variant="outline" className="text-caption">
                        推理
                      </Badge>
                    )}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {description && <FieldDescription>{description}</FieldDescription>}
      {error && <FieldError>{error}</FieldError>}
    </Field>
  );
}
