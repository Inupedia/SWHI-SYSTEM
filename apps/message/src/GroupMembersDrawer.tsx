import React, { useEffect, useState } from 'react';
import {
  parseUserAvatarSpec,
  type ConversationSummary,
  type ResolvedBusinessResource,
  type UserAvatarSpec,
} from '@swhi/system-contracts';
import {
  Badge,
  Button,
  IconButton,
  ScrollArea,
  SearchInput,
  useConfirm,
  UserAvatar,
} from '@swhi/system-ui';
import { Crown, LogOut, MessageCircle, UserPlus } from '@swhi/system-ui/icons';
import {
  inviteConversationMembers,
  removeConversationMember,
  searchResources,
  transferConversationOwner,
  type ConversationMemberItem,
} from './api';
import { UserProfileHoverCard } from './UserProfileHoverCard';
import { parseMemberProfileMeta } from './user-profile-meta';

export interface GroupMembersContentProps {
  conversation: ConversationSummary;
  members: ConversationMemberItem[];
  avatarByUserId?: Record<string, UserAvatarSpec | null>;
  loading: boolean;
  currentUserId: string | null;
  onReloadMembers: () => Promise<void>;
  onLeftGroup: (conversationId: string) => void;
  onMembersChanged: () => void;
  onDirectMessageUser: (user: { id: string; label: string }) => void;
}

