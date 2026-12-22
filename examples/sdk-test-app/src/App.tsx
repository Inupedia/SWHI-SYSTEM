import React, { useEffect, useRef, useState } from 'react';
import {
  createWorkspaceClient,
  WorkspaceSdkError,
  type BootInfo,
  type FileRef,
  type SdkThemeState,
  type WorkspaceClient,
} from '@swhi/system-sdk';
import {
  bindWorkspaceTheme,
  cssVarsAdapter,
  elementPlusAdapter,
  toAntDesignThemeConfig,
  toCustomThemePayload,
  type AntDesignThemeConfig,
  type CustomThemeVisualPayload,
} from '@swhi/system-theme-adapters';

type AdapterView = 'css-vars' | 'element-plus' | 'ant-design' | 'gis';

export const App: React.FC = () => {
  const [status, setStatus] = useState<'connecting' | 'connected' | 'error'>('connecting');
  const [bootInfo, setBootInfo] = useState<BootInfo | null>(null);
  const [theme, setTheme] = useState<SdkThemeState>({
    tokenVersion: 3,
    revision: 1,
    resolvedTheme: 'dark',
    themeId: 'panda',
    accentColor: 'theme',
    material: 'liquid-glass',
    density: 'regular',
    immersion: { petEnabled: true, frameMascotEnabled: true, cursorEnabled: true, themedEmojiEnabled: true },
    reducedMotion: false,
    reducedTransparency: false,
    highContrast: false,
    fontScale: 'default',
    supportLevel: 'full',
  });
  const [adapterView, setAdapterView] = useState<AdapterView>('css-vars');
  const [antConfig, setAntConfig] = useState<AntDesignThemeConfig | null>(null);
  const [gisPayload, setGisPayload] = useState<CustomThemeVisualPayload | null>(null);
  const [currentRoute, setCurrentRoute] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('swhi_route') || '/';
  });
  const [dirty, setDirty] = useState(false);
  const [titleInput, setTitleInput] = useState('SDK 验证 · 自定义标题');
  const [lastResult, setLastResult] = useState<string>('');
  const [pickedFileRef, setPickedFileRef] = useState<FileRef | null>(null);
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

    // Verify native HTML CSS vars + Vue Element Plus `--el-*` simultaneously on document root
    const baseAdapter = cssVarsAdapter();
    const elAdapter = elementPlusAdapter({ applySwhiVars: false });

    createWorkspaceClient({ timeoutMs: 10_000, signal: abortController.signal })
      .then(async (client) => {
        if (cancelled) {
          client.dispose();
          return;
        }
        clientRef.current = client;
        const boot = await client.app.getBootInfo();
        if (cancelled) return;

        setBootInfo(boot);
        setCurrentRoute(boot.initialRoute);
        setStatus('connected');
        unsubTheme = bindWorkspaceTheme(client, {
          adapter: {
            name: 'sdk-test-multi-adapter',
            apply(snapshot, ctx) {
              baseAdapter.apply(snapshot, ctx);
              elAdapter.apply(snapshot, ctx);
              setAntConfig(toAntDesignThemeConfig(snapshot));
              setGisPayload(toCustomThemePayload(snapshot));
              setTheme({
                tokenVersion: snapshot.tokenVersion,
                revision: snapshot.revision,
                resolvedTheme: snapshot.resolvedTheme,
                themeId: snapshot.themeId,
                accentColor: snapshot.accentColor,
                customAccentHex: snapshot.customAccentHex ?? null,
                material: snapshot.material,
                density: snapshot.density,
                immersion: snapshot.immersion,
                reducedMotion: snapshot.reducedMotion,
                reducedTransparency: snapshot.reducedTransparency,
                highContrast: snapshot.highContrast,
                fontScale: snapshot.fontScale,
                supportLevel: snapshot.supportLevel,
                tokens: snapshot.tokens,
              });
            },
            dispose() {
              baseAdapter.dispose?.();
              elAdapter.dispose?.();
            },
          },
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
  const primaryBtnStyle: React.CSSProperties = {
    padding: '8px 14px',
    borderRadius: 8,
    border: 'none',
    background: 'var(--swhi-color-action-primary, #2563eb)',
    color: 'var(--swhi-color-action-on-primary, #ffffff)',
    fontSize: 13,
    fontWeight: 500,
    cursor: 'pointer',
  };

  return (
    <main
      data-testid="sdk-test-app-root"
      data-theme={theme.resolvedTheme}
      data-theme-id={theme.themeId}
      data-status={status}
      style={{
        minHeight: '100vh',
        padding: 20,
        boxSizing: 'border-box',
        fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif',
        background: 'var(--swhi-color-surface-canvas, #f8fafc)',
        color: 'var(--swhi-color-text-primary, #0f172a)',
      }}
    >
      <div style={{ maxWidth: 720, margin: '0 auto' }}>
        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 18 }}>SWHI SDK 独立 Origin 验证应用</h1>
            <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--swhi-color-text-muted)' }}>
              Origin: {window.location.origin} · 原生 HTML / Vue Element Plus / Ant Design / GIS 主题适配验证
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
                  ? 'var(--swhi-color-status-success-soft, rgba(16,185,129,0.2))'
                  : status === 'error'
                    ? 'var(--swhi-color-status-danger-soft, rgba(239,68,68,0.2))'
                    : 'var(--swhi-color-status-warning-soft, rgba(245,158,11,0.2))',
              color:
                status === 'connected'
                  ? 'var(--swhi-color-status-success, #10b981)'
                  : status === 'error'
                    ? 'var(--swhi-color-status-danger, #ef4444)'
                    : 'var(--swhi-color-status-warning, #f59e0b)',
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
              background: 'var(--swhi-color-status-danger-soft)',
              color: 'var(--swhi-color-status-danger)',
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
            border: '1px solid var(--swhi-color-border-default)',
            background: 'var(--swhi-color-surface-card)',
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
            <code data-testid="sdk-current-theme">{theme.resolvedTheme}</code> ·{' '}
            <code data-testid="sdk-current-theme-id">{theme.themeId}</code> · rev.
            {theme.revision} · material:{theme.material}（reducedMotion: {String(theme.reducedMotion)}）
          </div>
          <div>
            <strong>授权能力：</strong>
            <code data-testid="sdk-capabilities">
              {bootInfo ? bootInfo.capabilities.join(', ') || '无' : '-'}
            </code>
          </div>
        </section>

        {/* Cross-framework Theme Adapter live verification */}
        <section
          style={{
            marginTop: 14,
            padding: 14,
            borderRadius: 12,
            border: '1px solid var(--swhi-color-border-default)',
            background: 'var(--swhi-color-surface-card)',
            fontSize: 12,
          }}
        >
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
            {(
              [
                ['css-vars', '原生 HTML (--swhi-*)'],
                ['element-plus', 'Vue Element Plus (--el-*)'],
                ['ant-design', 'Ant Design Token'],
                ['gis', '水利 GIS / ECharts'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setAdapterView(key)}
                style={{
                  padding: '5px 10px',
                  borderRadius: 8,
                  border: '1px solid var(--swhi-color-border-default)',
                  background:
                    adapterView === key
                      ? 'var(--swhi-color-accent-soft)'
                      : 'var(--swhi-color-surface-secondary)',
                  color:
                    adapterView === key
                      ? 'var(--swhi-color-accent-foreground)'
                      : 'var(--swhi-color-text-primary)',
                  fontSize: 12,
                  fontWeight: adapterView === key ? 600 : 400,
                  cursor: 'pointer',
                }}
              >
                {label}
              </button>
            ))}
          </div>

          {adapterView === 'css-vars' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              <div>--swhi-color-action-primary: <code>{theme.tokens?.['--swhi-color-action-primary'] ?? '-'}</code></div>
              <div>--swhi-color-surface-card: <code>{theme.tokens?.['--swhi-color-surface-card'] ?? '-'}</code></div>
              <div>--swhi-color-status-danger: <code>{theme.tokens?.['--swhi-color-status-danger'] ?? '-'}</code></div>
              <div>--swhi-color-domain-water: <code>{theme.tokens?.['--swhi-color-domain-water'] ?? '-'}</code></div>
            </div>
          )}

          {adapterView === 'element-plus' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span
                style={{
                  padding: '6px 12px',
                  borderRadius: 6,
                  background: 'var(--el-color-primary)',
                  color: '#fff',
                  fontWeight: 500,
                }}
              >
                el-button (primary)
              </span>
              <span
                style={{
                  padding: '6px 12px',
                  borderRadius: 6,
                  background: 'var(--el-color-primary-light-9)',
                  color: 'var(--el-color-primary)',
                  border: '1px solid var(--el-color-primary-light-5)',
                }}
              >
                el-tag (primary-light-9)
              </span>
              <span
                style={{
                  padding: '6px 12px',
                  borderRadius: 6,
                  background: 'var(--el-bg-color)',
                  color: 'var(--el-color-danger)',
                  border: '1px solid var(--el-border-color)',
                }}
              >
                el-status-danger
              </span>
            </div>
          )}

          {adapterView === 'ant-design' && antConfig && (
            <pre
              style={{
                margin: 0,
                padding: 8,
                borderRadius: 8,
                background: isDark ? 'rgba(0,0,0,0.25)' : '#f1f5f9',
                overflowX: 'auto',
                fontSize: 11,
              }}
            >
              {JSON.stringify(
                {
                  algorithm: antConfig.algorithm,
                  colorPrimary: antConfig.token.colorPrimary,
                  colorBgContainer: antConfig.token.colorBgContainer,
                  colorError: antConfig.token.colorError,
                  fontSize: antConfig.token.fontSize,
                },
                null,
                2
              )}
            </pre>
          )}

          {adapterView === 'gis' && gisPayload && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              {Object.entries(gisPayload.domainColors).map(([name, hex]) => (
                <span
                  key={name}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '4px 8px',
                    borderRadius: 999,
                    border: '1px solid var(--swhi-color-border-default)',
                  }}
                >
                  <span style={{ width: 10, height: 10, borderRadius: 99, background: hex }} />
                  <code>{name}</code>
                </span>
              ))}
            </div>
          )}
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
                border: '1px solid var(--swhi-color-border-input)',
                background: 'var(--swhi-color-surface-card)',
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
              style={primaryBtnStyle}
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
              style={primaryBtnStyle}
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
              style={primaryBtnStyle}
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
              style={primaryBtnStyle}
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
              style={primaryBtnStyle}
            >
              读取用户摘要（测权限）
            </button>

            <button
              type="button"
              data-testid="sdk-btn-reload"
              onClick={() => window.location.reload()}
              style={{
                ...primaryBtnStyle,
                background: 'var(--swhi-color-action-secondary)',
                color: 'var(--swhi-color-action-on-secondary)',
              }}
            >
              iframe 内部刷新（测重握手）
            </button>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
            <button
              type="button"
              data-testid="sdk-btn-files-pick-ref"
              disabled={status !== 'connected'}
              onClick={() =>
                void runAction('选择普通文件引用', async (c) => {
                  const res = await c.files.pick({ purpose: 'reference', multiple: true });
                  if (res.status === 'cancelled') return '用户取消了文件选择';
                  setPickedFileRef(res.refs[0]);
                  return `已选择 ${res.refs.length} 个引用：${JSON.stringify(res.refs)}`;
                })
              }
              style={primaryBtnStyle}
            >
              files.pick (普通引用)
            </button>

            <button
              type="button"
              data-testid="sdk-btn-files-pick-submission"
              disabled={status !== 'connected'}
              onClick={() =>
                void runAction('选择正式提资锁定版本', async (c) => {
                  const res = await c.files.pick({ purpose: 'submission', multiple: true });
                  if (res.status === 'cancelled') return '用户取消了提资选择';
                  setPickedFileRef(res.refs[0]);
                  return `已锁定 ${res.refs.length} 个提资版本：${JSON.stringify(res.refs)}`;
                })
              }
              style={primaryBtnStyle}
            >
              files.pick (正式提资)
            </button>

            <button
              type="button"
              data-testid="sdk-btn-files-preview"
              disabled={status !== 'connected' || !pickedFileRef}
              onClick={() =>
                void runAction('直达预览引用', async (c) => {
                  if (!pickedFileRef) return '请先选择一个文件引用';
                  await c.files.preview({ ref: pickedFileRef });
                  return `已请求预览：${pickedFileRef.resourceId}`;
                })
              }
              style={primaryBtnStyle}
            >
              files.preview
            </button>

            <button
              type="button"
              data-testid="sdk-btn-files-open"
              disabled={status !== 'connected' || !pickedFileRef}
              onClick={() =>
                void runAction('直达打开引用', async (c) => {
                  if (!pickedFileRef) return '请先选择一个文件引用';
                  await c.files.open({ ref: pickedFileRef });
                  return `已请求打开：${pickedFileRef.resourceId}`;
                })
              }
              style={primaryBtnStyle}
            >
              files.open
            </button>

            <button
              type="button"
              data-testid="sdk-btn-files-reveal"
              disabled={status !== 'connected' || !pickedFileRef}
              onClick={() =>
                void runAction('在目录中定位引用', async (c) => {
                  if (!pickedFileRef) return '请先选择一个文件引用';
                  await c.files.reveal({ ref: pickedFileRef });
                  return `已请求定位：${pickedFileRef.resourceId}`;
                })
              }
              style={primaryBtnStyle}
            >
              files.reveal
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
              background: 'var(--swhi-color-accent-soft)',
              color: 'var(--swhi-color-accent-foreground)',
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
