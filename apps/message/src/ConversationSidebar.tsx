import React from 'react';
import type { ConversationSummary } from '@swhi/system-contracts';
import { Badge, Button, ScrollArea } from '@swhi/system-ui';
import { MessageSquare, Plus } from '@swhi/system-ui/icons';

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
  return (
    <aside className="flex w-72 shrink-0 flex-col border-r border-border bg-card">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <div className="flex items-center gap-2 font-semibold text-sm">
          <MessageSquare className="size-4 text-primary" />
          <span>消息协作</span>
        </div>
        <Button size="sm" variant="outline" onClick={onCreateNew}>
          <Plus className="size-3.5 mr-1" />
          新建
        </Button>
      </div>

      <ScrollArea className="flex-1">
        <div className="p-2 space-y-1">
          {conversations.length === 0 ? (
            <div className="px-3 py-8 text-center text-xs text-muted-foreground">
              暂无会话，点击右上角「新建」发起协作
            </div>
          ) : (
            conversations.map((conv) => (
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
                  {conv.lastMessagePreview || (conv.projectId ? `项目 ${conv.projectId}` : '暂无消息')}
                </p>
              </button>
            ))
          )}
        </div>
      </ScrollArea>
    </aside>
  );
}
