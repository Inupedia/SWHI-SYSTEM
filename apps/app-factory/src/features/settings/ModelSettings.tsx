import { useState, type FormEvent } from 'react';
import {
  FACTORY_MODEL_PROVIDERS,
  ModelProviderSchema,
  type ModelProvider,
  type ModelSettingsResponse,
} from '@swhi/app-factory-contracts';
import {
  Badge, Button, Collapsible, CollapsibleContent, CollapsibleTrigger, Dialog,
  DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
  Field, FieldDescription, FieldGroup, FieldLabel, Input, Select, SelectContent,
  SelectItem, SelectTrigger, SelectValue, Spinner,
} from '@swhi/system-ui';
import { ChevronDown } from '@swhi/system-ui/icons';
import { describeFactoryError, saveModelSettings } from '../../api';
import { ErrorNotice } from '../../components/ErrorNotice';

function selection(provider: ModelProvider): { provider: ModelProvider; model: string; visualModel: string } {
  const { model, visualModel } = FACTORY_MODEL_PROVIDERS[provider];
  return { provider, model, visualModel };
}

interface ModelSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  status: ModelSettingsResponse | null;
  loadError: unknown;
  onReload: () => void;
  onSaved: (status: ModelSettingsResponse) => void;
  restoreFocus: () => void;
}

export function ModelSettingsDialog({
  open, onOpenChange, status, loadError, onReload, onSaved, restoreFocus,
}: ModelSettingsDialogProps) {
  const [saving, setSaving] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(next) => {
      if (next || !saving) onOpenChange(next);
    }}>
      <DialogContent className="sm:max-w-xl" onCloseAutoFocus={(event) => {
        event.preventDefault();
        restoreFocus();
      }}>
        <DialogHeader>
          <DialogTitle>工厂设置</DialogTitle>
          <DialogDescription>模型连接用于应用开发与视觉验收。</DialogDescription>
        </DialogHeader>
        {open && (status ? (
          <ConnectionSettings status={status} saving={saving} onSaving={setSaving} onSaved={onSaved}
            onClose={() => onOpenChange(false)} />
        ) : loadError != null ? (
          <ErrorNotice title="无法读取工厂设置" error={loadError} onRetry={onReload} />
        ) : (
          <p role="status" className="flex items-center gap-2 py-4 text-control text-muted-foreground">
            <Spinner aria-hidden="true" /> 正在读取工厂设置…
          </p>
        ))}
      </DialogContent>
    </Dialog>
  );
}

