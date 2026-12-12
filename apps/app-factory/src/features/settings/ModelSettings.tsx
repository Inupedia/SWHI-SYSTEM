import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  FACTORY_MODEL_PROVIDERS,
  SaveModelSettingsSchema,
  type DiscoveredModel,
  type ModelProvider,
  type ModelSettingsResponse,
  type SaveModelSettings,
} from '@swhi/app-factory-contracts';
import {
  Alert,
  AlertDescription,
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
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
  Label,
  ScrollArea,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Separator,
  Spinner,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@swhi/system-ui';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  ScanEye,
  Server,
  Sparkles,
} from '@swhi/system-ui/icons';
import {
  describeFactoryError,
  discoverProviderModels,
  isAbortError,
  saveModelSettings,
} from '../../api';
import { ErrorNotice } from '../../components/ErrorNotice';
import { StatusPill } from '../../components/StatusPill';
import { formatDateTime } from '../creations/status';
import { BudgetSettingsPanel } from './BudgetSettingsPanel';

const PROVIDER_ORDER: readonly ModelProvider[] = ['qwen', 'kimi', 'glm', 'deepseek', 'custom'];
const VISUAL_PROVIDER_ORDER: readonly ModelProvider[] = ['qwen', 'kimi', 'glm', 'custom'];
const NONE_REASONING_VALUE = '__same_as_dev__';

type FieldErrors = Partial<
  Record<'baseUrl' | 'apiKey' | 'model' | 'visualModel' | 'reasoningModel' | 'visualBaseUrl' | 'visualApiKey', string>
>;

interface ConnectionDraft {
  provider: ModelProvider;
  baseUrl: string;
  model: string;
  visualModel: string;
  reasoningModel: string;
  useSeparateVisual: boolean;
  visualProvider: ModelProvider;
  visualBaseUrl: string;
}

function defaultBaseUrlFor(provider: ModelProvider): string {
  return FACTORY_MODEL_PROVIDERS[provider].baseUrl;
}

function buildInitialDraft(current: ModelSettingsResponse['settings']): ConnectionDraft {
  if (current) {
    return {
      provider: current.provider,
      baseUrl: current.baseUrl || defaultBaseUrlFor(current.provider),
      model: current.model,
      visualModel: current.visualModel,
      reasoningModel: current.reasoningModel ?? '',
      useSeparateVisual: Boolean(current.visualConnection),
      visualProvider: current.visualConnection?.provider ?? 'qwen',
      visualBaseUrl:
        current.visualConnection?.baseUrl ?? defaultBaseUrlFor(current.visualConnection?.provider ?? 'qwen'),
    };
  }
  const preset = FACTORY_MODEL_PROVIDERS.qwen;
  return {
    provider: 'qwen',
    baseUrl: preset.baseUrl,
    model: preset.model,
    visualModel: preset.visualModel,
    reasoningModel: '',
    useSeparateVisual: false,
    visualProvider: 'qwen',
    visualBaseUrl: preset.baseUrl,
  };
}

