import type {
  AiActiveWorkspaceContext,
  AiToolDefinition,
  AiToolRichOutput,
  AppAiToolDescriptor,
  SpotlightActionDescriptor,
} from '@swhi/system-contracts';

export const SPOTLIGHT_NAV_TOOL_NAME = 'spotlight__dispatch_command';

export function buildOrchestratorSystemPrompt(params: {
  baseSystemPrompt?: string | null;
  actorDisplayName?: string;
  actorLogin: string;
  activeContext: AiActiveWorkspaceContext | null;
  tools: readonly AppAiToolDescriptor[];
  availableActions: readonly SpotlightActionDescriptor[];
}): string {
  const sections: string[] = [];
  if (params.baseSystemPrompt?.trim()) {
    sections.push(params.baseSystemPrompt.trim());
  } else {
    sections.push(
      '你是 SWHI System 系统级跨应用智能助手，能够通过各业务应用 SDK 注册的受控工具为用户完成真实数据检索、多维统计、文件整理/转换规划与界面预览操控。'
    );
  }

  sections.push(
    `当前操作用户：${params.actorDisplayName ? `${params.actorDisplayName} (${params.actorLogin})` : params.actorLogin}。所有工具均严格继承该用户本人权限。`
  );

  if (params.activeContext) {
    const { appId, context } = params.activeContext;
    const attrs = context.attributes ? JSON.stringify(context.attributes) : '{}';
    sections.push(
      [
        '【当前活动窗口实时上下文】',
        `- 前台应用 appId: ${appId}`,
        `- 上下文类型: ${context.type} | 主标识 id: ${context.id}${context.label ? ` | 名称: ${context.label}` : ''}`,
        `- 上下文属性: ${attrs}`,
        '当用户说“这里 / 当前目录 / 当前空间 / 选中的这几个文件 / 当前项目”时，优先直接使用上述上下文中的 locationId、folderId、selectedIds 或 projectId，不要向用户重复追问已知 ID。',
      ].join('\n')
    );
  }

  if (params.tools.length > 0) {
    sections.push(
      [
        '【跨应用工具使用准则】',
        '1. 查询、搜索、统计或打开文件预览/应用页面时，优先调用对应的 SDK 工具获取真实数据，严禁凭空编造文件名、数量或体积。',
        '2. 整理文件夹、格式转换、打包解压等写操作（mutation）工具会自动以「预览规划（plan）」模式运行并向用户展示带确认按钮的变更预览卡；拿到预览结果后，请简明说明将执行的变更内容并提示用户点击卡片上的「确认执行」，不要声称已经写入完成，也不要在同一轮重复调用同一个写操作工具。',
        '3. 回复保持简明、专业、结构清晰（中文）。界面已经渲染结构化文件列表/统计卡/变更预览卡时，正文只需提炼关键结论，不必把几十行字段机械抄写一遍。',
      ].join('\n')
    );
  }

  if (params.availableActions.length > 0) {
    const compactActions = params.availableActions.slice(0, 40).map((a) => ({
      appId: a.appId,
      appName: a.appName,
      commandId: a.commandId,
      mode: a.mode,
      title: a.title,
      ...(a.description ? { description: a.description } : {}),
    }));
    sections.push(
      `【可选 Spotlight 页面/草稿快捷命令】当没有更合适的数据工具、且用户明确希望跳转某应用功能页或填入快捷草稿时，可调用 ${SPOTLIGHT_NAV_TOOL_NAME} 选择以下动作之一：\n${JSON.stringify(compactActions)}`
    );
  }

  return sections.join('\n\n');
}

export function buildSpotlightNavToolDef(
  actions: readonly SpotlightActionDescriptor[]
): AiToolDefinition | null {
  if (actions.length === 0) return null;
  return {
    name: SPOTLIGHT_NAV_TOOL_NAME,
    description: '匹配并准备执行一个已注册的应用内 Spotlight 页面跳转或草稿预填命令',
    requiresApproval: false,
    parameters: {
      type: 'object',
      properties: {
        appId: { type: 'string', description: '目标应用 appId' },
        commandId: { type: 'string', description: '目标命令 commandId' },
        inputText: { type: 'string', description: '若是 draft 命令，填入的草稿文本' },
      },
      required: ['appId', 'commandId'],
      additionalProperties: false,
    },
  };
}

export function safeParseJsonObject(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // ignore malformed tool arguments
  }
  return {};
}

export function summarizeRichOutputForModel(output: AiToolRichOutput): Record<string, unknown> {
  if (output.renderer === 'file-list') {
    return {
      renderer: 'file-list',
      title: output.title,
      totalCount: output.totalCount,
      sampleItems: output.items.slice(0, 10).map((f) => ({
        nodeId: f.nodeId,
        name: f.name,
        kind: f.kind,
        sizeBytes: f.sizeBytes,
        locationName: f.locationName ?? f.locationId,
        virtualPath: f.virtualPath,
      })),
    };
  }
  if (output.renderer === 'stats') {
    return {
      renderer: 'stats',
      title: output.title,
      metrics: output.metrics,
      breakdown: output.breakdown?.slice(0, 8),
      topFiles: output.topFiles?.slice(0, 5).map((f) => ({ name: f.name, sizeBytes: f.sizeBytes })),
    };
  }
  if (output.renderer === 'mutation-plan') {
    return {
      renderer: 'mutation-plan',
      title: output.title,
      summary: output.summary,
      totalAffected: output.totalAffected,
      sampleChanges: output.changes.slice(0, 10),
    };
  }
  if (output.renderer === 'resource-list') {
    return {
      renderer: 'resource-list',
      title: output.title,
      totalCount: output.totalCount,
      items: output.items.slice(0, 10).map((r) => ({
        id: r.id,
        title: r.title,
        subtitle: r.subtitle,
        badge: r.badge,
      })),
    };
  }
  return { renderer: 'markdown', preview: output.markdown.slice(0, 1000) };
}