function ConnectionSettings({
  status, saving, onSaving, onSaved, onClose,
}: {
  status: ModelSettingsResponse;
  saving: boolean;
  onSaving: (saving: boolean) => void;
  onSaved: (status: ModelSettingsResponse) => void;
  onClose: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  const current = status.settings;
  return (
    <div className="space-y-4 border-t border-border pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-section-title font-semibold">模型连接</h2>
        <Badge variant="outline">
          {status.runnerReady ? '生成服务在线' : '生成服务未连接'}
        </Badge>
      </div>
      {editing || !current ? (
        <ConnectionForm current={current} saving={saving} onSaving={onSaving}
          onCancel={() => current ? setEditing(false) : onClose()}
          onSaved={(result) => {
            onSaved(result);
            setSaved(true);
            setEditing(false);
          }} />
      ) : (
        <>
          <dl className="divide-y divide-border overflow-hidden rounded-xl border border-border text-control">
            {([
              ['服务商', FACTORY_MODEL_PROVIDERS[current.provider].label],
              ['开发模型', current.model],
              ['视觉验收模型', current.visualModel],
            ] as const).map(([label, value]) => (
              <div key={label} className="grid gap-x-4 gap-y-1 px-3 py-2.5 sm:grid-cols-[8rem_minmax(0,1fr)]">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="wrap-anywhere font-medium">{value}</dd>
              </div>
            ))}
          </dl>
          {saved && <p role="status" className="text-control text-muted-foreground">连接测试通过，配置已保存。</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setEditing(true)}>更换连接</Button>
          </DialogFooter>
        </>
      )}
    </div>
  );
}

function ConnectionForm({
  current, saving, onSaving, onSaved, onCancel,
}: {
  current: ModelSettingsResponse['settings'];
  saving: boolean;
  onSaving: (saving: boolean) => void;
  onSaved: (status: ModelSettingsResponse) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(() => current ?? selection('deepseek'));
  const [apiKey, setApiKey] = useState('');
  const [error, setError] = useState<unknown>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    onSaving(true);
    setError(null);
    try {
      const result = await saveModelSettings({
        provider: draft.provider, model: draft.model, visualModel: draft.visualModel, apiKey,
      });
      setApiKey('');
      onSaved(result);
    } catch (caught) {
      setError(caught);
    } finally {
      onSaving(false);
    }
  }

  return (
    <form className="space-y-4" aria-busy={saving} onSubmit={(event) => void handleSubmit(event)}>
      <FieldGroup className="gap-4">
        <Field>
          <FieldLabel htmlFor="factory-model-provider">模型服务商</FieldLabel>
          <Select disabled={saving} value={draft.provider} onValueChange={(value) => {
            const provider = ModelProviderSchema.parse(value);
            setDraft(selection(provider));
            setApiKey('');
            setError(null);
          }}>
            <SelectTrigger id="factory-model-provider" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              {Object.entries(FACTORY_MODEL_PROVIDERS).map(([id, provider]) => (
                <SelectItem key={id} value={id}>{provider.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field>
          <FieldLabel htmlFor="factory-model-key">API Key</FieldLabel>
          <Input id="factory-model-key" type="password" value={apiKey} required disabled={saving}
            minLength={8} maxLength={512} autoComplete="new-password" spellCheck={false}
            onChange={(event) => setApiKey(event.target.value)} />
        </Field>
      </FieldGroup>
      <Collapsible className="rounded-xl border border-border">
        <CollapsibleTrigger asChild>
          <Button type="button" variant="ghost" className="group h-auto min-h-11 w-full justify-between rounded-xl px-3 py-2">
            <span className="min-w-0 text-left">
              <span className="block">模型参数</span>
              <span className="block truncate font-normal text-supporting text-muted-foreground">
                {draft.model} / {draft.visualModel}
              </span>
            </span>
            <ChevronDown aria-hidden="true" className="shrink-0 group-data-[state=open]:rotate-180" />
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <FieldGroup className="gap-4 border-t border-border p-3">
            <Field>
              <FieldLabel htmlFor="factory-model-id">开发模型</FieldLabel>
              <Input id="factory-model-id" value={draft.model} disabled={saving} maxLength={120}
                onChange={(event) => setDraft({ ...draft, model: event.target.value })} />
            </Field>
            <Field>
              <FieldLabel htmlFor="factory-visual-model-id">视觉验收模型</FieldLabel>
              <Input id="factory-visual-model-id" value={draft.visualModel} disabled={saving} maxLength={120}
                onChange={(event) => setDraft({ ...draft, visualModel: event.target.value })} />
              <FieldDescription className="wrap-anywhere">{FACTORY_MODEL_PROVIDERS[draft.provider].baseUrl}</FieldDescription>
            </Field>
          </FieldGroup>
        </CollapsibleContent>
      </Collapsible>
      {error != null && <p role="alert" className="text-control text-destructive">{describeFactoryError(error)}</p>}
      {saving && <p role="status" className="text-control text-muted-foreground">正在测试开发模型与视觉验收模型…</p>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>取消</Button>
        <Button type="submit" disabled={saving || !apiKey.trim() || !draft.model.trim() || !draft.visualModel.trim()}>
          {saving && <Spinner aria-hidden="true" />}
          {saving ? '正在测试…' : '测试并保存'}
        </Button>
      </DialogFooter>
    </form>
  );
}
