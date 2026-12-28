import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { AiAgentSummary } from '@swhi/system-contracts';
import { SystemUIProvider } from '@swhi/system-ui';
import { App } from '../App';
import { AgentDirectoryPanel } from '../features/agents/AgentDirectoryPanel';
import { extractDraftPromptFromRoute, parseRouteToAiView } from '../useAiSession';

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
});

const SAMPLE_AGENT: AiAgentSummary = {
  id: '10000000-0000-4000-8000-000000000001',
  slug: 'hydro-review-specialist',
  name: '水利校审与提资助手',
  description: '面向水工、施工、水文与机电专业的报告正文校审与版本锁定核查专员',
  category: 'engineering',
  role: 'reasoning',
  allowedAppIds: ['ai.workspace', 'system.message'],
  toolPolicy: 'allowlist',
  allowedToolIds: ['files.workspace.read_document', 'files.workspace.inspect_collaboration'],
  deliverables: ['技术报告章节完整性校审意见单', '提资版本锁定与下游依赖核查清单'],
  starters: [
    {
      title: '校审当前选中的技术报告正文',
      prompt: '读取当前选中的技术报告文档并按校审规范逐条核查',
    },
  ],
  enabled: true,
  builtIn: true,
  updatedAt: '2026-12-28T00:00:00.000Z',
};

afterEach(() => {
  cleanup();
});

describe('@swhi/ai standalone app', () => {
  it('shows desktop host gate screen when opened outside InupediaOS iframe', () => {
    render(
      <SystemUIProvider>
        <App />
      </SystemUIProvider>
    );
    expect(screen.getByText('请从 InupediaOS 桌面启动')).toBeInTheDocument();
  });

  it('renders task-oriented deliverables & starters for regular employees while hiding model/app governance jargon', () => {
    const onWorkbench = vi.fn();
    render(
      <SystemUIProvider>
        <AgentDirectoryPanel
          availability={{
            configured: true,
            appEnabled: true,
            supportsVision: true,
            supportsReasoning: true,
            provider: 'deepseek',
            providerLabel: 'DeepSeek',
            defaultModel: 'deepseek-chat',
            enabledAppIds: ['factory.workspace'],
          }}
          agents={[SAMPLE_AGENT]}
          isAdmin={false}
          canOpenApps={true}
          onChatInMessage={() => {}}
          onTryInPlayground={onWorkbench}
          onOpenModelSettings={() => {}}
          onOpenPolicies={() => {}}
        />
      </SystemUIProvider>
    );

    expect(screen.queryByText(/模型服务已就绪/)).not.toBeInTheDocument();
    expect(screen.queryByText('deepseek-chat')).not.toBeInTheDocument();
    expect(screen.queryByText(/factory\.workspace/)).not.toBeInTheDocument();
    expect(screen.getByText('技术报告章节完整性校审意见单')).toBeInTheDocument();

    screen.getByText('校审当前选中的技术报告正文').click();
    expect(onWorkbench).toHaveBeenCalledWith(
      'hydro-review-specialist',
      '读取当前选中的技术报告文档并按校审规范逐条核查'
    );
  });

  it('renders admin readiness summary and IM handoff button when isAdmin is true', () => {
    const onChat = vi.fn();
    render(
      <SystemUIProvider>
        <AgentDirectoryPanel
          availability={{
            configured: true,
            appEnabled: true,
            supportsVision: true,
            supportsReasoning: true,
            provider: 'deepseek',
            providerLabel: 'DeepSeek',
            defaultModel: 'deepseek-chat',
            enabledAppIds: ['factory.workspace'],
          }}
          agents={[SAMPLE_AGENT]}
          isAdmin={true}
          canOpenApps={true}
          onChatInMessage={onChat}
          onTryInPlayground={() => {}}
          onOpenModelSettings={() => {}}
          onOpenPolicies={() => {}}
        />
      </SystemUIProvider>
    );

    expect(screen.getByText(/模型服务已就绪/)).toBeInTheDocument();
    expect(screen.getByText('水利校审与提资助手')).toBeInTheDocument();
    screen.getByText('在即时通讯中对话').click();
    expect(onChat).toHaveBeenCalledWith('hydro-review-specialist');
  });

  it('defaults to Personal Workbench and guards admin routes for non-admin users in parseRouteToAiView', () => {
    expect(parseRouteToAiView('/', false)).toBe('playground');
    expect(parseRouteToAiView('/workbench', false)).toBe('playground');
    expect(parseRouteToAiView('/agents', false)).toBe('agents');
    expect(parseRouteToAiView('/admin/agents', true)).toBe('admin-agents');
    expect(parseRouteToAiView('/admin/models', true)).toBe('models');
    expect(parseRouteToAiView('/admin/policies', true)).toBe('policies');
    expect(parseRouteToAiView('/admin/models', false)).toBe('playground');
    expect(parseRouteToAiView('/admin/agents', false)).toBe('playground');
  });

  it('parses cold-start Spotlight workbench draft handoff parameters and disables workbench button when agent allowedAppIds excludes ai.workspace', () => {
    const draftPayload = '请继续校审第二个文件\n\n[Spotlight 已定位对象引用]\n#2 [file] nodeId=abc';
    const parsed = extractDraftPromptFromRoute(
      `/workbench?draft=${encodeURIComponent(draftPayload)}`
    );
    expect(parsed).toBe(draftPayload);

    render(
      <SystemUIProvider>
        <AgentDirectoryPanel
          availability={{
            configured: true,
            appEnabled: true,
            supportsVision: false,
            supportsReasoning: true,
            provider: 'deepseek',
            providerLabel: 'DeepSeek',
            defaultModel: 'deepseek-chat',
            enabledAppIds: ['factory.workspace'],
          }}
          agents={[
            {
              ...SAMPLE_AGENT,
              slug: 'im-only-specialist',
              name: '群聊专属助理',
              allowedAppIds: ['system.message'],
            },
          ]}
          isAdmin={false}
          canOpenApps={true}
          onChatInMessage={() => {}}
          onTryInPlayground={() => {}}
          onOpenModelSettings={() => {}}
          onOpenPolicies={() => {}}
        />
      </SystemUIProvider>
    );
    const disabledBtn = screen.getByRole('button', { name: '在工作台使用' });
    expect(disabledBtn).toBeDisabled();
  });
});
