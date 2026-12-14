import {
  FACTORY_MODEL_PROVIDERS,
  SaveModelSettingsSchema,
  type DiscoveredModel,
  type ModelProvider,
  type ModelSettingsResponse,
  type SaveModelSettings,
} from '@swhi/app-factory-contracts';

export const PROVIDER_ORDER: readonly ModelProvider[] = ['qwen', 'kimi', 'glm', 'deepseek', 'custom'];
export const VISUAL_PROVIDER_ORDER: readonly ModelProvider[] = ['qwen', 'kimi', 'glm', 'custom'];
export const NONE_REASONING_VALUE = '__same_as_dev__';

export type FieldErrorKey =
  | 'baseUrl'
  | 'apiKey'
  | 'model'
  | 'visualModel'
  | 'reasoningModel'
  | 'visualBaseUrl'
  | 'visualApiKey';

export type FieldErrors = Partial<Record<FieldErrorKey, string>>;

export interface ConnectionDraft {
  provider: ModelProvider;
  baseUrl: string;
  model: string;
  visualModel: string;
  reasoningModel: string;
  useSeparateVisual: boolean;
  visualProvider: ModelProvider;
  visualBaseUrl: string;
}

export interface ModelSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  status: ModelSettingsResponse | null;
  loadError: unknown;
  onReload: () => void;
  onSaved: (status: ModelSettingsResponse) => void;
  restoreFocus: () => void;
}

export function defaultBaseUrlFor(provider: ModelProvider): string {
  return FACTORY_MODEL_PROVIDERS[provider].baseUrl;
}

export function buildInitialDraft(current: ModelSettingsResponse['settings']): ConnectionDraft {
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
        current.visualConnection?.baseUrl ??
        defaultBaseUrlFor(current.visualConnection?.provider ?? 'qwen'),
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

export function canonicalUrl(provider: ModelProvider, raw: string): string {
  if (provider !== 'custom') return defaultBaseUrlFor(provider);
  return raw.trim().replace(/\/+$/, '');
}

export function isConnectionDraftDirty(
  draft: ConnectionDraft,
  initialDraft: ConnectionDraft,
  apiKey: string,
  visualApiKey: string
): boolean {
  return (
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
        draft.visualBaseUrl !== initialDraft.visualBaseUrl))
  );
}

export function sortDiscoveredModels(
  models: readonly DiscoveredModel[],
  prefer: 'dev' | 'vision' | 'reasoning',
  query: string
): DiscoveredModel[] {
  const normalized = query.trim().toLowerCase();
  const filtered = normalized
    ? models.filter(
        (item) =>
          item.id.toLowerCase().includes(normalized) ||
          item.ownedBy?.toLowerCase().includes(normalized)
      )
    : models;
  return [...filtered].sort((left, right) => {
    if (prefer === 'vision' && left.supportsVisionHint !== right.supportsVisionHint) {
      return left.supportsVisionHint ? -1 : 1;
    }
    if (prefer === 'reasoning' && left.supportsReasoningHint !== right.supportsReasoningHint) {
      return left.supportsReasoningHint ? -1 : 1;
    }
    return left.id.localeCompare(right.id);
  });
}

export function pickFallbackModel(
  models: readonly DiscoveredModel[],
  currentModel: string,
  prefer: 'dev' | 'vision'
): string | null {
  if (models.length === 0) return null;
  if (currentModel && models.some((item) => item.id === currentModel)) return null;
  const preferred =
    prefer === 'vision'
      ? models.find((item) => item.supportsVisionHint) ?? models[0]
      : models.find((item) => !item.supportsVisionHint) ?? models[0];
  return preferred?.id ?? null;
}

export interface ValidateConnectionInput {
  draft: ConnectionDraft;
  apiKey: string;
  visualApiKey: string;
  canReusePrimaryKey: boolean;
  canReuseVisualKey: boolean;
}

export type ValidateConnectionResult =
  | { ok: true; data: SaveModelSettings }
  | { ok: false; fieldErrors: FieldErrors };

export function validateConnectionDraft(input: ValidateConnectionInput): ValidateConnectionResult {
  const { draft, apiKey, visualApiKey, canReusePrimaryKey, canReuseVisualKey } = input;
  const fieldErrors: FieldErrors = {};
  const trimmedKey = apiKey.trim();
  const trimmedVisualKey = visualApiKey.trim();
  const primaryCanonicalUrl = canonicalUrl(draft.provider, draft.baseUrl);
  const visualCanonicalUrl = canonicalUrl(draft.visualProvider, draft.visualBaseUrl);

  if (!trimmedKey && !canReusePrimaryKey) {
    fieldErrors.apiKey = '请填写该服务商的 API Key。';
  }
  if (draft.provider === 'custom' && !primaryCanonicalUrl) {
    fieldErrors.baseUrl = '请填写有效的自定义 HTTPS 接口地址。';
  }
  if (!draft.model.trim()) {
    fieldErrors.model = '请选择或填写开发模型标识。';
  }
  if (!draft.visualModel.trim()) {
    fieldErrors.visualModel = '请选择或填写视觉验收模型标识。';
  }
  if (draft.useSeparateVisual) {
    if (draft.visualProvider === 'custom' && !visualCanonicalUrl) {
      fieldErrors.visualBaseUrl = '请填写独立视觉服务商的 HTTPS 接口地址。';
    }
    const sharesPrimaryEndpoint =
      draft.visualProvider === draft.provider && visualCanonicalUrl === primaryCanonicalUrl;
    if (!trimmedVisualKey && !canReuseVisualKey && !sharesPrimaryEndpoint) {
      fieldErrors.visualApiKey = '请填写独立视觉服务商的 API Key。';
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, fieldErrors };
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
      if (key === 'apiKey') fieldErrors.apiKey = 'API Key 需为 8–512 位可见 ASCII 字符，不能包含空格。';
      else if (key === 'baseUrl') fieldErrors.baseUrl = issue.message;
      else if (key === 'model') fieldErrors.model = '开发模型标识仅支持字母、数字及 . _ : / - 字符。';
      else if (key === 'visualModel') fieldErrors.visualModel = '视觉验收模型标识格式无效。';
      else if (key === 'reasoningModel') fieldErrors.reasoningModel = '推理模型标识格式无效。';
      else if (key === 'visualConnection.baseUrl') fieldErrors.visualBaseUrl = issue.message;
      else if (key === 'visualConnection.apiKey') fieldErrors.visualApiKey = '视觉 API Key 格式无效。';
    }
    return { ok: false, fieldErrors };
  }

  return { ok: true, data: parsed.data };
}

export function getSubmitBlockerHint(
  draft: ConnectionDraft,
  apiKey: string,
  canReusePrimaryKey: boolean
): string | null {
  const primaryCanonicalUrl = canonicalUrl(draft.provider, draft.baseUrl);
  if (draft.provider === 'custom' && !primaryCanonicalUrl) {
    return '请先填写自定义接口地址后再测试保存。';
  }
  if (!apiKey.trim() && !canReusePrimaryKey) {
    return '请先填写 API Key 后再测试连通并保存。';
  }
  if (!draft.model.trim() || !draft.visualModel.trim()) {
    return '请先选择开发模型与视觉验收模型。';
  }
  return null;
}
