import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { AiAgentSummary, AppAiToolDescriptor } from '@swhi/system-contracts';
import { AiActiveContextPill, SystemUIProvider, ToneBadge } from '@swhi/system-ui';
import { App } from '../App';
import { AgentDirectoryPanel } from '../features/agents/AgentDirectoryPanel';
import {
  CallerAppsMultiSelect,
  CatalogToolsMultiSelect,
} from '../features/agents/AgentMultiSelectors';
import {
  buildPromptWithFileRefs,
  formatAuditActionLabel,
  formatCallerAppLabel,
  splitUserPromptAttachments,
} from '../features/shared/ai-labels';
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

const SAMPLE_TOOLS: AppAiToolDescriptor[] = [
  {
    appId: 'files.workspace',
    appName: '文件资源中心',
    tool: {
      id: 'files.workspace.read_document',
      title: '读取工程文档正文',
      description: '读取选定版本的报告章节与表格内容',
      kind: 'query',
      executionTarget: 'backend',
      resultRenderer: 'markdown',
      inputSchema: { properties: {}, required: [] },
    },
  },
  {
    appId: 'production.management',
    appName: '生产项目管理',
    tool: {
      id: 'production.management.project_progress',
      title: '统计项目真实完成率',
      description: '统计有效专业任务的进度与滞后节点',
      kind: 'query',
      executionTarget: 'backend',
      resultRenderer: 'markdown',
      inputSchema: { properties: {}, required: [] },
    },
  },
];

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

  it('renders clean task-oriented directory with category filtering and hides developer governance jargon', () => {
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

    expect(screen.queryByText('deepseek-chat')).not.toBeInTheDocument();
    expect(screen.queryByText(/factory\.workspace/)).not.toBeInTheDocument();
    expect(screen.queryByText('@hydro-review-specialist')).not.toBeInTheDocument();
    expect(screen.getByText('技术报告章节完整性校审意见单')).toBeInTheDocument();

    // When system.message is not enabled in platform policies, regular user gets disabled IM button
    expect(screen.getByRole('button', { name: '即时通讯' })).toBeDisabled();

    fireEvent.click(screen.getByText('校审当前选中的技术报告正文'));
    expect(onWorkbench).toHaveBeenCalledWith(
      'hydro-review-specialist',
      '读取当前选中的技术报告文档并按校审规范逐条核查'
    );
  });

  it('guides admin to enable IM policy when disabled and launches IM chat when enabled', () => {
    const onChat = vi.fn();
    const onOpenPolicies = vi.fn();
    const { rerender } = render(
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
          onOpenPolicies={onOpenPolicies}
        />
      </SystemUIProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: '开启准入' }));
    expect(onOpenPolicies).toHaveBeenCalledTimes(1);

    rerender(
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
            enabledAppIds: ['factory.workspace', 'system.message'],
          }}
          agents={[SAMPLE_AGENT]}
          isAdmin={true}
          canOpenApps={true}
          onChatInMessage={onChat}
          onTryInPlayground={() => {}}
          onOpenModelSettings={() => {}}
          onOpenPolicies={onOpenPolicies}
        />
      </SystemUIProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: '即时通讯' }));
    expect(onChat).toHaveBeenCalledWith('hydro-review-specialist');
  });

  it('renders ComboboxChips multi-selectors for caller apps and platform tools without raw field jargon', () => {
    render(
      <SystemUIProvider>
        <div>
          <CallerAppsMultiSelect
            value={['ai.workspace', 'system.message']}
            onChange={() => {}}
          />
          <CatalogToolsMultiSelect
            catalogTools={SAMPLE_TOOLS}
            value={['files.workspace.read_document']}
            onChange={() => {}}
          />
        </div>
      </SystemUIProvider>
    );

    expect(screen.getByTestId('agent-caller-apps-selector')).toHaveTextContent('个人工作台');
    expect(screen.getByTestId('agent-caller-apps-selector')).toHaveTextContent('即时通讯');
    expect(screen.getByTestId('agent-tools-selector')).toHaveTextContent(
      '文件资源中心 · 读取工程文档正文'
    );
    expect(screen.queryByText(/allowedAppIds/)).not.toBeInTheDocument();
  });

  it('supports detaching, reattaching, and jumping back to source app on AiActiveContextPill & locks ToneBadge to single line', () => {
    const onDismiss = vi.fn();
    const onReattach = vi.fn();
    const onOpenSource = vi.fn();
    const sampleCtx = {
      appId: 'files.workspace' as const,
      appName: '文件资源中心',
      windowId: 'win-files',
      publishedAt: 1735344000000,
      context: {
        type: 'folder',
        id: 'folder-1',
        label: '初设校审报告目录',
        selectionIds: ['11111111-1111-4111-8111-111111111111'],
      },
    };

    const { rerender } = render(
      <SystemUIProvider>
        <div>
          <ToneBadge data-testid="sample-badge" tone="success">
            已启用
          </ToneBadge>
          <AiActiveContextPill
            context={sampleCtx}
            attached={true}
            onDismiss={onDismiss}
            onReattach={onReattach}
            onOpenSource={onOpenSource}
          />
        </div>
      </SystemUIProvider>
    );

    expect(screen.getByTestId('sample-badge')).toHaveClass('whitespace-nowrap', 'shrink-0');
    fireEvent.click(screen.getByTestId('ai-active-context-pill-open'));
    expect(onOpenSource).toHaveBeenCalledWith(sampleCtx);

    fireEvent.click(screen.getByTestId('ai-active-context-pill-dismiss'));
    expect(onDismiss).toHaveBeenCalledTimes(1);

    rerender(
      <SystemUIProvider>
        <AiActiveContextPill
          context={sampleCtx}
          attached={false}
          onDismiss={onDismiss}
          onReattach={onReattach}
          onOpenSource={onOpenSource}
        />
      </SystemUIProvider>
    );

    fireEvent.click(screen.getByTestId('ai-active-context-pill-reattach'));
    expect(onReattach).toHaveBeenCalledTimes(1);
  });

  it('round-trips files.pick attachment references and translates audit/caller identifiers into Chinese', () => {
    const composed = buildPromptWithFileRefs('请核查这份报告章节', [
      {
        key: '20000000-0000-4000-8000-000000000001:30000000-0000-4000-8000-000000000009',
        label: '文件 20000000 · 锁定版本',
        ref: {
          v: 1,
          resourceId: '20000000-0000-4000-8000-000000000001',
          revision: {
            mode: 'pinned',
            versionId: '30000000-0000-4000-8000-000000000009',
          },
        },
      },
    ]);

    const parsed = splitUserPromptAttachments(composed);
    expect(parsed.cleanText).toBe('请核查这份报告章节');
    expect(parsed.attachments).toEqual([
      {
        resourceId: '20000000-0000-4000-8000-000000000001',
        versionId: '30000000-0000-4000-8000-000000000009',
      },
    ]);

    expect(formatCallerAppLabel('system.message')).toBe('即时通讯');
    expect(formatAuditActionLabel('model.settings.saved')).toBe('更新模型连接配置');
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
