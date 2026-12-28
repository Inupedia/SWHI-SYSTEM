import { useCallback, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import type { ConversationSummary, FileAccessTier, FileRef, MessageItem, MessageSegment } from '@swhi/system-contracts';
import type { WorkspaceClient } from '@swhi/system-sdk';
import {
  createTaskFromMessageBff,
  MessageApiError,
  sendMessage,
  uploadMessageAttachment,
  type MessageAuthSession,
} from './api';
import {
  dedupeFileRefs,
  extractMentionsFromSegments,
  segmentsToPlainText,
} from './chat-format';
import type { DisplayMessageItem } from './MessageTimeline';
import { mergeMessagesById as mergeById } from './useMessageStream';
import type { CreateChatTaskPayload } from './CreateTaskDialog';
import { buildTodoMessageSegments, createClientMessageId } from './slash-commands';
import {
  buildAttachmentGrantFields,
  draftHasFileRefs,
  type ChatFileExpiryPreset,
} from './FileSharePermissionBar';
import { getEffectiveBusinessContextForAgentChat } from './useActiveBusinessContextPill';

export interface ConversationDraft {
  segments: MessageSegment[];
  attachments: FileRef[];
  replyToMessageId: string | null;
  attachmentAccessTier?: FileAccessTier;
  attachmentExpiryHours?: ChatFileExpiryPreset;
  revision: number;
}

export const EMPTY_DRAFT: ConversationDraft = {
  segments: [],
  attachments: [],
  replyToMessageId: null,
  revision: 0,
};

function isDraftEmpty(d: ConversationDraft | undefined): boolean {
  if (!d) return true;
  return segmentsToPlainText(d.segments).trim().length === 0 && d.attachments.length === 0;
}

export function useMessageDispatch(params: {
  sdkRef: MutableRefObject<WorkspaceClient | null>;
  syncedSeqByConvRef: MutableRefObject<Record<string, number>>;
  authSession: MessageAuthSession | null;
  activeConvId: string | null;
  activeConversation: ConversationSummary | null;
  activeDraft: ConversationDraft;
  canSend: boolean;
  setMessagesByConv: Dispatch<SetStateAction<Record<string, MessageItem[]>>>;
  setPendingByConv: Dispatch<SetStateAction<Record<string, DisplayMessageItem[]>>>;
  setDraftsByConv: Dispatch<SetStateAction<Record<string, ConversationDraft>>>;
  setEditorSyncNonce: Dispatch<SetStateAction<number>>;
  updateDraft: (
    convId: string,
    updater: (prev: ConversationDraft) => Omit<ConversationDraft, 'revision'>
  ) => void;
  refreshConversations: () => Promise<void>;
  onSentConfirmed?: (convId: string, confirmed: MessageItem) => void;
  onStopTyping?: (convId: string) => void;
  onDraftCleared?: (convId: string) => void;
  notifyStatus: (msg: string) => void;
}) {
  const {
    sdkRef,
    syncedSeqByConvRef,
    authSession,
    activeConvId,
    activeConversation,
    activeDraft,
    canSend,
    setMessagesByConv,
    setPendingByConv,
    setDraftsByConv,
    setEditorSyncNonce,
    updateDraft,
    refreshConversations,
    onSentConfirmed,
    onStopTyping,
    onDraftCleared,
    notifyStatus,
  } = params;

  const handlePickFiles = useCallback(async () => {
    const sdk = sdkRef.current;
    if (!sdk || !activeConvId) {
      notifyStatus('请在桌面环境内打开即时通讯以调用统一文件选择器');
      return;
    }
    const targetConvId = activeConvId;
    try {
      const picked = await sdk.files.pick({
        multiple: true,
        projectId: activeConversation?.projectId ?? undefined,
        purpose: 'reference',
      });
      if (picked.status === 'selected' && picked.refs.length > 0) {
        updateDraft(targetConvId, (prev) => ({
          ...prev,
          attachments: dedupeFileRefs([...prev.attachments, ...picked.refs]),
        }));
      }
    } catch (err) {
      notifyStatus(err instanceof Error ? err.message : '打开文件选择器失败');
    }
  }, [activeConvId, activeConversation?.projectId, notifyStatus, sdkRef, updateDraft]);

  const handleEditFailedMessage = useCallback(
    (failedMsg: DisplayMessageItem) => {
      const cid = failedMsg.conversationId;
      const segments: MessageSegment[] =
        failedMsg.segments?.length ? failedMsg.segments : failedMsg.body ? [{ kind: 'text', text: failedMsg.body }] : [];
      setDraftsByConv((prev) => ({
        ...prev,
        [cid]: {
          segments,
          attachments: failedMsg.attachments,
          replyToMessageId: failedMsg.replyToMessageId ?? null,
          attachmentAccessTier: failedMsg.attachmentAccessTier,
          revision: (prev[cid]?.revision ?? 0) + 1,
        },
      }));
      setPendingByConv((prev) => ({
        ...prev,
        [cid]: (prev[cid] ?? []).filter((p) => p.clientMessageId !== failedMsg.clientMessageId),
      }));
      setEditorSyncNonce((n) => n + 1);
    },
    [setDraftsByConv, setEditorSyncNonce, setPendingByConv]
  );

  const handleDiscardFailedMessage = useCallback(
    (failedMsg: DisplayMessageItem) => {
      setPendingByConv((prev) => ({
        ...prev,
        [failedMsg.conversationId]: (prev[failedMsg.conversationId] ?? []).filter(
          (p) => p.clientMessageId !== failedMsg.clientMessageId
        ),
      }));
    },
    [setPendingByConv]
  );

  const dispatchMessage = useCallback(
    async (convId: string, optimistic: DisplayMessageItem): Promise<MessageItem | null> => {
      const clientMessageId = optimistic.clientMessageId!;
      try {
        const agentContext = getEffectiveBusinessContextForAgentChat(activeConversation);
        const confirmed = await sendMessage(convId, {
          body: optimistic.body,
          ...(optimistic.segments && optimistic.segments.length > 0
            ? { segments: optimistic.segments }
            : {}),
          mentions: optimistic.mentions,
          attachments: optimistic.attachments,
          ...(optimistic.attachmentAccessTier ? { attachmentAccessTier: optimistic.attachmentAccessTier } : {}),
          ...(optimistic.attachmentExpiresAt ? { attachmentExpiresAt: optimistic.attachmentExpiresAt } : {}),
          ...(optimistic.replyToMessageId ? { replyToMessageId: optimistic.replyToMessageId } : {}),
          ...(agentContext ? { activeContext: agentContext } : {}),
          clientMessageId,
        });
        setPendingByConv((prev) => ({
          ...prev,
          [convId]: (prev[convId] ?? []).filter((p) => p.clientMessageId !== clientMessageId),
        }));
        setMessagesByConv((prev) => ({
          ...prev,
          [convId]: mergeById(prev[convId] ?? [], [confirmed]),
        }));
        syncedSeqByConvRef.current[convId] = Math.max(
          syncedSeqByConvRef.current[convId] ?? 0,
          confirmed.seq
        );
        if (onSentConfirmed) {
          onSentConfirmed(convId, confirmed);
        } else {
          void refreshConversations();
        }
        return confirmed;
      } catch (err) {
        const msg = err instanceof Error ? err.message : '发送失败';
        const isValidation4xx =
          err instanceof MessageApiError &&
          (err.status === 400 || err.status === 413 || err.status === 422);
        if (isValidation4xx) {
          notifyStatus(msg);
          let restored = false;
          setDraftsByConv((prev) => {
            if (!isDraftEmpty(prev[convId])) return prev;
            restored = true;
            const segments: MessageSegment[] =
              optimistic.segments && optimistic.segments.length > 0
                ? optimistic.segments
                : optimistic.body
                  ? [{ kind: 'text', text: optimistic.body }]
                  : [];
            return {
              ...prev,
              [convId]: {
                segments,
                attachments: optimistic.attachments,
                replyToMessageId: optimistic.replyToMessageId ?? null,
                revision: (prev[convId]?.revision ?? 0) + 1,
              },
            };
          });
          if (restored) {
            setPendingByConv((prev) => ({
              ...prev,
              [convId]: (prev[convId] ?? []).filter((p) => p.clientMessageId !== clientMessageId),
            }));
            setEditorSyncNonce((n) => n + 1);
            return null;
          }
        }
        setPendingByConv((prev) => ({
          ...prev,
          [convId]: (prev[convId] ?? []).map((p) =>
            p.clientMessageId === clientMessageId
              ? { ...p, sendState: 'failed', sendError: msg }
              : p
          ),
        }));
        return null;
      }
    },
    [activeConversation, notifyStatus, onSentConfirmed, refreshConversations, setDraftsByConv, setEditorSyncNonce, setMessagesByConv, setPendingByConv, syncedSeqByConvRef]
  );

  const handleSend = useCallback((): boolean => {
    const targetConvId = activeConvId;
    const user = authSession?.user;
    if (!targetConvId || !user || !canSend) return false;
    const snapshot = activeDraft;
    const bodyText = segmentsToPlainText(snapshot.segments).trim();
    if (snapshot.attachments.length > 20 || snapshot.segments.length > 100) {
      notifyStatus(snapshot.attachments.length > 20 ? '每条消息最多附 20 个文件，请分批发送' : '引用过多，请分段发送');
      return false;
    }
    if (extractMentionsFromSegments(snapshot.segments).length > 30) {
      notifyStatus('每条消息最多引用 30 个不同对象，请分段发送');
      return false;
    }
    if (bodyText.length > 8000 || snapshot.segments.some(s => s.kind === 'text' && s.text.length > 8000)) {
      notifyStatus('消息超过 8000 字，请精简或分段发送');
      return false;
    }
    const clientMessageId = createClientMessageId();
    const grantFields = draftHasFileRefs(snapshot.attachments, snapshot.segments)
      ? buildAttachmentGrantFields(snapshot.attachmentAccessTier, snapshot.attachmentExpiryHours)
      : {};
    const optimistic: DisplayMessageItem = {
      id: `pending:${clientMessageId}`,
      seq: Number.MAX_SAFE_INTEGER - 1,
      conversationId: targetConvId,
      senderUserId: user.id,
      senderDisplayName: user.displayName,
      body: bodyText,
      segments: snapshot.segments,
      mentions: extractMentionsFromSegments(snapshot.segments),
      attachments: dedupeFileRefs(snapshot.attachments),
      ...grantFields,
      replyToMessageId: snapshot.replyToMessageId,
      linkedTaskId: null,
      clientMessageId,
      createdAt: new Date().toISOString(),
      sendState: 'sending',
    };
    const sentRevision = snapshot.revision;
    setPendingByConv((prev) => ({
      ...prev,
      [targetConvId]: [...(prev[targetConvId] ?? []), optimistic],
    }));
    setDraftsByConv((prev) => {
      const current = prev[targetConvId];
      if (current && current.revision !== sentRevision) return prev;
      return { ...prev, [targetConvId]: { ...EMPTY_DRAFT, revision: sentRevision + 1 } };
    });
    onStopTyping?.(targetConvId);
    onDraftCleared?.(targetConvId);
    void dispatchMessage(targetConvId, optimistic);
    return true;
  }, [activeConvId, activeDraft, authSession, canSend, dispatchMessage, notifyStatus, onDraftCleared, onStopTyping, setDraftsByConv, setPendingByConv]);

  const handleRetrySend = useCallback(
    (failedMsg: DisplayMessageItem) => {
      if (!failedMsg.clientMessageId) return;
      const retryItem: DisplayMessageItem = {
        ...failedMsg,
        sendState: 'sending',
        sendError: undefined,
      };
      setPendingByConv((prev) => ({
        ...prev,
        [failedMsg.conversationId]: (prev[failedMsg.conversationId] ?? []).map((p) =>
          p.clientMessageId === failedMsg.clientMessageId ? retryItem : p
        ),
      }));
      void dispatchMessage(failedMsg.conversationId, retryItem);
    },
    [dispatchMessage, setPendingByConv]
  );

  const handleConvertToTask = useCallback(
    async (msg: MessageItem, payload: CreateChatTaskPayload): Promise<string | null> => {
      try {
        const res = await createTaskFromMessageBff(msg.id, {
          title: payload.title.trim(),
          priority: payload.priority,
          ...(payload.assigneeUserId ? { assigneeUserId: payload.assigneeUserId } : {}),
          ...(payload.dueAt ? { dueAt: payload.dueAt } : {}),
          operationId: `msg-task:${msg.id}`,
        });
        setMessagesByConv((prev) => ({
          ...prev,
          [msg.conversationId]: (prev[msg.conversationId] ?? []).map((m) =>
            m.id === msg.id ? { ...m, linkedTaskId: res.taskId } : m
          ),
        }));
        notifyStatus('已创建协作任务并关联消息');
        return res.taskId;
      } catch (err) {
        notifyStatus(err instanceof Error ? err.message : '转为协作任务失败');
        return null;
      }
    },
    [notifyStatus, setMessagesByConv]
  );

  const clearActiveDraft = useCallback(() => {
    if (!activeConvId) return;
    setDraftsByConv((prev) => ({
      ...prev,
      [activeConvId]: { ...EMPTY_DRAFT, revision: (prev[activeConvId]?.revision ?? 0) + 1 },
    }));
    onStopTyping?.(activeConvId);
    onDraftCleared?.(activeConvId);
  }, [activeConvId, onDraftCleared, onStopTyping, setDraftsByConv]);

  const handleCreateTodoMessage = useCallback(
    async (
      payload: CreateChatTaskPayload,
      opts?: { segments?: MessageSegment[]; assigneeLabel?: string; clearDraft?: boolean }
    ): Promise<{ messageId: string; taskId: string } | null> => {
      const targetConvId = activeConvId;
      const user = authSession?.user;
      if (!targetConvId || !user) return null;
      const title = payload.title.trim();
      if (!title) return null;

      const segments =
        opts?.segments ??
        buildTodoMessageSegments(title, payload.assigneeUserId, opts?.assigneeLabel);
      const clientMessageId = createClientMessageId();
      const attachments = opts?.clearDraft ? dedupeFileRefs(activeDraft.attachments) : [];
      const replyToMessageId = opts?.clearDraft ? activeDraft.replyToMessageId : null;
      const grantFields =
        opts?.clearDraft && draftHasFileRefs(attachments, segments)
          ? buildAttachmentGrantFields(activeDraft.attachmentAccessTier, activeDraft.attachmentExpiryHours)
          : {};
      const optimistic: DisplayMessageItem = {
        id: `pending:${clientMessageId}`,
        seq: Number.MAX_SAFE_INTEGER - 1,
        conversationId: targetConvId,
        senderUserId: user.id,
        senderDisplayName: user.displayName,
        body: segmentsToPlainText(segments).trim(),
        segments,
        mentions: extractMentionsFromSegments(segments),
        attachments,
        ...grantFields,
        replyToMessageId,
        linkedTaskId: null,
        clientMessageId,
        createdAt: new Date().toISOString(),
        sendState: 'sending',
      };
      setPendingByConv((prev) => ({
        ...prev,
        [targetConvId]: [...(prev[targetConvId] ?? []), optimistic],
      }));
      if (opts?.clearDraft) clearActiveDraft();
      const confirmed = await dispatchMessage(targetConvId, optimistic);
      if (!confirmed) return null;
      const taskId = await handleConvertToTask(confirmed, { ...payload, title });
      return taskId ? { messageId: confirmed.id, taskId } : null;
    },
    [activeConvId, activeDraft.attachmentAccessTier, activeDraft.attachmentExpiryHours, activeDraft.attachments, activeDraft.replyToMessageId, authSession?.user, clearActiveDraft, dispatchMessage, handleConvertToTask, setPendingByConv]
  );

  const previewFile = useCallback(
    (fileRef: FileRef) => {
      const sdk = sdkRef.current;
      if (!sdk) { notifyStatus('请在桌面环境内打开即时通讯以预览文件'); return; }
      void sdk.files.preview({ ref: fileRef }).catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : '';
        if (/forbidden|403|权限/i.test(msg)) notifyStatus('无权预览该文件');
        else if (/version|conflict|409|404/i.test(msg)) notifyStatus('该固定版本已失效或不存在，请联系发送人确认');
        else notifyStatus(msg || '文件预览打开失败，请稍后重试');
      });
    },
    [notifyStatus, sdkRef]
  );

  const revealFile = useCallback(
    (fileRef: FileRef) => {
      const sdk = sdkRef.current;
      if (!sdk) { notifyStatus('请在桌面环境内打开即时通讯以在文件中心定位'); return; }
      void sdk.files.reveal({ ref: fileRef }).catch((err: unknown) => {
        notifyStatus(err instanceof Error ? err.message : '无法在文件中心定位该文件');
      });
    },
    [notifyStatus, sdkRef]
  );

  const openApp = useCallback(
    (appId: string, route?: string) => {
      const sdk = sdkRef.current;
      if (!sdk) { notifyStatus('请在桌面环境内打开即时通讯以跨应用跳转'); return; }
      void sdk.navigation.openApp({ appId, ...(route ? { route } : {}) }).catch((err: unknown) => {
        notifyStatus(err instanceof Error ? err.message : '无法打开目标应用');
      });
    },
    [notifyStatus, sdkRef]
  );

  const handleAttachFileRefs = useCallback(
    (refs: FileRef[], names: string[] = []) => {
      if (!activeConvId || refs.length === 0) return;
      updateDraft(activeConvId, (prev) => ({
        ...prev,
        attachments: dedupeFileRefs([...prev.attachments, ...refs]),
      }));
      const label =
        refs.length === 1 && names[0]
          ? `已粘贴文件「${names[0]}」作为附件`
          : `已粘贴 ${refs.length} 个文件作为附件`;
      notifyStatus(label);
    },
    [activeConvId, notifyStatus, updateDraft]
  );

  const handleUploadFiles = useCallback(
    async (files: File[]) => {
      if (!activeConvId || files.length === 0) return;
      const targetConvId = activeConvId;
      const uploaded: FileRef[] = [];
      for (const f of files.slice(0, 10)) {
        try {
          const res = await uploadMessageAttachment(targetConvId, f);
          if (res.ref) uploaded.push(res.ref);
        } catch (err) {
          notifyStatus(err instanceof Error ? err.message : `上传「${f.name}」失败`);
        }
      }
      if (uploaded.length > 0) {
        updateDraft(targetConvId, (prev) => ({
          ...prev,
          attachments: dedupeFileRefs([...prev.attachments, ...uploaded]),
        }));
        notifyStatus(`已上传 ${uploaded.length} 个文件至文件中心并添加为附件`);
      }
    },
    [activeConvId, notifyStatus, updateDraft]
  );

  return {
    handlePickFiles,
    handleAttachFileRefs,
    handleUploadFiles,
    handleSend,
    handleRetrySend,
    handleEditFailedMessage,
    handleDiscardFailedMessage,
    handleConvertToTask,
    handleCreateTodoMessage,
    clearActiveDraft,
    previewFile,
    revealFile,
    openApp,
  };
}
