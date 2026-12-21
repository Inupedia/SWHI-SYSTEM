// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MessageItem } from '@swhi/system-contracts';
import type { DisplayMessageItem } from '../MessageTimeline';
import {
  EMPTY_DRAFT,
  useMessageDispatch,
  type ConversationDraft,
} from '../useMessageDispatch';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const CONV_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

let container: HTMLDivElement;
let root: Root | null = null;
const originalCryptoDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
const originalFetch = globalThis.fetch;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
});

afterEach(() => {
  if (root) {
    act(() => {
      root?.unmount();
    });
    root = null;
  }
  container.remove();
  if (originalCryptoDescriptor) {
    Object.defineProperty(globalThis, 'crypto', originalCryptoDescriptor);
  }
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

function stubCrypto(value: unknown) {
  Object.defineProperty(globalThis, 'crypto', {
    value,
    configurable: true,
    writable: true,
  });
}

function mountDispatchHarness(draftText: string) {
  let latestHandleSend: (() => boolean) | null = null;
  let pendingState: Record<string, DisplayMessageItem[]> = {};
  let messagesState: Record<string, MessageItem[]> = {};

  function Harness() {
    const sdkRef = React.useRef(null);
    const syncedSeqRef = React.useRef<Record<string, number>>({});
    const [messagesByConv, setMessagesByConv] = React.useState<Record<string, MessageItem[]>>({});
    const [pendingByConv, setPendingByConv] = React.useState<Record<string, DisplayMessageItem[]>>(
      {}
    );
    const [draftsByConv, setDraftsByConv] = React.useState<Record<string, ConversationDraft>>({
      [CONV_ID]: {
        ...EMPTY_DRAFT,
        segments: [{ kind: 'text', text: draftText }],
        revision: 1,
      },
    });
    const [, setEditorSyncNonce] = React.useState(0);

    pendingState = pendingByConv;
    messagesState = messagesByConv;

    const dispatch = useMessageDispatch({
      sdkRef,
      syncedSeqByConvRef: syncedSeqRef,
      authSession: {
        authenticated: true,
        user: { id: USER_ID, login: 'tester', displayName: '测试员', roles: ['user'] },
        csrfToken: 'csrf-token-123',
        expiresAt: '2026-12-22T00:00:00.000Z',
      },
      activeConvId: CONV_ID,
      activeConversation: null,
      activeDraft: draftsByConv[CONV_ID] ?? EMPTY_DRAFT,
      canSend: true,
      setMessagesByConv,
      setPendingByConv,
      setDraftsByConv,
      setEditorSyncNonce,
      updateDraft: () => {},
      refreshConversations: async () => {},
      notifyStatus: () => {},
    });

    latestHandleSend = dispatch.handleSend;
    return null;
  }

  root = createRoot(container);
  act(() => {
    root!.render(<Harness />);
  });

  return {
    send: () => latestHandleSend!(),
    getPending: () => pendingState[CONV_ID] ?? [],
    getMessages: () => messagesState[CONV_ID] ?? [],
  };
}

describe('useMessageDispatch in non-secure LAN HTTP contexts', () => {
  it('generates a valid UUIDv4 clientMessageId via getRandomValues and sends message when crypto.randomUUID is unavailable', async () => {
    const getRandomValues = vi.fn((arr: Uint8Array) => {
      for (let i = 0; i < arr.length; i += 1) arr[i] = (i * 17 + 9) & 0xff;
      return arr;
    });
    // Simulate plain HTTP LAN context (e.g. http://<lan-host>:3087) where randomUUID is undefined
    stubCrypto({ getRandomValues });

    const sentPayloads: Array<Record<string, unknown>> = [];
    globalThis.fetch = vi.fn(async (_url, init) => {
      const payload = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      sentPayloads.push(payload);
      return new Response(
        JSON.stringify({
          item: {
            id: '33333333-3333-4333-8333-333333333333',
            seq: 1,
            conversationId: CONV_ID,
            senderUserId: USER_ID,
            senderDisplayName: '测试员',
            body: payload.body,
            segments: payload.segments,
            mentions: [],
            attachments: [],
            replyToMessageId: null,
            linkedTaskId: null,
            clientMessageId: payload.clientMessageId,
            createdAt: '2026-12-21T09:00:00.000Z',
          },
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const harness = mountDispatchHarness('局域网 HTTP 测试消息');

    let sendResult = false;
    await act(async () => {
      sendResult = harness.send();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(sendResult).toBe(true);
    expect(getRandomValues).toHaveBeenCalledTimes(1);
    expect(sentPayloads).toHaveLength(1);
    expect(typeof sentPayloads[0]?.clientMessageId).toBe('string');
    expect(sentPayloads[0]?.clientMessageId).toMatch(UUID_V4_RE);
    expect(harness.getPending()).toHaveLength(0);
    expect(harness.getMessages()).toHaveLength(1);
    expect(harness.getMessages()[0]?.body).toBe('局域网 HTTP 测试消息');
  });

  it('falls back cleanly when globalThis.crypto is completely unavailable', async () => {
    stubCrypto(undefined);

    const sentPayloads: Array<Record<string, unknown>> = [];
    globalThis.fetch = vi.fn(async (_url, init) => {
      const payload = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      sentPayloads.push(payload);
      return new Response(
        JSON.stringify({
          item: {
            id: '44444444-4444-4444-8444-444444444444',
            seq: 2,
            conversationId: CONV_ID,
            senderUserId: USER_ID,
            senderDisplayName: '测试员',
            body: payload.body,
            segments: payload.segments,
            mentions: [],
            attachments: [],
            replyToMessageId: null,
            linkedTaskId: null,
            clientMessageId: payload.clientMessageId,
            createdAt: '2026-12-21T09:01:00.000Z',
          },
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const harness = mountDispatchHarness('无 crypto 兜底测试');

    let sendResult = false;
    await act(async () => {
      sendResult = harness.send();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(sendResult).toBe(true);
    expect(sentPayloads).toHaveLength(1);
    const id = String(sentPayloads[0]?.clientMessageId ?? '');
    expect(id.length).toBeGreaterThanOrEqual(8);
    expect(id.length).toBeLessThanOrEqual(128);
  });
});
