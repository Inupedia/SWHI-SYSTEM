import {
  useCallback,
  useEffect,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import {
  serializeFileRefsForClipboard,
  type ConversationKind,
  type ConversationSummary,
  type FileAccessTier,
  type MessageItem,
  type MessageSegment,
  type UpdateConversationInfoInput,
  type UpdateConversationMemberSettingsInput,
} from '@swhi/system-contracts';
import { copyTextToClipboard } from '@swhi/system-ui';
import {
  createConversation,
  editMessage,
  forwardMessages,
  recallMessage,
  toggleMessageReaction,
  updateConversationInfo,
  updateConversationSettings,
} from './api';
import {
  extractMentionsFromSegments,
  formatMessageSummary,
  segmentsToPlainText,
  sortConversationsPinnedFirst,
} from './chat-format';
import { EMPTY_DRAFT, type ConversationDraft } from './useMessageDispatch';
import { buildAttachmentGrantFields, draftHasFileRefs } from './FileSharePermissionBar';
import { mergeMessagesById as mergeById } from './useMessageStream';

export function useConversationActions(params: {
  activeConvId: string | null;
  activeDraft: ConversationDraft;
  conversations: readonly ConversationSummary[];
  setActiveConvId: Dispatch<SetStateAction<string | null>>;
  setConversations: Dispatch<SetStateAction<ConversationSummary[]>>;
  setMessagesByConv: Dispatch<SetStateAction<Record<string, MessageItem[]>>>;
  setDraftsByConv: Dispatch<SetStateAction<Record<string, ConversationDraft>>>;
  setReactionsByMsg: Dispatch<SetStateAction<Record<string, Record<string, number>>>>;
  setEditorSyncNonce: Dispatch<SetStateAction<number>>;
  refreshConversations: () => Promise<void>;
  notifyStatus: (msg: string) => void;
}) {
  const {
    activeConvId,
    activeDraft,
    conversations,
    setActiveConvId,
    setConversations,
    setMessagesByConv,
    setDraftsByConv,
    setReactionsByMsg,
    setEditorSyncNonce,
    refreshConversations,
    notifyStatus,
  } = params;

  const [editingMessage, setEditingMessage] = useState<MessageItem | null>(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedMessageIds, setSelectedMessageIds] = useState<string[]>([]);
  const [forwardTargets, setForwardTargets] = useState<MessageItem[]>([]);

  useEffect(() => {
    setEditingMessage(null);
    setSelectionMode(false);
    setSelectedMessageIds([]);
  }, [activeConvId]);

  const startEditingMessage = useCallback(
    (msg: MessageItem) => {
      const cid = msg.conversationId;
      const segments: MessageSegment[] =
        msg.segments && msg.segments.length > 0
          ? msg.segments
          : msg.body
            ? [{ kind: 'text', text: msg.body }]
            : [];
      setEditingMessage(msg);
      setSelectionMode(false);
      setSelectedMessageIds([]);
      setDraftsByConv((prev) => ({
        ...prev,
        [cid]: {
          segments,
          attachments: [],
          replyToMessageId: null,
          revision: (prev[cid]?.revision ?? 0) + 1,
        },
      }));
      setEditorSyncNonce((n) => n + 1);
    },
    [setDraftsByConv, setEditorSyncNonce]
  );

  const cancelEditingMessage = useCallback(() => {
    if (!editingMessage) return;
    const cid = editingMessage.conversationId;
    setEditingMessage(null);
    setDraftsByConv((prev) => ({
      ...prev,
      [cid]: { ...EMPTY_DRAFT, revision: (prev[cid]?.revision ?? 0) + 1 },
    }));
    setEditorSyncNonce((n) => n + 1);
  }, [editingMessage, setDraftsByConv, setEditorSyncNonce]);

  const submitEditMessage = useCallback(async (): Promise<boolean> => {
    if (!editingMessage) return false;
    const bodyText = segmentsToPlainText(activeDraft.segments).trim();
    const mentions = extractMentionsFromSegments(activeDraft.segments);
    if (!bodyText && mentions.length === 0) {
      notifyStatus('编辑后的消息内容不能为空');
      return false;
    }
    try {
      const grantFields = draftHasFileRefs([], activeDraft.segments)
        ? buildAttachmentGrantFields(activeDraft.attachmentAccessTier, activeDraft.attachmentExpiryHours)
        : {};
      const updated = await editMessage(editingMessage.id, {
        body: bodyText,
        segments: activeDraft.segments,
        mentions,
        ...grantFields,
      });
      setMessagesByConv((prev) => ({
        ...prev,
        [updated.conversationId]: mergeById(prev[updated.conversationId] ?? [], [updated]),
      }));
      setEditingMessage(null);
      setDraftsByConv((prev) => ({
        ...prev,
        [updated.conversationId]: {
          ...EMPTY_DRAFT,
          revision: (prev[updated.conversationId]?.revision ?? 0) + 1,
        },
      }));
      setEditorSyncNonce((n) => n + 1);
      notifyStatus('消息已更新');
      void refreshConversations();
      return true;
    } catch (err) {
      notifyStatus(err instanceof Error ? err.message : '编辑消息失败');
      return false;
    }
  }, [
    activeDraft.attachmentAccessTier,
    activeDraft.attachmentExpiryHours,
    activeDraft.segments,
    editingMessage,
    notifyStatus,
    refreshConversations,
    setDraftsByConv,
    setEditorSyncNonce,
    setMessagesByConv,
  ]);

  const handleRecallMessage = useCallback(
    async (msg: MessageItem) => {
      try {
        const { message } = await recallMessage(msg.id);
        setMessagesByConv((prev) => ({
          ...prev,
          [message.conversationId]: mergeById(prev[message.conversationId] ?? [], [message]),
        }));
        if (editingMessage?.id === msg.id) cancelEditingMessage();
        notifyStatus('已撤回一条消息');
        void refreshConversations();
      } catch (err) {
        notifyStatus(err instanceof Error ? err.message : '撤回消息失败');
      }
    },
    [cancelEditingMessage, editingMessage?.id, notifyStatus, refreshConversations, setMessagesByConv]
  );

  const handleCopyMessage = useCallback(
    (msg: MessageItem) => {
      const plainBody = (
        msg.segments && msg.segments.length > 0 ? segmentsToPlainText(msg.segments) : msg.body
      ).trim();
      if (!plainBody && msg.attachments.length > 0) {
        const filePayload = serializeFileRefsForClipboard(
          msg.attachments.map((fileRef) => ({ fileRef }))
        );
        if (filePayload) {
          void copyTextToClipboard(filePayload).then((ok) => {
            notifyStatus(
              ok
                ? '已复制文件到剪贴板（可拖拽或粘贴到聊天与文件中心）'
                : '已记录文件至系统粘贴板（可按 ⌥⇧V 拖拽或粘贴）'
            );
          });
          return;
        }
      }
      const text = formatMessageSummary(msg);
      void copyTextToClipboard(text).then((ok) => {
        notifyStatus(ok ? '已复制到剪贴板' : '已记录至系统粘贴板（可按 ⌥⇧V 粘贴）');
      });
    },
    [notifyStatus]
  );

  const handleUpdateConversationSettings = useCallback(
    async (convId: string, patch: UpdateConversationMemberSettingsInput) => {
      try {
        const settings = await updateConversationSettings(convId, patch);
        setConversations((prev) =>
          sortConversationsPinnedFirst(
            prev.map((c) =>
              c.id === convId
                ? {
                    ...c,
                    notifyLevel: settings.notifyLevel,
                    pinnedAt: settings.pinnedAt,
                    archivedAt: settings.archivedAt,
                  }
                : c
            )
          )
        );
        if (patch.pinned !== undefined) {
          notifyStatus(patch.pinned ? '已置顶会话' : '已取消置顶');
        } else if (patch.archived !== undefined) {
          notifyStatus(patch.archived ? '已归档会话' : '已取消归档');
        } else if (patch.notifyLevel !== undefined) {
          notifyStatus('消息提醒设置已更新');
        }
      } catch (err) {
        notifyStatus(err instanceof Error ? err.message : '更新会话设置失败');
      }
    },
    [notifyStatus, setConversations]
  );

  const handleUpdateConversationInfo = useCallback(
    async (convId: string, patch: UpdateConversationInfoInput): Promise<boolean> => {
      try {
        const updated = await updateConversationInfo(convId, patch);
        setConversations((prev) =>
          prev.map((c) =>
            c.id === convId
              ? {
                  ...c,
                  title: updated.title,
                  announcement: updated.announcement ?? null,
                  announcementUpdatedAt: updated.announcementUpdatedAt ?? null,
                }
              : c
          )
        );
        notifyStatus('群信息已保存');
        return true;
      } catch (err) {
        notifyStatus(err instanceof Error ? err.message : '更新群信息失败');
        return false;
      }
    },
    [notifyStatus, setConversations]
  );

  const enterSelectionMode = useCallback((initialMsgId?: string) => {
    setEditingMessage(null);
    setSelectionMode(true);
    setSelectedMessageIds(initialMsgId ? [initialMsgId] : []);
  }, []);

  const exitSelectionMode = useCallback(() => {
    setSelectionMode(false);
    setSelectedMessageIds([]);
  }, []);

  const toggleSelectMessage = useCallback((msgId: string) => {
    setSelectedMessageIds((prev) =>
      prev.includes(msgId)
        ? prev.filter((id) => id !== msgId)
        : prev.length >= 20
          ? prev
          : [...prev, msgId]
    );
  }, []);

  const openForwardDialogForSingle = useCallback((msg: MessageItem) => {
    if (msg.recalledAt) return;
    setForwardTargets([msg]);
  }, []);

  const openForwardDialogForSelected = useCallback(
    (activeMessages: readonly MessageItem[]) => {
      const selectedSet = new Set(selectedMessageIds);
      const picked = activeMessages.filter(
        (m) => selectedSet.has(m.id) && !m.recalledAt && !m.id.startsWith('pending:')
      );
      if (picked.length === 0) {
        notifyStatus('请先选择至少一条有效消息');
        return;
      }
      setForwardTargets(picked);
    },
    [notifyStatus, selectedMessageIds]
  );

  const closeForwardDialog = useCallback(() => {
    setForwardTargets([]);
  }, []);

  const handleConfirmForward = useCallback(
    async (
      targetConversationIds: string[],
      comment?: string,
      grantOptions?: { attachmentAccessTier?: FileAccessTier; attachmentExpiresAt?: string }
    ): Promise<boolean> => {
      if (forwardTargets.length === 0 || targetConversationIds.length === 0) return false;
      try {
        const res = await forwardMessages({
          messageIds: forwardTargets.map((m) => m.id),
          targetConversationIds,
          ...(comment?.trim() ? { comment: comment.trim() } : {}),
          ...(grantOptions?.attachmentAccessTier
            ? { attachmentAccessTier: grantOptions.attachmentAccessTier }
            : {}),
          ...(grantOptions?.attachmentExpiresAt
            ? { attachmentExpiresAt: grantOptions.attachmentExpiresAt }
            : {}),
        });
        setMessagesByConv((prev) => {
          const next = { ...prev };
          for (const item of res.items) {
            if (next[item.conversationId]) {
              next[item.conversationId] = mergeById(next[item.conversationId]!, [item]);
            }
          }
          return next;
        });
        setForwardTargets([]);
        exitSelectionMode();
        notifyStatus(`已转发至 ${res.targetCount} 个会话`);
        void refreshConversations();
        return true;
      } catch (err) {
        notifyStatus(err instanceof Error ? err.message : '转发消息失败');
        return false;
      }
    },
    [exitSelectionMode, forwardTargets, notifyStatus, refreshConversations, setMessagesByConv]
  );

  const handleCreateConversation = useCallback(
    async (input: {
      kind: ConversationKind;
      title: string;
      projectId?: string;
      memberUserIds: string[];
    }): Promise<boolean> => {
      try {
        const created = await createConversation(input);
        const conv: ConversationSummary =
          created.kind === 'direct' && !created.peerUserId && input.memberUserIds.length === 1
            ? { ...created, peerUserId: input.memberUserIds[0] }
            : created;
        setConversations((prev) =>
          sortConversationsPinnedFirst([conv, ...prev.filter((c) => c.id !== conv.id)])
        );
        setActiveConvId(conv.id);
        void refreshConversations();
        return true;
      } catch (err) {
        notifyStatus(err instanceof Error ? err.message : '创建会话失败');
        return false;
      }
    },
    [notifyStatus, refreshConversations, setActiveConvId, setConversations]
  );

  const handleDirectMessageUser = useCallback(
    async (user: { id: string; label: string }) => {
      const existing = conversations.find((c) => c.kind === 'direct' && c.peerUserId === user.id);
      if (existing) {
        setActiveConvId(existing.id);
        return;
      }
      await handleCreateConversation({
        kind: 'direct',
        title: user.label,
        memberUserIds: [user.id],
      });
    },
    [conversations, handleCreateConversation, setActiveConvId]
  );

  const toggleReaction = useCallback(
    (messageId: string, emoji: string) => {
      setReactionsByMsg((prev) => {
        const cur = prev[messageId] ?? {};
        const next = { ...cur };
        if (cur[emoji]) delete next[emoji];
        else next[emoji] = 1;
        return { ...prev, [messageId]: next };
      });
      if (!messageId.startsWith('pending:')) {
        void toggleMessageReaction(messageId, emoji)
          .then(({ message }) => {
            setMessagesByConv((prev) => ({
              ...prev,
              [message.conversationId]: mergeById(prev[message.conversationId] ?? [], [message]),
            }));
          })
          .catch(() => {});
      }
    },
    [setMessagesByConv, setReactionsByMsg]
  );

  return {
    editingMessage,
    startEditingMessage,
    cancelEditingMessage,
    submitEditMessage,
    handleRecallMessage,
    handleCopyMessage,
    handleUpdateConversationSettings,
    handleUpdateConversationInfo,
    handleCreateConversation,
    handleDirectMessageUser,
    toggleReaction,
    selectionMode,
    selectedMessageIds,
    enterSelectionMode,
    exitSelectionMode,
    toggleSelectMessage,
    forwardTargets,
    openForwardDialogForSingle,
    openForwardDialogForSelected,
    closeForwardDialog,
    handleConfirmForward,
  };
}
