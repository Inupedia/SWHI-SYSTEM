import { describe, expect, it } from 'vitest';
import {
  invokeRegisteredClientAiTool,
  notifyClientAiToolBridgeStateChanged,
  registerClientAiToolExecutor,
} from './client-ai-tool-registry';

describe('client-ai-tool-registry cold-start readiness & delayed SDK handler registration', () => {
  it('waits until app.ready (isClientAiToolReady=true), retries once when useEffect registers tools late, and passes activeContext', async () => {
    const appId = 'files.workspace';
    const winId = 'win-cold-start-1';
    let appReady = false;
    let toolRegistered = false;
    const seenEvents: Array<{ toolId: string; activeContext?: unknown }> = [];

    const unregister = registerClientAiToolExecutor(
      appId,
      winId,
      async (event) => {
        seenEvents.push({ toolId: event.toolId, activeContext: event.activeContext });
        if (!appReady) {
          return {
            invocationId: event.invocationId,
            ok: false,
            summary: '目标应用窗口尚未就绪或已关闭，无法执行客户端 AI 工具',
          };
        }
        if (!toolRegistered) {
          return {
            invocationId: event.invocationId,
            ok: false,
            summary: `未在当前前端窗口注册工具 ${event.toolId}`,
          };
        }
        return {
          invocationId: event.invocationId,
          ok: true,
          summary: '已在前端高亮目标文件',
        };
      },
      () => appReady
    );

    try {
      const pendingCall = invokeRegisteredClientAiTool({
        appId,
        toolId: 'files.workspace.highlight',
        args: { nodeId: 'n-1' },
        activeContext: {
          type: 'files.directory',
          id: 'space.personal:/',
          label: '我的空间',
        },
        waitForReadyMs: 3_000,
      });

      // Step 1: handshake:ack completes before app.ready -> still NOT ready, must not invoke prematurely!
      notifyClientAiToolBridgeStateChanged();
      await new Promise((r) => setTimeout(r, 20));
      expect(seenEvents).toHaveLength(0);

      // Step 2: app.ready fires, then React useEffect registers tool 40ms later
      appReady = true;
      notifyClientAiToolBridgeStateChanged();
      setTimeout(() => {
        toolRegistered = true;
      }, 40);

      const outcome = await pendingCall;
      expect(outcome).toMatchObject({
        ok: true,
        summary: '已在前端高亮目标文件',
      });
      expect(seenEvents.length).toBeGreaterThanOrEqual(2);
      expect(seenEvents[0]?.activeContext).toEqual({
        type: 'files.directory',
        id: 'space.personal:/',
        label: '我的空间',
      });
    } finally {
      unregister();
    }
  });
});
