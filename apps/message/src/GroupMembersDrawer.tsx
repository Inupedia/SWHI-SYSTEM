import React, { useCallback, useEffect, useState } from 'react';
import type { ConversationSummary, ResolvedBusinessResource } from '@swhi/system-contracts';
import {
  Avatar,
  AvatarFallback,
  Badge,
  Button,
  IconButton,
  ScrollArea,
  SearchInput,
} from '@swhi/system-ui';
import { Crown, LogOut, UserPlus, X } from '@swhi/system-ui/icons';
import {
  inviteConversationMembers,
  listConversationMembers,
  removeConversationMember,
  searchResources,
  transferConversationOwner,
  type ConversationMemberItem,
} from './api';
import { getMonogram } from './chat-format';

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
    <aside className="flex w-76 shrink-0 flex-col border-l border-border/80 bg-sidebar/70 text-foreground">
      <div className="flex h-14 items-center justify-between border-b border-border/70 px-4">
        <div className="min-w-0">
          <h2 className="text-control font-semibold">
            群成员 <span className="text-muted-foreground tabular">({members.length})</span>
          </h2>
        </div>
        <IconButton variant="ghost" size="xs" aria-label="关闭群成员面板" onClick={onClose}>
          <X className="size-4" />
        </IconButton>
      </div>

      <div className="space-y-2.5 border-b border-border/70 p-3">
        <SearchInput
          size="xs"
          value={inviteQuery}
          onChange={setInviteQuery}
          onClear={() => setInviteQuery('')}
          placeholder="搜索并邀请成员"
        />
        {candidates.length > 0 ? (
          <div className="max-h-36 overflow-y-auto rounded-xl border border-border/80 bg-card p-1 space-y-0.5 shadow-soft">
            {candidates.map((u) => (
              <div
                key={u.ref.id}
                className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <Avatar className="size-6 shrink-0">
                    <AvatarFallback className="bg-primary/12 text-primary text-caption font-semibold">
                      {getMonogram(u.title)}
                    </AvatarFallback>
                  </Avatar>
                  <span className="truncate text-supporting font-medium">{u.title}</span>
                </div>
                <Button
                  size="xs"
                  variant="outline"
                  disabled={busyId === u.ref.id}
                  onClick={() => void handleInvite(u.ref.id)}
                >
                  <UserPlus className="mr-1 size-3" />
                  邀请
                </Button>
              </div>
            ))}
          </div>
        ) : null}
        {error ? <p className="text-caption text-destructive">{error}</p> : null}
      </div>

      <ScrollArea className="flex-1 px-2.5 py-2">
        <div className="space-y-1">
          {loading && members.length === 0 ? (
            <p className="py-8 text-center text-supporting text-muted-foreground">加载中...</p>
          ) : (
            members.map((m) => {
              const isSelf = m.userId === currentUserId;
              return (
                <div
                  key={m.userId}
                  className="group flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 transition-colors hover:bg-muted/70"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Avatar className="size-8 shrink-0">
                      <AvatarFallback className="bg-muted text-foreground/80 text-caption font-semibold">
                        {getMonogram(m.displayName)}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-supporting font-medium">
                          {m.displayName}
                        </span>
                        {m.role === 'owner' ? (
                          <Badge variant="secondary" className="gap-0.5 px-1.5 py-0 text-caption">
                            <Crown className="size-3 text-amber-500" />
                            群主
                          </Badge>
                        ) : null}
                        {isSelf ? (
                          <span className="text-caption text-muted-foreground">(我)</span>
                        ) : null}
                      </div>
                      {m.subtitle ? (
                        <p className="truncate text-caption text-muted-foreground">{m.subtitle}</p>
                      ) : null}
                    </div>
                  </div>
                  {isOwner && !isSelf ? (
                    <div className="flex shrink-0 items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                      <Button
                        size="xs"
                        variant="ghost"
                        disabled={busyId === m.userId}
                        onClick={() => void handleTransferOwner(m.userId)}
                      >
                        设群主
                      </Button>
                      <Button
                        size="xs"
                        variant="ghost"
                        className="text-destructive hover:text-destructive"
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
      </ScrollArea>

      {currentUserId ? (
        <div className="border-t border-border/70 p-3">
          <Button
            size="sm"
            variant="outline"
            className="w-full text-destructive hover:text-destructive"
            disabled={busyId === currentUserId}
            onClick={() => void handleRemove(currentUserId)}
          >
            <LogOut className="mr-1.5 size-3.5" />
            退出群聊
          </Button>
        </div>
      ) : null}
    </aside>
  );
}
