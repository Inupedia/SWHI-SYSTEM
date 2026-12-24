import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  FACTORY_MODEL_PROVIDERS,
  type DiscoveredModel,
  type ModelProvider,
  type ModelSettingsResponse,
} from '@swhi/app-factory-contracts';
import {
  describeFactoryError,
  discoverProviderModels,
  isAbortError,
  saveModelSettings,
} from '../../api';
import {
  buildInitialDraft,
  canonicalUrl,
  getSubmitBlockerHint,
  isConnectionDraftDirty,
  pickFallbackModel,
  validateConnectionDraft,
  type ConnectionDraft,
  type FieldErrors,
} from './model-settings-utils';

export interface UseModelConnectionFormOptions {
  current: ModelSettingsResponse['settings'];
  saving: boolean;
  onSaving: (saving: boolean) => void;
  onDirtyChange: (dirty: boolean) => void;
  onSaved: (status: ModelSettingsResponse) => void;
}

export function useModelConnectionForm({
  current,
  saving,
  onSaving,
  onDirtyChange,
  onSaved,
}: UseModelConnectionFormOptions) {
  const initialDraft = useMemo(() => buildInitialDraft(current), [current]);
  const [draft, setDraft] = useState<ConnectionDraft>(initialDraft);
  const [apiKey, setApiKey] = useState('');
  const [visualApiKey, setVisualApiKey] = useState('');

  const [primaryModels, setPrimaryModels] = useState<DiscoveredModel[]>([]);
  const [primaryDiscovering, setPrimaryDiscovering] = useState(false);
  const [primaryDiscoverInfo, setPrimaryDiscoverInfo] = useState<string | null>(null);
  const [primaryDiscoverError, setPrimaryDiscoverError] = useState<string | null>(null);

  const [visualModels, setVisualModels] = useState<DiscoveredModel[]>([]);
  const [visualDiscovering, setVisualDiscovering] = useState(false);
  const [visualDiscoverInfo, setVisualDiscoverInfo] = useState<string | null>(null);
  const [visualDiscoverError, setVisualDiscoverError] = useState<string | null>(null);

  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<unknown>(null);

  const saveAbortRef = useRef<AbortController | null>(null);
  const primaryDiscoverAbortRef = useRef<AbortController | null>(null);
  const visualDiscoverAbortRef = useRef<AbortController | null>(null);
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
    onDirtyChange(isConnectionDraftDirty(draft, initialDraft, apiKey, visualApiKey));
  }, [apiKey, visualApiKey, draft, initialDraft, onDirtyChange]);

  useEffect(() => {
    return () => {
      saveAbortRef.current?.abort();
      primaryDiscoverAbortRef.current?.abort();
      visualDiscoverAbortRef.current?.abort();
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
        const message = '请先填写自定义 HTTPS 接口地址（Base URL）。';
        if (isVisual) setVisualDiscoverError(message);
        else setPrimaryDiscoverError(message);
        return;
      }
      if (!typedKey && !canUseSaved) {
        const message = '请先填写对应服务商的 API Key，再拉取可用模型列表。';
        if (isVisual) setVisualDiscoverError(message);
        else setPrimaryDiscoverError(message);
        return;
      }

      const abortRef = isVisual ? visualDiscoverAbortRef : primaryDiscoverAbortRef;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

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
          const fallbackVision = pickFallbackModel(result.models, draft.visualModel, 'vision');
          if (fallbackVision) {
            setDraft((prev) => ({ ...prev, visualModel: fallbackVision }));
          }
        } else {
          setPrimaryModels(result.models);
          setPrimaryDiscoverInfo(
            result.warning ?? `已从服务商实时拉取 ${result.models.length} 个可用模型`
          );
          if (result.models.length > 0) {
            setDraft((prev) => {
              const next = { ...prev };
              const fallbackDev = pickFallbackModel(result.models, next.model, 'dev');
              if (fallbackDev) next.model = fallbackDev;
              if (!next.useSeparateVisual) {
                const fallbackVision = pickFallbackModel(result.models, next.visualModel, 'vision');
                if (fallbackVision) next.visualModel = fallbackVision;
              }
              return next;
            });
          }
        }
      } catch (caught) {
        if (controller.signal.aborted || isAbortError(caught)) return;
        const message = describeFactoryError(caught);
        if (isVisual) setVisualDiscoverError(message);
        else setPrimaryDiscoverError(message);
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
        if (isVisual) setVisualDiscovering(false);
        else setPrimaryDiscovering(false);
      }
    },
    [
      apiKey,
      canReusePrimaryKey,
      canReuseVisualKey,
      draft.provider,
      draft.visualModel,
      draft.visualProvider,
      primaryCanonicalUrl,
      visualApiKey,
      visualCanonicalUrl,
    ]
  );

  // Auto-discover models once when editing an already-saved provider connection.
  useEffect(() => {
    if (autoDiscoveredRef.current) return;
    if (!canReusePrimaryKey) return;
    autoDiscoveredRef.current = true;
    void fetchModels('primary');
  }, [canReusePrimaryKey, fetchModels]);

  const handleSelectProvider = useCallback((provider: ModelProvider) => {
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
    setSubmitError(null);
  }, []);

  const handleSelectVisualProvider = useCallback((provider: ModelProvider) => {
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
    setFieldErrors((prev) => ({
      ...prev,
      visualBaseUrl: undefined,
      visualApiKey: undefined,
      visualModel: undefined,
    }));
    setSubmitError(null);
  }, []);

  const toggleSeparateVisual = useCallback((checked: boolean) => {
    setDraft((prev) => {
      if (checked) {
        const vMeta = FACTORY_MODEL_PROVIDERS[prev.visualProvider];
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
    setFieldErrors((prev) => ({
      ...prev,
      visualBaseUrl: undefined,
      visualApiKey: undefined,
    }));
    setSubmitError(null);
  }, []);

  const enableRecommendedVisualProvider = useCallback(() => {
    setDraft((prev) => ({
      ...prev,
      useSeparateVisual: true,
      visualProvider: 'qwen',
      visualBaseUrl: FACTORY_MODEL_PROVIDERS.qwen.baseUrl,
      visualModel: FACTORY_MODEL_PROVIDERS.qwen.visualModel,
    }));
    setSubmitError(null);
  }, []);

  const updatePrimaryBaseUrl = useCallback((value: string) => {
    setDraft((prev) => ({ ...prev, baseUrl: value }));
    setFieldErrors((prev) => ({ ...prev, baseUrl: undefined }));
    setPrimaryModels([]);
    setSubmitError(null);
  }, []);

  const updatePrimaryApiKey = useCallback((value: string) => {
    setApiKey(value);
    setSubmitError(null);
    setPrimaryDiscoverError(null);
    setFieldErrors((prev) => ({ ...prev, apiKey: undefined }));
  }, []);

  const updateModel = useCallback((value: string) => {
    setDraft((prev) => ({ ...prev, model: value }));
    setFieldErrors((prev) => ({ ...prev, model: undefined }));
    setSubmitError(null);
  }, []);

  const updateReasoningModel = useCallback((value: string) => {
    setDraft((prev) => ({ ...prev, reasoningModel: value }));
    setFieldErrors((prev) => ({ ...prev, reasoningModel: undefined }));
    setSubmitError(null);
  }, []);

  const updateVisualBaseUrl = useCallback((value: string) => {
    setDraft((prev) => ({ ...prev, visualBaseUrl: value }));
    setFieldErrors((prev) => ({ ...prev, visualBaseUrl: undefined }));
    setVisualModels([]);
    setSubmitError(null);
  }, []);

  const clearPrimaryDiscoverFeedback = useCallback(() => {
    setPrimaryDiscoverInfo(null);
    setPrimaryDiscoverError(null);
  }, []);

  const clearVisualDiscoverFeedback = useCallback(() => {
    setVisualDiscoverInfo(null);
    setVisualDiscoverError(null);
  }, []);

  const updateVisualApiKey = useCallback((value: string) => {
    setVisualApiKey(value);
    setVisualDiscoverError(null);
    setFieldErrors((prev) => ({ ...prev, visualApiKey: undefined }));
    setSubmitError(null);
  }, []);

  const updateVisualModel = useCallback((value: string) => {
    setDraft((prev) => ({ ...prev, visualModel: value }));
    setFieldErrors((prev) => ({ ...prev, visualModel: undefined }));
    setSubmitError(null);
  }, []);

  const abortSave = useCallback(() => {
    saveAbortRef.current?.abort();
    saveAbortRef.current = null;
    onSaving(false);
  }, [onSaving]);

  const handleSubmit = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (saving) return;

      const validation = validateConnectionDraft({
        draft,
        apiKey,
        visualApiKey,
        canReusePrimaryKey,
        canReuseVisualKey,
      });

      if (!validation.ok) {
        setFieldErrors(validation.fieldErrors);
        return;
      }

      const controller = new AbortController();
      saveAbortRef.current = controller;
      onSaving(true);
      setFieldErrors({});
      setSubmitError(null);
      try {
        const result = await saveModelSettings(validation.data, controller.signal);
        if (controller.signal.aborted) return;
        setApiKey('');
        setVisualApiKey('');
        onDirtyChange(false);
        onSaved(result);
      } catch (caught) {
        if (controller.signal.aborted || isAbortError(caught)) return;
        setSubmitError(caught);
      } finally {
        if (saveAbortRef.current === controller) {
          saveAbortRef.current = null;
          onSaving(false);
        }
      }
    },
    [
      apiKey,
      canReusePrimaryKey,
      canReuseVisualKey,
      draft,
      onDirtyChange,
      onSaved,
      onSaving,
      saving,
      visualApiKey,
    ]
  );

  const primaryMeta = FACTORY_MODEL_PROVIDERS[draft.provider];
  const needsVisionWarning = !primaryMeta.supportsVision && !draft.useSeparateVisual;
  const activeVisualModels = draft.useSeparateVisual ? visualModels : primaryModels;
  const submitBlockerHint = getSubmitBlockerHint(draft, apiKey, canReusePrimaryKey);
  const canSubmit = !saving && submitBlockerHint === null;

  return {
    draft,
    apiKey,
    visualApiKey,
    primaryCanonicalUrl,
    visualCanonicalUrl,
    canReusePrimaryKey,
    canReuseVisualKey,
    primaryModels,
    primaryDiscovering,
    primaryDiscoverInfo,
    primaryDiscoverError,
    visualDiscovering,
    visualDiscoverInfo,
    visualDiscoverError,
    clearPrimaryDiscoverFeedback,
    clearVisualDiscoverFeedback,
    activeVisualModels,
    needsVisionWarning,
    fieldErrors,
    submitError,
    submitBlockerHint,
    canSubmit,
    fetchModels,
    handleSelectProvider,
    handleSelectVisualProvider,
    toggleSeparateVisual,
    enableRecommendedVisualProvider,
    updatePrimaryBaseUrl,
    updatePrimaryApiKey,
    updateModel,
    updateReasoningModel,
    updateVisualBaseUrl,
    updateVisualApiKey,
    updateVisualModel,
    abortSave,
    handleSubmit,
  };
}
