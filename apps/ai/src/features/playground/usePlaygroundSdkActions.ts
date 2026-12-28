import { useCallback, useState } from 'react';
import type {
  AiClientAction,
  AppId,
  FileRef,
  SdkActiveBusinessContext,
} from '@swhi/system-contracts';
import type { WorkspaceClient } from '@swhi/system-sdk';
import { copyTextToClipboard, notify } from '@swhi/system-ui';
import { describeAiError } from '../../api';
import {
  buildFileRefKey,
  resolveContextDeepLinkRoute,
  type AttachedWorkbenchFile,
} from '../shared/ai-labels';

export interface UsePlaygroundSdkActionsParams {
  workspaceClient: WorkspaceClient | null;
  sdkCapabilities: readonly string[];
  effectiveBusinessContext: SdkActiveBusinessContext | null;
  activeAgentName?: string;
}

export function usePlaygroundSdkActions({
  workspaceClient,
  sdkCapabilities,
  effectiveBusinessContext,
  activeAgentName,
}: UsePlaygroundSdkActionsParams) {
  const [attachedFiles, setAttachedFiles] = useState<AttachedWorkbenchFile[]>([]);
  const [pickingFiles, setPickingFiles] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const canPickFiles = Boolean(workspaceClient && sdkCapabilities.includes('files:pick'));
  const canPreviewFiles = Boolean(workspaceClient && sdkCapabilities.includes('files:preview'));
  const canOpenApps = Boolean(workspaceClient && sdkCapabilities.includes('navigation:open-app'));

  const handlePickFiles = useCallback(async () => {
    if (!workspaceClient || !canPickFiles || pickingFiles) return;
    setPickingFiles(true);
    try {
      const ctxProjectId =
        effectiveBusinessContext?.context.type === 'project'
          ? effectiveBusinessContext.context.id
          : typeof effectiveBusinessContext?.context.attributes?.projectId === 'string'
            ? effectiveBusinessContext.context.attributes.projectId
            : undefined;

      const res = await workspaceClient.files.pick({
        purpose: 'reference',
        multiple: true,
        ...(ctxProjectId ? { projectId: ctxProjectId } : {}),
      });
      if (res.status === 'selected' && res.refs.length > 0) {
        setAttachedFiles((prev) => {
          const map = new Map(prev.map((item) => [item.key, item]));
          for (const ref of res.refs) {
            const key = buildFileRefKey(ref);
            if (!map.has(key)) {
              const shortId = ref.resourceId.slice(0, 8);
              const modeSuffix = ref.revision.mode === 'pinned' ? '锁定版本' : '最新版本';
              map.set(key, {
                key,
                ref,
                label: `文件 ${shortId} · ${modeSuffix}`,
              });
            }
          }
          return Array.from(map.values()).slice(0, 20);
        });
      }
    } catch (err) {
      notify.error(describeAiError(err));
    } finally {
      setPickingFiles(false);
    }
  }, [canPickFiles, effectiveBusinessContext, pickingFiles, workspaceClient]);

  const handleRemoveAttachedFile = useCallback((key: string) => {
    setAttachedFiles((prev) => prev.filter((f) => f.key !== key));
  }, []);

  const handlePreviewFile = useCallback(
    (ref: FileRef) => {
      if (!workspaceClient || !sdkCapabilities.includes('files:preview')) return;
      void workspaceClient.files.preview({ ref }).catch((err) => notify.error(describeAiError(err)));
    },
    [sdkCapabilities, workspaceClient]
  );

  const handleRevealFile = useCallback(
    (ref: FileRef) => {
      if (!workspaceClient || !sdkCapabilities.includes('files:reveal')) return;
      void workspaceClient.files.reveal({ ref }).catch((err) => notify.error(describeAiError(err)));
    },
    [sdkCapabilities, workspaceClient]
  );

  const handleOpenApp = useCallback(
    (targetAppId: string, route?: string) => {
      if (!workspaceClient || !sdkCapabilities.includes('navigation:open-app')) return;
      void workspaceClient.navigation
        .openApp({ appId: targetAppId as AppId, ...(route ? { route } : {}) })
        .catch((err) => notify.error(describeAiError(err)));
    },
    [sdkCapabilities, workspaceClient]
  );

  const handleOpenContextSource = useCallback(
    (ctx: NonNullable<SdkActiveBusinessContext>) => {
      handleOpenApp(ctx.appId, resolveContextDeepLinkRoute(ctx));
    },
    [handleOpenApp]
  );

  const handleShareToMessage = useCallback(
    async (text: string) => {
      const agentLabel = activeAgentName ?? 'AI 工作台';
      const formatted = `【${agentLabel} · 工作台结论】\n${text.trim()}`;
      try {
        if (workspaceClient?.clipboard?.writeText) {
          await workspaceClient.clipboard.writeText(formatted);
        } else {
          await copyTextToClipboard(formatted);
        }
      } catch {
        await copyTextToClipboard(formatted);
      }
      if (canOpenApps && workspaceClient) {
        void workspaceClient.navigation
          .openApp({ appId: 'system.message' })
          .then(() => {
            notify.success('已写入剪贴板并打开即时通讯，选择会话粘贴即可发送');
          })
          .catch((err) => notify.error(describeAiError(err)));
      } else {
        notify.success('已复制工作台结论到剪贴板');
      }
    },
    [activeAgentName, canOpenApps, workspaceClient]
  );

  const handleOpenDirectory = useCallback(
    (locationId: string, folderId?: string | null) => {
      const route = folderId
        ? `/location/${encodeURIComponent(locationId)}/folder/${encodeURIComponent(folderId)}`
        : `/location/${encodeURIComponent(locationId)}`;
      handleOpenApp('files.workspace', route);
    },
    [handleOpenApp]
  );

  const handleRunClientAction = useCallback(
    (action: AiClientAction) => {
      if (action.type === 'files.preview' && action.fileRef) handlePreviewFile(action.fileRef);
      else if (action.type === 'files.reveal' && action.fileRef) handleRevealFile(action.fileRef);
      else if (action.type === 'files.open_directory' && action.locationId)
        handleOpenDirectory(action.locationId, action.folderId);
      else if (action.type === 'app.open' && action.appId)
        handleOpenApp(action.appId, action.route);
    },
    [handleOpenApp, handleOpenDirectory, handlePreviewFile, handleRevealFile]
  );

  const handleCopy = useCallback((id: string, text: string) => {
    void copyTextToClipboard(text).then((ok) => {
      if (!ok) return;
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1600);
    });
  }, []);

  return {
    attachedFiles,
    setAttachedFiles,
    pickingFiles,
    canPickFiles,
    canPreviewFiles,
    canOpenApps,
    copiedId,
    handlePickFiles,
    handleRemoveAttachedFile,
    handlePreviewFile,
    handleRevealFile,
    handleOpenApp,
    handleOpenContextSource,
    handleShareToMessage,
    handleOpenDirectory,
    handleRunClientAction,
    handleCopy,
  };
}
