import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  FACTORY_MODEL_PROVIDERS,
  ModelProviderSchema,
  SaveModelSettingsSchema,
  type ModelProvider,
  type ModelSettingsResponse,
} from '@swhi/app-factory-contracts';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Spinner,
} from '@swhi/system-ui';
import { ChevronDown, Eye, EyeOff } from '@swhi/system-ui/icons';
import { describeFactoryError, isAbortError, saveModelSettings } from '../../api';
import { ErrorNotice } from '../../components/ErrorNotice';
import { StatusPill } from '../../components/StatusPill';
import { formatDateTime } from '../creations/status';

function selection(provider: ModelProvider): { provider: ModelProvider; model: string; visualModel: string } {
  const { model, visualModel } = FACTORY_MODEL_PROVIDERS[provider];
  return { provider, model, visualModel };
}

type FieldErrors = Partial<Record<'apiKey' | 'model' | 'visualModel', string>>;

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
  const [dirty, setDirty] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const requestClose = () => {
    if (saving) return;
    if (dirty) {
      setConfirmDiscard(true);
      return;
    }
    onOpenChange(false);
  };

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (next) {
            onOpenChange(true);
            return;
          }
          requestClose();
        }}
      >
        <DialogContent
          className="sm:max-w-xl"
          hideCloseButton={saving}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            restoreFocus();
          }}
        >
          <DialogHeader>
            <DialogTitle>工厂设置</DialogTitle>
            <DialogDescription>模型连接用于应用开发与视觉验收。</DialogDescription>
          </DialogHeader>
          {open && (
            <div className="space-y-4">
              {loadError != null && (
                <ErrorNotice title="无法刷新工厂设置" error={loadError} onRetry={onReload} />
              )}
              {status ? (
                <ConnectionSettings
                  status={status}
                  saving={saving}
                  onSaving={setSaving}
                  onDirtyChange={setDirty}
                  onSaved={(nextStatus) => {
                    setDirty(false);
                    onSaved(nextStatus);
                  }}
                  onClose={requestClose}
                />
              ) : loadError == null ? (
                <p role="status" className="flex items-center gap-2 py-4 text-control text-muted-foreground">
                  <Spinner aria-hidden="true" /> 正在读取工厂设置…
                </p>
              ) : null}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmDiscard} onOpenChange={setConfirmDiscard}>
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>放弃未保存的连接修改？</AlertDialogTitle>
            <AlertDialogDescription>
              你已修改模型连接参数或 API Key，关闭后将不会保存本次更改。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setConfirmDiscard(false)}>继续编辑</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setConfirmDiscard(false);
                setDirty(false);
                onOpenChange(false);
              }}
            >
              放弃并关闭
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function ConnectionSettings({
  status, saving, onSaving, onDirtyChange, onSaved, onClose,
}: {
  status: ModelSettingsResponse;
  saving: boolean;
  onSaving: (saving: boolean) => void;
  onDirtyChange: (dirty: boolean) => void;
  onSaved: (status: ModelSettingsResponse) => void;
  onClose: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  const current = status.settings;

  useEffect(() => {
    if (!editing && current) onDirtyChange(false);
  }, [editing, current, onDirtyChange]);

  return (
    <div className="space-y-4 border-t border-border pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-section-title font-semibold">模型连接</h3>
        <StatusPill tone={status.runnerReady ? 'success' : 'warning'}>
          {status.runnerReady ? '生成服务在线' : '生成服务未连接'}
        </StatusPill>
      </div>
      {editing || !current ? (
        <ConnectionForm
          current={current}
          saving={saving}
          onSaving={onSaving}
          onDirtyChange={onDirtyChange}
          onCancel={() => {
            onDirtyChange(false);
            if (current) setEditing(false);
            else onClose();
          }}
          onSaved={(result) => {
            onSaved(result);
            setSaved(true);
            setEditing(false);
          }}
        />
      ) : (
        <>
          <dl className="divide-y divide-border overflow-hidden rounded-xl border border-border text-control">
            {([
              ['服务商', FACTORY_MODEL_PROVIDERS[current.provider].label],
              ['开发模型', current.model],
              ['视觉验收模型', current.visualModel],
              ['API Key', '已安全保存（••••••••）'],
              ['最近更新', formatDateTime(current.updatedAt)],
            ] as const).map(([label, value]) => (
              <div key={label} className="grid gap-x-4 gap-y-1 px-3 py-2.5 sm:grid-cols-[8rem_minmax(0,1fr)]">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="wrap-anywhere font-medium">{value}</dd>
              </div>
            ))}
          </dl>
          {saved && (
            <p role="status" className="text-control text-success">
              连接测试通过，配置已保存。
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setSaved(false);
                setEditing(true);
              }}
            >
              更换连接
            </Button>
          </DialogFooter>
        </>
      )}
    </div>
  );
}

function ConnectionForm({
  current, saving, onSaving, onDirtyChange, onSaved, onCancel,
}: {
  current: ModelSettingsResponse['settings'];
  saving: boolean;
  onSaving: (saving: boolean) => void;
  onDirtyChange: (dirty: boolean) => void;
  onSaved: (status: ModelSettingsResponse) => void;
  onCancel: () => void;
}) {
  const initialDraft = current
    ? { provider: current.provider, model: current.model, visualModel: current.visualModel }
    : selection('deepseek');
  const [draft, setDraft] = useState(initialDraft);
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [paramsOpen, setParamsOpen] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<unknown>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const isDirty =
      Boolean(apiKey.trim()) ||
      draft.provider !== initialDraft.provider ||
      draft.model !== initialDraft.model ||
      draft.visualModel !== initialDraft.visualModel;
    onDirtyChange(isDirty);
  }, [
    apiKey,
    draft.model,
    draft.provider,
    draft.visualModel,
    initialDraft.model,
    initialDraft.provider,
    initialDraft.visualModel,
    onDirtyChange,
  ]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  function abortSave() {
    abortRef.current?.abort();
    abortRef.current = null;
    onSaving(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    const payload = {
      provider: draft.provider,
      model: draft.model.trim(),
      visualModel: draft.visualModel.trim(),
      apiKey: apiKey.trim(),
    };
    const parsed = SaveModelSettingsSchema.safeParse(payload);
    if (!parsed.success) {
      const nextErrors: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const pathKey = issue.path[0];
        if (pathKey === 'apiKey') {
          nextErrors.apiKey = 'API Key 需为 8–512 位可见 ASCII 字符，不能包含空格或中文。';
        } else if (pathKey === 'model') {
          nextErrors.model = '开发模型标识仅支持字母、数字及 . _ : / - 字符。';
        } else if (pathKey === 'visualModel') {
          nextErrors.visualModel = '视觉验收模型标识仅支持字母、数字及 . _ : / - 字符。';
        }
      }
      setFieldErrors(nextErrors);
      if (nextErrors.model || nextErrors.visualModel) setParamsOpen(true);
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    onSaving(true);
    setFieldErrors({});
    setError(null);
    try {
      const result = await saveModelSettings(parsed.data, controller.signal);
      if (controller.signal.aborted) return;
      setApiKey('');
      onDirtyChange(false);
      onSaved(result);
    } catch (caught) {
      if (controller.signal.aborted || isAbortError(caught)) return;
      setError(caught);
      const described = describeFactoryError(caught);
      if (/视觉|visual|模型|model/i.test(described)) {
        setParamsOpen(true);
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        onSaving(false);
      }
    }
  }

  return (
    <form className="space-y-4" aria-busy={saving} onSubmit={(event) => void handleSubmit(event)}>
      <FieldGroup className="gap-4">
        <Field>
          <FieldLabel htmlFor="factory-model-provider">模型服务商</FieldLabel>
          <Select
            disabled={saving}
            value={draft.provider}
            onValueChange={(value) => {
              const provider = ModelProviderSchema.parse(value);
              setDraft(selection(provider));
              setFieldErrors({});
              setError(null);
            }}
          >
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
          <div className="relative flex items-center">
            <Input
              id="factory-model-key"
              type={showKey ? 'text' : 'password'}
              value={apiKey}
              required
              disabled={saving}
              minLength={8}
              maxLength={512}
              autoComplete="new-password"
              spellCheck={false}
              aria-invalid={Boolean(fieldErrors.apiKey) || undefined}
              placeholder={current ? '输入新的 API Key 以更新连接' : '粘贴对应服务商的 API Key'}
              className="pr-10"
              onChange={(event) => {
                setApiKey(event.target.value);
                setError(null);
                if (fieldErrors.apiKey) {
                  setFieldErrors((prev) => ({ ...prev, apiKey: undefined }));
                }
              }}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="absolute right-1 text-muted-foreground"
              aria-label={showKey ? '隐藏 API Key' : '显示 API Key'}
              aria-pressed={showKey}
              disabled={saving}
              onClick={() => setShowKey((visible) => !visible)}
            >
              {showKey ? <EyeOff aria-hidden="true" className="size-4" /> : <Eye aria-hidden="true" className="size-4" />}
            </Button>
          </div>
          {fieldErrors.apiKey && <FieldError>{fieldErrors.apiKey}</FieldError>}
        </Field>
      </FieldGroup>

      <Collapsible open={paramsOpen} onOpenChange={setParamsOpen} className="rounded-xl border border-border">
        <CollapsibleTrigger asChild>
          <Button type="button" variant="ghost" className="group h-auto min-h-11 w-full justify-between rounded-xl px-3 py-2">
            <span className="min-w-0 text-left">
              <span className="block">模型参数</span>
              <span className="block truncate font-normal text-supporting text-muted-foreground">
                {draft.model} / {draft.visualModel}
              </span>
            </span>
            <ChevronDown aria-hidden="true" className="shrink-0 transition-transform group-data-[state=open]:rotate-180" />
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <FieldGroup className="gap-4 border-t border-border p-3">
            <Field>
              <FieldLabel htmlFor="factory-model-id">开发模型</FieldLabel>
              <Input
                id="factory-model-id"
                value={draft.model}
                disabled={saving}
                maxLength={120}
                aria-invalid={Boolean(fieldErrors.model) || undefined}
                onChange={(event) => {
                  setDraft({ ...draft, model: event.target.value });
                  setError(null);
                  if (fieldErrors.model) {
                    setFieldErrors((prev) => ({ ...prev, model: undefined }));
                  }
                }}
              />
              {fieldErrors.model && <FieldError>{fieldErrors.model}</FieldError>}
            </Field>
            <Field>
              <FieldLabel htmlFor="factory-visual-model-id">视觉验收模型</FieldLabel>
              <Input
                id="factory-visual-model-id"
                value={draft.visualModel}
                disabled={saving}
                maxLength={120}
                aria-invalid={Boolean(fieldErrors.visualModel) || undefined}
                onChange={(event) => {
                  setDraft({ ...draft, visualModel: event.target.value });
                  setError(null);
                  if (fieldErrors.visualModel) {
                    setFieldErrors((prev) => ({ ...prev, visualModel: undefined }));
                  }
                }}
              />
              {fieldErrors.visualModel && <FieldError>{fieldErrors.visualModel}</FieldError>}
              <FieldDescription className="wrap-anywhere">{FACTORY_MODEL_PROVIDERS[draft.provider].baseUrl}</FieldDescription>
            </Field>
          </FieldGroup>
        </CollapsibleContent>
      </Collapsible>

      {error != null && <p role="alert" className="text-control text-destructive">{describeFactoryError(error)}</p>}
      {saving && (
        <p role="status" className="text-control text-muted-foreground">
          正在测试开发模型与视觉验收模型…
        </p>
      )}
      <DialogFooter>
        {saving ? (
          <Button type="button" variant="outline" onClick={abortSave}>
            中止测试
          </Button>
        ) : (
          <Button type="button" variant="outline" onClick={onCancel}>
            取消
          </Button>
        )}
        <Button type="submit" disabled={saving || !apiKey.trim() || !draft.model.trim() || !draft.visualModel.trim()}>
          {saving && <Spinner aria-hidden="true" />}
          {saving ? '正在测试…' : '测试并保存'}
        </Button>
      </DialogFooter>
    </form>
  );
}
