import type {
  AiActiveWorkspaceContext,
  AiAudienceScope,
  AppAiToolDescriptor,
} from '@swhi/system-contracts';

export interface ToolRoutingInput {
  readonly authorizedTools: readonly AppAiToolDescriptor[];
  readonly userQuery: string;
  readonly activeContext: AiActiveWorkspaceContext | null;
  readonly audienceScope?: AiAudienceScope | null;
  readonly priorInvokedToolIds?: readonly string[];
  readonly maxTools?: number;
}

export interface ToolRoutingResult {
  readonly selectedTools: AppAiToolDescriptor[];
  readonly totalAuthorizedCount: number;
  readonly routeLabel: string;
}

const DEFAULT_MAX_ROUTED_TOOLS = 12;

function extractMeaningfulKeywords(text: string): string[] {
  const normalized = text.toLowerCase().trim();
  if (!normalized) return [];
  const latinWords = normalized.match(/[a-z0-9_.-]{2,}/g) ?? [];
  const cjkRuns = normalized.match(/[\u4e00-\u9fa5]{2,}/g) ?? [];
  const cjkBigrams: string[] = [];
  for (const run of cjkRuns) {
    if (run.length <= 4) {
      cjkBigrams.push(run);
    } else {
      for (let i = 0; i <= run.length - 2; i += 1) {
        cjkBigrams.push(run.slice(i, i + 2));
      }
    }
  }
  return [...new Set([...latinWords, ...cjkBigrams])];
}

function filterSharedSafeTools(
  tools: readonly AppAiToolDescriptor[],
  audienceScope?: AiAudienceScope | null
): AppAiToolDescriptor[] {
  if (audienceScope?.mode !== 'shared') {
    return [...tools];
  }
  // Personal cross-app todo summary is strictly blocked in shared group chats
  return tools.filter((t) => t.tool.id !== 'system.todos.summary');
}

/**
 * Deterministic pre-inference Tool Router (zero extra LLM round-trip, zero vector DB).
 *
 * Selects the focused subset of authorized tools relevant to the user's intent,
 * active workspace object, audience scope, and pluggable third-party app metadata,
 * slashing prompt token overhead by up to 5-6x while scaling cleanly beyond 100+ declared tools.
 */
