// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createWorkspaceClientFromTransport, type RpcTransport } from '@swhi/system-sdk';
import type { AiAgentSummary, MessageSegment } from '@swhi/system-contracts';

const fetchMocks = vi.hoisted(() => ({
  fetchMessageAgents: vi.fn<() => Promise<AiAgentSummary[]>>(),
}));

vi.mock('../agent-actions-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../agent-actions-client')>();
  return {
    ...actual,
    fetchMessageAgents: fetchMocks.fetchMessageAgents,
  };
});

import { setActiveMessageWorkspaceSdk } from '../agent-actions-client';
import {
  DraftDisabledAgentsNotice,
  resetMessageAgentCatalogStateForTest,
  useAvailableMessageAgents,
} from '../agent-catalog';
import { filterMentionCandidates } from '../rich-editor-dom';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function makeAgent(slug: string, name: string): AiAgentSummary {
  return {
    id: '10000000-0000-4000-8000-000000000001',
    slug,
    name,
    description: '测试智能体',
    category: 'engineering',
    role: 'reasoning',
    allowedAppIds: ['system.message'],
    toolPolicy: 'all_authorized',
    allowedToolIds: [],
    deliverables: [],
    starters: [],
    enabled: true,
    builtIn: true,
    updatedAt: '2026-12-28T00:00:00.000Z',
  };
}

function createFakeHostTransport() {
  const listeners = new Map<string, Set<(payload: unknown) => void>>();
  const transport: RpcTransport = {
    async request() {
      return { ok: true } as never;
    },
    onEvent(event, cb) {
      let set = listeners.get(event);
      if (!set) {
        set = new Set();
        listeners.set(event, set);
      }
      set.add(cb);
      return () => set?.delete(cb);
    },
    isConnected: () => true,
    dispose: () => listeners.clear(),
  };
  return {
    transport,
    emit(event: string, payload: unknown) {
      for (const cb of listeners.get(event) ?? []) cb(payload);
    },
  };
}

function Probe({ draftSegments }: { draftSegments: MessageSegment[] }) {
  const { agents } = useAvailableMessageAgents(true);
  const mentionCandidates = filterMentionCandidates([], 'user-1', false, '', agents);
  return (
    <div>
      <div data-testid="at-candidates">
        {mentionCandidates
          .map((c) => (c.kind === 'agent' ? c.agent.name : c.member.displayName))
          .join(',') || 'NONE'}
      </div>
      <DraftDisabledAgentsNotice draftSegments={draftSegments} agents={agents} />
    </div>
  );
}

async function flushAsync(ms = 160): Promise<void> {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
}

describe('Message @agent reactive cross-app sync', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    resetMessageAgentCatalogStateForTest();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    setActiveMessageWorkspaceSdk(null);
    resetMessageAgentCatalogStateForTest();
    vi.clearAllMocks();
  });

  it('removes disabled agent from @ candidates immediately without page reload and warns on draft capsule', async () => {
    let remoteAgents: AiAgentSummary[] = [
      makeAgent('swhi-assistant', 'SWHI 智能助手'),
      makeAgent('hydro-review-specialist', '水利校审与提资助手'),
    ];
    fetchMocks.fetchMessageAgents.mockImplementation(async () => remoteAgents);

    const host = createFakeHostTransport();
    const sdk = createWorkspaceClientFromTransport(host.transport);
    setActiveMessageWorkspaceSdk(sdk);

    const draftWithHydro: MessageSegment[] = [
      {
        kind: 'resource',
        resource: {
          v: 1,
          type: 'agent',
          id: 'hydro-review-specialist',
          provider: 'ai.workspace',
          label: '水利校审与提资助手',
        },
      },
      { kind: 'text', text: ' 帮我核查提资' },
    ];

    await act(async () => {
      root.render(<Probe draftSegments={draftWithHydro} />);
    });
    await flushAsync(40);

    expect(container.querySelector('[data-testid="at-candidates"]')?.textContent).toBe(
      'SWHI 智能助手,水利校审与提资助手'
    );
    expect(container.querySelector('[data-testid="message-disabled-agent-draft-warning"]')).toBeNull();

    // Admin disables 'hydro-review-specialist' in AI Hub -> Host pushes `sync.invalidated`
    remoteAgents = [makeAgent('swhi-assistant', 'SWHI 智能助手')];
    act(() => {
      host.emit('sync.invalidated', {
        eventId: 'evt-agent-off-1',
        topic: 'ai.agents.changed',
        sourceAppId: 'ai.workspace',
        occurredAt: new Date().toISOString(),
      });
    });
    await flushAsync(180);

    expect(container.querySelector('[data-testid="at-candidates"]')?.textContent).toBe(
      'SWHI 智能助手'
    );
    expect(
      container.querySelector('[data-testid="message-disabled-agent-draft-warning"]')?.textContent
    ).toContain('@水利校审与提资助手');

    // All agents disabled -> `@` list becomes empty (no fake fallback!)
    remoteAgents = [];
    act(() => {
      host.emit('sync.invalidated', {
        eventId: 'evt-agents-all-off',
        topic: 'ai.agents.changed',
        sourceAppId: 'ai.workspace',
        occurredAt: new Date().toISOString(),
      });
    });
    await flushAsync(180);

    expect(container.querySelector('[data-testid="at-candidates"]')?.textContent).toBe('NONE');

    sdk.dispose();
  });
});
