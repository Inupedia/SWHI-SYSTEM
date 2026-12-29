import type {
  AiActiveWorkspaceContext,
  AiAgentToolPolicy,
  AiAudienceScope,
  AiPlanExecutionRecord,
  AiSkillDefinition,
  AiToolDefinition,
  AiToolRichOutput,
  AppAiToolDescriptor,
  SpotlightActionDescriptor,
  SpotlightAiResolvedAction,
} from '@swhi/system-contracts';

import { formatMountedSkillsPromptCatalog } from './skill-tools.js';

export const SPOTLIGHT_NAV_TOOL_NAME = 'spotlight__dispatch_command';

export function filterToolsByAgentPolicy(
  tools: readonly AppAiToolDescriptor[],
  policy: AiAgentToolPolicy | undefined,
  allowedToolIds: readonly string[] | undefined
): AppAiToolDescriptor[] {
  if (policy === 'none') return [];
  if (policy === 'allowlist') {
    const allowSet = new Set(allowedToolIds ?? []);
    return tools.filter((d) => allowSet.has(d.tool.id));
  }
  return [...tools];
}

export function buildOrchestratorSystemPrompt(params: {
  baseSystemPrompt?: string | null;
  actorDisplayName?: string;
  actorLogin: string;
  activeContext: AiActiveWorkspaceContext | null;
  audienceScope?: AiAudienceScope | null;
  tools: readonly AppAiToolDescriptor[];
  availableActions: readonly SpotlightActionDescriptor[];
  mountedSkills?: readonly AiSkillDefinition[];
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

  if (params.audienceScope?.mode === 'shared') {
    const scopeNotes = [
      '【多人协作会话可见性边界】当前处于多人共享会话，所有检索与统计工具已自动屏蔽提问人个人私有空间（space.personal），并仅返回会话全体成员共权可见的资源。',
      params.audienceScope.projectId
        ? `- 当前绑定工程项目 ID：${params.audienceScope.projectId}（查询项目进度、里程碑、提资或项目文件时默认聚焦该项目）。`
        : null,
      '- 若工具提示部分资源因非全员共享被折叠，请如实提示用户转至智能体 1v1 私聊或 AI 工作台查看，严禁猜测或编造未公开的文件名。',
    ].filter(Boolean);
    sections.push(scopeNotes.join('\n'));
  }

  if (params.activeContext) {
    const { appId, context } = params.activeContext;
    const attrs = context.attributes ? JSON.stringify(context.attributes) : '{}';
    const fullIds =
      Array.isArray(context.selectionIds) && context.selectionIds.length > 0
        ? `\n- 完整勾选 ID 列表（共 ${context.selectionIds.length} 项${context.selectionTruncated ? '，已达单次上限' : ''}）: ${context.selectionIds.slice(0, 30).join(',')}${context.selectionIds.length > 30 ? ' ...' : ''}`
        : '';
    sections.push(
      [
        '【当前活动工作区实时上下文】',
        `- 业务应用 appId: ${appId}`,
        `- 上下文类型: ${context.type} | 主标识 id: ${context.id}${context.label ? ` | 名称: ${context.label}` : ''}`,
        `- 上下文属性: ${attrs}${fullIds}`,
        '当用户说“这里 / 当前目录 / 当前空间 / 选中的这几个文件 / 当前项目”时，优先直接使用上述上下文中的 locationId、folderId、selectionIds 或 projectId，不要向用户重复追问已知 ID。',
      ].join('\n')
    );
  }

  if (params.tools.length > 0) {
    sections.push(
      [
        '【跨应用工具使用准则】',
        '1. 查询、搜索、统计、读取报告正文或打开文件预览/应用页面时，优先调用对应的 SDK 工具获取真实数据，严禁凭空编造文件名、数量、完成率或规范条文。',
        '2. 若历史消息中包含 `[上轮工具返回对象索引]`（如 `#1`、`#2`），当用户追问“打开第二个 / 校审第一个文档 / 把它们打包”时，直接提取对应序号的 `nodeId` 或 `id` 传入工具；若 `[附带文件引用]` 中标注了 `versionId=...`，调用读取或预览工具时必须同步传入该 `versionId` 以锁定附件历史版本。',
        '3. 整理目录、格式转换、任务催办等写操作（mutation）工具会自动以「预览规划（plan）」模式运行并展示带确认按钮的卡片；拿到预览结果后请简明说明变更内容并提示用户点击「确认执行」，绝不虚构已落盘或已发送状态。',
        '4. 当统计工具返回 `completeness: "sampled"`（抽样统计）时，必须明确告知用户该数字基于抽样窗口而非全量精确总数。',
        '5. 读取报告或表格证据时，必须核对工具返回的 `evidence[].coverage`（`deliveredToModel / total` 与 `complete`）：若 `complete: false`，若有剩余预算可按 `nextCharOffset` 续读下一段，并在结论中如实声明已校审范围与未覆盖部分，严禁将部分读取伪称为“已检查全文”。',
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

  const skillCatalogSection = formatMountedSkillsPromptCatalog(params.mountedSkills ?? []);
  if (skillCatalogSection) {
    sections.push(skillCatalogSection);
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

export function resolveSpotlightNavToolCall(
  availableActions: readonly SpotlightActionDescriptor[],
  parsedArgs: Record<string, unknown>
): { legacyAction: SpotlightAiResolvedAction | null; toolPayload: string } {
  const matched = availableActions.find(
    (a) => a.appId === parsedArgs.appId && a.commandId === parsedArgs.commandId
  );
  if (!matched) {
    return {
      legacyAction: null,
      toolPayload: JSON.stringify({ ok: false, summary: '未找到匹配的已授权快捷命令' }),
    };
  }
  return {
    legacyAction: {
      appId: matched.appId,
      appName: matched.appName,
      commandId: matched.commandId,
      source: matched.source,
      mode: matched.mode,
      title: matched.title,
      ...(matched.route ? { route: matched.route } : {}),
      ...(typeof parsedArgs.inputText === 'string' && parsedArgs.inputText
        ? { inputText: parsedArgs.inputText }
        : {}),
      ...(matched.windowId ? { windowId: matched.windowId } : {}),
      ...(matched.instanceId ? { instanceId: matched.instanceId } : {}),
    },
    toolPayload: JSON.stringify({
      ok: true,
      summary: `已准备快捷动作：${matched.appName} · ${matched.title}`,
    }),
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

/**
 * Formats a compact, numbered reference digest of rich tool outputs so subsequent
 * conversational turns ("打开第二个", "校审刚找出的第三份报告") resolve exact UUIDs deterministically.
 */
export function formatOutputsReferenceDigest(
  outputs: readonly AiToolRichOutput[],
  options?: {
    committedPlanTokens?: ReadonlySet<string>;
    planStates?: Readonly<Record<string, AiPlanExecutionRecord>>;
  }
): string {
  const lines: string[] = [];
  for (const out of outputs) {
    if (out.renderer === 'file-list' && out.items.length > 0) {
      lines.push(`文件列表「${out.title}」：`);
      out.items.slice(0, 15).forEach((item, idx) => {
        lines.push(
          `  #${idx + 1} [${item.kind}] nodeId=${item.nodeId} | name=${item.name} | locationId=${item.locationId}`
        );
      });
    } else if (out.renderer === 'resource-list' && out.items.length > 0) {
      lines.push(`资源列表「${out.title}」：`);
      out.items.slice(0, 15).forEach((item, idx) => {
        lines.push(
          `  #${idx + 1} [${item.appId}] id=${item.id} | title=${item.title}${item.route ? ` | route=${item.route}` : ''}`
        );
      });
    } else if (out.renderer === 'mutation-plan') {
      const rec = out.planToken ? options?.planStates?.[out.planToken] : undefined;
      const status =
        rec?.status ??
        (out.planToken && options?.committedPlanTokens?.has(out.planToken)
          ? 'succeeded'
          : 'pending_confirmation');
      const statusText =
        status === 'succeeded'
          ? '执行成功'
          : status === 'partially_succeeded'
            ? `部分成功${rec?.summary ? `（${rec.summary}）` : ''}`
            : status === 'failed'
              ? `执行失败${rec?.summary ? `（${rec.summary}）` : ''}`
              : status === 'unverified'
                ? '结果待核实'
                : status === 'executing'
                  ? '执行中'
                  : '待用户确认';
      lines.push(
        `变更方案「${out.title}」(${out.toolId}, 影响 ${out.totalAffected} 项, 状态=${statusText})：${out.summary}`
      );
    } else if (out.renderer === 'stats') {
      lines.push(
        `统计结果「${out.title}」(${out.completeness === 'sampled' ? '抽样' : '精确'})：${out.metrics.map((m) => `${m.label}=${m.value}`).join(', ')}`
      );
    }
  }
  return lines.join('\n').slice(0, 3800);
}

export function summarizeRichOutputForModel(
  output: AiToolRichOutput,
  options?: {
    hasStructuredEvidence?: boolean;
    maxMarkdownChars?: number;
  }
): Record<string, unknown> {
  if (output.renderer === 'file-list') {
    return {
      renderer: 'file-list',
      title: output.title,
      totalCount: output.totalCount,
      ...(output.omittedPrivateCount ? { omittedPrivateCount: output.omittedPrivateCount } : {}),
      items: output.items.slice(0, 12).map((f, idx) => ({
        index: idx + 1,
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
      completeness: output.completeness ?? 'exact',
      ...(output.note ? { note: output.note } : {}),
      metrics: output.metrics,
      breakdown: output.breakdown?.slice(0, 8),
      topFiles: output.topFiles?.slice(0, 5).map((f, idx) => ({
        index: idx + 1,
        nodeId: f.nodeId,
        name: f.name,
        sizeBytes: f.sizeBytes,
      })),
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
      ...(output.omittedPrivateCount ? { omittedPrivateCount: output.omittedPrivateCount } : {}),
      items: output.items.slice(0, 12).map((r, idx) => ({
        index: idx + 1,
        id: r.id,
        title: r.title,
        subtitle: r.subtitle,
        badge: r.badge,
      })),
    };
  }
  if (options?.hasStructuredEvidence) {
    return {
      renderer: 'markdown',
      title: output.title,
      deliveredViaEvidence: true,
    };
  }
  const maxChars = Math.max(256, options?.maxMarkdownChars ?? 32_000);
  const fullLen = output.markdown.length;
  const content = fullLen > maxChars ? output.markdown.slice(0, maxChars) : output.markdown;
  return {
    renderer: 'markdown',
    ...(output.title ? { title: output.title } : {}),
    content,
    coverage: {
      total: fullLen,
      deliveredToModel: content.length,
      complete: content.length >= fullLen,
    },
  };
}