export function GroupMembersContent({
  conversation,
  members,
  avatarByUserId,
  loading,
  currentUserId,
  onReloadMembers,
  onLeftGroup,
  onMembersChanged,
  onDirectMessageUser,
}: GroupMembersContentProps) {
  const confirm = useConfirm();
  const [memberFilter, setMemberFilter] = useState('');
  const [inviteQuery, setInviteQuery] = useState('');
  const [candidates, setCandidates] = useState<ResolvedBusinessResource[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!inviteQuery.trim()) {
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
  }, [inviteQuery, members]);

  const isOwner = members.some((m) => m.userId === currentUserId && m.role === 'owner');
  const nextOwnerCandidate = members.find((m) => m.userId !== currentUserId);
  const filteredMembers = members.filter((m) => {
    const q = memberFilter.trim().toLowerCase();
    if (!q) return true;
    return `${m.displayName} ${m.subtitle ?? ''} ${m.departmentPath ?? ''} ${m.username ?? ''}`
      .toLowerCase()
      .includes(q);
  });

  const handleInvite = async (userId: string) => {
    setBusyId(userId);
    setError(null);
    try {
      await inviteConversationMembers(conversation.id, [userId]);
      setInviteQuery('');
      setCandidates([]);
      await onReloadMembers();
      onMembersChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : '邀请成员失败');
    } finally {
      setBusyId(null);
    }
  };

  const handleTransferOwner = async (member: ConversationMemberItem) => {
    const ok = await confirm({
      title: `将群主转让给「${member.displayName}」？`,
      description: `在群聊「${conversation.title}」中，${member.displayName} 将成为新群主，你将变更为普通成员。`,
      confirmLabel: '确认转让',
    });
    if (!ok) return;
    setError(null);
    setBusyId(member.userId);
    try {
      await transferConversationOwner(conversation.id, member.userId);
      await onReloadMembers();
    } catch (err) {
      setError(err instanceof Error ? err.message : '群管理操作失败');
    } finally {
      setBusyId(null);
    }
  };

  const handleRemoveMember = async (member: ConversationMemberItem) => {
    const ok = await confirm({
      title: `移出「${member.displayName}」？`,
      description: `将把 ${member.displayName} 移出群聊「${conversation.title}」，对方将无法继续接收该群新消息。`,
      confirmLabel: '确认移出',
      tone: 'danger',
    });
    if (!ok) return;
    setError(null);
    setBusyId(member.userId);
    try {
      await removeConversationMember(conversation.id, member.userId);
      await onReloadMembers();
      onMembersChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : '群管理操作失败');
    } finally {
      setBusyId(null);
    }
  };

  const handleLeaveGroup = async () => {
    if (!currentUserId) return;
    const ok = await confirm({
      title: `退出群聊「${conversation.title}」？`,
      description:
        isOwner && nextOwnerCandidate
          ? `你是当前群主，退出后群主权限将按入群顺序自动移交给「${nextOwnerCandidate.displayName}」，且本地草稿将被清除。`
          : `退出「${conversation.title}」后将不再接收该群消息，且当前未发送草稿将被清除。`,
      confirmLabel: '确认退出',
      tone: 'danger',
    });
    if (!ok) return;
    setError(null);
    setBusyId(currentUserId);
    try {
      await removeConversationMember(conversation.id, currentUserId);
      onLeftGroup(conversation.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : '群管理操作失败');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="space-y-2 border-b border-border p-3.5">
        <SearchInput
          size="xs"
          value={memberFilter}
          onChange={setMemberFilter}
          onClear={() => setMemberFilter('')}
          placeholder="搜索群成员姓名、部门或账号"
        />
        <SearchInput
          size="xs"
          value={inviteQuery}
          onChange={setInviteQuery}
          onClear={() => setInviteQuery('')}
          placeholder="邀请新成员加入..."
        />
        {candidates.length > 0 ? (
          <ScrollArea className="max-h-36 rounded-lg border border-border bg-card p-1 shadow-soft">
            <div className="space-y-0.5">
              {candidates.map((u) => (
                <div
                  key={u.ref.id}
                  className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <UserAvatar
                      avatar={parseUserAvatarSpec(u.metadata?.avatar)}
                      displayName={u.title}
                      seed={u.ref.id || u.title}
                      size="xs"
                      toneClassName="bg-primary/12 text-primary"
                      decorative
                    />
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
          </ScrollArea>
        ) : null}
        {error ? <p className="text-caption text-destructive">{error}</p> : null}
      </div>

      <ScrollArea className="flex-1 px-2.5 py-2">
        <div className="space-y-0.5">
          {loading && members.length === 0 ? (
            <p className="py-8 text-center text-supporting text-muted-foreground">加载中...</p>
          ) : filteredMembers.length === 0 ? (
            <p className="py-8 text-center text-supporting text-muted-foreground">未找到成员</p>
          ) : (
            filteredMembers.map((m) => {
              const isSelf = m.userId === currentUserId;
              const resolvedAvatar = avatarByUserId?.[m.userId] ?? m.avatar;
              const meta = parseMemberProfileMeta(m);
              return (
                <div
                  key={m.userId}
                  className="group flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 transition-colors hover:bg-muted/70"
                >
                  <UserProfileHoverCard
                    userId={m.userId}
                    displayName={m.displayName}
                    avatar={resolvedAvatar}
                    subtitle={m.subtitle}
                    departmentName={m.departmentName}
                    departmentPath={m.departmentPath}
                    username={m.username}
                    role={m.role}
                    isCurrentUser={isSelf}
                    side="left"
                    align="start"
                    onDirectMessage={onDirectMessageUser}
                  >
                    <button
                      type="button"
                      data-ui-surface="custom-trigger"
                      disabled={isSelf}
                      onClick={() => {
                        if (!isSelf) onDirectMessageUser({ id: m.userId, label: m.displayName });
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left disabled:cursor-default"
                    >
                      <UserAvatar
                        avatar={resolvedAvatar}
                        displayName={m.displayName}
                        seed={m.userId || m.displayName}
                        size="md"
                        toneClassName="bg-muted text-foreground/80"
                        decorative
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="min-w-0 truncate text-supporting font-medium text-foreground">
                            {m.displayName}
                          </span>
                          {isSelf ? (
                            <span className="shrink-0 text-caption text-muted-foreground">
                              （我）
                            </span>
                          ) : null}
                          {m.role === 'owner' ? (
                            <Badge
                              variant="secondary"
                              className="shrink-0 gap-0.5 px-1.5 py-0 text-caption"
                            >
                              <Crown className="size-3 text-amber-500" />
                              群主
                            </Badge>
                          ) : null}
                        </div>
                        {meta.leafDept ? (
                          <p className="truncate text-caption text-muted-foreground">
                            {meta.leafDept}
                          </p>
                        ) : null}
                      </div>
                    </button>
                  </UserProfileHoverCard>

                  {!isSelf ? (
                    <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                      {!isOwner ? (
                        <IconButton
                          size="xs"
                          variant="ghost"
                          aria-label="发起私聊"
                          tooltip="发起私聊"
                          onClick={() => onDirectMessageUser({ id: m.userId, label: m.displayName })}
                        >
                          <MessageCircle className="size-3.5" />
                        </IconButton>
                      ) : (
                        <>
                          <Button
                            size="xs"
                            variant="ghost"
                            disabled={busyId === m.userId}
                            onClick={() => void handleTransferOwner(m)}
                          >
                            设群主
                          </Button>
                          <Button
                            size="xs"
                            variant="ghost"
                            className="text-destructive hover:text-destructive"
                            disabled={busyId === m.userId}
                            onClick={() => void handleRemoveMember(m)}
                          >
                            移除
                          </Button>
                        </>
                      )}
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
        </div>
      </ScrollArea>

      {currentUserId ? (
        <div className="border-t border-border p-3">
          <Button
            size="sm"
            variant="outline"
            className="w-full text-destructive hover:text-destructive"
            disabled={busyId === currentUserId}
            onClick={() => void handleLeaveGroup()}
          >
            <LogOut className="mr-1.5 size-3.5" />
            退出群聊
          </Button>
        </div>
      ) : null}
    </div>
  );
}