function canonicalUrl(provider: ModelProvider, raw: string): string {
  if (provider !== 'custom') return defaultBaseUrlFor(provider);
  return raw.trim().replace(/\/+$/, '');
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
  open,
  onOpenChange,
  status,
  loadError,
  onReload,
  onSaved,
  restoreFocus,
}: ModelSettingsDialogProps) {
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [activeTab, setActiveTab] = useState<'models' | 'budget'>('models');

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
          className="sm:max-w-2xl"
          hideCloseButton={saving}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            restoreFocus();
          }}
        >
          <DialogHeader>
            <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
              <div>
                <DialogTitle>模型引擎与工厂设置</DialogTitle>
                <DialogDescription>
                  管理代码生成、推理审查、多模态视觉模型连接以及单任务预算与超额熔断策略。
                </DialogDescription>
              </div>
              {status && (
                <StatusPill tone={status.runnerReady ? 'success' : 'warning'}>
                  {status.runnerReady ? '生成服务在线' : '生成服务未连接'}
                </StatusPill>
              )}
            </div>
          </DialogHeader>

          {open && (
            <Tabs
              value={activeTab}
              onValueChange={(value) => setActiveTab(value as 'models' | 'budget')}
              className="space-y-4"
            >
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="models">模型与视觉连接</TabsTrigger>
                <TabsTrigger value="budget">生成预算与超额策略</TabsTrigger>
              </TabsList>

              <TabsContent value="models" className="mt-0 space-y-4">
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
                  <p role="status" className="flex items-center gap-2 py-6 text-control text-muted-foreground">
                    <Spinner aria-hidden="true" /> 正在读取模型连接与服务状态…
                  </p>
                ) : null}
              </TabsContent>

              <TabsContent value="budget" className="mt-0">
                <BudgetSettingsPanel onClose={requestClose} />
              </TabsContent>
            </Tabs>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmDiscard} onOpenChange={setConfirmDiscard}>
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>放弃未保存的模型配置？</AlertDialogTitle>
            <AlertDialogDescription>
              你已修改模型服务商、模型选择或 API Key，关闭后将不会保存本次更改。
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
  status,
  saving,
  onSaving,
  onDirtyChange,
  onSaved,
  onClose,
}: {
  status: ModelSettingsResponse;
  saving: boolean;
  onSaving: (saving: boolean) => void;
  onDirtyChange: (dirty: boolean) => void;
  onSaved: (status: ModelSettingsResponse) => void;
  onClose: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const current = status.settings;

  useEffect(() => {
    if (!editing && current) onDirtyChange(false);
  }, [editing, current, onDirtyChange]);

  if (editing || !current) {
    return (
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
          setSavedNotice(true);
          setEditing(false);
        }}
      />
    );
  }

  const primaryMeta = FACTORY_MODEL_PROVIDERS[current.provider];
  const visualMeta = current.visualConnection
    ? FACTORY_MODEL_PROVIDERS[current.visualConnection.provider]
    : primaryMeta;

  return (
    <div className="space-y-4">
      {savedNotice && (
        <Alert variant="success">
          <CheckCircle2 className="size-4" aria-hidden="true" />
          <AlertTitle>模型连通性测试通过</AlertTitle>
          <AlertDescription>新配置已加密保存，后续创建与修改任务将立即生效。</AlertDescription>
        </Alert>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <Card className="border-border bg-surface-secondary/50 shadow-none">
          <CardContent className="space-y-2 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-supporting font-medium text-muted-foreground">
                <Cpu className="size-3.5" aria-hidden="true" />
                开发与推理引擎
              </span>
              <StatusPill tone="brand">{primaryMeta.label}</StatusPill>
            </div>
            <p className="wrap-anywhere font-mono text-control font-semibold text-foreground">{current.model}</p>
            {current.reasoningModel && (
              <p className="wrap-anywhere text-supporting text-muted-foreground">
                推理 / 审查：<span className="font-mono text-foreground">{current.reasoningModel}</span>
              </p>
            )}
            <p className="wrap-anywhere font-mono text-caption text-muted-foreground">{current.baseUrl}</p>
          </CardContent>
        </Card>

        <Card className="border-border bg-surface-secondary/50 shadow-none">
          <CardContent className="space-y-2 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-supporting font-medium text-muted-foreground">
                <ScanEye className="size-3.5" aria-hidden="true" />
                视觉验收引擎
              </span>
              <StatusPill tone={current.visualConnection ? 'info' : 'neutral'}>
                {current.visualConnection ? `独立 · ${visualMeta.label}` : '同主连接'}
              </StatusPill>
            </div>
            <p className="wrap-anywhere font-mono text-control font-semibold text-foreground">
              {current.visualModel}
            </p>
            <p className="wrap-anywhere font-mono text-caption text-muted-foreground">
              {current.visualConnection?.baseUrl ?? current.baseUrl}
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-4 py-3 text-supporting text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <KeyRound className="size-3.5 text-success" aria-hidden="true" />
          API Key 已使用 AES-256-GCM 加密存储（更新模型时无需重复输入）
        </span>
        <span>更新于 {formatDateTime(current.updatedAt)}</span>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          关闭
        </Button>
        <Button
          type="button"
          onClick={() => {
            setSavedNotice(false);
            setEditing(true);
          }}
        >
          调整模型与连接
        </Button>
      </DialogFooter>
    </div>
  );
}

interface ModelPickerFieldProps {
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

function ModelPickerField({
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

  const sortedModels = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? models.filter((m) => m.id.toLowerCase().includes(q) || m.ownedBy?.toLowerCase().includes(q))
      : models;
    return [...filtered].sort((a, b) => {
      if (prefer === 'vision' && a.supportsVisionHint !== b.supportsVisionHint) {
        return a.supportsVisionHint ? -1 : 1;
      }
      if (prefer === 'reasoning' && a.supportsReasoningHint !== b.supportsReasoningHint) {
        return a.supportsReasoningHint ? -1 : 1;
      }
      return a.id.localeCompare(b.id);
    });
  }, [models, prefer, query]);

  const hasRemoteChoices = models.length > 0;
  const valueInChoices = !value || models.some((m) => m.id === value);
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
            onClick={() => setManual((v) => !v)}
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

function ConnectionForm({
  current,
  saving,
  onSaving,
  onDirtyChange,
  onSaved,
  onCancel,
}: {
  current: ModelSettingsResponse['settings'];
  saving: boolean;
  onSaving: (saving: boolean) => void;
  onDirtyChange: (dirty: boolean) => void;
  onSaved: (status: ModelSettingsResponse) => void;
  onCancel: () => void;
}) {
  const initialDraft = useMemo(() => buildInitialDraft(current), [current]);
  const [draft, setDraft] = useState<ConnectionDraft>(initialDraft);
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [visualApiKey, setVisualApiKey] = useState('');
  const [showVisualKey, setShowVisualKey] = useState(false);

  const [primaryModels, setPrimaryModels] = useState<DiscoveredModel[]>([]);
  const [primaryDiscovering, setPrimaryDiscovering] = useState(false);
  const [primaryDiscoverInfo, setPrimaryDiscoverInfo] = useState<string | null>(null);
  const [primaryDiscoverError, setPrimaryDiscoverError] = useState<string | null>(null);

  const [visualModels, setVisualModels] = useState<DiscoveredModel[]>([]);
  const [visualDiscovering, setVisualDiscovering] = useState(false);
  const [visualDiscoverInfo, setVisualDiscoverInfo] = useState<string | null>(null);
  const [visualDiscoverError, setVisualDiscoverError] = useState<string | null>(null);

  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<unknown>(null);
  const abortRef = useRef<AbortController | null>(null);
  const discoverAbortRef = useRef<AbortController | null>(null);
  const autoDiscoveredRef = useRef(false);

  const primaryCanonicalUrl = canonicalUrl(draft.provider, draft.baseUrl);
  const visualCanonicalUrl = canonicalUrl(draft.visualProvider, draft.visualBaseUrl);

  const canReusePrimaryKey = Boolean(
    current?.hasApiKey &&
      current.provider === draft.provider &&
      current.baseUrl === primaryCanonicalUrl
  );
  const canReuseVisualKey = Boolean(
    current?.visualConnection?.hasApiKey &&
      current.visualConnection.provider === draft.visualProvider &&
      current.visualConnection.baseUrl === visualCanonicalUrl
  );

  useEffect(() => {
    const isDirty =
      Boolean(apiKey.trim()) ||
      Boolean(visualApiKey.trim()) ||
      draft.provider !== initialDraft.provider ||
      draft.baseUrl !== initialDraft.baseUrl ||
      draft.model !== initialDraft.model ||
      draft.visualModel !== initialDraft.visualModel ||
      draft.reasoningModel !== initialDraft.reasoningModel ||
      draft.useSeparateVisual !== initialDraft.useSeparateVisual ||
      (draft.useSeparateVisual &&
        (draft.visualProvider !== initialDraft.visualProvider ||
          draft.visualBaseUrl !== initialDraft.visualBaseUrl));
    onDirtyChange(isDirty);
  }, [apiKey, visualApiKey, draft, initialDraft, onDirtyChange]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      discoverAbortRef.current?.abort();
    };
  }, []);

  const fetchModels = useCallback(
    async (target: 'primary' | 'visual') => {
      const isVisual = target === 'visual';
      const provider = isVisual ? draft.visualProvider : draft.provider;
      const baseUrl = isVisual ? visualCanonicalUrl : primaryCanonicalUrl;
      const typedKey = (isVisual ? visualApiKey : apiKey).trim();
      const canUseSaved = isVisual ? canReuseVisualKey : canReusePrimaryKey;

      if (provider === 'custom' && !baseUrl) {
        const msg = '请先填写自定义 HTTPS 接口地址（Base URL）。';
        if (isVisual) setVisualDiscoverError(msg);
        else setPrimaryDiscoverError(msg);
        return;
      }
      if (!typedKey && !canUseSaved) {
        const msg = '请先填写对应服务商的 API Key，再拉取可用模型列表。';
        if (isVisual) setVisualDiscoverError(msg);
        else setPrimaryDiscoverError(msg);
        return;
      }

      discoverAbortRef.current?.abort();
      const controller = new AbortController();
      discoverAbortRef.current = controller;

      if (isVisual) {
        setVisualDiscovering(true);
        setVisualDiscoverError(null);
        setVisualDiscoverInfo(null);
      } else {
        setPrimaryDiscovering(true);
        setPrimaryDiscoverError(null);
        setPrimaryDiscoverInfo(null);
      }

      try {
        const result = await discoverProviderModels(
          {
            provider,
            ...(provider === 'custom' ? { baseUrl } : {}),
            ...(typedKey ? { apiKey: typedKey } : { useSavedKey: true }),
            target,
          },
          controller.signal
        );
        if (controller.signal.aborted) return;

        if (isVisual) {
          setVisualModels(result.models);
          setVisualDiscoverInfo(
            result.warning ?? `已从服务商实时拉取 ${result.models.length} 个可用模型`
          );
          if (result.models.length > 0 && !result.models.some((m) => m.id === draft.visualModel)) {
            const bestVision = result.models.find((m) => m.supportsVisionHint) ?? result.models[0];
            if (bestVision) {
              setDraft((prev) => ({ ...prev, visualModel: bestVision.id }));
            }
          }
        } else {
          setPrimaryModels(result.models);
          setPrimaryDiscoverInfo(
            result.warning ?? `已从服务商实时拉取 ${result.models.length} 个可用模型`
          );
          if (result.models.length > 0) {
            setDraft((prev) => {
              const next = { ...prev };
              if (!next.model || !result.models.some((m) => m.id === next.model)) {
                const bestDev = result.models.find((m) => !m.supportsVisionHint) ?? result.models[0];
                if (bestDev) next.model = bestDev.id;
              }
              if (!next.useSeparateVisual && (!next.visualModel || !result.models.some((m) => m.id === next.visualModel))) {
                const bestVision = result.models.find((m) => m.supportsVisionHint) ?? result.models[0];
                if (bestVision) next.visualModel = bestVision.id;
              }
              return next;
            });
          }
        }
      } catch (caught) {
        if (controller.signal.aborted || isAbortError(caught)) return;
        const msg = describeFactoryError(caught);
        if (isVisual) setVisualDiscoverError(msg);
        else setPrimaryDiscoverError(msg);
      } finally {
        if (discoverAbortRef.current === controller) {
          discoverAbortRef.current = null;
        }
        if (isVisual) setVisualDiscovering(false);
        else setPrimaryDiscovering(false);
      }
    },
    [apiKey, canReusePrimaryKey, canReuseVisualKey, draft.provider, draft.visualModel, draft.visualProvider, primaryCanonicalUrl, visualApiKey, visualCanonicalUrl]
  );

  // Auto-discover models once when editing an already-saved provider connection.
  useEffect(() => {
    if (autoDiscoveredRef.current) return;
    if (!canReusePrimaryKey) return;
    autoDiscoveredRef.current = true;
    void fetchModels('primary');
  }, [canReusePrimaryKey, fetchModels]);

  function handleSelectProvider(provider: ModelProvider) {
    const meta = FACTORY_MODEL_PROVIDERS[provider];
    const shouldSuggestSeparateVisual = !meta.supportsVision;
    setDraft((prev) => ({
      ...prev,
      provider,
      baseUrl: meta.baseUrl,
      model: meta.model,
      visualModel: prev.useSeparateVisual
        ? prev.visualModel
        : shouldSuggestSeparateVisual
          ? FACTORY_MODEL_PROVIDERS[prev.visualProvider].visualModel
          : meta.visualModel,
      reasoningModel: '',
      useSeparateVisual: prev.useSeparateVisual || shouldSuggestSeparateVisual,
    }));
    setPrimaryModels([]);
    setPrimaryDiscoverInfo(null);
    setPrimaryDiscoverError(null);
    setFieldErrors({});
    setError(null);
  }

  function handleSelectVisualProvider(provider: ModelProvider) {
    const meta = FACTORY_MODEL_PROVIDERS[provider];
    setDraft((prev) => ({
      ...prev,
      visualProvider: provider,
      visualBaseUrl: meta.baseUrl,
      visualModel: meta.visualModel || prev.visualModel,
    }));
    setVisualModels([]);
    setVisualDiscoverInfo(null);
    setVisualDiscoverError(null);
    setFieldErrors((prev) => ({ ...prev, visualBaseUrl: undefined, visualApiKey: undefined, visualModel: undefined }));
    setError(null);
  }

  function abortSave() {
    abortRef.current?.abort();
    abortRef.current = null;
    onSaving(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    const nextErrors: FieldErrors = {};
    const trimmedKey = apiKey.trim();
    const trimmedVisualKey = visualApiKey.trim();

    if (!trimmedKey && !canReusePrimaryKey) {
      nextErrors.apiKey = '请填写该服务商的 API Key。';
    }
    if (draft.provider === 'custom' && !primaryCanonicalUrl) {
      nextErrors.baseUrl = '请填写有效的自定义 HTTPS 接口地址。';
    }
    if (draft.useSeparateVisual) {
      if (draft.visualProvider === 'custom' && !visualCanonicalUrl) {
        nextErrors.visualBaseUrl = '请填写独立视觉服务商的 HTTPS 接口地址。';
      }
      const sharesPrimaryEndpoint =
        draft.visualProvider === draft.provider && visualCanonicalUrl === primaryCanonicalUrl;
      if (!trimmedVisualKey && !canReuseVisualKey && !sharesPrimaryEndpoint) {
        nextErrors.visualApiKey = '请填写独立视觉服务商的 API Key。';
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    const payload: SaveModelSettings = {
      provider: draft.provider,
      ...(draft.provider === 'custom' ? { baseUrl: primaryCanonicalUrl } : {}),
      model: draft.model.trim(),
      visualModel: draft.visualModel.trim(),
      reasoningModel: draft.reasoningModel.trim() || null,
      ...(trimmedKey ? { apiKey: trimmedKey } : {}),
      visualConnection: draft.useSeparateVisual
        ? {
            provider: draft.visualProvider,
            ...(draft.visualProvider === 'custom' ? { baseUrl: visualCanonicalUrl } : {}),
            ...(trimmedVisualKey ? { apiKey: trimmedVisualKey } : {}),
          }
        : null,
    };

    const parsed = SaveModelSettingsSchema.safeParse(payload);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = issue.path.join('.');
        if (key === 'apiKey') nextErrors.apiKey = 'API Key 需为 8–512 位可见 ASCII 字符，不能包含空格。';
        else if (key === 'baseUrl') nextErrors.baseUrl = issue.message;
        else if (key === 'model') nextErrors.model = '开发模型标识仅支持字母、数字及 . _ : / - 字符。';
        else if (key === 'visualModel') nextErrors.visualModel = '视觉验收模型标识格式无效。';
        else if (key === 'reasoningModel') nextErrors.reasoningModel = '推理模型标识格式无效。';
        else if (key === 'visualConnection.baseUrl') nextErrors.visualBaseUrl = issue.message;
        else if (key === 'visualConnection.apiKey') nextErrors.visualApiKey = '视觉 API Key 格式无效。';
      }
      setFieldErrors(nextErrors);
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
      setVisualApiKey('');
      onDirtyChange(false);
      onSaved(result);
    } catch (caught) {
      if (controller.signal.aborted || isAbortError(caught)) return;
      setError(caught);
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        onSaving(false);
      }
    }
  }

  const primaryMeta = FACTORY_MODEL_PROVIDERS[draft.provider];
  const needsVisionWarning = !primaryMeta.supportsVision && !draft.useSeparateVisual;
  const activeVisualModels = draft.useSeparateVisual ? visualModels : primaryModels;
  const canSubmit =
    !saving &&
    Boolean(draft.model.trim()) &&
    Boolean(draft.visualModel.trim()) &&
    (Boolean(apiKey.trim()) || canReusePrimaryKey) &&
    (draft.provider !== 'custom' || Boolean(primaryCanonicalUrl));

  return (
    <form className="space-y-4" aria-busy={saving} onSubmit={(event) => void handleSubmit(event)}>
      <ScrollArea className="max-h-[65vh] pr-3">
        <div className="space-y-5 pb-1">
          {/* 1. Provider Picker Cards */}
          <section className="space-y-2.5" aria-label="选择主模型服务商">
            <Label className="text-control font-medium">主模型服务商</Label>
            <div className="grid gap-2 sm:grid-cols-2">
              {PROVIDER_ORDER.map((id) => {
                const meta = FACTORY_MODEL_PROVIDERS[id];
                const selected = draft.provider === id;
                return (
                  <Button
                    key={id}
                    type="button"
                    variant="outline"
                    disabled={saving}
                    aria-pressed={selected}
                    onClick={() => handleSelectProvider(id)}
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

          {/* 2. Primary Credentials & Live Model Discovery */}
          <Card className="border-border bg-surface-secondary/35 shadow-none">
            <CardContent className="space-y-4 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Server className="size-4 text-primary" aria-hidden="true" />
                  <h3 className="text-control font-semibold">主服务商凭据与模型列表</h3>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={saving || primaryDiscovering}
                  onClick={() => void fetchModels('primary')}
                >
                  {primaryDiscovering ? (
                    <Spinner aria-hidden="true" className="size-3.5" />
                  ) : (
                    <RefreshCw className="size-3.5" aria-hidden="true" />
                  )}
                  {primaryDiscovering ? '正在拉取模型…' : '拉取服务商模型'}
                </Button>
              </div>

              <FieldGroup className="gap-3.5">
                {draft.provider === 'custom' ? (
                  <Field>
                    <FieldLabel htmlFor="factory-custom-base-url">兼容接口地址（HTTPS Base URL）</FieldLabel>
                    <Input
                      id="factory-custom-base-url"
                      value={draft.baseUrl}
                      disabled={saving}
                      spellCheck={false}
                      aria-invalid={Boolean(fieldErrors.baseUrl) || undefined}
                      placeholder="https://api.example.com/v1"
                      onChange={(event) => {
                        setDraft((prev) => ({ ...prev, baseUrl: event.target.value }));
                        setFieldErrors((prev) => ({ ...prev, baseUrl: undefined }));
                        setPrimaryModels([]);
                      }}
                    />
                    <FieldDescription>
                      需提供 OpenAI 兼容的 `/models` 与 `/chat/completions` 接口（不含尾随 `/chat/completions`）。
                    </FieldDescription>
                    {fieldErrors.baseUrl && <FieldError>{fieldErrors.baseUrl}</FieldError>}
                  </Field>
                ) : (
                  <p className="font-mono text-caption text-muted-foreground">
                    接口端点：{primaryCanonicalUrl}
                  </p>
                )}

                <Field>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <FieldLabel htmlFor="factory-model-key">API Key</FieldLabel>
                    {canReusePrimaryKey && !apiKey.trim() && (
                      <StatusPill tone="success">已保存密钥 · 留空继续沿用</StatusPill>
                    )}
                  </div>
                  <div className="relative flex items-center">
                    <Input
                      id="factory-model-key"
                      type={showKey ? 'text' : 'password'}
                      value={apiKey}
                      disabled={saving}
                      minLength={8}
                      maxLength={512}
                      autoComplete="new-password"
                      spellCheck={false}
                      aria-invalid={Boolean(fieldErrors.apiKey) || undefined}
                      placeholder={
                        canReusePrimaryKey
                          ? '留空则沿用已保存密钥，或粘贴新密钥以覆盖'
                          : '粘贴该服务商的 API Key，随后点击「拉取服务商模型」'
                      }
                      className="pr-10"
                      onChange={(event) => {
                        setApiKey(event.target.value);
                        setError(null);
                        setPrimaryDiscoverError(null);
                        setFieldErrors((prev) => ({ ...prev, apiKey: undefined }));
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
                      onClick={() => setShowKey((v) => !v)}
                    >
                      {showKey ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
                    </Button>
                  </div>
                  {fieldErrors.apiKey && <FieldError>{fieldErrors.apiKey}</FieldError>}
                </Field>
              </FieldGroup>

              {primaryDiscoverInfo && (
                <p role="status" className="flex items-center gap-1.5 text-supporting text-success">
                  <Sparkles className="size-3.5 shrink-0" aria-hidden="true" />
                  {primaryDiscoverInfo}
                </p>
              )}
              {primaryDiscoverError && (
                <p role="alert" className="text-supporting text-destructive">
                  {primaryDiscoverError}
                </p>
              )}

              <Separator />

              <FieldGroup className="gap-3.5">
                <ModelPickerField
                  id="factory-model-id"
                  label="开发与编码模型"
                  description="用于应用架构设计、源码生成与自动修复。"
                  value={draft.model}
                  onChange={(value) => {
                    setDraft((prev) => ({ ...prev, model: value }));
                    setFieldErrors((prev) => ({ ...prev, model: undefined }));
                    setError(null);
                  }}
                  models={primaryModels}
                  prefer="dev"
                  disabled={saving}
                  error={fieldErrors.model}
                />

                <ModelPickerField
                  id="factory-reasoning-model-id"
                  label="推理与代码审查模型（可选）"
                  description="复杂应用或独立审查阶段可选用更强推理模型；留空则复用开发模型。"
                  value={draft.reasoningModel}
                  onChange={(value) => {
                    setDraft((prev) => ({ ...prev, reasoningModel: value }));
                    setFieldErrors((prev) => ({ ...prev, reasoningModel: undefined }));
                    setError(null);
                  }}
                  models={primaryModels}
                  prefer="reasoning"
                  optional
                  disabled={saving}
                  error={fieldErrors.reasoningModel}
                />
              </FieldGroup>
            </CardContent>
          </Card>

          {/* 3. Visual Verification Model (Same or Independent Vision Provider) */}
          <Card className="border-border bg-surface-secondary/35 shadow-none">
            <CardContent className="space-y-4 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <ScanEye className="size-4 text-primary" aria-hidden="true" />
                    <h3 className="text-control font-semibold">多模态视觉验收模型</h3>
                  </div>
                  <p className="text-caption text-muted-foreground">
                    用于 Ship 阶段审查真实浏览器截图；必须支持图片输入（Vision）。
                  </p>
                </div>
                <label className="flex items-center gap-2 text-supporting text-foreground">
                  <Switch
                    checked={draft.useSeparateVisual}
                    disabled={saving}
                    onCheckedChange={(checked) => {
                      setDraft((prev) => {
                        if (checked) {
                          const vProvider = prev.visualProvider;
                          const vMeta = FACTORY_MODEL_PROVIDERS[vProvider];
                          return {
                            ...prev,
                            useSeparateVisual: true,
                            visualBaseUrl: prev.visualBaseUrl || vMeta.baseUrl,
                            visualModel: vMeta.visualModel || prev.visualModel,
                          };
                        }
                        return {
                          ...prev,
                          useSeparateVisual: false,
                          visualModel: FACTORY_MODEL_PROVIDERS[prev.provider].visualModel || prev.model,
                        };
                      });
                      setError(null);
                    }}
                  />
                  <span>独立视觉服务商</span>
                </label>
              </div>

              {needsVisionWarning && (
                <Alert variant="warning">
                  <AlertTriangle className="size-4" aria-hidden="true" />
                  <AlertTitle>DeepSeek 官方接口暂不支持图片视觉验收</AlertTitle>
                  <AlertDescription className="space-y-2">
                    <p>请开启右上角「独立视觉服务商」，搭配通义千问（Qwen-VL）、智谱（GLM-V）或 Kimi 等多模态模型以通过视觉验收。</p>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          useSeparateVisual: true,
                          visualProvider: 'qwen',
                          visualBaseUrl: FACTORY_MODEL_PROVIDERS.qwen.baseUrl,
                          visualModel: FACTORY_MODEL_PROVIDERS.qwen.visualModel,
                        }))
                      }
                    >
                      一键启用独立视觉服务商
                    </Button>
                  </AlertDescription>
                </Alert>
              )}

              {draft.useSeparateVisual && (
                <div className="space-y-3.5 rounded-xl border border-border bg-card p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label htmlFor="factory-visual-provider" className="text-supporting font-medium">
                      视觉服务商
                    </Label>
                    <Button
                      type="button"
                      variant="secondary"
                      size="xs"
                      disabled={saving || visualDiscovering}
                      onClick={() => void fetchModels('visual')}
                    >
                      {visualDiscovering ? (
                        <Spinner aria-hidden="true" className="size-3" />
                      ) : (
                        <RefreshCw className="size-3" aria-hidden="true" />
                      )}
                      {visualDiscovering ? '拉取中…' : '拉取视觉模型'}
                    </Button>
                  </div>

                  <Select
                    disabled={saving}
                    value={draft.visualProvider}
                    onValueChange={(value) => handleSelectVisualProvider(value as ModelProvider)}
                  >
                    <SelectTrigger id="factory-visual-provider" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {VISUAL_PROVIDER_ORDER.map((id) => (
                        <SelectItem key={id} value={id}>
                          {FACTORY_MODEL_PROVIDERS[id].label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  {draft.visualProvider === 'custom' ? (
                    <Field>
                      <FieldLabel htmlFor="factory-visual-base-url">视觉接口地址（HTTPS Base URL）</FieldLabel>
                      <Input
                        id="factory-visual-base-url"
                        value={draft.visualBaseUrl}
                        disabled={saving}
                        spellCheck={false}
                        aria-invalid={Boolean(fieldErrors.visualBaseUrl) || undefined}
                        placeholder="https://api.example.com/v1"
                        onChange={(event) => {
                          setDraft((prev) => ({ ...prev, visualBaseUrl: event.target.value }));
                          setFieldErrors((prev) => ({ ...prev, visualBaseUrl: undefined }));
                          setVisualModels([]);
                        }}
                      />
                      {fieldErrors.visualBaseUrl && <FieldError>{fieldErrors.visualBaseUrl}</FieldError>}
                    </Field>
                  ) : (
                    <p className="font-mono text-caption text-muted-foreground">
                      视觉端点：{visualCanonicalUrl}
                    </p>
                  )}

                  <Field>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <FieldLabel htmlFor="factory-visual-key">视觉服务商 API Key</FieldLabel>
                      {canReuseVisualKey && !visualApiKey.trim() && (
                        <StatusPill tone="success">已保存密钥 · 留空沿用</StatusPill>
                      )}
                    </div>
                    <div className="relative flex items-center">
                      <Input
                        id="factory-visual-key"
                        type={showVisualKey ? 'text' : 'password'}
                        value={visualApiKey}
                        disabled={saving}
                        minLength={8}
                        maxLength={512}
                        autoComplete="new-password"
                        spellCheck={false}
                        aria-invalid={Boolean(fieldErrors.visualApiKey) || undefined}
                        placeholder={
                          canReuseVisualKey
                            ? '留空沿用已保存的视觉 API Key'
                            : '粘贴视觉服务商 API Key'
                        }
                        className="pr-10"
                        onChange={(event) => {
                          setVisualApiKey(event.target.value);
                          setVisualDiscoverError(null);
                          setFieldErrors((prev) => ({ ...prev, visualApiKey: undefined }));
                        }}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="absolute right-1 text-muted-foreground"
                        aria-label={showVisualKey ? '隐藏视觉 API Key' : '显示视觉 API Key'}
                        aria-pressed={showVisualKey}
                        disabled={saving}
                        onClick={() => setShowVisualKey((v) => !v)}
                      >
                        {showVisualKey ? (
                          <EyeOff className="size-4" aria-hidden="true" />
                        ) : (
                          <Eye className="size-4" aria-hidden="true" />
                        )}
                      </Button>
                    </div>
                    {fieldErrors.visualApiKey && <FieldError>{fieldErrors.visualApiKey}</FieldError>}
                  </Field>

                  {visualDiscoverInfo && (
                    <p role="status" className="text-supporting text-success">
                      {visualDiscoverInfo}
                    </p>
                  )}
                  {visualDiscoverError && (
                    <p role="alert" className="text-supporting text-destructive">
                      {visualDiscoverError}
                    </p>
                  )}
                </div>
              )}

              <ModelPickerField
                id="factory-visual-model-id"
                label="视觉验收模型"
                description="优先推荐带有「视觉」标识的多模态模型（如 qwen3-vl-plus、glm-4.6v、kimi-k2.5）。"
                value={draft.visualModel}
                onChange={(value) => {
                  setDraft((prev) => ({ ...prev, visualModel: value }));
                  setFieldErrors((prev) => ({ ...prev, visualModel: undefined }));
                  setError(null);
                }}
                models={activeVisualModels}
                prefer="vision"
                disabled={saving}
                error={fieldErrors.visualModel}
              />
            </CardContent>
          </Card>
        </div>
      </ScrollArea>

      {error != null && (
        <Alert variant="destructive">
          <AlertTriangle className="size-4" aria-hidden="true" />
          <AlertTitle>模型连通性验证未通过</AlertTitle>
          <AlertDescription>{describeFactoryError(error)}</AlertDescription>
        </Alert>
      )}

      {saving && (
        <p role="status" className="flex items-center gap-2 text-control text-muted-foreground">
          <Spinner aria-hidden="true" className="size-4" />
          正在实时探测开发模型与视觉验收模型连通性…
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
        <Button type="submit" disabled={!canSubmit}>
          {saving && <Spinner aria-hidden="true" />}
          {saving ? '正在测试并保存…' : '测试连通并保存'}
        </Button>
      </DialogFooter>
    </form>
  );
}
