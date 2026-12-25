import { describe, expect, it, vi } from 'vitest';
import {
  AppManifestSchema,
  WorkspaceSdkError,
  createWorkspaceClientFromTransport,
  defineAiTool,
  defineAppAiTools,
  type AiStreamEvent,
  type RpcTransport,
} from './index.js';

function createMockTransport(handler: (method: string, payload?: unknown) => unknown): RpcTransport {
  return {
    async request<T = unknown>(method: string, payload?: unknown): Promise<T> {
      return (await handler(method, payload)) as T;
    },
    onEvent() {
      return () => {};
    },
    isConnected() {
      return true;
    },
    dispose() {},
  };
}

describe('@swhi/system-sdk client.ai (control plane + HTTP/SSE data plane)', () => {
  it('queries availability and opens AI hub over Host RPC control plane', async () => {
    const calls: Array<{ method: string; payload: unknown }> = [];
    const transport = createMockTransport((method, payload) => {
      calls.push({ method, payload });
      if (method === 'ai.getAvailability') {
        return {
          configured: true,
          appEnabled: false,
          supportsVision: true,
          supportsReasoning: true,
          provider: 'deepseek',
          providerLabel: 'DeepSeek',
          defaultModel: 'deepseek-chat',
        };
      }
      return undefined;
    });

    const client = createWorkspaceClientFromTransport(transport);
    const avail = await client.ai.getAvailability();
    expect(avail.configured).toBe(true);
    expect(avail.appEnabled).toBe(false);

    await client.ai.openHub({ route: '/admin/models' });
    expect(calls[1]).toEqual({ method: 'ai.openHub', payload: { route: '/admin/models' } });

    await expect(client.ai.openHub({ route: '//evil.example.com' })).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
    });
  });

  it('streams SSE events and maps 403 AI_APP_DISABLED to CAPABILITY_DENIED', async () => {
    const sseBody = [
      `data: ${JSON.stringify({ type: 'text.delta', delta: '水利' })}\n\n`,
      `data: ${JSON.stringify({ type: 'text.delta', delta: '工程' })}\n\n`,
      `data: ${JSON.stringify({
        type: 'done',
        response: {
          requestId: 'req-1',
          model: 'deepseek-chat',
          content: '水利工程',
          toolCalls: [],
          finishReason: 'stop',
          usage: { modelCalls: 1, inputTokens: 12, outputTokens: 4, totalTokens: 16 },
        },
      })}\n\n`,
    ].join('');

    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const target = String(url);
      if (target.endsWith('/stream')) {
        expect((init?.headers as Record<string, string>)['X-CSRF-Token']).toBe('csrf-123');
        const encoder = new TextEncoder();
        return new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(encoder.encode(sseBody));
              controller.close();
            },
          }),
          { status: 200, headers: { 'Content-Type': 'text/event-stream' } }
        );
      }
      return new Response(
        JSON.stringify({
          error: { code: 'AI_APP_DISABLED', message: '该应用尚未在 AI 中心开启准入' },
        }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const client = createWorkspaceClientFromTransport(
      createMockTransport(() => undefined),
      undefined,
      undefined,
      {
        baseUrl: '/api/v1/ai-bridge',
        getCsrfToken: () => 'csrf-123',
        fetchImpl: fetchMock as unknown as typeof fetch,
      }
    );

    const deltas: string[] = [];
    const finalRes = await client.ai.stream(
      { messages: [{ role: 'user', content: '你好' }] },
      {
        onEvent(ev: AiStreamEvent) {
          if (ev.type === 'text.delta') deltas.push(ev.delta);
        },
      }
    );
    expect(deltas.join('')).toBe('水利工程');
    expect(finalRes.usage.totalTokens).toBe(16);

    await expect(
      client.ai.generate({ messages: [{ role: 'user', content: '未授权调用' }] })
    ).rejects.toEqual(expect.any(WorkspaceSdkError));
    await expect(
      client.ai.generate({ messages: [{ role: 'user', content: '未授权调用' }] })
    ).rejects.toMatchObject({ code: 'CAPABILITY_DENIED' });
  });

  it('validates defineAppAiTools namespace and executes client.ai.registerTools over MessagePort RPC', async () => {
    const tools = defineAppAiTools('files.workspace', [
      defineAiTool({
        id: 'files.workspace.search',
        title: '搜索文件',
        description: '按多维条件搜索授权文件',
        kind: 'query',
        resultRenderer: 'file-list',
        parameters: {
          query: { type: 'string', description: '关键词', maxLength: 120 },
        },
      }),
      defineAiTool({
        id: 'files.workspace.filter_view',
        title: '前端筛选当前视图',
        description: '在已打开窗口应用筛选器',
        kind: 'ui_action',
        executionTarget: 'client',
        parameters: {
          ext: { type: 'string', description: '扩展名' },
        },
      }),
    ]);
    expect(tools).toHaveLength(2);
    expect(tools[0]?.resultRenderer).toBe('file-list');

    expect(() =>
      defineAppAiTools('files.workspace', [
        {
          id: 'other.app.search',
          title: '越界工具',
          description: '命名空间错误',
          kind: 'query',
        },
      ])
    ).toThrow(/must be namespaced under "files\.workspace\.<tool_name>"/);

    const manifestParsed = AppManifestSchema.safeParse({
      schemaVersion: 1,
      id: 'files.workspace',
      version: '1.0.0',
      name: '文件中心',
      icon: 'icon:folder',
      entry: 'https://files.example.internal/',
      allowedOrigins: ['https://files.example.internal'],
      sdkVersion: { min: 1, max: 1 },
      aiTools: [...tools],
    });
    expect(manifestParsed.success).toBe(true);

    let eventListener: ((payload: unknown) => void) | null = null;
    const sentResults: unknown[] = [];
    const transport: RpcTransport = {
      async request<T = unknown>(method: string, payload?: unknown): Promise<T> {
        if (method === 'ai.clientToolResult') sentResults.push(payload);
        return { ok: true } as T;
      },
      onEvent(event, cb) {
        if (event === 'ai.executeClientTool') eventListener = cb;
        return () => {
          eventListener = null;
        };
      },
      isConnected: () => true,
      dispose() {},
    };

    const client = createWorkspaceClientFromTransport(transport);
    const unsub = client.ai.registerTools({
      'files.workspace.filter_view': async (args) => ({
        summary: `已筛选 .${String(args.ext)}`,
        data: { appliedExt: args.ext },
      }),
    });

    eventListener?.({
      invocationId: 'inv-12345678',
      toolId: 'files.workspace.filter_view',
      args: { ext: 'dwg' },
      activeContext: null,
    });
    await new Promise((r) => setTimeout(r, 15));
    expect(sentResults[0]).toEqual({
      invocationId: 'inv-12345678',
      ok: true,
      summary: '已筛选 .dwg',
      data: { appliedExt: 'dwg' },
    });

    unsub();
    client.dispose();
  });
});