export function selectRoutedToolsForTurn(input: ToolRoutingInput): ToolRoutingResult {
  const pool = filterSharedSafeTools(input.authorizedTools, input.audienceScope);
  if (pool.length <= 1) {
    return {
      selectedTools: pool,
      totalAuthorizedCount: input.authorizedTools.length,
      routeLabel: 'minimal_catalog',
    };
  }

  const maxTools = Math.max(1, Math.min(24, input.maxTools ?? DEFAULT_MAX_ROUTED_TOOLS));
  const q = input.userQuery.trim();
  const qLower = q.toLowerCase();
  const byId = new Map<string, AppAiToolDescriptor>();
  for (const desc of pool) {
    byId.set(desc.tool.id, desc);
  }
  const priorSet = new Set(input.priorInvokedToolIds ?? []);

  const pickIds = (ids: readonly string[], routeLabel: string): ToolRoutingResult | null => {
    const picked: AppAiToolDescriptor[] = [];
    const seen = new Set<string>();
    for (const id of [...ids, ...priorSet]) {
      const found = byId.get(id);
      if (found && !seen.has(id)) {
        seen.add(id);
        picked.push(found);
      }
    }
    if (picked.length === 0) return null;
    return {
      selectedTools: picked.slice(0, maxTools),
      totalAuthorizedCount: input.authorizedTools.length,
      routeLabel,
    };
  };

  const hasCrossDomainOrMutationSignal =
    /(项目|任务|逾期|完成率|催办|提资|里程碑|校审|审查|校核|整改|正文|内容|章节|整理|归档|重命名|转换|转成|打包|解压|打开应用)/.test(
      q
    );

  // 1. Narrow single-tool intent: File / directory / storage statistics (e.g. "统计当前目录")
  if (
    !hasCrossDomainOrMutationSignal &&
    priorSet.size === 0 &&
    /(统计|汇总|占用|体积|大小|容量|多少个?文件|类型分布)/.test(q) &&
    (/(目录|文件夹|空间|网盘|文件)/.test(q) || input.activeContext?.appId === 'files.workspace')
  ) {
    const narrowed = pickIds(['files.workspace.stats'], 'narrow:files.stats');
    if (narrowed) return narrowed;
  }

  // 2. Narrow project completion rate / production stats intent (e.g. "查看项目完成率")
  if (
    priorSet.size === 0 &&
    /(完成率|项目统计|进度统计|在建项目数|生产统计)/.test(q) &&
    !/(文件|报告|目录|正文|催办|发送|提资|转换|整理)/.test(q)
  ) {
    const hasPinnedProject =
      (input.activeContext?.appId === 'production.management' &&
        input.activeContext.context.type === 'production.project') ||
      Boolean(input.audienceScope?.projectId);
    const narrowed = pickIds(
      hasPinnedProject
        ? ['production.management.stats']
        : ['production.management.stats', 'production.management.projects_query'],
      'narrow:production.stats'
    );
    if (narrowed) return narrowed;
  }

  // 3. Narrow preview / reveal / open file intent (e.g. "打开刚才第二份报告", "预览该图纸")
  if (
    priorSet.size === 0 &&
    /(打开|预览|定位|所在目录)/.test(q) &&
    /(文件|报告|图纸|表格|文档|目录|刚才|第[一二三四五六七八九十\d]+[份个项张])/.test(q) &&
    !/(正文|内容|校审|审查|检查|整改|转换|整理|催办|应用)/.test(q)
  ) {
    const narrowed = pickIds(
      ['files.workspace.preview_or_open', 'files.workspace.search'],
      'narrow:files.preview'
    );
    if (narrowed) return narrowed;
  }

  // 4. Narrow task follow-up / overdue reminder intent (e.g. "催办逾期任务")
  if (
    priorSet.size === 0 &&
    /(催办|发提醒|发送提醒|逾期提醒)/.test(q) &&
    !/(文件|报告|正文|章节|校审意见|目录|转换|整理)/.test(q)
  ) {
    const narrowed = pickIds(
      [
        'production.management.tasks_query',
        'production.management.draft_task_followup',
        'production.management.projects_query',
      ],
      'narrow:production.followup'
    );
    if (narrowed) return narrowed;
  }

  // 5. General multi-domain & pluggable third-party app scoring
  const queryKeywords = extractMeaningfulKeywords(qLower);
  const activeAppId = input.activeContext?.appId ?? null;
  const referencedAppIds = new Set<string>(
    (input.activeContext?.referencedObjects ?? [])
      .map((obj) => obj.provider)
      .filter((id): id is string => Boolean(id))
  );

  const mentionsFiles =
    activeAppId === 'files.workspace' ||
    referencedAppIds.has('files.workspace') ||
    Boolean(input.activeContext?.pinnedFiles?.length) ||
    /(文件|目录|文件夹|空间|网盘|报告|图纸|表格|文档|计算书|正文|章节|版本|预览|整理|归档|重命名|转换|打包|解压|pdf|dxf|xlsx|docx|csv|zip)/i.test(
      q
    );
  const mentionsProduction =
    activeAppId === 'production.management' ||
    referencedAppIds.has('production.management') ||
    Boolean(input.audienceScope?.projectId) ||
    /(项目|生产|任务|进度|逾期|完成率|里程碑|提资|校审|退回|催办|阶段|负责人)/.test(q);
  const mentionsReportReview =
    /(校审|审查|校核|复核|核查|核对|整改|正文|章节|内容|参数|计算书|报告)/.test(q);
  const mentionsOrganize = /(整理|归档|分类|重命名|移动)/.test(q);
  const mentionsConvert = /(转换|转成|导出|打包|压缩|解压|pdf|dxf|csv|json|md|markdown|zip)/i.test(q);
  const mentionsFollowup = /(催办|提醒|通知|发送|投递)/.test(q);
  const mentionsPersonalTodos = /(我的待办|个人待办|待办汇总|待处理事项)/.test(q);
  const mentionsOpenApp = /(打开应用|切换应用|进入.*工作台|打开.*管理|打开文件管理器)/.test(q);

  const scored = pool.map((desc) => {
    let score = 0;
    const id = desc.tool.id;
    const haystack = `${desc.appId} ${desc.appName} ${desc.tool.id} ${desc.tool.title} ${desc.tool.description}`.toLowerCase();

    if (priorSet.has(id)) score += 100;
    if (activeAppId && desc.appId === activeAppId) score += 12;
    if (referencedAppIds.has(desc.appId)) score += 10;

    // Domain boosts for built-in & first-party capabilities
    if (desc.appId === 'files.workspace' && mentionsFiles) score += 14;
    if (desc.appId === 'production.management' && mentionsProduction) score += 14;

    if (mentionsReportReview) {
      if (id === 'files.workspace.read_document') score += 35;
      if (id === 'files.workspace.inspect_collaboration') score += 28;
      if (id === 'files.workspace.search') score += 22;
      if (id === 'production.management.milestones_and_handoffs') score += 26;
      if (id === 'production.management.tasks_query') score += 18;
      if (id === 'production.management.projects_query') score += 14;
    }

    if (desc.tool.kind === 'mutation') {
      // Only include heavy mutation schemas when user intent or prior step calls for mutation
      if (id === 'files.workspace.organize') score += mentionsOrganize ? 30 : -15;
      else if (id === 'files.workspace.convert') score += mentionsConvert ? 30 : -15;
      else if (id === 'production.management.draft_task_followup') {
        score += mentionsFollowup ? 30 : -12;
      }
    }

    if (id === 'system.todos.summary' && mentionsPersonalTodos) score += 30;
    if (id === 'system.shell.open_app' && mentionsOpenApp) score += 30;

    // Keyword overlap so any pluggable 3rd-party app (e.g. archive.management.*) routes automatically!
    for (const kw of queryKeywords) {
      if (kw.length >= 2 && haystack.includes(kw)) {
        score += kw.length >= 3 ? 8 : 4;
      }
    }
    if (desc.appName && q.includes(desc.appName)) {
      score += 24;
    }

    return { desc, score };
  });

  const positive = scored
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);

  if (positive.length > 0) {
    return {
      selectedTools: positive.slice(0, maxTools).map((item) => item.desc),
      totalAuthorizedCount: input.authorizedTools.length,
      routeLabel: `scored:${positive.slice(0, 3).map((p) => p.desc.tool.id).join(',')}`,
    };
  }

  // Fallback for generic conversational prompts: prioritize query tools in active context or read-only entry tools
  const fallback = [...scored]
    .sort((a, b) => {
      const aQueryBoost = a.desc.tool.kind === 'query' ? 5 : 0;
      const bQueryBoost = b.desc.tool.kind === 'query' ? 5 : 0;
      return b.score + bQueryBoost - (a.score + aQueryBoost);
    })
    .slice(0, Math.min(maxTools, 8))
    .map((item) => item.desc);

  return {
    selectedTools: fallback,
    totalAuthorizedCount: input.authorizedTools.length,
    routeLabel: 'fallback:general_readonly',
  };
}
