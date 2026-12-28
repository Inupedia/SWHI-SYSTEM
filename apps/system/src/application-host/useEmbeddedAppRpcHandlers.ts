import type { GrantedApp } from '@swhi/system-contracts';
import { selectGrantedApps, type SystemCore } from '@swhi/system-core';
import {
  broadcastClipboardDragState,
  captureClipboardPasteOrigin,
  clearCapturedClipboardOrigin,
} from '../clipboard/clipboard-target-registry';
import {
  closeActiveContextMenu,
  openWindowRpcContextMenu,
} from '../context-menu/context-menu-coordinator';
import type { WorkspaceController } from '../services/workspace-controller';
import {
  invokeRegisteredClientAiTool,
  notifyClientAiToolBridgeStateChanged,
} from '../spotlight/client-ai-tool-registry';
import { notifySpotlightBridgeStateChanged } from '../spotlight/command-dispatcher';
import { FilesIntentError } from './files-intent-router';
import type { HostRpcBridge } from './host-rpc-bridge';
import type { HostBridgeHandlers } from './host-rpc-types';
import { assertAuthorizedClientAiTool } from './iframe-sandbox';
import { toSdkActiveBusinessContext } from './useEmbeddedAppBridgeSync';

export interface BuildEmbeddedAppBridgeHandlersOptions {
  readonly core: SystemCore;
  readonly workspace: WorkspaceController;
  readonly windowId: string;
  readonly instanceId: string;
  readonly currentApp: GrantedApp;
  readonly isStale: () => boolean;
  readonly getBridge: () => HostRpcBridge | null;
  readonly getActiveBridgeRef: () => HostRpcBridge | null;
  readonly onMarkLoadSeen: () => void;
  readonly onConfirmedDisconnectedReset: () => void;
}

/**
 * Builds the stale-guarded `HostBridgeHandlers` table for an embedded application
 * window generation, keeping `EmbeddedAppHost.tsx` focused on lifecycle & DOM rendering.
 */
