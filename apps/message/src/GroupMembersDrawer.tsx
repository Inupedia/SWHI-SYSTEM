import React, { useCallback, useEffect, useState } from 'react';
import type { ConversationSummary, ResolvedBusinessResource } from '@swhi/system-contracts';
import { Badge, Button, Input } from '@swhi/system-ui';
import {
  inviteConversationMembers,
  listConversationMembers,
  removeConversationMember,
  searchResources,
  transferConversationOwner,
  type ConversationMemberItem,
} from './api';

export interface GroupMembersDrawerProps {
  open: boolean;
  conversation: ConversationSummary;
  currentUserId: string | null;
  onClose: () => void;
  onLeftGroup: (conversationId: string) => void;
  onMembersChanged: () => void;
}

export function GroupMembersDrawer({
  open,
  conversation,
  currentUserId,
  onClose,
  onLeftGroup,
  onMembersChanged,
}: GroupMembersDrawerProps) {
  const [members, setMembers] = useState<ConversationMemberItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [inviteQuery, setInviteQuery] = useState('');
  const [candidates, setCandidates] = useState<ResolvedBusinessResource[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadMembers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await listConversationMembers(conversation.id);
      setMembers(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载群成员失败');
    } finally {
      setLoading(false);
    }
  }, [conversation.id]);

  useEffect(() => {
    if (open) void loadMembers();
  }, [open, loadMembers]);

  useEffect(() => {
    if (!open || !inviteQuery.trim()) {
      setCandidates([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      void searchResources({ query: inviteQuery.trim(), types: ['user'], limit: 10 })
        .then((items) => {
          if (cancelled) return;
          const existing = new Set(members.map((m) => m.userId));
          setCandidates(items.filter((u) => !existing.has(u.ref.id)));
        })
        .catch(() => {
          if (!cancelled) setCandidates([]);
        });
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, inviteQuery, members]);

  if (!open) return null;

  const isOwner = members.some((m) => m.userId === currentUserId && m.role === 'owner');

  const handleInvite = async (userId: string) => {
    setBusyId(userId);
    setError(null);
    try {
      await inviteConversationMembers(conversation.id, [userId]);
      setInviteQuery('');
      setCandidates([]);
      await loadMembers();
      onMembersChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : '邀请成员失败');
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (userId: string) => {
    setBusyId(userId);
    setError(null);
    try {
      await removeConversationMember(conversation.id, userId);
      if (userId === currentUserId) {
        onLeftGroup(conversation.id);
        return;
      }
      await loadMembers();
      onMembersChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败');
    } finally {
      setBusyId(null);
    }
  };

  const handleTransferOwner = async (userId: string) => {
    setBusyId(userId);
    setError(null);
    try {
      await transferConversationOwner(conversation.id, userId);
      await loadMembers();
    } catch (err) {
      setError(err instanceof Error ? err.message : '转让群主失败');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <aside className="flex w-72 shrink-0 flex-col border-l border-border bg-card">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold">群成员 ({members.length})</h2>
          <p className="text-xs text-muted-foreground">{conversation.title}</p>
        </div>
        <Button size="sm" variant="ghost" onClick={onClose}>
          关闭
        </Button>
      </div>

      <div className="border-b border-border p-3 space-y-2">
        <Input
          value={inviteQuery}
          onChange={(e) => setInviteQuery(e.target.value)}
          placeholder="搜索并邀请新成员..."
          className="h-8 text-xs"
        />
        {candidates.length > 0 ? (
          <div className="max-h-32 overflow-y-auto rounded border border-border p-1 space-y-1">
            {candidates.map((u) => (
              <div key={u.ref.id} className="flex items-center justify-between gap-2 px-2 py-1 text-xs">
                <span className="truncate">{u.title}</span>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-6 px-2 text-xs"
                  disabled={busyId === u.ref.id}
                  onClick={() => void handleInvite(u.ref.id)}
                >
                  邀请
                </Button>
              </div>
            ))}
          </div>
        ) : null}
        {error ? <p className="text-xs text-destructive">{error}</p> : null}
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {loading && members.length === 0 ? (
          <p className="text-center text-xs text-muted-foreground py-4">加载中...</p>
        ) : (
          members.map((m) => {
            const isSelf = m.userId === currentUserId;
            return (
              <div
                key={m.userId}
                className="flex items-center justify-between gap-2 rounded-md border border-border/60 px-2.5 py-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-xs font-medium">{m.displayName}</span>
                    {m.role === 'owner' ? (
                      <Badge variant="secondary" className="text-[10px] px-1 py-0">
                        群主
                      </Badge>
                    ) : null}
                    {isSelf ? (
                      <Badge variant="outline" className="text-[10px] px-1 py-0">
                        我
                      </Badge>
                    ) : null}
                  </div>
                  {m.subtitle ? (
                    <p className="truncate text-[11px] text-muted-foreground">{m.subtitle}</p>
                  ) : null}
                </div>
                {isOwner && !isSelf ? (
                  <div className="flex shrink-0 gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 px-1.5 text-[11px]"
                      disabled={busyId === m.userId}
                      onClick={() => void handleTransferOwner(m.userId)}
                    >
                      设群主
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 px-1.5 text-[11px] text-destructive"
                      disabled={busyId === m.userId}
                      onClick={() => void handleRemove(m.userId)}
                    >
                      移除
                    </Button>
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </div>

      {currentUserId ? (
        <div className="border-t border-border p-3">
          <Button
            size="sm"
            variant="outline"
            className="w-full text-destructive"
            disabled={busyId === currentUserId}
            onClick={() => void handleRemove(currentUserId)}
          >
            退出群聊
          </Button>
        </div>
      ) : null}
    </aside>
  );
}
