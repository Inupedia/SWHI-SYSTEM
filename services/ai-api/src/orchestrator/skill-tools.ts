import {
  toOpenAiParametersJsonSchema,
  toOpenAiToolName,
  type AiAgentStreamEvent,
  type AiAgentToolStep,
  type AiChatMessage,
  type AiSkillDefinition,
  type AiToolCall,
  type AiToolDefinition,
  type AppAiToolDescriptor,
} from '@swhi/system-contracts';
import { safeParseJsonObject } from './agent-prompt.js';

export const LOAD_SKILL_TOOL_NAME = 'swhi__load_skill';
export const READ_SKILL_REF_TOOL_NAME = 'swhi__read_skill_reference';

export function formatMountedSkillsPromptCatalog(
  skills: readonly AiSkillDefinition[]
): string | null {
  if (skills.length === 0) return null;
  const lines = [
    '【已挂载专业技能（按需加载，未预先展开全文以节省上下文）】',
    `当任务匹配以下任一专业规程时，先调用 \`${LOAD_SKILL_TOOL_NAME}\` 传入对应 \`slug\` 获取完整操作规程（若技能带参考资料可继续调用 \`${READ_SKILL_REF_TOOL_NAME}\`）：`,
  ];
  for (const skill of skills) {
    const refs =
      skill.references.length > 0
        ? `（含参考资料：${skill.references.map((r) => r.path).join(', ')}）`
        : '';
    lines.push(`- \`${skill.slug}\`（${skill.name}，v${skill.currentVersion}）：${skill.description}${refs}`);
  }
  return lines.join('\n');
}

export function buildMountedSkillToolDefs(
  skills: readonly AiSkillDefinition[]
): AiToolDefinition[] {
  if (skills.length === 0) return [];
  const slugs = skills.map((s) => s.slug);
  const defs: AiToolDefinition[] = [
    {
      name: LOAD_SKILL_TOOL_NAME,
      description: `按需加载已挂载专业技能的完整 SKILL.md 标准操作规程（可选：${slugs.join(', ')}）`,
      requiresApproval: false,
      parameters: {
        type: 'object',
        properties: {
          slug: {
            type: 'string',
            enum: slugs,
            description: '要加载的技能唯一标识 slug',
          },
        },
        required: ['slug'],
        additionalProperties: false,
      },
    },
  ];

  const hasReferences = skills.some((s) => s.references.length > 0);
  if (hasReferences) {
    defs.push({
      name: READ_SKILL_REF_TOOL_NAME,
      description: '按锁定版本快照受控读取已挂载技能附带的参考资料文件（references/*）',
      requiresApproval: false,
      parameters: {
        type: 'object',
        properties: {
          slug: { type: 'string', enum: slugs, description: '技能唯一标识 slug' },
          path: { type: 'string', description: '参考资料相对路径，如 sl319-review-checklist.md' },
        },
        required: ['slug', 'path'],
        additionalProperties: false,
      },
    });
  }
  return defs;
}

export function isVirtualSkillToolCall(toolName: string): boolean {
  return toolName === LOAD_SKILL_TOOL_NAME || toolName === READ_SKILL_REF_TOOL_NAME;
}

