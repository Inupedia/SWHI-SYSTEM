import { FACTORY_MODEL_PROVIDERS, type ModelProvider } from '@swhi/app-factory-contracts';
import { Badge, Button, Label } from '@swhi/system-ui';
import { PROVIDER_ORDER } from './model-settings-utils';

export interface ProviderPickerGridProps {
  selectedProvider: ModelProvider;
  disabled?: boolean;
  onSelect: (provider: ModelProvider) => void;
}

export function ProviderPickerGrid({
  selectedProvider,
  disabled = false,
  onSelect,
}: ProviderPickerGridProps) {
  return (
    <section className="space-y-2.5" aria-label="选择主模型服务商">
      <Label className="text-control font-medium">主模型服务商</Label>
      <div className="grid gap-2 sm:grid-cols-2">
        {PROVIDER_ORDER.map((id) => {
          const meta = FACTORY_MODEL_PROVIDERS[id];
          const selected = selectedProvider === id;
          return (
            <Button
              key={id}
              type="button"
              variant="outline"
              disabled={disabled}
              aria-pressed={selected}
              onClick={() => onSelect(id)}
              className={[
                'h-auto flex-col items-start justify-start gap-1 rounded-xl p-3 text-left whitespace-normal',
                selected
                  ? 'border-primary bg-accent/60 ring-1 ring-primary/30'
                  : 'border-border bg-card hover:bg-surface-secondary/70',
              ].join(' ')}
            >
              <span className="flex w-full items-center justify-between gap-2">
                <span className="text-control font-semibold text-foreground">{meta.label}</span>
                <Badge variant={meta.supportsVision ? 'secondary' : 'outline'} className="shrink-0 text-caption">
                  {id === 'custom' ? 'OpenAI 兼容' : meta.supportsVision ? '支持视觉' : '纯文本'}
                </Badge>
              </span>
              <span className="text-caption font-normal text-muted-foreground">{meta.description}</span>
            </Button>
          );
        })}
      </div>
    </section>
  );
}
