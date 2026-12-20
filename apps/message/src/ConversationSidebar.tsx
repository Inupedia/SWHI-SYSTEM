import React, { useMemo, useState } from 'react';
import type { ConversationSummary } from '@swhi/system-contracts';
import { Badge, Button, Input, ScrollArea } from '@swhi/system-ui';
import { MessageSquare, Plus, Search } from '@swhi/system-ui/icons';

type FilterTab = 'all' | 'unread' | 'direct' | 'group' | 'project';

const FILTER_TABS: Array<{ id: FilterTab; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'unread', label: '未读' },
  { id: 'direct', label: '私聊' },
  { id: 'project', label: '项目' },
  { id: 'group', label: '群聊' },
];

export interface ConversationSidebarProps {
  conversations: ConversationSummary[];
  activeConvId: string | null;
  onSelect: (id: string) => void;
  onCreateNew: () => void;
}

export function ConversationSidebar({
  conversations,
  activeConvId,
  onSelect,
  onCreateNew,
}: ConversationSidebarProps) {
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return conversations.filter((conv) => {
      if (filterTab === 'unread' && conv.unreadCount <= 0) return false;
      if (filterTab === 'direct' && conv.kind !== 'direct') return false;
      if (filterTab === 'group' && conv.kind !== 'group') return false;
      if (filterTab === 'project' && conv.kind !== 'project') return false;
      if (q) {
        return (
          conv.title.toLowerCase().includes(q) ||
          (conv.lastMessagePreview ?? '').toLowerCase().includes(q) ||
          (conv.projectId ?? '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [conversations, filterTab, search]);

  return (
    <aside className="flex w-76 shrink-0 flex-col border-r border-border bg-card">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <div className="flex items-center gap-2 font-semibold text-sm">
          <MessageSquare className="size-4 text-primary" />
          <span>即时通讯</span>
        </div>
        <Button size="sm" variant="outline" onClick={onCreateNew}>
          <Plus className="size-3.5 mr-1" />
          发起聊天
        </Button>
      </div>

      <div className="px-3 pt-2.5 pb-2 space-y-2 border-b border-border">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索会话..."
            className="h-8 pl-8 text-xs"
          />
        </div>
        <div className="flex gap-1">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterTab(tab.id)}
              className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                filterTab === tab.id
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:bg-muted'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <ScrollArea className="flex-1">
        <div className="p-2 space-y-1">
          {filtered.length === 0 ? (
            <div className="px-3 py-8 text-center text-xs text-muted-foreground">
              {conversations.length === 0
                ? '暂无会话，点击右上角「发起聊天」'
                : '当前筛选下无匹配会话'}
            </div>
          ) : (
            filtered.map((conv) => (
              <button
                key={conv.id}
                type="button"
                onClick={() => onSelect(conv.id)}
                className={`w-full rounded-lg px-3 py-2.5 text-left transition-colors ${
                  conv.id === activeConvId
                    ? 'bg-accent text-accent-foreground'
                    : 'hover:bg-muted/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-medium">{conv.title}</span>
                  {conv.unreadCount > 0 ? (
                    <Badge variant="default" className="h-5 px-1.5 text-[11px]">
                      {conv.unreadCount}
                    </Badge>
                  ) : null}
                </div>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                  {conv.lastMessagePreview ||
                    (conv.projectId ? `项目 ${conv.projectId}` : '暂无消息')}
                </p>
              </button>
            ))
          )}
        </div>
      </ScrollArea>
    </aside>
  );
}
