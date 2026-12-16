import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createWorkspaceClient, type WorkspaceClient } from '@swhi/system-sdk';
import { bindStandaloneTheme, bindWorkspaceTheme, shadcnAdapter } from '@swhi/system-theme-adapters';
import { FsChrome } from './layout/FsChrome';
import { resolveFilesystemAccess } from './lib/permissions';
import { readHostRouteParams, resolveMode } from './route';
import { useFsBrowser } from './state/useFsBrowser';

export function App() {
  const routeParams = useMemo(() => readHostRouteParams(), []);
  const mode = useMemo(() => resolveMode(routeParams), [routeParams]);
  const intentSessionId = routeParams.get('intentSessionId') ?? '';
  const requestId = routeParams.get('requestId') ?? '';

  const browser = useFsBrowser();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [sdkReady, setSdkReady] = useState(false);
  const [grantedPermissions, setGrantedPermissions] = useState<string[] | null>(null);
  const [intentBusy, setIntentBusy] = useState(false);
  const [intentMessage, setIntentMessage] = useState<string | null>(null);
  const sdkRef = useRef<WorkspaceClient | null>(null);

  useEffect(() => {
    const inIframe = typeof window !== 'undefined' && window.parent && window.parent !== window;
    let unsubTheme: (() => void) | undefined;
    const ac = new AbortController();

    if (!inIframe) {
      setSdkReady(false);
      unsubTheme = bindStandaloneTheme({ adapter: shadcnAdapter() });
      return () => {
        unsubTheme?.();
      };
    }

    createWorkspaceClient({ timeoutMs: 10_000, signal: ac.signal })
      .then((client) => {
        if (ac.signal.aborted) {
          client.dispose();
          return;
        }
        sdkRef.current = client;
        setSdkReady(true);
        unsubTheme = bindWorkspaceTheme(client, { adapter: shadcnAdapter() });
        void client.window.setTitle(
          mode === 'picker' ? '选择文件' : mode === 'save' ? '另存为' : '文件系统'
        );
        void client.session
          .getPermissions()
          .then((perms) => {
            if (!ac.signal.aborted) {
              setGrantedPermissions(Array.isArray(perms) ? perms : []);
            }
          })
          .catch(() => {
            if (!ac.signal.aborted) {
              setGrantedPermissions(null);
            }
          });
      })
      .catch(() => {
        setSdkReady(false);
        unsubTheme = bindStandaloneTheme({ adapter: shadcnAdapter() });
        setIntentMessage('未能连接 Host SDK（独立窗口可浏览，Intent 不可用）');
      });
    return () => {
      ac.abort();
      unsubTheme?.();
      sdkRef.current?.dispose();
      sdkRef.current = null;
    };
  }, [mode]);

  const confirmPick = async () => {
    const client = sdkRef.current;
    if (!client || !intentSessionId || !requestId) {
      setIntentMessage('缺少 Intent Session 参数');
      return;
    }
    if (!browser.selectedResource || browser.selectedEntry?.kind === 'folder') {
      setIntentMessage('请选择文件（当前未选中文件）');
      return;
    }
    setIntentBusy(true);
    setIntentMessage(null);
    try {
      await client.resource.resolveIntent({
        intentSessionId,
        requestId,
        resources: [browser.selectedResource],
      });
      setIntentMessage('已确认选择（ResourceRef）');
      void client.window.requestClose();
    } catch (err) {
      setIntentMessage(err instanceof Error ? err.message : '确认失败');
    } finally {
      setIntentBusy(false);
    }
  };

  const cancelPick = async () => {
    const client = sdkRef.current;
    if (!client || !intentSessionId || !requestId) {
      setIntentMessage('缺少 Intent Session 参数');
      return;
    }
    setIntentBusy(true);
    setIntentMessage(null);
    try {
      await client.resource.cancelIntent({
        intentSessionId,
        requestId,
        reason: 'User cancelled picker',
      });
      void client.window.requestClose();
    } catch (err) {
      setIntentMessage(err instanceof Error ? err.message : '取消失败');
    } finally {
      setIntentBusy(false);
    }
  };

  const access = useMemo(() => resolveFilesystemAccess(grantedPermissions), [grantedPermissions]);

  return (
    <FsChrome
      mode={mode}
      browser={browser}
      access={access}
      sdkReady={sdkReady}
      intentBusy={intentBusy}
      intentMessage={intentMessage}
      paletteOpen={paletteOpen}
      setPaletteOpen={setPaletteOpen}
      paletteQuery={paletteQuery}
      setPaletteQuery={setPaletteQuery}
      previewOpen={previewOpen}
      setPreviewOpen={setPreviewOpen}
      onConfirmPick={() => void confirmPick()}
      onCancelPick={() => void cancelPick()}
    />
  );
}
