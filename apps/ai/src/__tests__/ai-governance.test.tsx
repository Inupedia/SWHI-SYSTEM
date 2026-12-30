import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ConfirmProvider, SystemUIProvider } from '@swhi/system-ui';
import * as api from '../api';
import { AdminAgentsPanel } from '../features/agents/AdminAgentsPanel';
import { ModelConnectionsPanel } from '../features/models/ModelConnectionsPanel';
import { AppPoliciesPanel } from '../features/policies/AppPoliciesPanel';
import { SkillsPanel } from '../features/skills/SkillsPanel';
import { UsageAuditPanel } from '../features/usage/UsageAuditPanel';

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
  if (typeof Element.prototype.animate !== 'function') {
    Element.prototype.animate = () =>
      ({
        cancel: () => {},
        finish: () => {},
        onfinish: null,
        oncancel: null,
        finished: Promise.resolve(),
      }) as unknown as Animation;
  }
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('@swhi/ai governance & responsive surfaces', () => {
  it('renders UsageAuditPanel with single-row ToneBadges, segmented tabs, and Chinese translations', async () => {
    vi.spyOn(api, 'fetchAdminUsageOverview').mockResolvedValue({
      byApp: [
        {
          callerAppId: 'factory.workspace',
          label: '应用工厂',
          enabled: true,
          taskCount: 12,
          callCount: 48,
          inputTokens: 125_000,
          outputTokens: 35_000,
          totalTokens: 160_000,
          activeLeases: 1,
        },
        {
          callerAppId: 'system.message',
          label: '即时通讯',
          enabled: false,
          taskCount: 0,
          callCount: 0,
          inputTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          activeLeases: 0,
        },
      ],
      recent: [
        {
          id: 'ledger-1',
          callerAppId: 'system.message',
          correlationId: null,
          model: 'deepseek-chat',
          role: 'chat',
          actorUserId: 'u-1',
          actorLogin: 'zhangsan',
          modelCalls: 2,
          inputTokens: 1200,
          outputTokens: 400,
          totalTokens: 1600,
          durationMs: 1450,
          outcome: 'budget_blocked',
          errorCode: null,
          createdAt: '2026-12-28T08:00:00.000Z',
        },
      ],
    });
    vi.spyOn(api, 'fetchAdminAuditEvents').mockResolvedValue([
      {
        id: 'audit-1',
        actorUserId: 'u-admin',
        actorLogin: 'admin',
        action: 'model.settings.saved',
        targetType: 'model_settings',
        targetId: 'factory.workspace',
        outcome: 'success',
        metadata: {},
        createdAt: '2026-12-28T08:05:00.000Z',
      },
    ]);

    render(
      <SystemUIProvider>
        <UsageAuditPanel />
      </SystemUIProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('ai-usage-apps-table')).toBeInTheDocument();
    });

    const enabledBadge = screen.getByText('已启用');
    expect(enabledBadge).toHaveClass('whitespace-nowrap');
    expect(enabledBadge.closest('td')).toHaveClass('whitespace-nowrap');

    // Switch to 调用流水
    fireEvent.click(screen.getByRole('radio', { name: '调用流水' }));
    await waitFor(() => {
      expect(screen.getByTestId('ai-usage-ledger-table')).toBeInTheDocument();
    });
    expect(screen.getByText('预算拦截')).toHaveClass('whitespace-nowrap');
    // Role shows in its column and in the narrow-width meta line of the primary cell.
    expect(screen.getAllByText('标准对话').length).toBeGreaterThan(0);

    // Switch to 治理审计
    fireEvent.click(screen.getByRole('radio', { name: '治理审计' }));
    await waitFor(() => {
      expect(screen.getByTestId('ai-usage-audit-table')).toBeInTheDocument();
    });
    expect(screen.getByText('更新模型连接配置')).toBeInTheDocument();
    expect(screen.getByText('成功')).toBeInTheDocument();
  });

  it('renders AppPoliciesPanel as compact rows and opens quota editor Sheet on demand', async () => {
    vi.spyOn(api, 'fetchAdminAppPolicies').mockResolvedValue([
      {
        appId: 'factory.workspace',
        label: '应用工厂',
        description: '隔离沙箱构建与多轮审查应用',
        enabled: true,
        allowedRoles: ['chat', 'reasoning', 'vision'],
        maxModelCallsPerTask: 150,
        maxTokensPerTask: 4_000_000,
        softTokensPerTask: 2_500_000,
        dailyTokenLimit: 0,
        deadlineMinutes: 30,
        onBudgetExceeded: 'pause_for_approval',
        updatedAt: '2026-12-28T00:00:00.000Z',
      },
    ]);
    const updateSpy = vi.spyOn(api, 'updateAdminAppPolicy').mockImplementation(async (_id, body) => ({
      appId: 'factory.workspace',
      label: '应用工厂',
      description: '隔离沙箱构建与多轮审查应用',
      enabled: body.enabled,
      allowedRoles: ['chat', 'reasoning', 'vision'],
      maxModelCallsPerTask: body.maxModelCallsPerTask,
      maxTokensPerTask: body.maxTokensPerTask,
      softTokensPerTask: body.softTokensPerTask,
      dailyTokenLimit: body.dailyTokenLimit,
      deadlineMinutes: body.deadlineMinutes,
      onBudgetExceeded: body.onBudgetExceeded,
      updatedAt: '2026-12-28T01:00:00.000Z',
    }));

    const onUpdated = vi.fn();
    render(
      <SystemUIProvider>
        <AppPoliciesPanel onUpdated={onUpdated} />
      </SystemUIProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('ai-policy-card-factory.workspace')).toBeInTheDocument();
    });

    // Inputs are hidden from the main overview until drawer opens
    expect(screen.queryByText('单任务调用上限（0 为不限）')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('ai-policy-edit-factory.workspace'));
    await waitFor(() => {
      expect(screen.getByTestId('ai-policy-editor-sheet')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('轻量任务'));
    fireEvent.click(screen.getByTestId('ai-save-policy-sheet-btn'));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(
        'factory.workspace',
        expect.objectContaining({
          maxModelCallsPerTask: 60,
          maxTokensPerTask: 1_500_000,
        })
      );
    });
    expect(onUpdated).toHaveBeenCalled();
  });

  it('renders AdminAgentsPanel compact table and opens AgentEditorSheet with ComboboxChips', async () => {
    vi.spyOn(api, 'fetchAdminAgentsApi').mockResolvedValue([
      {
        id: '10000000-0000-4000-8000-000000000001',
        slug: 'hydro-review-specialist',
        name: '水利校审与提资助手',
        description: '报告校审与版本锁定核查',
        category: 'engineering',
        role: 'reasoning',
        systemPrompt: '请按水工规范逐章核查。',
        allowedAppIds: ['ai.workspace', 'system.message'],
        toolPolicy: 'allowlist',
        allowedToolIds: ['files.workspace.read_document'],
        deliverables: ['章节完整性校审单'],
        starters: [{ title: '核查选中报告', prompt: '读取并核查当前报告' }],
        enabled: true,
        builtIn: true,
        updatedAt: '2026-12-28T00:00:00.000Z',
      },
    ]);
    vi.spyOn(api, 'fetchAdminToolCatalogApi').mockResolvedValue([
      {
        appId: 'files.workspace',
        appName: '文件资源中心',
        tool: {
          id: 'files.workspace.read_document',
          title: '读取工程文档正文',
          description: '读取文档章节内容',
          kind: 'query',
          executionTarget: 'backend',
          resultRenderer: 'markdown',
          inputSchema: { properties: {}, required: [] },
        },
      },
    ]);

    render(
      <SystemUIProvider>
        <ConfirmProvider>
          <AdminAgentsPanel />
        </ConfirmProvider>
      </SystemUIProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('admin-agent-row-hydro-review-specialist')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: '编排' }));
    await waitFor(() => {
      expect(screen.getByTestId('ai-agent-editor-sheet')).toBeInTheDocument();
    });

    expect(screen.getByTestId('agent-caller-apps-selector')).toHaveTextContent('个人工作台');
    expect(screen.getByTestId('agent-tools-selector')).toHaveTextContent(
      '文件资源中心 · 读取工程文档正文'
    );
    expect(screen.getByText('核查选中报告')).toBeInTheDocument();

    // Open "允许调用的应用入口" dropdown inside Sheet and toggle multi-selection
    fireEvent.click(screen.getByTestId('agent-caller-apps-selector'));
    await waitFor(() => {
      expect(
        screen.getByTestId('agent-caller-apps-selector-option-system.spotlight')
      ).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId('agent-caller-apps-selector-option-system.spotlight'));
    expect(screen.getByTestId('agent-caller-apps-selector')).toHaveTextContent('全局搜索');
  });

  it('renders ModelConnectionsPanel with Combobox selectors instead of native datalist', async () => {
    vi.spyOn(api, 'fetchAdminModelSettings').mockResolvedValue({
      settings: {
        provider: 'deepseek',
        baseUrl: 'https://api.deepseek.com',
        model: 'deepseek-chat',
        visualModel: 'qwen3-vl-plus',
        reasoningModel: 'deepseek-reasoner',
        hasApiKey: true,
        visualConnection: {
          provider: 'qwen',
          baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
          hasApiKey: true,
        },
        updatedAt: '2026-12-28T00:00:00.000Z',
      },
      customBaseUrlAllowed: true,
      allowedCustomOrigins: [],
    });

    const { container } = render(
      <SystemUIProvider>
        <ModelConnectionsPanel onSaved={() => {}} />
      </SystemUIProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('ai-save-model-settings')).toBeInTheDocument();
    });

    // Ensure native <datalist> is completely eliminated
    expect(container.querySelector('datalist')).toBeNull();
    expect(screen.getByLabelText('主对话与开发模型 ID')).toHaveValue('deepseek-chat');
  });

  it('renders SkillsPanel with SKILL.md import dialog and read-only built-in clone flow', async () => {
    vi.spyOn(api, 'fetchAiSkillsApi').mockResolvedValue([
      {
        id: '20000000-0000-4000-8000-000000000001',
        slug: 'hydro-technical-review',
        name: '水利技术报告校审规程',
        description: '按 SL319 标准逐章校审水利工程报告',
        scope: 'org',
        ownerUserId: null,
        ownerLogin: null,
        publishStatus: 'published',
        declaredTools: ['files.workspace.read_document'],
        referencePaths: ['sl319-review-checklist.md'],
        currentVersion: 1,
        contentSha256: 'abcdef1234567890',
        enabled: true,
        builtIn: true,
        updatedAt: '2026-12-29T00:00:00.000Z',
      },
    ]);
    vi.spyOn(api, 'fetchMyAuthorizedToolsApi').mockResolvedValue([]);
    vi.spyOn(api, 'fetchAiSkillDetailApi').mockResolvedValue({
      id: '20000000-0000-4000-8000-000000000001',
      slug: 'hydro-technical-review',
      name: '水利技术报告校审规程',
      description: '按 SL319 标准逐章校审水利工程报告',
      scope: 'org',
      ownerUserId: null,
      ownerLogin: null,
      publishStatus: 'published',
      declaredTools: ['files.workspace.read_document'],
      instructionsMarkdown: '# 水利校审步骤\n1. 核对特征水位',
      references: [{ path: 'sl319-review-checklist.md', content: '清单正文' }],
      currentVersion: 1,
      contentSha256: 'abcdef1234567890',
      enabled: true,
      builtIn: true,
      updatedAt: '2026-12-29T00:00:00.000Z',
    });
    vi.spyOn(api, 'fetchAiSkillVersionsApi').mockResolvedValue([
      {
        version: 1,
        contentSha256: 'abcdef1234567890',
        summary: '仓库内置只读预设 v1',
        createdByLogin: 'system',
        createdAt: '2026-12-29T00:00:00.000Z',
      },
    ]);
    const importSpy = vi.spyOn(api, 'importMyPersonalSkillMarkdownApi').mockResolvedValue({
      id: '20000000-0000-4000-8000-000000000002',
      slug: 'my-seepage-check',
      name: '个人渗流复核',
      description: '渗流坡降复核规程',
      scope: 'personal',
      ownerUserId: 'u-alice',
      ownerLogin: 'alice',
      publishStatus: 'draft',
      declaredTools: [],
      instructionsMarkdown: '# 渗流复核',
      references: [],
      currentVersion: 1,
      contentSha256: '1234567890abcdef',
      enabled: true,
      builtIn: false,
      updatedAt: '2026-12-29T01:00:00.000Z',
    });

    render(
      <SystemUIProvider>
        <ConfirmProvider>
          <SkillsPanel mode="personal" currentUserId="u-alice" />
        </ConfirmProvider>
      </SystemUIProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('skill-row-hydro-technical-review')).toBeInTheDocument();
    });

    // Built-in skill opens read-only and supports one-click cloning into an editable personal copy
    fireEvent.click(screen.getByRole('button', { name: /查看 \/ 复制/ }));
    await waitFor(() => {
      expect(screen.getByTestId('ai-skill-editor-sheet')).toBeInTheDocument();
      expect(screen.getByTestId('ai-clone-skill-btn')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId('ai-clone-skill-btn'));
    expect(screen.getByDisplayValue('hydro-technical-review-my')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '取消' }));

    // Import native SKILL.md dialog
    fireEvent.click(screen.getByTestId('ai-open-import-skill-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('ai-skill-import-dialog')).toBeInTheDocument();
    });
    fireEvent.change(screen.getByTestId('ai-skill-import-textarea'), {
      target: {
        value: '---\nname: "my-seepage-check"\ndescription: "渗流坡降复核规程"\n---\n# 渗流复核',
      },
    });
    fireEvent.click(screen.getByTestId('ai-skill-import-confirm-btn'));
    await waitFor(() => {
      expect(importSpy).toHaveBeenCalled();
    });
  });

  it('displays blocked Skill tools inside AgentPermissionPreviewCard when Skill declares tools outside Agent ceiling', async () => {
    vi.spyOn(api, 'fetchAdminAgentsApi').mockResolvedValue([
      {
        id: '10000000-0000-4000-8000-000000000002',
        slug: 'readonly-auditor',
        name: '只读档案校审员',
        description: '仅允许读取报告，禁止归档写入',
        category: 'engineering',
        role: 'chat',
        scope: 'org',
        publishStatus: 'published',
        systemPrompt: '只读核查报告',
        allowedAppIds: ['ai.workspace', 'system.message'],
        toolPolicy: 'allowlist',
        allowedToolIds: ['files.workspace.read_document'],
        skillSlugs: ['workspace-archive-planner'],
        deliverables: [],
        starters: [],
        enabled: true,
        builtIn: false,
        updatedAt: '2026-12-29T00:00:00.000Z',
      },
    ]);
    vi.spyOn(api, 'fetchAdminToolCatalogApi').mockResolvedValue([
      {
        appId: 'files.workspace',
        appName: '文件资源中心',
        tool: {
          id: 'files.workspace.read_document',
          title: '读取工程文档正文',
          description: '读取文档章节内容',
          kind: 'query',
          executionTarget: 'backend',
          resultRenderer: 'markdown',
          inputSchema: { properties: {}, required: [] },
        },
      },
      {
        appId: 'files.workspace',
        appName: '文件资源中心',
        tool: {
          id: 'files.workspace.organize',
          title: '目录归档整理方案',
          description: '生成目录归档确认单',
          kind: 'mutation',
          executionTarget: 'backend',
          resultRenderer: 'mutation-plan',
          inputSchema: { properties: {}, required: [] },
        },
      },
    ]);
    vi.spyOn(api, 'fetchAiSkillsApi').mockResolvedValue([]);
    vi.spyOn(api, 'fetchAiAgentVersionsApi').mockResolvedValue([]);
    vi.spyOn(api, 'previewAgentEffectivePermissionsApi').mockResolvedValue({
      effectiveAppIds: ['ai.workspace', 'system.message'],
      disabledRequestedAppIds: [],
      authorizationCeilingToolIds: ['files.workspace.read_document'],
      baseActiveToolIds: ['files.workspace.read_document'],
      skillActivatedToolIds: [],
      blockedSkillTools: [
        {
          toolId: 'files.workspace.organize',
          declaredBySkills: ['workspace-archive-planner'],
          reason: '未列入该智能体的工具白名单（Skill 不能突破智能体授权上限）',
        },
      ],
      personalSkillSlugs: [],
      groupChatEligible: true,
      groupChatIneligibleReason: null,
    });

    render(
      <SystemUIProvider>
        <ConfirmProvider>
          <AdminAgentsPanel />
        </ConfirmProvider>
      </SystemUIProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('admin-agent-row-readonly-auditor')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: '编排' }));

    await waitFor(() => {
      expect(screen.getByTestId('agent-permission-preview-card')).toBeInTheDocument();
      expect(screen.getByTestId('agent-blocked-skill-tools')).toBeInTheDocument();
    });
    expect(screen.getByTestId('agent-blocked-skill-tools')).toHaveTextContent(
      '文件资源中心 · 目录归档整理方案'
    );
    expect(screen.getByTestId('agent-blocked-skill-tools')).toHaveTextContent(
      'Skill 不能突破智能体授权上限'
    );
  });
});
