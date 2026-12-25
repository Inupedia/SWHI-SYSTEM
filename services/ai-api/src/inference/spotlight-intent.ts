import {
  SpotlightParamValuesSchema,
  type SpotlightActionDescriptor,
  type SpotlightAiIntentRequest,
  type SpotlightAiIntentResponse,
} from '@swhi/system-contracts';
import type { DecryptedAiModelSettings } from '../models/settings.js';
import { executeChatCompletion } from './upstream.js';

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced?.[1]?.trim() ?? trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace <= firstBrace) return null;
  try {
    const parsed = JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export async function resolveSpotlightIntentWithModel(options: {
  settings: DecryptedAiModelSettings;
  request: SpotlightAiIntentRequest;
  allowedOrigins: readonly string[];
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}): Promise<{
  result: SpotlightAiIntentResponse;
  usage: { inputTokens: number; outputTokens: number; totalTokens: number };
  model: string;
}> {
  const { request, settings } = options;
  if (request.availableActions.length === 0) {
    return {
      result: {
        matched: false,
        summary: '当前无可调度的已授权应用命令',
        confidence: 'low',
        action: null,
      },
      usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
      model: settings.model,
    };
  }

  const catalogCompact = request.availableActions.map((a) => ({
    appId: a.appId,
    appName: a.appName,
    commandId: a.commandId,
    mode: a.mode,
    title: a.title,
    description: a.description ?? a.subtitle ?? '',
    paramsSchema: a.paramsSchema ?? null,
  }));

  const contextBlock = request.activeContext
    ? `当前焦点窗口上下文：appId=${request.activeContext.appId}, type=${request.activeContext.context.type}, id=${request.activeContext.context.id}, label=${request.activeContext.context.label ?? ''}`
    : '当前无活动窗口上下文';

  const systemPrompt = [
    '你是 SWHI System 全局 Spotlight (⌘K) 意图路由器。',
    '请仅从给定的可用命令列表（availableActions）中选择最匹配用户意图的一项命令，抽取用户输入与当前窗口上下文中的参数，严格输出单个 JSON 对象，不得输出任何额外解释：',
    '{"matched": boolean, "appId": string, "commandId": string, "summary": "一句简明中文动作预览说明(<=80字)", "confidence": "high"|"medium"|"low", "inputText": "可选草稿正文", "params": {"字段名": "值"}}',
    '安全铁律：',
    '1. 只能选择 availableActions 中真实存在的 (appId, commandId)；若没有任何命令合理匹配，必须返回 {"matched": false, "summary": "未找到匹配的快捷指令，可前往即时通讯与智能助手深入沟通", "confidence": "low"}。',
    '2. 绝不编造用户未提供且上下文中不存在的业务 ID。',
  ].join('\n');

  const completion = await executeChatCompletion({
    settings,
    role: 'structured',
    messages: [
      { role: 'system', content: systemPrompt },
      {
        role: 'user',
        content: `${contextBlock}\n用户指令：${request.query}\n可用命令清单：${JSON.stringify(catalogCompact)}`,
      },
    ],
    temperature: 0.1,
    maxTokens: 512,
    allowedOrigins: options.allowedOrigins,
    fetchImpl: options.fetchImpl,
    signal: options.signal,
  });

  const parsed = extractJsonObject(completion.content);
  if (!parsed || parsed.matched !== true) {
    const fallbackSummary =
      typeof parsed?.summary === 'string' && parsed.summary.trim()
        ? parsed.summary.trim().slice(0, 240)
        : '未匹配到对应的应用快捷指令';
    return {
      result: {
        matched: false,
        summary: fallbackSummary,
        confidence: 'low',
        action: null,
      },
      usage: completion.usage,
      model: completion.model,
    };
  }

  const targetAppId = typeof parsed.appId === 'string' ? parsed.appId.trim() : '';
  const targetCommandId = typeof parsed.commandId === 'string' ? parsed.commandId.trim() : '';

  // Strict allowlist verification: never trust model-invented appId/commandId/route/mode!
  const matchedDescriptor: SpotlightActionDescriptor | undefined = request.availableActions.find(
    (a) => a.appId === targetAppId && a.commandId === targetCommandId
  );

  if (!matchedDescriptor) {
    return {
      result: {
        matched: false,
        summary: '未在您当前已授权的应用命令中找到可执行项',
        confidence: 'low',
        action: null,
      },
      usage: completion.usage,
      model: completion.model,
    };
  }

  const rawParams = parsed.params;
  const checkedParams = SpotlightParamValuesSchema.safeParse(rawParams);
  const cleanParams =
    checkedParams.success && Object.keys(checkedParams.data).length > 0
      ? checkedParams.data
      : undefined;

  const inputText =
    typeof parsed.inputText === 'string' && parsed.inputText.trim()
      ? parsed.inputText.trim().slice(0, 2000)
      : matchedDescriptor.mode === 'draft'
        ? request.query
        : undefined;

  const confidence =
    parsed.confidence === 'high' || parsed.confidence === 'medium' || parsed.confidence === 'low'
      ? parsed.confidence
      : 'medium';

  const summary =
    typeof parsed.summary === 'string' && parsed.summary.trim()
      ? parsed.summary.trim().slice(0, 240)
      : `打开「${matchedDescriptor.appName}」执行「${matchedDescriptor.title}」`;

  return {
    result: {
      matched: true,
      summary,
      confidence,
      action: {
        appId: matchedDescriptor.appId,
        appName: matchedDescriptor.appName,
        commandId: matchedDescriptor.commandId,
        source: matchedDescriptor.source,
        mode: matchedDescriptor.mode,
        title: matchedDescriptor.title,
        ...(matchedDescriptor.route ? { route: matchedDescriptor.route } : {}),
        ...(inputText ? { inputText } : {}),
        ...(cleanParams ? { params: cleanParams } : {}),
        ...(matchedDescriptor.windowId ? { windowId: matchedDescriptor.windowId } : {}),
        ...(matchedDescriptor.instanceId ? { instanceId: matchedDescriptor.instanceId } : {}),
      },
    },
    usage: completion.usage,
    model: completion.model,
  };
}
