import { SafeRelativeRouteSchema, type FileRef } from '@swhi/system-contracts';
import type { SystemCore } from '@swhi/system-core';
import {
  FILES_WORKSPACE_APP_ID,
  FilesIntentRouter,
  type QuickFilePickRequest,
} from '../application-host/files-intent-router';

export function executeWorkspaceDeepLink(
  core: SystemCore,
  appId: string,
  route: string
): { ok: true } | { ok: false; error: string } {
  const routeCheck = SafeRelativeRouteSchema.safeParse(route);
  if (!routeCheck.success) {
    return { ok: false, error: '无效的深链路由参数，已拒绝跳转' };
  }
  const launched = core.launchApp(appId, { route: routeCheck.data });
  if (!launched.ok) {
    const error =
      launched.code === 'APP_UNAUTHORIZED'
        ? `未找到或无权访问应用「${appId}」`
        : launched.code === 'APP_DISABLED'
          ? `应用「${appId}」当前已被停用`
          : launched.message;
    return { ok: false, error };
  }
  return { ok: true };
}

export function createWorkspaceFilesIntentRouter(input: {
  core: SystemCore;
  getActiveFilePickRequest: () => QuickFilePickRequest | null;
  setActiveFilePreviewRef: (ref: FileRef | null) => void;
  setActiveFilePickRequest: (req: QuickFilePickRequest | null) => void;
}): FilesIntentRouter {
  const { core, getActiveFilePickRequest, setActiveFilePreviewRef, setActiveFilePickRequest } =
    input;
  return new FilesIntentRouter({
    host: {
      isFilesWorkspaceEnabled: () => {
        const entry = core.getState().catalog[FILES_WORKSPACE_APP_ID];
        return Boolean(entry && entry.enabled);
      },
      launchFilesWorkspace: (route) => {
        const res = core.launchApp(FILES_WORKSPACE_APP_ID, { route });
        return res.ok ? { ok: true } : { ok: false, code: res.code, message: res.message };
      },
      notifyFilesWorkspaceIfOpen: (route) => {
        const filesWin = Object.values(core.getState().windows).find(
          (w) => w.appId === FILES_WORKSPACE_APP_ID && w.runtimeState !== 'unloaded'
        );
        if (filesWin) {
          core.setWindowRoute(filesWin.id, route);
        }
      },
      openQuickPreview: (ref) => setActiveFilePreviewRef(ref),
      openQuickPicker: (request) => setActiveFilePickRequest(request),
      cancelQuickPicker: (intentSessionId) => {
        if (getActiveFilePickRequest()?.intentSessionId === intentSessionId) {
          setActiveFilePickRequest(null);
        }
      },
    },
  });
}
