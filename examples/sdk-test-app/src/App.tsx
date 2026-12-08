import React, { useEffect, useRef, useState } from 'react';
import {
  createWorkspaceClient,
  WorkspaceSdkError,
  type BootInfo,
  type SdkThemeState,
  type WorkspaceClient,
} from '@swhi/system-sdk';

export const App: React.FC = () => {
  const [status, setStatus] = useState<'connecting' | 'connected' | 'error'>('connecting');
  const [bootInfo, setBootInfo] = useState<BootInfo | null>(null);
  const [theme, setTheme] = useState<SdkThemeState>({
    resolvedTheme: 'dark',
    reducedMotion: false,
    reducedTransparency: false,
    fontScale: 'default',
    skinId: 'default',
  });
  const [currentRoute, setCurrentRoute] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('swhi_route') || '/';
  });
  const [dirty, setDirty] = useState(false);
  const [titleInput, setTitleInput] = useState('SDK 验证 · 自定义标题');
  const [lastResult, setLastResult] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const clientRef = useRef<WorkspaceClient | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    // Fault injection mode for T19: simulate unresponsive app that never completes SDK handshake
    if (params.get('simulate') === 'hang') {
      setStatus('connecting');
      setLastResult('已启用故障注入模式（simulate=hang），刻意不响应 Host 握手');
      return;
    }

    let unsubTheme: (() => void) | null = null;
    let unsubRoute: (() => void) | null = null;
    let cancelled = false;
    const abortController = new AbortController();

    createWorkspaceClient({ timeoutMs: 10_000, signal: abortController.signal })
      .then(async (client) => {
        if (cancelled) {
          client.dispose();
          return;
        }
        clientRef.current = client;
        const boot = await client.app.getBootInfo();
        const t = await client.theme.get();
        if (cancelled) return;

        setBootInfo(boot);
        setTheme(t);
        setCurrentRoute(boot.initialRoute);
        setStatus('connected');

        unsubTheme = client.theme.subscribe((next) => {
          setTheme(next);
        });
        unsubRoute = client.navigation.onOpenRoute((route) => {
          setCurrentRoute(route);
          setLastResult(`收到深链路由导航：${route}`);
        });
      })
      .catch((err) => {
        if (cancelled) return;
        setStatus('error');
        setErrorMsg(err instanceof Error ? err.message : String(err));
      });

    return () => {
      cancelled = true;
      abortController.abort();
      unsubTheme?.();
      unsubRoute?.();
      clientRef.current?.dispose();
      clientRef.current = null;
    };
  }, []);

  const runAction = async (
    label: string,
    fn: (client: WorkspaceClient) => Promise<string | void>
  ) => {
    const client = clientRef.current;
    if (!client) return;
    try {
      const customMsg = await fn(client);
      setLastResult(customMsg ?? `成功：${label}`);
    } catch (err) {
      if (err instanceof WorkspaceSdkError) {
        setLastResult(`被宿主拒绝 [${err.code}]：${err.message}`);
      } else {
        setLastResult(`失败：${err instanceof Error ? err.message : String(err)}`);
      }
    }
  };

  const isDark = theme.resolvedTheme === 'dark';

  return (
    <main
      data-testid="sdk-test-app-root"
      data-theme={theme.resolvedTheme}
      data-status={status}
      style={{
        minHeight: '100vh',
        padding: 20,
        boxSizing: 'border-box',
        fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif',
        background: isDark ? '#0f172a' : '#f8fafc',
        color: isDark ? '#f1f5f9' : '#0f172a',
        transition: theme.reducedMotion ? 'none' : 'background 0.2s, color 0.2s',
      }}
    >
      <div style={{ maxWidth: 680, margin: '0 auto' }}>
        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 18 }}>SWHI SDK 独立 Origin 验证应用</h1>
            <p style={{ margin: '4px 0 0', fontSize: 12, opacity: 0.7 }}>
              Origin: {window.location.origin} · 仅通过 @swhi/system-sdk 与桌面宿主通信
            </p>
          </div>
          <span
            data-testid="sdk-status-badge"
            style={{
              padding: '4px 10px',
              borderRadius: 999,
              fontSize: 12,
              fontWeight: 600,
              background:
                status === 'connected'
                  ? 'rgba(16,185,129,0.2)'
                  : status === 'error'
                    ? 'rgba(239,68,68,0.2)'
                    : 'rgba(245,158,11,0.2)',
              color:
                status === 'connected' ? '#10b981' : status === 'error' ? '#ef4444' : '#f59e0b',
            }}
          >
            {status === 'connected' ? '已连接宿主' : status === 'error' ? '连接失败' : '握手中…'}
          </span>
        </header>

        {errorMsg && (
          <div
            role="alert"
            style={{
              marginTop: 12,
              padding: 12,
              borderRadius: 10,
              background: 'rgba(239,68,68,0.15)',
              color: '#fca5a5',
              fontSize: 13,
            }}
          >
            {errorMsg}
          </div>
        )}

        <section
          style={{
            marginTop: 16,
            padding: 14,
            borderRadius: 12,
            border: `1px solid ${isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.12)'}`,
            background: isDark ? 'rgba(255,255,255,0.04)' : '#ffffff',
            fontSize: 13,
            lineHeight: 1.7,
          }}
        >
          <div>
            <strong>当前深链路由：</strong>
            <code data-testid="sdk-current-route">{currentRoute}</code>
          </div>
          <div>
            <strong>同步主题：</strong>
            <code data-testid="sdk-current-theme">{theme.resolvedTheme}</code>（reducedMotion:{' '}
            {String(theme.reducedMotion)}）
          </div>
          <div>
            <strong>授权能力：</strong>
            <code data-testid="sdk-capabilities">
              {bootInfo ? bootInfo.capabilities.join(', ') || '无' : '-'}
            </code>
          </div>
        </section>

        <section
          style={{
            marginTop: 16,
            display: 'grid',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              data-testid="sdk-title-input"
              value={titleInput}
              onChange={(e) => setTitleInput(e.target.value)}
              style={{
                flex: 1,
                padding: '8px 10px',
                borderRadius: 8,
                border: `1px solid ${isDark ? 'rgba(255,255,255,0.2)' : '#cbd5e1'}`,
                background: isDark ? '#1e293b' : '#ffffff',
                color: 'inherit',
                fontSize: 13,
              }}
            />
            <button
              type="button"
              data-testid="sdk-btn-set-title"
              disabled={status !== 'connected'}
              onClick={() =>
                void runAction(`设置窗口标题「${titleInput}」`, (c) => c.window.setTitle(titleInput))
              }
              style={btnStyle}
            >
              更新窗口标题
            </button>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button
              type="button"
              data-testid="sdk-btn-notify"
              disabled={status !== 'connected'}
              onClick={() =>
                void runAction('发送受控应用通知', async (c) => {
                  const res = await c.notification.create({
                    title: 'SDK 验证通知',
                    body: '来自独立 origin 测试应用的受控自用消息',
                    route: '/notifications/verified',
                  });
                  return `通知已持久化：${res.id}`;
                })
              }
              style={btnStyle}
            >
              发送应用通知
            </button>

            <button
              type="button"
              data-testid="sdk-btn-context"
              disabled={status !== 'connected'}
              onClick={() =>
                void runAction('发布业务上下文引用', (c) =>
                  c.context.publish({
                    type: 'example.record',
                    id: 'test-record-001',
                    label: '示例工程记录',
                  })
                )
              }
              style={btnStyle}
            >
              发布 Context
            </button>

            <button
              type="button"
              data-testid="sdk-btn-toggle-dirty"
              disabled={status !== 'connected'}
              onClick={() =>
                void runAction(dirty ? '清除未保存标记' : '标记存在未保存修改', async (c) => {
                  const next = !dirty;
                  await c.window.setDirty(next);
                  setDirty(next);
                })
              }
              style={btnStyle}
            >
              {dirty ? '清除 Dirty 标记' : '标记未保存修改 (Dirty)'}
            </button>

            <button
              type="button"
              data-testid="sdk-btn-user-summary"
              disabled={status !== 'connected'}
              onClick={() =>
                void runAction('请求脱敏用户摘要', async (c) => {
                  const u = await c.session.getUserSummary();
                  return `用户摘要：${u.displayName} (@${u.login})`;
                })
              }
              style={btnStyle}
            >
              读取用户摘要（测权限）
            </button>

            <button
              type="button"
              data-testid="sdk-btn-reload"
              onClick={() => window.location.reload()}
              style={{ ...btnStyle, background: '#475569' }}
            >
              iframe 内部刷新（测重握手）
            </button>
          </div>
        </section>

        {lastResult && (
          <div
            data-testid="sdk-last-result"
            style={{
              marginTop: 16,
              padding: 12,
              borderRadius: 10,
              background: isDark ? 'rgba(59,130,246,0.16)' : '#eff6ff',
              fontSize: 13,
            }}
          >
            {lastResult}
          </div>
        )}
      </div>
    </main>
  );
};

const btnStyle: React.CSSProperties = {
  padding: '8px 14px',
  borderRadius: 8,
  border: 'none',
  background: '#2563eb',
  color: '#ffffff',
  fontSize: 13,
  fontWeight: 500,
  cursor: 'pointer',
};
