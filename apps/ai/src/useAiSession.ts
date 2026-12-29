import { useCallback, useEffect, useRef, useState } from 'react';
import type { SdkActiveBusinessContext } from '@swhi/system-contracts';
import {
  createWorkspaceClient,
  type SdkUserSummary,
  type SpotlightCommandItemInput,
  type WorkspaceClient,
} from '@swhi/system-sdk';
import { BusinessSessionHttpError } from '@swhi/system-sdk/http';
import { bindWorkspaceTheme, shadcnAdapter } from '@swhi/system-theme-adapters';
import {
  aiHttpClient,
  describeAiError,
  exchangeAiTicket,
  fetchAiSession,
  logoutAiSession,
  type AiAuthenticatedSession,
} from './api';

export type AiView =
  | 'playground'
  | 'agents'
  | 'my-skills'
  | 'admin-agents'
  | 'admin-skills'
  | 'models'
  | 'policies'
  | 'usage';

export const AI_VIEW_META: Record<
  AiView,
  { title: string; description: string; adminOnly?: boolean }
> = {
  playground: {
    title: '个人工作台',
    description: '结合当前业务窗口上下文与专业工具链独立完成查询、校审与方案起草',
  },
  agents: {
    title: '智能体目录',
    description: '按专业任务与交付物选择智能体，支持复制为个人智能体或在工作台与即时通讯使用',
  },
  'my-skills': {
    title: '我的 Skills',
    description: '编写、导入与回滚可复用的 SKILL.md 专业操作规程，支持申请升级为组织标准技能',
  },
  'admin-agents': {
    title: '智能体编排管理',
    description: '配置企业智能体的挂载技能、工具授权上限、生效权限预览、协作委派与发布审批',
    adminOnly: true,
  },
  'admin-skills': {
    title: 'Skills 管理',
    description: '治理组织级标准 SKILL.md 操作规程、参考资料、不可变版本回滚与个人技能升级审批',
    adminOnly: true,
  },
  models: {
    title: '模型连接',
    description: '统一托管全平台模型供应商密钥、连通性探测与多模态视觉路由',
    adminOnly: true,
  },
  policies: {
    title: '应用准入与配额',
    description: '按消费方应用精细控制 AI 启用开关、单任务调用与 Token 预算上限',
    adminOnly: true,
  },
  usage: {
    title: '用量与审计',
    description: '全平台各应用任务轮次、真实模型请求计量、活跃租约与脱敏安全审计日志',
    adminOnly: true,
  },
};

const SPOTLIGHT_COMMANDS: SpotlightCommandItemInput[] = [
  {
    id: 'ai.quick-playground',
    title: '在 AI 个人工作台发起任务',
    subtitle: '创建私密 AI 工作台任务草稿（自动关联最近活跃业务上下文）',
    description: '打开 AI 中心个人工作台并预填用户任务指令供确认执行',
    group: 'AI 中心',
    keywords: ['工作台', '沙盒', '任务', 'workbench', 'playground', 'ai'],
    mode: 'draft',
    route: '/workbench',
    input: {
      placeholder: '输入要在个人工作台执行的任务…',
      submitLabel: '预填任务',
      maxLength: 2000,
      required: true,
    },
    paramsSchema: {
      prompt: {
        type: 'string',
        description: '需要预填到个人工作台输入框的任务正文',
        required: true,
      },
      taskId: {
        type: 'string',
        description: '可选跨端持久化任务上下文 ID（UUID）',
      },
    },
  },
  {
    id: 'ai.agents',
    title: '浏览专业智能体目录',
    subtitle: '按工作成果查看企业专业智能体并在工作台或即时通讯使用',
    group: 'AI 中心',
    keywords: ['智能体', 'agent', '助手', '目录', '校审'],
    mode: 'navigate',
    route: '/agents',
  },
  {
    id: 'ai.admin-agents',
    title: 'AI 智能体编排管理',
    subtitle: '管理专业智能体系统提示词、工具隔离策略与交付标准',
    group: 'AI 中心',
    keywords: ['智能体管理', '工具白名单', '编排', 'prompt'],
    mode: 'navigate',
    route: '/admin/agents',
  },
  {
    id: 'ai.admin-models',
    title: 'AI 模型连接设置',
    subtitle: '配置全局模型供应商、API Key 与多模态视觉路由',
    group: 'AI 中心',
    keywords: ['模型', 'API Key', 'deepseek', 'qwen', '配置'],
    mode: 'navigate',
    route: '/admin/models',
  },
  {
    id: 'ai.admin-policies',
    title: '应用 AI 准入与配额管理',
    subtitle: '管理各应用 AI 启用开关与单任务 Token 预算上限',
    group: 'AI 中心',
    keywords: ['配额', '预算', '准入', '开关', 'token'],
    mode: 'navigate',
    route: '/admin/policies',
  },
];

