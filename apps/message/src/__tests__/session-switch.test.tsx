// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SdkUserSummary } from '@swhi/system-contracts';

const mocks = vi.hoisted(() => ({
  getAuthSession: vi.fn(),
  logoutMessageSession: vi.fn(),
  redeemLaunchTicket: vi.fn(),
  createWorkspaceClient: vi.fn(),
}));

vi.mock('../api', () => ({
  getAuthSession: mocks.getAuthSession,
  logoutMessageSession: mocks.logoutMessageSession,
  redeemLaunchTicket: mocks.redeemLaunchTicket,
  MessageApiError: class MessageApiError extends Error {
    status: number;
    code: string;
    constructor(status: number, code: string, message: string) {
      super(message);
      this.status = status;
      this.code = code;
    }
  },
}));

vi.mock('@swhi/system-sdk', () => ({
  createWorkspaceClient: mocks.createWorkspaceClient,
}));

vi.mock('@swhi/system-theme-adapters', () => ({
  bindStandaloneTheme: () => () => {},
  bindWorkspaceTheme: () => () => {},
  shadcnAdapter: () => ({}),
}));

import { useMessageSessionBootstrap } from '../useMessageSessionBootstrap';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const USER_A: SdkUserSummary = {
  id: '11111111-1111-4111-8111-111111111111',
  login: 'alice',
  displayName: '林知夏',
};

const USER_B: SdkUserSummary = {
  id: '22222222-2222-4222-8222-222222222222',
  login: 'bob',
  displayName: '周远',
};

let container: HTMLDivElement;
let root: Root | null = null;
const originalParent = window.parent;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  mocks.getAuthSession.mockReset();
  mocks.logoutMessageSession.mockReset();
  mocks.redeemLaunchTicket.mockReset();
  mocks.createWorkspaceClient.mockReset();
  Object.defineProperty(window, 'parent', { configurable: true, value: {} });
});

afterEach(() => {
  if (root) {
    act(() => {
      root?.unmount();
    });
    root = null;
  }
  container.remove();
  Object.defineProperty(window, 'parent', { configurable: true, value: originalParent });
});

describe('useMessageSessionBootstrap user-switch isolation', () => {
  it('rejects stale previous-user cookie, logs it out, and redeems a fresh launch ticket for the new host user', async () => {
    const getLaunchTicket = vi.fn(async () => ({ ticket: 'fresh-ticket-for-user-b-0123456789' }));
    const onSessionReady = vi.fn(async () => {});
    const onSessionReset = vi.fn();

    mocks.createWorkspaceClient.mockResolvedValue({
      dispose: vi.fn(),
      lifecycle: { onStateChange: vi.fn(() => () => {}) },
      navigation: { onOpenRoute: vi.fn(() => () => {}) },
      app: { getBootInfo: vi.fn(async () => ({ initialRoute: '/', capabilities: ['session:summary'] })) },
      session: {
        getUserSummary: vi.fn(async () => USER_B),
        onUserUpdated: vi.fn(() => () => {}),
        getLaunchTicket,
      },
      spotlight: { open: vi.fn(async () => {}) },
    });

    // Simulate stale User A cookie still accepted by /auth/me within revalidation window
    mocks.getAuthSession.mockResolvedValue({
      authenticated: true,
      user: { id: USER_A.id, login: USER_A.login, displayName: USER_A.displayName, roles: ['employee'] },
      csrfToken: 'stale-csrf-a',
      expiresAt: '2026-12-24T00:00:00.000Z',
    });
    mocks.logoutMessageSession.mockResolvedValue(undefined);
    mocks.redeemLaunchTicket.mockResolvedValue({
      authenticated: true,
      user: { id: USER_B.id, login: USER_B.login, displayName: USER_B.displayName, roles: ['employee'] },
      csrfToken: 'fresh-csrf-b',
      expiresAt: '2026-12-24T00:00:00.000Z',
    });

    let latestSessionUserId: string | null = null;
    function Harness() {
      const boot = useMessageSessionBootstrap({
        onWindowBecameActive: () => {},
        onSessionReady,
        onSessionReset,
      });
      latestSessionUserId = boot.authSession?.user.id ?? null;
      return <div data-testid="boot-state">{boot.bootState}</div>;
    }

    root = createRoot(container);
    await act(async () => {
      root!.render(<Harness />);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mocks.getAuthSession).toHaveBeenCalledWith({ forceVerify: true });
    expect(mocks.logoutMessageSession).toHaveBeenCalledTimes(1);
    expect(getLaunchTicket).toHaveBeenCalledTimes(1);
    expect(mocks.redeemLaunchTicket).toHaveBeenCalledWith('fresh-ticket-for-user-b-0123456789');
    expect(latestSessionUserId).toBe(USER_B.id);
    expect(onSessionReset).toHaveBeenCalledTimes(1);
    expect(onSessionReady).toHaveBeenCalledTimes(1);
  });

  it('re-bootstraps and resets workspace state when host pushes session.userUpdated for a different user', async () => {
    let userUpdatedCb: ((u: SdkUserSummary) => void) | null = null;
    let currentHostUser: SdkUserSummary = USER_A;
    const onSessionReset = vi.fn();
    const onSessionReady = vi.fn(async () => {});

    mocks.createWorkspaceClient.mockResolvedValue({
      dispose: vi.fn(),
      lifecycle: { onStateChange: vi.fn(() => () => {}) },
      navigation: { onOpenRoute: vi.fn(() => () => {}) },
      app: { getBootInfo: vi.fn(async () => ({ initialRoute: '/', capabilities: ['session:summary'] })) },
      session: {
        getUserSummary: vi.fn(async () => currentHostUser),
        onUserUpdated: vi.fn((cb: (u: SdkUserSummary) => void) => {
          userUpdatedCb = cb;
          return () => {};
        }),
        getLaunchTicket: vi.fn(async () => ({ ticket: 'fresh-ticket-after-switch-01234567' })),
      },
      spotlight: { open: vi.fn(async () => {}) },
    });

    mocks.getAuthSession.mockResolvedValue({
      authenticated: true,
      user: { id: USER_A.id, login: USER_A.login, displayName: USER_A.displayName, roles: ['employee'] },
      csrfToken: 'csrf-a',
      expiresAt: '2026-12-24T00:00:00.000Z',
    });
    mocks.logoutMessageSession.mockResolvedValue(undefined);
    mocks.redeemLaunchTicket.mockResolvedValue({
      authenticated: true,
      user: { id: USER_B.id, login: USER_B.login, displayName: USER_B.displayName, roles: ['employee'] },
      csrfToken: 'csrf-b',
      expiresAt: '2026-12-24T00:00:00.000Z',
    });

    let latestSessionUserId: string | null = null;
    function Harness() {
      const boot = useMessageSessionBootstrap({
        onWindowBecameActive: () => {},
        onSessionReady,
        onSessionReset,
      });
      latestSessionUserId = boot.authSession?.user.id ?? null;
      return <div data-testid="boot-state">{boot.bootState}</div>;
    }

    root = createRoot(container);
    await act(async () => {
      root!.render(<Harness />);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(latestSessionUserId).toBe(USER_A.id);

    currentHostUser = USER_B;
    await act(async () => {
      userUpdatedCb?.(USER_B);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(onSessionReset).toHaveBeenCalled();
    expect(mocks.logoutMessageSession).toHaveBeenCalledTimes(1);
    expect(latestSessionUserId).toBe(USER_B.id);
  });
});
