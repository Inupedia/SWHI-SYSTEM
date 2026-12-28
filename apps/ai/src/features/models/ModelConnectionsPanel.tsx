import { useEffect, useState } from 'react';
import {
  AI_MODEL_PROVIDERS,
  type AiDiscoveredModel,
  type AiModelProvider,
  type AiModelSettingsResponse,
} from '@swhi/system-contracts';
import {
  AppPage,
  Button,
  Input,
  PageHeader,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SettingsGroup,
  SettingsRow,
  Spinner,
  Switch,
  ToneBadge,
  notify,
} from '@swhi/system-ui';
import { CheckCircle2, RefreshCw, ShieldCheck } from '@swhi/system-ui/icons';
import {
  describeAiError,
  discoverAdminProviderModels,
  fetchAdminModelSettings,
  saveAdminModelSettings,
} from '../../api';
import { ModelIdCombobox } from './ModelIdCombobox';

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
    setDiscoveredPrimary([]);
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
    setDiscoveredVisual([]);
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
      notify.success(`已同步 ${res.models.length} 个可用模型`);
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
      notify.success('模型连通性实测通过并已加密保存');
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
        description="全平台唯一模型密钥保险箱（AES-256-GCM 加密托管），上游密钥永不下发至客户端或任务沙箱。"
        meta={
          current ? (
            <ToneBadge tone="success">
              <CheckCircle2 className="size-3.5" aria-hidden="true" />
              生效中：{AI_MODEL_PROVIDERS[current.provider].label} · {current.model}
            </ToneBadge>
          ) : (
            <ToneBadge tone="warning">待配置全局模型</ToneBadge>
          )
        }
        actions={
          <Button
            type="button"
            variant="outline"
            disabled={loading || saving || discovering === 'primary'}
            onClick={() => void handleDiscover('primary')}
          >
            {discovering === 'primary' ? (
              <Spinner className="size-4" aria-hidden="true" />
            ) : (
              <RefreshCw className="size-4" aria-hidden="true" />
            )}
            拉取主模型列表
          </Button>
        }
      />

      {loading ? (
        <div className="flex items-center gap-2 py-8 text-supporting text-muted-foreground">
          <Spinner className="size-4" aria-hidden="true" />
          <span>正在读取模型连接配置…</span>
        </div>
      ) : (
        <div className="space-y-6">
          <SettingsGroup
            title="主模型服务商（对话 / 编码 / 推理）"
            description={AI_MODEL_PROVIDERS[provider].description}
          >
            <SettingsRow
              label="模型供应商"
              control={
                <div className="w-72 max-w-full">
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
                </div>
              }
            />

            {provider === 'custom' ? (
              <SettingsRow
                label="OpenAI 兼容接口地址"
                hint="需为受控 HTTPS 或内网白名单模型网关地址"
                htmlFor="ai-primary-base-url"
                control={
                  <div className="w-80 max-w-full">
                    <Input
                      id="ai-primary-base-url"
                      value={baseUrl}
                      placeholder="https://llm-gateway.example.com/v1"
                      onChange={(e) => setBaseUrl(e.target.value)}
                    />
                  </div>
                }
              />
            ) : null}

            <SettingsRow
              label="API 密钥"
              hint={canReusePrimary ? '已加密存储，留空则继续沿用现有密钥' : '将通过服务端 AES-256-GCM 加密入库'}
              htmlFor="ai-primary-key"
              control={
                <div className="flex w-80 max-w-full items-center gap-2">
                  <Input
                    id="ai-primary-key"
                    type="password"
                    autoComplete="off"
                    value={apiKey}
                    placeholder={canReusePrimary ? '留空沿用已保存密钥' : '粘贴供应商 API Key'}
                    onChange={(e) => setApiKey(e.target.value)}
                  />
                  {canReusePrimary && !apiKey ? (
                    <ToneBadge tone="success">已保存</ToneBadge>
                  ) : null}
                </div>
              }
            />

            <SettingsRow
              label="主对话与开发模型"
              hint="展开下拉框可检索已拉取模型或直接输入模型标识"
              htmlFor="ai-primary-model"
              control={
                <div className="w-80 max-w-full">
                  <ModelIdCombobox
                    id="ai-primary-model"
                    ariaLabel="主对话与开发模型 ID"
                    value={model}
                    placeholder="如 deepseek-chat / qwen-plus"
                    models={discoveredPrimary}
                    discovering={discovering === 'primary'}
                    onDiscover={() => void handleDiscover('primary')}
                    onChange={setModel}
                  />
                </div>
              }
            />

            <SettingsRow
              label="深度推理模型（选填）"
              hint="供校审与复杂规划类智能体路由调用，留空则复用主模型"
              htmlFor="ai-reasoning-model"
              control={
                <div className="w-80 max-w-full">
                  <ModelIdCombobox
                    id="ai-reasoning-model"
                    ariaLabel="深度推理模型 ID"
                    value={reasoningModel}
                    placeholder="留空默认复用主模型"
                    models={discoveredPrimary}
                    discovering={discovering === 'primary'}
                    onDiscover={() => void handleDiscover('primary')}
                    onChange={setReasoningModel}
                  />
                </div>
              }
            />
          </SettingsGroup>

          <SettingsGroup
            title="多模态视觉模型路由"
            description="用于识图问答与应用工厂真实浏览器视觉 QA 审查。"
          >
            <SettingsRow
              label="启用独立视觉服务商"
              hint="当主服务商不支持多模态识图（如纯文本模型）时开启独立连接"
              htmlFor="ai-separate-visual-switch"
              control={
                <Switch
                  id="ai-separate-visual-switch"
                  checked={useSeparateVisual}
                  aria-label="启用独立视觉模型服务商"
                  onCheckedChange={setUseSeparateVisual}
                />
              }
            />

            {useSeparateVisual ? (
              <>
                <SettingsRow
                  label="视觉服务商"
                  control={
                    <div className="flex w-80 max-w-full items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <Select
                          value={visualProvider}
                          onValueChange={(v) =>
                            handleSelectVisualProvider(v as AiModelProvider)
                          }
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
                      </div>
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
                        拉取
                      </Button>
                    </div>
                  }
                />

                {visualProvider === 'custom' ? (
                  <SettingsRow
                    label="视觉兼容接口地址"
                    htmlFor="ai-visual-base-url"
                    control={
                      <div className="w-80 max-w-full">
                        <Input
                          id="ai-visual-base-url"
                          value={visualBaseUrl}
                          placeholder="https://vision-gateway.example.com/v1"
                          onChange={(e) => setVisualBaseUrl(e.target.value)}
                        />
                      </div>
                    }
                  />
                ) : null}

                <SettingsRow
                  label="视觉 API 密钥"
                  hint={canReuseVisual ? '已加密存储，留空继续沿用' : '独立加密保存视觉供应商密钥'}
                  htmlFor="ai-visual-key"
                  control={
                    <div className="flex w-80 max-w-full items-center gap-2">
                      <Input
                        id="ai-visual-key"
                        type="password"
                        autoComplete="off"
                        value={visualApiKey}
                        placeholder={canReuseVisual ? '留空沿用已保存视觉密钥' : '粘贴视觉服务商 API Key'}
                        onChange={(e) => setVisualApiKey(e.target.value)}
                      />
                      {canReuseVisual && !visualApiKey ? (
                        <ToneBadge tone="success">已保存</ToneBadge>
                      ) : null}
                    </div>
                  }
                />
              </>
            ) : null}

            <SettingsRow
              label="视觉验收与识图模型"
              htmlFor="ai-visual-model"
              control={
                <div className="w-80 max-w-full">
                  <ModelIdCombobox
                    id="ai-visual-model"
                    ariaLabel="视觉验收与识图模型 ID"
                    value={visualModel}
                    placeholder="如 qwen3-vl-plus / glm-4.6v / kimi-k2.5"
                    models={useSeparateVisual ? discoveredVisual : discoveredPrimary}
                    discovering={discovering === (useSeparateVisual ? 'visual' : 'primary')}
                    onDiscover={() =>
                      void handleDiscover(useSeparateVisual ? 'visual' : 'primary')
                    }
                    onChange={setVisualModel}
                  />
                </div>
              }
            />
          </SettingsGroup>

          <div className="flex items-center justify-end gap-3 pt-1">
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
