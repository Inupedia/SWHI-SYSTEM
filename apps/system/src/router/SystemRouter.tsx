import React, { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useSearchParams } from 'react-router-dom';
import { Loader2 } from '@swhi/system-ui/icons';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { DesktopShell } from '../desktop/DesktopShell';
import { LoginScreen } from '../login/LoginScreen';

const OpenDeepLinkRoute: React.FC = () => {
  const [params] = useSearchParams();
  const workspace = useWorkspace();
  const status = useWorkspaceSnapshot((s) => s.session?.status ?? 'unauthenticated');

  const appId = params.get('app') ?? '';
  const route = params.get('route') ?? '/';

  useEffect(() => {
    if (!appId) {
      workspace.setBanner('error', '缺少应用标识参数（app）');
      return;
    }
    if (status === 'unauthenticated' || status === 'locked') {
      workspace.savePendingDeepLink(appId, route);
    } else if (status === 'authenticated') {
      workspace.openDeepLink(appId, route);
    }
  }, [appId, route, status, workspace]);

  if (status === 'unauthenticated') {
    return <Navigate to="/login" replace />;
  }
  return <Navigate to="/desktop" replace />;
};

const ProtectedDesktopRoute: React.FC = () => {
  const status = useWorkspaceSnapshot((s) => s.session?.status ?? 'unauthenticated');
  const sessionEpoch = useWorkspaceSnapshot((s) => s.sessionEpoch);
  const userId = useWorkspaceSnapshot((s) => s.session?.user?.id ?? 'anon');
  if (status === 'unauthenticated') {
    return <Navigate to="/login" replace />;
  }
  return <DesktopShell key={`${sessionEpoch}:${userId}`} />;
};

const LoginRoute: React.FC = () => {
  const status = useWorkspaceSnapshot((s) => s.session?.status ?? 'unauthenticated');
  const sessionHydrating = useWorkspaceSnapshot((s) => s.sessionHydrating);
  if ((status === 'authenticated' && !sessionHydrating) || status === 'locked') {
    return <Navigate to="/desktop" replace />;
  }
  return <LoginScreen />;
};

export const SystemRouter: React.FC = () => {
  const booting = useWorkspaceSnapshot((s) => s.booting);

  if (booting) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-3 bg-background text-foreground">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
        <div className="text-caption text-muted-foreground">正在初始化 SWHI 数字工作空间…</div>
      </div>
    );
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginRoute />} />
        <Route path="/desktop" element={<ProtectedDesktopRoute />} />
        <Route path="/open" element={<OpenDeepLinkRoute />} />
        <Route path="*" element={<Navigate to="/desktop" replace />} />
      </Routes>
    </BrowserRouter>
  );
};
