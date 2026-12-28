import { MessageCardSchema } from '@swhi/system-contracts';
import type { Pool } from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ScopedActor } from '../auth/scope.js';
import type { ProductionApiConfig } from '../config/env.js';
import { handleDraftTaskFollowupTool } from './ai-followup-tool.js';

function makeProductionConfig(withMessageBridge: boolean): ProductionApiConfig {
  return {
    nodeEnv: 'test',
    host: '127.0.0.1',
    port: 3002,
    databaseUrl: 'postgresql://offline:offline@127.0.0.1:5432/pm_test',
    platformApiInternalUrl: 'http://127.0.0.1:3001',
    serviceId: 'production.management',
    serviceSecret: 'a'.repeat(32),
    providerToken: 'b'.repeat(32),
    appId: 'production.management',
    audienceOrigin: 'http://127.0.0.1:5176',
    sessionCookieName: 'swhi_pm_session',
    csrfSecret: 'c'.repeat(32),
    trustedOrigins: ['http://127.0.0.1:5176'],
    statusRevalidateMs: 60_000,
    enterprise: false,
    fileApi: null,
    messageApi: withMessageBridge
      ? { internalUrl: 'http://message-api.internal:3005' }
      : null,
  } as unknown as ProductionApiConfig;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('production.management.draft_task_followup delivery truthfulness & card schema compliance', () => {
  const ACTOR_ID = '11111111-1111-4111-8111-111111111111';
  const MEMBER_B_ID = '22222222-2222-4222-8222-222222222222';
  const CONV_ID = '33333333-3333-4333-8333-333333333333';
  const MSG_ID = '44444444-4444-4444-8444-444444444444';
  const ADMIN_ACTOR: ScopedActor = { login: 'admin', roles: ['admin'] };

  function makeMockPool(): Pool {
    return {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('SELECT DISTINCT uid')) {
          return { rows: [{ uid: ACTOR_ID }, { uid: MEMBER_B_ID }] };
        }
        if (sql.includes('FROM pm_projects')) {
          return {
            rows: [
              {
                id: 'PRJ-01',
                code: 'SWHI-2026-01',
                name: '东江水库初设',
                accessible: true,
                conversation_id: null,
              },
            ],
          };
        }
        if (sql.includes('FROM pm_tasks')) {
          return {
            rows: [
              {
                id: 'TASK-01',
                title: '溢洪道消能计算书校审',
                discipline: '水工',
                assignee_name: '李工',
                due_date: '2026-12-20T00:00:00.000Z',
                state: '进行中',
              },
            ],
          };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;
  }

  it('fails closed during plan & commit when messageApi bridge is unconfigured instead of reporting false success', async () => {
    const pool = makeMockPool();
    const planRes = await handleDraftTaskFollowupTool(
      pool,
      makeProductionConfig(false),
      ADMIN_ACTOR,
      {
        actor: { userId: ACTOR_ID, login: 'admin', roles: ['admin'] },
        phase: 'plan',
        input: { projectId: 'PRJ-01', note: '请尽快完成校审闭环' },
        activeContext: null,
        audienceScope: null,
        requestId: 'req-followup-no-bridge',
        signal: new AbortController().signal,
      }
    );
    expect(planRes.ok).toBe(false);
    expect(planRes.summary).toContain('未启用即时通讯服务网桥');
  });

  it('validates >240-char note against MessageCardSchema, syncs project memberUserIds, uses stable idempotency cardKey, and verifies returned messageId', async () => {
    const pool = makeMockPool();
    const longNote =
      '请水工与施工专业在今日 18:00 前完成溢洪道消能防冲复核意见单闭环，并将签字确认后的计算书上传至项目空间定版归档。'
        .repeat(5)
        .slice(0, 320);

    const planRes = await handleDraftTaskFollowupTool(
      pool,
      makeProductionConfig(true),
      ADMIN_ACTOR,
      {
        actor: { userId: ACTOR_ID, login: 'admin', roles: ['admin'] },
        phase: 'plan',
        input: { projectId: 'PRJ-01', note: longNote },
        activeContext: null,
        audienceScope: null,
        requestId: 'req-followup-plan',
        signal: new AbortController().signal,
      }
    );
    expect(planRes.ok).toBe(true);
    expect(planRes.output?.renderer).toBe('mutation-plan');
    if (planRes.output?.renderer !== 'mutation-plan') throw new Error('expected mutation-plan');
    const commitPayload = planRes.output.commitPayload as Record<string, unknown>;
    expect(typeof commitPayload.idempotencyKey).toBe('string');

    // 1. Simulate bridge returning HTTP 200 WITHOUT a valid UUID messageId -> commit MUST fail closed!
    vi.spyOn(globalThis, 'fetch').mockImplementation((async (url: string | URL | Request) => {
      const u = String(url);
      if (u.includes('conversations')) {
        return new Response(JSON.stringify({ conversationId: CONV_ID }), { status: 200 });
      }
      return new Response(
        JSON.stringify({ conversationId: CONV_ID, messageId: '' }),
        { status: 200 }
      );
    }) as typeof fetch);

    const failedCommit = await handleDraftTaskFollowupTool(
      pool,
      makeProductionConfig(true),
      ADMIN_ACTOR,
      {
        actor: { userId: ACTOR_ID, login: 'admin', roles: ['admin'] },
        phase: 'commit',
        input: commitPayload,
        activeContext: null,
        audienceScope: null,
        requestId: 'req-followup-fail',
        signal: new AbortController().signal,
      }
    );
    expect(failedCommit.ok).toBe(false);
    expect(failedCommit.executionStatus).toBe('failed');

    // 2. Simulate healthy bridge -> verify ensureProjectConversation receives full memberUserIds,
    // publishWorkflowCard payload passes MessageCardSchema (<=240 subtitle!), and deterministic cardKey is sent!
    let ensuredMembers: string[] = [];
    let publishedBody: { cardKey?: string; card?: unknown } = {};
    vi.spyOn(globalThis, 'fetch').mockImplementation((async (
      url: string | URL | Request,
      init?: RequestInit
    ) => {
      const u = String(url);
      const parsed = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      if (u.includes('conversations') && !u.includes('cards')) {
        ensuredMembers = (parsed.memberUserIds as string[]) ?? [];
        return new Response(JSON.stringify({ conversationId: CONV_ID }), { status: 200 });
      }
      publishedBody = parsed as { cardKey?: string; card?: unknown };
      return new Response(
        JSON.stringify({ conversationId: CONV_ID, messageId: MSG_ID }),
        { status: 200 }
      );
    }) as typeof fetch);

    const okCommit = await handleDraftTaskFollowupTool(
      pool,
      makeProductionConfig(true),
      ADMIN_ACTOR,
      {
        actor: { userId: ACTOR_ID, login: 'admin', roles: ['admin'] },
        phase: 'commit',
        input: commitPayload,
        activeContext: null,
        audienceScope: null,
        requestId: 'req-followup-ok',
        signal: new AbortController().signal,
      }
    );
    expect(okCommit.ok).toBe(true);
    expect(okCommit.executionStatus).toBe('succeeded');
    expect(ensuredMembers).toEqual(expect.arrayContaining([ACTOR_ID, MEMBER_B_ID]));
    expect(publishedBody.cardKey).toBe(commitPayload.idempotencyKey);
    const parsedCard = MessageCardSchema.safeParse(publishedBody.card);
    expect(parsedCard.success).toBe(true);
    expect(okCommit.data).toMatchObject({ conversationId: CONV_ID, messageId: MSG_ID });
  });
});
