import { useEffect, useState } from 'react';
import {
  AI_MODEL_PROVIDERS,
  type AiDiscoveredModel,
  type AiModelProvider,
  type AiModelSettingsResponse,
} from '@swhi/system-contracts';
import {
  AiBorderBeam,
  AppPage,
  Button,
  Card,
  CardContent,
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  Input,
  PageHeader,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Separator,
  Spinner,
  Switch,
  ToneBadge,
  notify,
} from '@swhi/system-ui';
import { CheckCircle2, Eye, RefreshCw, Server, ShieldCheck } from '@swhi/system-ui/icons';
import {
  describeAiError,
  discoverAdminProviderModels,
  fetchAdminModelSettings,
  saveAdminModelSettings,
} from '../../api';

const PROVIDER_KEYS = Object.keys(AI_MODEL_PROVIDERS) as AiModelProvider[];

export interface ModelConnectionsPanelProps {
  onSaved: () => void;
}

export function ModelConnectionsPanel({ onSaved }: ModelConnectionsPanelProps) {
  const [status, setStatus] = useState<AiModelSettingsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [provider, setProvider] = useState<AiModelProvider>('deepseek');
  const [baseUrl, setBaseUrl] = useState<string>(AI_MODEL_PROVIDERS.deepseek.baseUrl);
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState<string>(AI_MODEL_PROVIDERS.deepseek.model);
  const [reasoningModel, setReasoningModel] = useState('');
  const [visualModel, setVisualModel] = useState<string>(AI_MODEL_PROVIDERS.qwen.visualModel);

  const [useSeparateVisual, setUseSeparateVisual] = useState(true);
  const [visualProvider, setVisualProvider] = useState<AiModelProvider>('qwen');
  const [visualBaseUrl, setVisualBaseUrl] = useState<string>(AI_MODEL_PROVIDERS.qwen.baseUrl);
  const [visualApiKey, setVisualApiKey] = useState('');

  const [discoveredPrimary, setDiscoveredPrimary] = useState<AiDiscoveredModel[]>([]);
  const [discoveredVisual, setDiscoveredVisual] = useState<AiDiscoveredModel[]>([]);
  const [discovering, setDiscovering] = useState<'primary' | 'visual' | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetchAdminModelSettings()
      .then((res) => {
        if (cancelled) return;
        setStatus(res);
        const s = res.settings;
        if (s) {
          setProvider(s.provider);
          setBaseUrl(s.baseUrl);
          setModel(s.model);
          setVisualModel(s.visualModel);
          setReasoningModel(s.reasoningModel ?? '');
          if (s.visualConnection) {
            setUseSeparateVisual(true);
            setVisualProvider(s.visualConnection.provider);
            setVisualBaseUrl(s.visualConnection.baseUrl);
          } else {
            setUseSeparateVisual(false);
          }
        }
      })
      .catch((err) => {
        if (!cancelled) notify.error(describeAiError(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const current = status?.settings ?? null;
  const canReusePrimary = Boolean(current?.hasApiKey && current.provider === provider);
  const canReuseVisual = Boolean(
    current?.visualConnection?.hasApiKey && current.visualConnection.provider === visualProvider
  );

  const handleSelectProvider = (next: AiModelProvider) => {
    setProvider(next);
    const meta = AI_MODEL_PROVIDERS[next];
    if (next !== 'custom') {
      setBaseUrl(meta.baseUrl);
      setModel(meta.model);
      if (!useSeparateVisual) {
        setVisualModel(meta.visualModel);
      }
    } else {
      setBaseUrl('');
    }
    if (next === 'deepseek' && !useSeparateVisual) {
      setUseSeparateVisual(true);
      setVisualProvider('qwen');
      setVisualBaseUrl(AI_MODEL_PROVIDERS.qwen.baseUrl);
      setVisualModel(AI_MODEL_PROVIDERS.qwen.visualModel);
    }
  };

  const handleSelectVisualProvider = (next: AiModelProvider) => {
    setVisualProvider(next);
    const meta = AI_MODEL_PROVIDERS[next];
    if (next !== 'custom') {
      setVisualBaseUrl(meta.baseUrl);
      if (meta.visualModel) setVisualModel(meta.visualModel);
    } else {
      setVisualBaseUrl('');
    }
  };

  const handleDiscover = async (target: 'primary' | 'visual') => {
    setDiscovering(target);
    try {
      const targetProvider = target === 'primary' ? provider : visualProvider;
      const targetUrl = target === 'primary' ? baseUrl : visualBaseUrl;
      const targetKey = target === 'primary' ? apiKey : visualApiKey;
      const canReuse = target === 'primary' ? canReusePrimary : canReuseVisual;

      const res = await discoverAdminProviderModels({
        provider: targetProvider,
        ...(targetProvider === 'custom' ? { baseUrl: targetUrl } : {}),
        ...(targetKey.trim() ? { apiKey: targetKey.trim() } : { useSavedKey: canReuse }),
        target,
      });
      if (target === 'primary') {
        setDiscoveredPrimary(res.models);
      } else {
        setDiscoveredVisual(res.models);
      }
      notify.success(`已获取 ${res.models.length} 个候选模型`);
    } catch (err) {
      notify.error(describeAiError(err));
    } finally {
      setDiscovering(null);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await saveAdminModelSettings({
        provider,
        ...(provider === 'custom' ? { baseUrl: baseUrl.trim() } : {}),
        model: model.trim(),
        visualModel: visualModel.trim(),
        reasoningModel: reasoningModel.trim() || null,
        ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
        visualConnection: useSeparateVisual
          ? {
              provider: visualProvider,
              ...(visualProvider === 'custom' ? { baseUrl: visualBaseUrl.trim() } : {}),
              ...(visualApiKey.trim() ? { apiKey: visualApiKey.trim() } : {}),
            }
          : null,
      });
      setStatus(res);
      setApiKey('');
      setVisualApiKey('');
      notify.success('模型连通性验证通过并已加密保存');
      onSaved();
    } catch (err) {
      notify.error(describeAiError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppPage layout="scroll" width="narrow">
      <PageHeader
        title="模型连接"
        description="全平台唯一模型密钥保险箱（AES-256-GCM 加密托管），上游 API Key 永不下发至浏览器或任务沙箱。"
        meta={
          current ? (
            <ToneBadge tone="success">
              <CheckCircle2 className="size-3.5" aria-hidden="true" />
              当前生效：{AI_MODEL_PROVIDERS[current.provider].label} · {current.model}
            </ToneBadge>
          ) : (
            <ToneBadge tone="warning">尚未保存模型配置</ToneBadge>
          )
        }
      />

      {loading ? (
        <div className="flex items-center gap-2 p-6 text-supporting text-muted-foreground">
          <Spinner className="size-4" aria-hidden="true" />
          正在读取模型配置…
        </div>
      ) : (
        <div className="space-y-4">
          {/* Primary Provider */}
          <Card className="relative overflow-hidden border-border/85 bg-card shadow-soft">
            <AiBorderBeam
              active={discovering === 'primary' || saving}
              preset="card"
              testId="ai-primary-model-beam"
            />
            <CardContent className="space-y-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Server className="size-4 text-primary" aria-hidden="true" />
                  <h2 className="text-section-title font-semibold">主模型服务商（对话 / 编码 / 推理）</h2>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={saving || discovering === 'primary'}
                  onClick={() => void handleDiscover('primary')}
                >
                  {discovering === 'primary' ? (
                    <Spinner className="size-3.5" aria-hidden="true" />
                  ) : (
                    <RefreshCw className="size-3.5" aria-hidden="true" />
                  )}
                  拉取模型列表
                </Button>
              </div>

              <FieldGroup className="gap-3.5">
                <Field>
                  <FieldLabel>服务商</FieldLabel>
                  <Select
                    value={provider}
                    onValueChange={(v) => handleSelectProvider(v as AiModelProvider)}
                  >
                    <SelectTrigger aria-label="选择主模型服务商">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PROVIDER_KEYS.map((key) => (
                        <SelectItem key={key} value={key}>
                          {AI_MODEL_PROVIDERS[key].label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FieldDescription>{AI_MODEL_PROVIDERS[provider].description}</FieldDescription>
                </Field>

                {provider === 'custom' ? (
                  <Field>
                    <FieldLabel htmlFor="ai-primary-base-url">OpenAI 兼容接口地址（HTTPS）</FieldLabel>
                    <Input
                      id="ai-primary-base-url"
                      value={baseUrl}
                      placeholder="https://llm-gateway.example.com/v1"
                      onChange={(e) => setBaseUrl(e.target.value)}
                    />
                  </Field>
                ) : null}

                <Field>
                  <FieldLabel htmlFor="ai-primary-key">
                    API Key {canReusePrimary ? '（已加密保存，留空则继续沿用）' : ''}
                  </FieldLabel>
                  <Input
                    id="ai-primary-key"
                    type="password"
                    autoComplete="off"
                    value={apiKey}
                    placeholder={
                      canReusePrimary ? '留空继续使用已保存密钥，或输入新密钥覆盖' : '粘贴服务商 API Key'
                    }
                    onChange={(e) => setApiKey(e.target.value)}
                  />
                </Field>

                <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                  <Field>
                    <FieldLabel htmlFor="ai-primary-model">主对话与开发模型 ID</FieldLabel>
                    <Input
                      id="ai-primary-model"
                      list="ai-primary-models-datalist"
                      value={model}
                      placeholder="如 deepseek-chat / qwen-plus"
                      onChange={(e) => setModel(e.target.value)}
                    />
                    <datalist id="ai-primary-models-datalist">
                      {discoveredPrimary.map((m) => (
                        <option key={m.id} value={m.id} />
                      ))}
                    </datalist>
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="ai-reasoning-model">深度推理模型 ID（可选）</FieldLabel>
                    <Input
                      id="ai-reasoning-model"
                      list="ai-primary-models-datalist"
                      value={reasoningModel}
                      placeholder="留空则默认复用主模型"
                      onChange={(e) => setReasoningModel(e.target.value)}
                    />
                  </Field>
                </div>
              </FieldGroup>
            </CardContent>
          </Card>

          {/* Visual Model Routing */}
          <Card className="relative overflow-hidden border-border/85 bg-card shadow-soft">
            <AiBorderBeam
              active={discovering === 'visual' || (saving && useSeparateVisual)}
              preset="card"
              testId="ai-visual-model-beam"
            />
            <CardContent className="space-y-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Eye className="size-4 text-primary" aria-hidden="true" />
                  <h2 className="text-section-title font-semibold">多模态视觉模型路由</h2>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-supporting text-muted-foreground">独立视觉服务商</span>
                  <Switch
                    checked={useSeparateVisual}
                    aria-label="启用独立视觉模型服务商"
                    onCheckedChange={setUseSeparateVisual}
                  />
                </div>
              </div>

              {useSeparateVisual ? (
                <FieldGroup className="gap-3.5">
                  <div className="flex flex-wrap items-end justify-between gap-2">
                    <Field className="min-w-[220px] flex-1">
                      <FieldLabel>视觉服务商</FieldLabel>
                      <Select
                        value={visualProvider}
                        onValueChange={(v) => handleSelectVisualProvider(v as AiModelProvider)}
                      >
                        <SelectTrigger aria-label="选择视觉服务商">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {PROVIDER_KEYS.filter((k) => k !== 'deepseek').map((key) => (
                            <SelectItem key={key} value={key}>
                              {AI_MODEL_PROVIDERS[key].label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={saving || discovering === 'visual'}
                      onClick={() => void handleDiscover('visual')}
                    >
                      {discovering === 'visual' ? (
                        <Spinner className="size-3.5" aria-hidden="true" />
                      ) : (
                        <RefreshCw className="size-3.5" aria-hidden="true" />
                      )}
                      拉取视觉模型
                    </Button>
                  </div>

                  {visualProvider === 'custom' ? (
                    <Field>
                      <FieldLabel htmlFor="ai-visual-base-url">视觉兼容接口地址（HTTPS）</FieldLabel>
                      <Input
                        id="ai-visual-base-url"
                        value={visualBaseUrl}
                        placeholder="https://vision-gateway.example.com/v1"
                        onChange={(e) => setVisualBaseUrl(e.target.value)}
                      />
                    </Field>
                  ) : null}

                  <Field>
                    <FieldLabel htmlFor="ai-visual-key">
                      视觉服务商 API Key {canReuseVisual ? '（已加密保存，留空沿用）' : ''}
                    </FieldLabel>
                    <Input
                      id="ai-visual-key"
                      type="password"
                      autoComplete="off"
                      value={visualApiKey}
                      placeholder={
                        canReuseVisual ? '留空继续使用已保存视觉密钥' : '粘贴视觉服务商 API Key'
                      }
                      onChange={(e) => setVisualApiKey(e.target.value)}
                    />
                  </Field>
                </FieldGroup>
              ) : null}

              <Separator />

              <Field>
                <FieldLabel htmlFor="ai-visual-model">视觉验收与识图模型 ID</FieldLabel>
                <Input
                  id="ai-visual-model"
                  list="ai-visual-models-datalist"
                  value={visualModel}
                  placeholder="如 qwen3-vl-plus / glm-4.6v / kimi-k2.5"
                  onChange={(e) => setVisualModel(e.target.value)}
                />
                <datalist id="ai-visual-models-datalist">
                  {(useSeparateVisual ? discoveredVisual : discoveredPrimary).map((m) => (
                    <option key={m.id} value={m.id} />
                  ))}
                </datalist>
              </Field>
            </CardContent>
          </Card>

          <div className="flex items-center justify-end gap-3">
            <Button
              data-testid="ai-save-model-settings"
              disabled={saving || !model.trim() || !visualModel.trim()}
              onClick={() => void handleSave()}
            >
              {saving ? (
                <Spinner className="size-4" aria-hidden="true" />
              ) : (
                <ShieldCheck className="size-4" aria-hidden="true" />
              )}
              {saving ? '正在实测连通性并保存…' : '实测连通性并加密保存'}
            </Button>
          </div>
        </div>
      )}
    </AppPage>
  );
}
