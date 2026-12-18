import React, { useEffect, useMemo, useState } from 'react';
import {
  normalizeWidgetInstanceConfig,
  type WidgetConfigField,
  type WidgetDefinition,
  type WidgetLayoutItem,
} from '@swhi/system-contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  SelectControl,
  Switch,
} from '@swhi/system-ui';

export interface WidgetConfigDialogProps {
  open: boolean;
  item: WidgetLayoutItem | null;
  definition: WidgetDefinition | null;
  onOpenChange: (open: boolean) => void;
  onSave: (instanceId: string, nextConfig: Record<string, string | number | boolean>) => void;
}

const DEFAULT_LABEL_FIELD: WidgetConfigField = {
  key: 'label',
  label: '卡片显示名称',
  type: 'text',
  placeholder: '留空使用默认小组件标题',
  description: '同一小组件添加多个实例时，可用于区分不同项目或空间',
};

export const WidgetConfigDialog: React.FC<WidgetConfigDialogProps> = ({
  open,
  item,
  definition,
  onOpenChange,
  onSave,
}) => {
  const fields = useMemo<WidgetConfigField[]>(() => {
    if (!definition) return [];
    const declared = definition.configFields ? [...definition.configFields] : [];
    const hasLabel = declared.some((f) => f.key === 'label');
    if (definition.allowMultiple && !hasLabel) {
      declared.push(DEFAULT_LABEL_FIELD);
    }
    return declared;
  }, [definition]);

  const [draft, setDraft] = useState<Record<string, string | number | boolean>>({});

  useEffect(() => {
    if (!open || !item) return;
    const initial: Record<string, string | number | boolean> = {};
    for (const field of fields) {
      const existing = item.config[field.key];
      if (existing !== undefined) {
        initial[field.key] = existing;
      } else if (field.defaultValue !== undefined) {
        initial[field.key] = field.defaultValue;
      } else if (field.type === 'boolean') {
        initial[field.key] = false;
      } else {
        initial[field.key] = '';
      }
    }
    setDraft(initial);
  }, [fields, item, open]);

  if (!item || !definition) return null;

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const cleaned: Record<string, string | number | boolean> = { ...item.config };
    for (const field of fields) {
      const val = draft[field.key];
      if (field.type === 'number') {
        const num = typeof val === 'number' ? val : Number(val);
        if (val !== '' && Number.isFinite(num)) {
          cleaned[field.key] = num;
        } else {
          delete cleaned[field.key];
        }
      } else if (field.type === 'boolean') {
        cleaned[field.key] = Boolean(val);
      } else {
        const str = typeof val === 'string' ? val.trim() : '';
        if (str.length > 0) {
          cleaned[field.key] = str;
        } else {
          delete cleaned[field.key];
        }
      }
    }
    onSave(item.instanceId, normalizeWidgetInstanceConfig(cleaned));
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid="widget-config-dialog"
        className="max-w-md rounded-2xl border border-border/80 bg-popover text-foreground shadow-xl"
      >
        <DialogHeader>
          <DialogTitle className="text-section-title font-semibold text-foreground">
            配置「{definition.title}」
          </DialogTitle>
          <DialogDescription className="text-supporting text-muted-foreground">
            修改当前小组件实例的数据范围与显示参数，仅影响桌面上的此实例。
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {fields.map((field) => {
            const value = draft[field.key];
            const inputId = `widget-cfg-${field.key}`;

            if (field.type === 'boolean') {
              return (
                <div
                  key={field.key}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-secondary/35 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <Label htmlFor={inputId} className="text-control font-medium text-foreground">
                      {field.label}
                    </Label>
                    {field.description && (
                      <p className="mt-0.5 text-caption text-muted-foreground">
                        {field.description}
                      </p>
                    )}
                  </div>
                  <Switch
                    id={inputId}
                    data-testid={`widget-config-field-${field.key}`}
                    checked={Boolean(value)}
                    onCheckedChange={(checked) =>
                      setDraft((prev) => ({ ...prev, [field.key]: checked }))
                    }
                  />
                </div>
              );
            }

            if (field.type === 'select' && field.options && field.options.length > 0) {
              return (
                <div key={field.key} className="space-y-1.5">
                  <Label className="text-control font-medium text-foreground">{field.label}</Label>
                  <SelectControl
                    label={field.label}
                    value={String(value ?? '')}
                    onChange={(next) => setDraft((prev) => ({ ...prev, [field.key]: next }))}
                    options={field.options.map((opt) => ({ value: opt.value, label: opt.label }))}
                    width="full"
                    controlSize="sm"
                  />
                  {field.description && (
                    <p className="text-caption text-muted-foreground">{field.description}</p>
                  )}
                </div>
              );
            }

            return (
              <div key={field.key} className="space-y-1.5">
                <Label htmlFor={inputId} className="text-control font-medium text-foreground">
                  {field.label}
                </Label>
                <Input
                  id={inputId}
                  inputSize="sm"
                  type={field.type === 'number' ? 'number' : 'text'}
                  value={value === undefined ? '' : String(value)}
                  placeholder={field.placeholder}
                  required={Boolean(field.required)}
                  data-testid={`widget-config-field-${field.key}`}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      [field.key]: e.target.value,
                    }))
                  }
                />
                {field.description && (
                  <p className="text-caption text-muted-foreground">{field.description}</p>
                )}
              </div>
            );
          })}

          <DialogFooter className="gap-2 pt-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              取消
            </Button>
            <Button
              type="submit"
              size="sm"
              data-testid="widget-config-save"
            >
              保存配置
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