export function executeVirtualSkillToolCall(params: {
  call: AiToolCall;
  mountedSkills: readonly AiSkillDefinition[];
  agentAllowedTools: readonly AppAiToolDescriptor[];
  currentOpenAiTools: readonly AiToolDefinition[];
  maxEvidenceBytes: number;
  onEvent?: (event: AiAgentStreamEvent) => void;
}): {
  step: AiAgentToolStep;
  toolContent: string;
  updatedOpenAiTools: AiToolDefinition[];
} {
  const args = safeParseJsonObject(params.call.argumentsJson);
  const slug = typeof args.slug === 'string' ? args.slug.trim() : '';
  const skill = params.mountedSkills.find((s) => s.slug === slug);

  if (params.call.name === READ_SKILL_REF_TOOL_NAME) {
    const refPath = typeof args.path === 'string' ? args.path.trim().replace(/^\/+/, '') : '';
    const startStep: AiAgentToolStep = {
      callId: params.call.id,
      toolId: 'ai.workspace.read_skill_reference',
      appId: 'ai.workspace',
      appName: 'AI 中心',
      title: `读取技能参考资料 · ${refPath || slug || '未知'}`,
      kind: 'query',
      status: 'running',
      summary: '',
    };
    params.onEvent?.({ type: 'tool.start', step: startStep });

    const ref = skill?.references.find((r) => r.path === refPath);
    if (!skill || !ref) {
      const failStep: AiAgentToolStep = {
        ...startStep,
        status: 'error',
        summary: `未找到已授权技能参考资料「${slug}/${refPath}」`,
      };
      params.onEvent?.({ type: 'tool.result', step: failStep });
      return {
        step: failStep,
        toolContent: JSON.stringify({ ok: false, error: failStep.summary }),
        updatedOpenAiTools: [...params.currentOpenAiTools],
      };
    }

    const sliced = Buffer.from(ref.content, 'utf8')
      .subarray(0, Math.max(1024, params.maxEvidenceBytes))
      .toString('utf8');
    const doneStep: AiAgentToolStep = {
      ...startStep,
      status: 'completed',
      summary: `已读取「${skill.name}」参考资料 ${ref.path}（v${skill.currentVersion}，${sliced.length} 字）`,
    };
    params.onEvent?.({ type: 'tool.result', step: doneStep });
    return {
      step: doneStep,
      toolContent: `<skill_reference skill="${skill.slug}" version="${skill.currentVersion}" path="${ref.path}">\n${sliced}\n</skill_reference>`,
      updatedOpenAiTools: [...params.currentOpenAiTools],
    };
  }

  const startStep: AiAgentToolStep = {
    callId: params.call.id,
    toolId: 'ai.workspace.load_skill',
    appId: 'ai.workspace',
    appName: 'AI 中心',
    title: `加载专业技能 · ${skill?.name ?? (slug || '未知')}`,
    kind: 'query',
    status: 'running',
    summary: '',
  };
  params.onEvent?.({ type: 'tool.start', step: startStep });

  if (!skill) {
    const failStep: AiAgentToolStep = {
      ...startStep,
      status: 'error',
      summary: `技能「${slug}」未挂载到当前智能体`,
    };
    params.onEvent?.({ type: 'tool.result', step: failStep });
    return {
      step: failStep,
      toolContent: JSON.stringify({ ok: false, error: failStep.summary }),
      updatedOpenAiTools: [...params.currentOpenAiTools],
    };
  }

  // Dynamic tool activation strictly bounded by `agentAllowedTools` (the authorization ceiling!)
  const existingNames = new Set(params.currentOpenAiTools.map((t) => t.name));
  const updatedOpenAiTools = [...params.currentOpenAiTools];
  const activatedIds: string[] = [];
  for (const declaredId of skill.declaredTools) {
    const authorizedDesc = params.agentAllowedTools.find((d) => d.tool.id === declaredId);
    if (!authorizedDesc) continue; // Ceiling blocks unauthorized skill tools!
    const wireName = toOpenAiToolName(authorizedDesc.tool.id);
    if (!existingNames.has(wireName)) {
      existingNames.add(wireName);
      updatedOpenAiTools.push({
        name: wireName,
        description: `[${authorizedDesc.appName}] ${authorizedDesc.tool.title}：${authorizedDesc.tool.description}`,
        parameters: toOpenAiParametersJsonSchema(authorizedDesc.tool.inputSchema),
        requiresApproval: authorizedDesc.tool.kind === 'mutation',
      });
      activatedIds.push(declaredId);
    }
  }

  const doneStep: AiAgentToolStep = {
    ...startStep,
    status: 'completed',
    summary: `已加载技能规程「${skill.name}」（v${skill.currentVersion}）${activatedIds.length > 0 ? `，按需激活 ${activatedIds.length} 项预授权工具` : ''}`,
  };
  params.onEvent?.({ type: 'tool.result', step: doneStep });
  const refNote =
    skill.references.length > 0
      ? `\nAvailable references (call ${READ_SKILL_REF_TOOL_NAME}): ${skill.references.map((r) => r.path).join(', ')}`
      : '';
  return {
    step: doneStep,
    toolContent: `<skill_content name="${skill.slug}" version="${skill.currentVersion}">\n<skill_instructions>\n${skill.instructionsMarkdown}\n</skill_instructions>${refNote}\n</skill_content>`,
    updatedOpenAiTools,
  };
}

export function partitionAndExecuteSkillToolCalls(params: {
  pendingToolCalls: readonly AiToolCall[];
  messages: readonly AiChatMessage[];
  steps: readonly AiAgentToolStep[];
  openAiTools: readonly AiToolDefinition[];
  mountedSkills: readonly AiSkillDefinition[];
  agentAllowedTools: readonly AppAiToolDescriptor[];
  maxEvidenceBytes: number;
  onEvent?: (event: AiAgentStreamEvent) => void;
}): {
  openAiTools: AiToolDefinition[];
  messages: AiChatMessage[];
  steps: AiAgentToolStep[];
  remainingCalls: AiToolCall[];
} {
  let openAiTools = [...params.openAiTools];
  const messages = [...params.messages];
  const steps = [...params.steps];
  const remainingCalls: AiToolCall[] = [];

  for (const call of params.pendingToolCalls) {
    if (isVirtualSkillToolCall(call.name)) {
      const handled = executeVirtualSkillToolCall({
        call,
        mountedSkills: params.mountedSkills,
        agentAllowedTools: params.agentAllowedTools,
        currentOpenAiTools: openAiTools,
        maxEvidenceBytes: params.maxEvidenceBytes,
        onEvent: params.onEvent,
      });
      openAiTools = handled.updatedOpenAiTools;
      steps.push(handled.step);
      messages.push({
        role: 'tool',
        toolCallId: call.id,
        name: call.name,
        content: handled.toolContent,
      });
    } else {
      remainingCalls.push(call);
    }
  }
  return { openAiTools, messages, steps, remainingCalls };
}