export function parseRouteToAiView(rawRoute: string, isAdmin: boolean): AiView {
  const withoutHash = rawRoute.replace(/^#/, '');
  const pathOnly = (withoutHash.split('?')[0] ?? '').replace(/^\/+/, '').toLowerCase();
  if (pathOnly.startsWith('agents')) return 'agents';
  if (pathOnly.startsWith('skills') || pathOnly.startsWith('my-skills')) return 'my-skills';
  if (pathOnly.startsWith('workbench') || pathOnly.startsWith('playground')) return 'playground';
  if (pathOnly.startsWith('admin/agents') && isAdmin) return 'admin-agents';
  if (pathOnly.startsWith('admin/skills') && isAdmin) return 'admin-skills';
  if (pathOnly.startsWith('admin/models') && isAdmin) return 'models';
  if (pathOnly.startsWith('admin/policies') && isAdmin) return 'policies';
  if (pathOnly.startsWith('admin/usage') && isAdmin) return 'usage';
  return 'playground';
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function extractDraftPromptFromRoute(rawRoute: string): string | null {
  const qIndex = rawRoute.indexOf('?');
  if (qIndex === -1) return null;
  try {
    const params = new URLSearchParams(rawRoute.slice(qIndex + 1));
    const draft = params.get('draft')?.trim();
    return draft && draft.length > 0 ? draft.slice(0, 4000) : null;
  } catch {
    return null;
  }
}

export function extractTaskIdFromRoute(rawRoute: string): string | null {
  const qIndex = rawRoute.indexOf('?');
  if (qIndex === -1) return null;
  try {
    const params = new URLSearchParams(rawRoute.slice(qIndex + 1));
    const taskId = params.get('taskId')?.trim();
    return taskId && UUID_RE.test(taskId) ? taskId : null;
  } catch {
    return null;
  }
}

export type AiAuthStatus = 'connecting' | 'authenticated' | 'locked' | 'error' | 'not-embedded';

export interface AiSessionState {
  status: AiAuthStatus;
  message: string;
  session: AiAuthenticatedSession | null;
  hostUser: SdkUserSummary | null;
  sdkCapabilities: string[];
  client: WorkspaceClient | null;
  activeBusinessContext: SdkActiveBusinessContext | null;
  retry: () => void;
}

export function useAiSession(params: {
  onNavigate: (view: AiView) => void;
  onDraftPrompt: (prompt: string) => void;
  onHandoffTaskId?: (taskId: string) => void;
}): AiSessionState {
  const [status, setStatus] = useState<AiAuthStatus>('connecting');
  const [message, setMessage] = useState('正在连接 InupediaOS 宿主并建立 AI 中心会话…');
  const [session, setSession] = useState<AiAuthenticatedSession | null>(null);
  const [hostUser, setHostUser] = useState<SdkUserSummary | null>(null);
  const [sdkCapabilities, setSdkCapabilities] = useState<string[]>([]);
  const [client, setClient] = useState<WorkspaceClient | null>(null);
  const [activeBusinessContext, setActiveBusinessContext] =
    useState<SdkActiveBusinessContext | null>(null);
  const [attempt, setAttempt] = useState(0);

  const callbacksRef = useRef(params);
  callbacksRef.current = params;

  const retry = useCallback(() => {
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    const inIframe =
      typeof window !== 'undefined' && Boolean(window.parent) && window.parent !== window;
    if (!inIframe) {
      setStatus('not-embedded');
      setMessage('AI 中心必须从 InupediaOS 桌面启动，以完成统一身份认证与权限隔离。');
      return;
    }

    let disposed = false;
    let workspace: WorkspaceClient | null = null;
    let unbindTheme: (() => void) | null = null;
    let unsubRoute: (() => void) | null = null;
    let unsubUser: (() => void) | null = null;
    let unsubSpotlight: (() => void) | null = null;
    let unsubBusinessContext: (() => void) | null = null;
    const abort = new AbortController();

    setStatus('connecting');
    setMessage('正在连接 InupediaOS 宿主并建立 AI 中心会话…');
    setSession(null);
    setClient(null);
    setActiveBusinessContext(null);
    aiHttpClient.setCsrfToken(null);

    const establishSession = async (
      activeClient: WorkspaceClient,
      resolvedUser: SdkUserSummary | null
    ): Promise<AiAuthenticatedSession> => {
      const existing = await fetchAiSession(abort.signal);
      if (existing) {
        const matches =
          !resolvedUser ||
          (existing.user.id === resolvedUser.id && existing.user.login === resolvedUser.login);
        if (matches) return existing;
        await logoutAiSession();
      }
      const ticket = await activeClient.session.getLaunchTicket();
      return exchangeAiTicket(ticket.ticket, abort.signal);
    };

    const boot = async () => {
      try {
        workspace = await createWorkspaceClient({ timeoutMs: 10_000, signal: abort.signal });
        if (disposed) {
          workspace.dispose();
          return;
        }
        setClient(workspace);

        let spotlightHandledNavigation = false;
        let isAdminRef = false;
        let pendingAdminRoute: string | null = null;

        unsubRoute = workspace.navigation.onOpenRoute((route) => {
          if (route) {
            spotlightHandledNavigation = true;
            const taskIdFromRoute = extractTaskIdFromRoute(route);
            if (taskIdFromRoute) {
              callbacksRef.current.onHandoffTaskId?.(taskIdFromRoute);
            }
            const draftFromRoute = extractDraftPromptFromRoute(route);
            if (draftFromRoute) {
              callbacksRef.current.onDraftPrompt(draftFromRoute);
            }
            if (!isAdminRef && route.replace(/^#/, '').replace(/^\/+/, '').startsWith('admin/')) {
              pendingAdminRoute = route;
            }
            callbacksRef.current.onNavigate(parseRouteToAiView(route, isAdminRef));
          }
        });

        unsubSpotlight = workspace.spotlight.onExecuteCommand((invocation) => {
          if (invocation.commandId === 'ai.quick-playground') {
            spotlightHandledNavigation = true;
            const taskIdParam =
              typeof invocation.params?.taskId === 'string' &&
              UUID_RE.test(invocation.params.taskId.trim())
                ? invocation.params.taskId.trim()
                : null;
            if (taskIdParam) {
              callbacksRef.current.onHandoffTaskId?.(taskIdParam);
            }
            const promptParam =
              typeof invocation.params?.prompt === 'string'
                ? invocation.params.prompt
                : invocation.input?.text ?? '';
            if (promptParam) {
              callbacksRef.current.onDraftPrompt(promptParam);
            }
            callbacksRef.current.onNavigate('playground');
            return {
              status: invocation.mode === 'draft' ? 'draft_ready' : 'accepted',
              route: '/workbench',
              message: '已在 AI 个人工作台预填任务草稿',
            };
          }
          if (invocation.route) {
            spotlightHandledNavigation = true;
            if (
              !isAdminRef &&
              invocation.route.replace(/^#/, '').replace(/^\/+/, '').startsWith('admin/')
            ) {
              pendingAdminRoute = invocation.route;
            }
            callbacksRef.current.onNavigate(parseRouteToAiView(invocation.route, isAdminRef));
            return {
              status: 'accepted',
              route: invocation.route,
            };
          }
          return {
            status: 'rejected',
            code: 'COMMAND_REVOKED',
            message: '未识别的 AI 中心命令',
          };
        });

        const bootInfo = await workspace.app.getBootInfo();
        if (disposed) return;
        setSdkCapabilities(bootInfo.capabilities);

        if (bootInfo.capabilities.includes('context:read')) {
          void workspace.context
            .getActiveBusiness()
            .then((ctx) => {
              if (!disposed) setActiveBusinessContext(ctx);
            })
            .catch(() => {});
          unsubBusinessContext = workspace.context.subscribeActiveBusiness((ctx) => {
            if (!disposed) setActiveBusinessContext(ctx);
          });
        }

        let resolvedHostUser: SdkUserSummary | null = null;
        if (bootInfo.capabilities.includes('session:summary')) {
          resolvedHostUser = await workspace.session.getUserSummary().catch(() => null);
          if (disposed) return;
          setHostUser(resolvedHostUser);
          unsubUser =
            workspace.session.onUserUpdated?.((u) => {
              if (!disposed) setHostUser(u);
            }) ?? null;
        }

        unbindTheme = bindWorkspaceTheme(workspace, { adapter: shadcnAdapter() });

        const established = await establishSession(workspace, resolvedHostUser);
        if (disposed) return;
        isAdminRef = established.isAdmin;
        setSession(established);
        setStatus('authenticated');
        setMessage('');

        const visibleCommands = established.isAdmin
          ? SPOTLIGHT_COMMANDS
          : SPOTLIGHT_COMMANDS.filter((cmd) => !cmd.id.startsWith('ai.admin-'));
        void workspace.spotlight.setCommands(visibleCommands).catch(() => {});

        if (pendingAdminRoute && established.isAdmin) {
          callbacksRef.current.onNavigate(parseRouteToAiView(pendingAdminRoute, true));
        } else if (!spotlightHandledNavigation && bootInfo.initialRoute) {
          const coldTaskId = extractTaskIdFromRoute(bootInfo.initialRoute);
          if (coldTaskId) {
            callbacksRef.current.onHandoffTaskId?.(coldTaskId);
          }
          const coldDraft = extractDraftPromptFromRoute(bootInfo.initialRoute);
          if (coldDraft) {
            callbacksRef.current.onDraftPrompt(coldDraft);
          }
          if (bootInfo.initialRoute !== '/') {
            callbacksRef.current.onNavigate(
              parseRouteToAiView(bootInfo.initialRoute, established.isAdmin)
            );
          }
        }
      } catch (err) {
        if (disposed || (err instanceof DOMException && err.name === 'AbortError')) return;
        if (err instanceof BusinessSessionHttpError && err.status === 423) {
          setStatus('locked');
          setMessage('InupediaOS 桌面已锁屏，请解锁后重试。');
          return;
        }
        setStatus('error');
        setMessage(describeAiError(err));
      }
    };

    void boot();

    return () => {
      disposed = true;
      abort.abort();
      unbindTheme?.();
      unsubRoute?.();
      unsubUser?.();
      unsubSpotlight?.();
      unsubBusinessContext?.();
      workspace?.dispose();
    };
  }, [attempt]);

  return {
    status,
    message,
    session,
    hostUser,
    sdkCapabilities,
    client,
    activeBusinessContext,
    retry,
  };
}