export function buildEmbeddedAppBridgeHandlers(
  opts: BuildEmbeddedAppBridgeHandlersOptions
): HostBridgeHandlers {
  const {
    core,
    workspace,
    windowId,
    instanceId,
    currentApp,
    isStale,
    getBridge,
    getActiveBridgeRef,
    onMarkLoadSeen,
    onConfirmedDisconnectedReset,
  } = opts;

  return {
    getTheme: () => workspace.getThemePayloadForApp(currentApp.manifest),
    getUserSummary: () => {
      if (isStale()) return null;
      const snap = workspace.getSnapshot();
      if (snap.session?.status !== 'authenticated' || !snap.session.user) return null;
      const u = snap.session.user;
      return {
        id: u.id,
        displayName: u.displayName,
        login: u.login,
        ...(u.enterpriseLogin ? { enterpriseLogin: u.enterpriseLogin } : {}),
        ...(u.avatar !== undefined ? { avatar: u.avatar } : {}),
        ...(u.avatarRevision !== undefined ? { avatarRevision: u.avatarRevision } : {}),
      };
    },
    getLaunchTicket: async () => {
      if (isStale()) {
        throw new Error('Stale window generation or session epoch');
      }
      return workspace.createLaunchTicket(currentApp.manifest.id);
    },
    getCurrentRoute: () => core.getState().windows[windowId]?.route ?? '/',
    onReady: () => {
      if (isStale()) return;
      core.markAppReady(instanceId);
    },
    onHandshakeFailed: (code, message) => {
      if (isStale()) return;
      core.markAppFailed(instanceId, code, message);
    },
    onSetTitle: (title) => {
      if (isStale()) return;
      core.setWindowTitle(windowId, title);
    },
    onRequestClose: () => {
      if (isStale()) return;
      window.dispatchEvent(
        new CustomEvent('swhi-window-action', { detail: { id: windowId, action: 'close' } })
      );
    },
    onMinimize: () => {
      if (isStale()) return;
      core.minimizeWindow(windowId);
    },
    onFocus: () => {
      if (isStale()) return;
      core.focusWindow(windowId);
    },
    onSetDirty: (dirty) => {
      if (isStale()) return;
      core.setWindowDirty(windowId, dirty);
    },
    onCreateNotification: async (input) => {
      if (isStale()) {
        throw new Error('Stale window generation or session epoch');
      }
      const created = await workspace.createNotification({
        sourceAppId: currentApp.manifest.id,
        title: input.title,
        body: input.body,
        action: input.route
          ? {
              kind: 'open-app',
              appId: currentApp.manifest.id,
              route: input.route,
              label: '查看详情',
            }
          : undefined,
      });
      return { id: created.id };
    },
    onPublishContext: (context) => {
      if (isStale()) return;
      core.publishContext(windowId, context);
    },
    onClearContext: () => {
      if (isStale()) return;
      core.clearContext(windowId);
    },
    onGetActiveBusinessContext: () => {
      if (isStale()) return null;
      const currentState = core.getState();
      return toSdkActiveBusinessContext(currentState, currentState.lastBusinessContext);
    },
    onSetSpotlightCommands: (commands) => {
      if (isStale()) return;
      core.setWindowCommands(windowId, commands);
    },
    onOpenSpotlight: () => {
      if (isStale()) return;
      core.setOverlay('spotlight');
    },
    onClipboardRecordCopy: ({ text }) => {
      if (isStale()) return;
      workspace.clipboard.recordCopy({
        text,
        sourceAppId: currentApp.manifest.id,
        sourceLabel: currentApp.manifest.name,
        sourceIcon: currentApp.manifest.icon,
      });
    },
    onOpenClipboard: () => {
      if (isStale()) return;
      if (core.getState().activeOverlay === 'clipboard') {
        core.setOverlay('none');
      } else {
        captureClipboardPasteOrigin(windowId);
        core.setOverlay('clipboard');
      }
    },
    onClipboardCompleteDrop: () => {
      if (isStale()) return;
      broadcastClipboardDragState({ active: false });
      clearCapturedClipboardOrigin();
      if (core.getState().activeOverlay === 'clipboard') core.setOverlay('none');
    },
    onContextMenuOpen: (payload) => {
      if (isStale()) return { opened: false, reason: 'inactive' };
      return openWindowRpcContextMenu({
        windowId,
        payload,
        core,
        workspace,
      });
    },
    onContextMenuClose: ({ menuId }) => {
      if (isStale()) return;
      closeActiveContextMenu({
        onlyWindowId: windowId,
        onlyMenuId: menuId,
        notifyWindowDismiss: false,
      });
    },
    onOpenApp: async ({ appId, route, clientTool }) => {
      if (isStale()) throw new Error('Stale window generation or session epoch');
      if (clientTool) {
        assertAuthorizedClientAiTool(selectGrantedApps(core.getState()), appId, clientTool.toolId);
      }
      const res = workspace.openDeepLink(appId, route ?? '/');
      if (!res.ok) throw new Error(res.error ?? '无法打开目标应用');
      if (clientTool) {
        const ctx = core.getState().activeContext;
        await invokeRegisteredClientAiTool({
          appId,
          toolId: clientTool.toolId,
          args: clientTool.args,
          activeContext: ctx?.appId === appId ? ctx.context : null,
        });
      }
    },
    onGetAiAvailability: () => {
      if (isStale()) throw new Error('Stale window generation or session epoch');
      return workspace.api.getAiAvailability(currentApp.manifest.id);
    },
    onSyncInvalidate: (input) => {
      if (isStale()) return;
      workspace.sync?.publishFromWindow({
        windowId,
        sourceAppId: currentApp.manifest.id,
        request: input,
      });
    },
    onConnectionStateChange: () => {
      if (isStale()) return;
      const bridge = getBridge();
      if (bridge) {
        notifySpotlightBridgeStateChanged(windowId, bridge.bridgeToken);
      }
      notifyClientAiToolBridgeStateChanged();
    },
    onLivenessRecovered: () => {
      const bridge = getBridge();
      if (isStale() || !bridge || getActiveBridgeRef() !== bridge || bridge.isDisposed()) return;
      onMarkLoadSeen();
    },
    onConfirmedDisconnected: () => {
      const bridge = getBridge();
      if (isStale() || !bridge || getActiveBridgeRef() !== bridge || bridge.isDisposed()) return;
      workspace.filesIntentRouter.cancelByCallerInstance(instanceId, 'iframe_disconnected');
      onConfirmedDisconnectedReset();
    },
    onFactoryRefreshCatalog: async () => {
      if (isStale()) {
        throw new Error('Stale window generation or session epoch');
      }
      await workspace.refreshCatalog();
    },
    onFactoryOpenPreview: async ({ previewId }) => {
      if (isStale()) {
        throw new Error('Stale window generation or session epoch');
      }
      await workspace.openPreview(previewId);
    },
    onFilesPick: async (input) => {
      if (isStale()) {
        throw new FilesIntentError('DISCONNECTED', 'Stale window generation or session epoch');
      }
      return workspace.filesIntentRouter.startPick(
        {
          callerAppId: currentApp.manifest.id,
          callerInstanceId: instanceId,
        },
        input
      );
    },
    onFilesOpen: ({ ref }) => {
      if (isStale()) {
        throw new FilesIntentError('DISCONNECTED', 'Stale window generation or session epoch');
      }
      workspace.filesIntentRouter.openReference('open', ref);
    },
    onFilesPreview: ({ ref }) => {
      if (isStale()) {
        throw new FilesIntentError('DISCONNECTED', 'Stale window generation or session epoch');
      }
      workspace.filesIntentRouter.openReference('preview', ref);
    },
    onFilesReveal: ({ ref }) => {
      if (isStale()) {
        throw new FilesIntentError('DISCONNECTED', 'Stale window generation or session epoch');
      }
      workspace.filesIntentRouter.openReference('reveal', ref);
    },
    onFilesIntentResolve: (payload) => {
      if (isStale()) {
        throw new FilesIntentError('DISCONNECTED', 'Stale window generation or session epoch');
      }
      workspace.filesIntentRouter.resolvePickIntent(currentApp.manifest.id, payload);
    },
    onFilesIntentCancel: (payload) => {
      if (isStale()) {
        throw new FilesIntentError('DISCONNECTED', 'Stale window generation or session epoch');
      }
      workspace.filesIntentRouter.cancelPickIntent(currentApp.manifest.id, payload);
    },
  };
}
