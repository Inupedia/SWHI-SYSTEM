import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { SystemUIProvider } from '@swhi/system-ui';
import { App } from '../App';
import { AgentDirectoryPanel } from '../features/agents/AgentDirectoryPanel';
import { parseRouteToAiView } from '../useAiSession';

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

describe('@swhi/ai standalone app', () => {
  it('shows desktop host gate screen when opened outside InupediaOS iframe', () => {
    render(
      <SystemUIProvider>
        <App />
      </SystemUIProvider>
    );
    expect(screen.getByText('请从 InupediaOS 桌面启动')).toBeInTheDocument();
  });

  it('renders AgentDirectoryPanel with factory-only default readiness summary and IM handoff button', () => {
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
          agents={[
            {
              id: '10000000-0000-4000-8000-000000000001',
              slug: 'swhi-assistant',
              name: 'SWHI 智能助手',
              description: '工程协同助手',
              category: 'general',
              role: 'chat',
              allowedAppIds: ['system.message'],
              enabled: true,
              builtIn: true,
              updatedAt: '2026-12-25T00:00:00.000Z',
            },
          ]}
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
    expect(screen.getByText('SWHI 智能助手')).toBeInTheDocument();
    screen.getByText('在即时通讯中对话').click();
    expect(onChat).toHaveBeenCalledWith('swhi-assistant');
  });

  it('guards admin routes for non-admin users in parseRouteToAiView', () => {
    expect(parseRouteToAiView('/admin/models', true)).toBe('models');
    expect(parseRouteToAiView('/admin/policies', true)).toBe('policies');
    expect(parseRouteToAiView('/admin/models', false)).toBe('agents');
    expect(parseRouteToAiView('/playground', false)).toBe('playground');
  });
});
